#!/usr/bin/env python3
"""
Homelab Host Updater — minimal, zero-dependency Python 3 HTTP daemon for VM 102.

Allows HomeHub (dash) to trigger safe, whitelisted `git pull && docker compose up -d --build`
(for git-backed apps) or `docker compose pull && docker compose up -d` (for image-backed stacks)
inside APPS_DIR without mounting /var/run/docker.sock with write access inside dash.
"""

from __future__ import annotations

import hmac
import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

BIND_HOST = os.environ.get("BIND_HOST", "172.17.0.1").strip() or "172.17.0.1"
PORT = int(os.environ.get("PORT", "9410"))
APPS_DIR = Path(os.environ.get("APPS_DIR", "/home/ops/homelab/apps")).resolve()
TRIVY_REPORT_PATH = Path(
    os.environ.get("TRIVY_REPORT_PATH", "/home/ops/.cache/trivy/last-scan.json")
).resolve()
CADDYFILE_PATH = Path(
    os.environ.get("CADDYFILE_PATH", "/home/ops/homelab/proxy/Caddyfile")
).resolve()
UPDATER_TOKEN = os.environ.get("UPDATER_TOKEN", "").strip()

COMPOSE_FILENAMES = (
    "docker-compose.yml",
    "docker-compose.yaml",
    "compose.yml",
    "compose.yaml",
)
STACK_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")
IPV4_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){3}$")
MAX_LOG_CHARS = 65_536
MAX_JOBS_KEPT = 40

JOBS_LOCK = threading.Lock()
JOBS: dict[str, dict[str, Any]] = {}
ACTIVE_STACK_JOBS: dict[str, str] = {}


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def find_compose_file(stack_dir: Path) -> Path | None:
    for fname in COMPOSE_FILENAMES:
        candidate = stack_dir / fname
        if candidate.is_file():
            return candidate
    return None


def resolve_stack_dir(name: str) -> Path | None:
    if not STACK_NAME_RE.match(name):
        return None
    candidate = (APPS_DIR / name).resolve()
    if candidate.parent != APPS_DIR or not candidate.is_dir():
        return None
    if find_compose_file(candidate) is None:
        return None
    return candidate


def read_git_info(stack_dir: Path) -> dict[str, str | None]:
    if not (stack_dir / ".git").exists():
        return {"branch": None, "commit": None, "subject": None}
    try:
        branch = subprocess.check_output(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=str(stack_dir),
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=3,
        ).strip()
        commit = subprocess.check_output(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=str(stack_dir),
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=3,
        ).strip()
        subject = subprocess.check_output(
            ["git", "log", "-1", "--pretty=%s"],
            cwd=str(stack_dir),
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=3,
        ).strip()
        return {"branch": branch, "commit": commit, "subject": subject[:80]}
    except Exception:
        return {"branch": None, "commit": None, "subject": None}


