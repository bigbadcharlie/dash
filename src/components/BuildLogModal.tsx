"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  DownloadCloud,
  GitBranch,
  Loader2,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import type { UpdaterJob, UpdaterStack } from "@/lib/types";

interface BuildLogModalProps {
  stack: UpdaterStack | null;
  onClose: () => void;
  onFinished: () => Promise<void>;
}

export function BuildLogModal({
  stack,
  onClose,
  onFinished,
}: BuildLogModalProps) {
  const [phase, setPhase] = useState<
    "confirm" | "starting" | "running" | "reconnecting" | "succeeded" | "failed"
  >("confirm");
  const [job, setJob] = useState<UpdaterJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLPreElement>(null);

  // Auto-scroll log box to bottom as new lines arrive
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [job?.output, phase]);

  // Escape key closes modal when not actively starting
  useEffect(() => {
    if (!stack) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && phase !== "starting") {
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [stack, phase, onClose]);

  // Poll job status while running
  useEffect(() => {
    if (!stack || !job?.jobId || phase !== "running") return;
    const isSelfUpdate = stack.name === "dash";
    let cancelled = false;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/updater/jobs/${encodeURIComponent(job.jobId)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const updated = (await res.json()) as UpdaterJob;
        if (cancelled) return;
        setJob(updated);
        if (updated.status === "succeeded") {
          setPhase("succeeded");
          void onFinished();
        } else if (updated.status === "failed") {
          setPhase("failed");
        }
      } catch {
        if (cancelled) return;
        if (isSelfUpdate) {
          // Dash container is restarting with the newly built image
          setPhase("reconnecting");
        }
      }
    }, 1300);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [stack, job?.jobId, phase, onFinished]);

  // Wait for Dash to come back online after a self-update
  useEffect(() => {
    if (phase !== "reconnecting") return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (res.ok && !cancelled) {
          window.location.reload();
        }
      } catch {
        // Still restarting
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [phase]);

  if (!stack) return null;

  const commands =
    stack.mode === "git"
      ? ["git pull --ff-only", "docker compose up -d --build"]
      : ["docker compose pull", "docker compose up -d"];

  async function handleStart() {
    if (!stack) return;
    setPhase("starting");
    setError(null);
    try {
      const res = await fetch("/api/updater/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stack: stack.name }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        jobId?: string;
        stack?: string;
        mode?: "git" | "image";
        error?: string;
      };
      if (!res.ok || !body.jobId) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setJob({
        jobId: body.jobId,
        stack: stack.name,
        mode: stack.mode,
        status: "running",
        startedAt: new Date().toISOString(),
        finishedAt: null,
        exitCode: null,
        output: `Queued ${stack.mode} update for '${stack.name}'...\n`,
      });
      setPhase("running");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start update");
      setPhase("failed");
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Update ${stack.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== "starting") onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="app-badge infra">
              {stack.mode === "git" ? (
                <GitBranch size={16} />
              ) : (
                <DownloadCloud size={16} />
              )}
            </div>
            <div>
              <h2 className="modal-title">
                {stack.mode === "git" ? "Pull & Rebuild" : "Pull New Image"}:{" "}
                <span className="mono">{stack.name}</span>
              </h2>
              <div className="field-hint mono">
                {stack.mode === "git" && stack.branch
                  ? `${stack.branch}${stack.commit ? ` @ ${stack.commit}` : ""}`
                  : "Docker Compose stack"}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {phase === "confirm" ? (
            <>
              <p className="modal-desc">
                This will run the following commands on VM 102 as <code>ops</code> inside{" "}
                <code>~/homelab/apps/{stack.name}</code>:
              </p>
              <pre className="cmd-preview mono">
                {commands.map((c) => `$ ${c}`).join("\n")}
              </pre>
              {stack.name === "dash" && (
                <div className="test-result ok" style={{ borderColor: "var(--status-warn-border)", background: "var(--status-warn-bg)", color: "var(--status-warn)" }}>
                  Updating <strong>dash</strong> itself will briefly restart this page once the new build is ready and automatically reload when it comes back online.
                </div>
              )}
            </>
          ) : (
            <>
              <div className="modal-status-row">
                {phase === "starting" || phase === "running" ? (
                  <span className="pill pill-info">
                    <Loader2 size={12} className="spin" />
                    {phase === "starting" ? "Starting…" : "Building & deploying…"}
                  </span>
                ) : phase === "reconnecting" ? (
                  <span className="pill pill-warn">
                    <Loader2 size={12} className="spin" />
                    Dash restarting — waiting to reconnect…
                  </span>
                ) : phase === "succeeded" ? (
                  <span className="pill pill-ok">
                    <CheckCircle2 size={12} />
                    Completed (exit 0)
                  </span>
                ) : (
                  <span className="pill pill-danger">
                    <XCircle size={12} />
                    Failed{job?.exitCode !== null && job?.exitCode !== undefined ? ` (exit ${job.exitCode})` : ""}
                  </span>
                )}
                <span className="mono field-hint">
                  <Terminal size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                  Live build log
                </span>
              </div>

              {error && <div className="test-result fail">{error}</div>}

              <pre ref={logRef} className="build-log mono">
                {job?.output || "Waiting for output…"}
              </pre>
            </>
          )}
        </div>

        <div className="modal-foot">
          {phase === "confirm" ? (
            <>
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                id="confirm-rebuild-btn"
                className="btn btn-primary"
                onClick={() => void handleStart()}
              >
                <DownloadCloud size={14} />
                {stack.mode === "git" ? "Pull & Rebuild" : "Pull & Recreate"}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={phase === "starting"}
              onClick={onClose}
            >
              {phase === "running" ? "Close (continues in background)" : "Done"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