def list_stacks() -> list[dict[str, Any]]:
    if not APPS_DIR.is_dir():
        return []
    stacks: list[dict[str, Any]] = []
    for entry in sorted(APPS_DIR.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir() or not STACK_NAME_RE.match(entry.name):
            continue
        if find_compose_file(entry) is None:
            continue
        is_git = (entry / ".git").exists()
        git_info = read_git_info(entry) if is_git else {"branch": None, "commit": None, "subject": None}
        with JOBS_LOCK:
            active_id = ACTIVE_STACK_JOBS.get(entry.name)
            last_job = None
            for job in reversed(list(JOBS.values())):
                if job["stack"] == entry.name:
                    last_job = {
                        "jobId": job["jobId"],
                        "status": job["status"],
                        "startedAt": job["startedAt"],
                        "finishedAt": job["finishedAt"],
                        "exitCode": job["exitCode"],
                    }
                    break
        stacks.append(
            {
                "name": entry.name,
                "mode": "git" if is_git else "image",
                "branch": git_info["branch"],
                "commit": git_info["commit"],
                "subject": git_info["subject"],
                "busy": active_id is not None,
                "activeJobId": active_id,
                "lastJob": last_job,
            }
        )
    return stacks


def append_log(job_id: str, text: str) -> None:
    with JOBS_LOCK:
        job = JOBS.get(job_id)
        if not job:
            return
        combined = job["output"] + text
        if len(combined) > MAX_LOG_CHARS:
            combined = "... (earlier output truncated)\n" + combined[-MAX_LOG_CHARS:]
        job["output"] = combined


def run_step(job_id: str, cmd: list[str], cwd: Path) -> int:
    append_log(job_id, f"$ {' '.join(cmd)}\n")
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        append_log(job_id, line)
    proc.wait()
    append_log(job_id, "\n")
    return int(proc.returncode)


def execute_update_job(job_id: str, stack_name: str, stack_dir: Path, mode: str) -> None:
    exit_code = 1
    try:
        steps = (
            [
                ["git", "pull", "--ff-only"],
                ["docker", "compose", "up", "-d", "--build"],
            ]
            if mode == "git"
            else [
                ["docker", "compose", "pull"],
                ["docker", "compose", "up", "-d"],
            ]
        )
        for cmd in steps:
            code = run_step(job_id, cmd, stack_dir)
            exit_code = code
            if code != 0:
                append_log(job_id, f"Command exited with code {code}.\n")
                break
        if exit_code == 0:
            append_log(job_id, f"Stack '{stack_name}' updated successfully.\n")
    except Exception as exc:
        append_log(job_id, f"Updater error: {exc}\n")
        exit_code = 1
    finally:
        with JOBS_LOCK:
            job = JOBS.get(job_id)
            if job:
                job["exitCode"] = exit_code
                job["status"] = "succeeded" if exit_code == 0 else "failed"
                job["finishedAt"] = utc_now_iso()
            if ACTIVE_STACK_JOBS.get(stack_name) == job_id:
                ACTIVE_STACK_JOBS.pop(stack_name, None)


def prune_old_jobs() -> None:
    if len(JOBS) <= MAX_JOBS_KEPT:
        return
    removable = [
        jid for jid, j in JOBS.items() if j["status"] != "running"
    ]
    for jid in removable[: max(0, len(JOBS) - MAX_JOBS_KEPT)]:
        JOBS.pop(jid, None)


def parse_caddyfile(text: str) -> list[dict[str, Any]]:
    """Parse site blocks and reverse_proxy upstreams from a Caddyfile."""
    blocks: list[tuple[str, list[str]]] = []
    depth = 0
    current_header = ""
    current_lines: list[str] = []

    for raw_line in text.splitlines():
        line = raw_line.split("#", 1)[0].strip()
        if not line:
            continue

        opens = line.count("{")
        closes = line.count("}")

        if depth == 0:
            if "{" in line:
                header = line.split("{", 1)[0].strip()
                rest = line.split("{", 1)[1].strip()
                current_header = header
                current_lines = []
                depth += opens - closes
                if rest and rest != "}":
                    current_lines.append(rest.rstrip("}").strip())
                if depth <= 0:
                    blocks.append((current_header, current_lines))
                    depth = 0
                    current_header = ""
                    current_lines = []
            continue

        current_lines.append(line)
        depth += opens - closes
        if depth <= 0:
            blocks.append((current_header, current_lines))
            depth = 0
            current_header = ""
            current_lines = []

    routes: list[dict[str, Any]] = []
    for header, body_lines in blocks:
        # Skip global options `{ ... }` and reusable snippets `(step_tls) { ... }`
        if not header or header.startswith("("):
            continue

        body_joined = "\n".join(body_lines)
        body_lower = body_joined.lower()

        upstreams: list[str] = []
        for bl in body_lines:
            if bl.startswith("reverse_proxy"):
                tokens = bl.replace("{", " ").split()[1:]
                for tok in tokens:
                    # Skip Caddy path/named matchers
                    if tok.startswith("@") or tok.startswith("/"):
                        continue
                    upstreams.append(tok)
                    break

        if not upstreams:
            continue

        upstream = upstreams[0]
        clean_up = re.sub(r"^https?://", "", upstream).split("/", 1)[0]
        if ":" in clean_up:
            target_host, target_port = clean_up.rsplit(":", 1)
        else:
            target_host, target_port = clean_up, ""

        target_kind = "lan" if IPV4_RE.match(target_host) else "docker"

        # Parse one or more site addresses separated by spaces/commas
        raw_sites = [s.strip().rstrip(",") for s in header.split() if s.strip().rstrip(",")]
        for site in raw_sites:
            explicit_http = site.startswith("http://")
            host = re.sub(r"^https?://", "", site).split("/", 1)[0]
            if not host or host.startswith(":"):
                continue

            if explicit_http:
                tls_mode = "http"
                url = f"http://{host}"
            elif "step_tls" in body_lower or "issuer acme" in body_lower or "acme_ca" in body_lower:
                tls_mode = "step-ca"
                url = f"https://{host}"
            elif "tls internal" in body_lower:
                tls_mode = "internal"
                url = f"https://{host}"
            else:
                tls_mode = "https"
                url = f"https://{host}"

            routes.append(
                {
                    "host": host,
                    "url": url,
                    "upstream": upstream,
                    "targetHost": target_host,
                    "targetPort": target_port or None,
                    "targetKind": target_kind,
                    "tlsMode": tls_mode,
                }
            )

    routes.sort(key=lambda r: r["host"])
    return routes


class UpdaterHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        sys.stdout.write(f"[updater] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def check_auth(self) -> bool:
        header = self.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return False
        provided = header[7:].strip()
        return bool(provided) and hmac.compare_digest(provided, UPDATER_TOKEN)

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0].rstrip("/") or "/"

        if path == "/health":
            self.send_json(200, {"status": "ok", "appsDir": str(APPS_DIR)})
            return

        if not self.check_auth():
            self.send_json(401, {"error": "Unauthorized. Check UPDATER_TOKEN."})
            return

        if path == "/stacks":
            self.send_json(200, {"appsDir": str(APPS_DIR), "stacks": list_stacks()})
            return

        if path == "/trivy":
            if not TRIVY_REPORT_PATH.is_file():
                self.send_json(200, {"available": False})
                return
            try:
                raw = json.loads(TRIVY_REPORT_PATH.read_text(encoding="utf-8"))
                if isinstance(raw, list):
                    images_raw = raw
                    raw_dict: dict[str, Any] = {}
                elif isinstance(raw, dict):
                    raw_dict = raw
                    images_raw = raw.get("images") or []
                else:
                    raw_dict = {}
                    images_raw = []

                images = [
                    {
                        "image": str(item.get("image", "")),
                        "critical": int(item.get("critical", 0)),
                        "high": int(item.get("high", 0)),
                        "pkgs": list(item.get("pkgs") or [])[:5],
                    }
                    for item in images_raw
                    if isinstance(item, dict)
                ]
                clean_count = sum(
                    1 for img in images if img["critical"] == 0 and img["high"] == 0
                )
                total_crit = (
                    int(raw_dict["totalCritical"])
                    if "totalCritical" in raw_dict and raw_dict["totalCritical"] is not None
                    else sum(img["critical"] for img in images)
                )
                total_high = (
                    int(raw_dict["totalHigh"])
                    if "totalHigh" in raw_dict and raw_dict["totalHigh"] is not None
                    else sum(img["high"] for img in images)
                )
                scanned_at = raw_dict.get("scannedAt")
                if not scanned_at:
                    mtime = TRIVY_REPORT_PATH.stat().st_mtime
                    scanned_at = datetime.fromtimestamp(
                        mtime, timezone.utc
                    ).isoformat()

                self.send_json(
                    200,
                    {
                        "available": True,
                        "scannedAt": scanned_at,
                        "totalCritical": total_crit,
                        "totalHigh": total_high,
                        "cleanCount": clean_count,
                        "totalImages": len(images),
                        "images": images,
                    },
                )
            except Exception as exc:
                self.send_json(500, {"available": False, "error": str(exc)})
            return

        if path == "/caddy":
            if not CADDYFILE_PATH.is_file():
                self.send_json(
                    200, {"available": False, "path": str(CADDYFILE_PATH), "routes": []}
                )
                return
            try:
                text = CADDYFILE_PATH.read_text(encoding="utf-8")
                routes = parse_caddyfile(text)
                mtime = CADDYFILE_PATH.stat().st_mtime
                updated_at = datetime.fromtimestamp(mtime, timezone.utc).isoformat()
                self.send_json(
                    200,
                    {
                        "available": True,
                        "path": str(CADDYFILE_PATH),
                        "updatedAt": updated_at,
                        "routes": routes,
                    },
                )
            except Exception as exc:
                self.send_json(500, {"available": False, "error": str(exc), "routes": []})
            return

        if path.startswith("/jobs/"):
            job_id = path[len("/jobs/"):]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if not job:
                    self.send_json(404, {"error": "Job not found"})
                    return
                snapshot = dict(job)
            self.send_json(200, snapshot)
            return

        self.send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0].rstrip("/") or "/"

        if not self.check_auth():
            self.send_json(401, {"error": "Unauthorized. Check UPDATER_TOKEN."})
            return

        match = re.match(r"^/stacks/([^/]+)/update$", path)
        if not match:
            self.send_json(404, {"error": "Not found"})
            return

        stack_name = match.group(1)
        stack_dir = resolve_stack_dir(stack_name)
        if stack_dir is None:
            self.send_json(
                404,
                {"error": f"Stack '{stack_name}' not found under {APPS_DIR}"},
            )
            return

        mode = "git" if (stack_dir / ".git").exists() else "image"

        with JOBS_LOCK:
            existing_id = ACTIVE_STACK_JOBS.get(stack_name)
            if existing_id is not None:
                self.send_json(
                    409,
                    {
                        "error": f"Stack '{stack_name}' already has an update in progress.",
                        "jobId": existing_id,
                    },
                )
                return

            job_id = uuid.uuid4().hex[:12]
            job = {
                "jobId": job_id,
                "stack": stack_name,
                "mode": mode,
                "status": "running",
                "startedAt": utc_now_iso(),
                "finishedAt": None,
                "exitCode": None,
                "output": f"Starting {mode} update for '{stack_name}' in {stack_dir}...\n\n",
            }
            JOBS[job_id] = job
            ACTIVE_STACK_JOBS[stack_name] = job_id
            prune_old_jobs()

        thread = threading.Thread(
            target=execute_update_job,
            args=(job_id, stack_name, stack_dir, mode),
            daemon=True,
        )
        thread.start()

        self.send_json(
            202,
            {
                "jobId": job_id,
                "stack": stack_name,
                "mode": mode,
                "status": "running",
            },
        )


def main() -> None:
    if not UPDATER_TOKEN or len(UPDATER_TOKEN) < 16:
        sys.stderr.write(
            "ERROR: UPDATER_TOKEN must be set (at least 16 characters).\n"
        )
        sys.exit(1)

    if not APPS_DIR.is_dir():
        sys.stderr.write(f"ERROR: APPS_DIR does not exist: {APPS_DIR}\n")
        sys.exit(1)

    server = ThreadingHTTPServer((BIND_HOST, PORT), UpdaterHandler)
    sys.stdout.write(
        f"[updater] Listening on http://{BIND_HOST}:{PORT} for stacks in {APPS_DIR}\n"
    )
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
