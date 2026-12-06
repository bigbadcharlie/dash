"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Loader2,
  Play,
  Square,
  Terminal,
  X,
  XCircle,
} from "lucide-react";
import type { SemaphoreTaskRun, SemaphoreTemplate } from "@/lib/types";

export type SemaphoreModalTarget =
  | { mode: "launch"; projectId: number; template: SemaphoreTemplate }
  | { mode: "inspect"; projectId: number; run: SemaphoreTaskRun };

interface SemaphoreTaskModalProps {
  target: SemaphoreModalTarget | null;
  semaphorePublicUrl: string;
  onClose: () => void;
  onFinished: () => Promise<void>;
}

interface TaskStatusResponse {
  taskId: number;
  projectId: number;
  templateId: number;
  status: string;
  created: string | null;
  start: string | null;
  end: string | null;
  output: string;
  error?: string;
}

type ModalPhase =
  | "confirm"
  | "starting"
  | "running"
  | "success"
  | "error"
  | "stopped";

function statusToPhase(status: string): ModalPhase {
  const s = (status || "").toLowerCase();
  if (s === "success") return "success";
  if (s === "error") return "error";
  if (s === "stopped") return "stopped";
  return "running";
}

function isTerminal(status: string): boolean {
  const s = (status || "").toLowerCase();
  return s === "success" || s === "error" || s === "stopped";
}

export function SemaphoreTaskModal({
  target,
  semaphorePublicUrl,
  onClose,
  onFinished,
}: SemaphoreTaskModalProps) {
  const initialIsInspect = target?.mode === "inspect";
  const initialStatus = initialIsInspect ? target.run.status : "waiting";

  const [phase, setPhase] = useState<ModalPhase>(() =>
    initialIsInspect ? statusToPhase(initialStatus) : "confirm"
  );
  const [taskId, setTaskId] = useState<number | null>(() =>
    initialIsInspect ? target.run.id : null
  );
  const [rawStatus, setRawStatus] = useState<string>(initialStatus);
  const [output, setOutput] = useState<string>("");
  const [loadingInitial, setLoadingInitial] = useState<boolean>(initialIsInspect);
  const [error, setError] = useState<string | null>(null);

  const logRef = useRef<HTMLPreElement>(null);
  const notifiedFinishedRef = useRef<boolean>(
    initialIsInspect && isTerminal(initialStatus)
  );

  // Auto-scroll log to bottom so live output and Ansible PLAY RECAP / CVE summaries are visible
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [output, phase]);

  // Escape key closes modal when not actively starting
  useEffect(() => {
    if (!target) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && phase !== "starting") {
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [target, phase, onClose]);

  // Fetch & poll Semaphore task output whenever we have a taskId
  useEffect(() => {
    if (!target || !taskId) return;
    const projectId = target.projectId;
    let cancelled = false;
    let timerId: number | null = null;

    async function pollOnce() {
      try {
        const res = await fetch(
          `/api/semaphore/tasks/${taskId}?projectId=${projectId}`,
          { cache: "no-store" }
        );
        const body = (await res.json().catch(() => ({}))) as TaskStatusResponse;
        if (cancelled) return;

        if (!res.ok) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }

        const nextStatus = (body.status || "running").toLowerCase();
        setRawStatus(nextStatus);
        setOutput(body.output || "");
        setError(null);
        setLoadingInitial(false);

        const nextPhase = statusToPhase(nextStatus);
        setPhase(nextPhase);

        if (isTerminal(nextStatus)) {
          if (!notifiedFinishedRef.current) {
            notifiedFinishedRef.current = true;
            void onFinished();
          }
          return;
        }

        timerId = window.setTimeout(() => {
          void pollOnce();
        }, 1400);
      } catch (err) {
        if (cancelled) return;
        setLoadingInitial(false);
        setError(
          err instanceof Error ? err.message : "Failed to fetch task log"
        );
      }
    }

    void pollOnce();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [target, taskId, onFinished]);

  if (!target) return null;

  const title =
    target.mode === "launch" ? target.template.name : target.run.templateName;
  const subtitle =
    target.mode === "launch"
      ? target.template.playbook
      : `Task #${target.run.id}${target.run.userName ? ` · ${target.run.userName}` : ""}`;

  const cleanBaseUrl = semaphorePublicUrl.replace(/\/+$/, "");
  const semaphoreHistoryUrl = cleanBaseUrl
    ? `${cleanBaseUrl}/project/${target.projectId}/history`
    : "https://ops.home.arpa";

  async function handleStart() {
    if (!target || target.mode !== "launch") return;
    setPhase("starting");
    setError(null);
    notifiedFinishedRef.current = false;

    try {
      const res = await fetch("/api/semaphore/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: target.projectId,
          templateId: target.template.id,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        taskId?: number;
        status?: string;
        error?: string;
      };
      if (!res.ok || !body.taskId) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setRawStatus(body.status || "waiting");
      setOutput("Task queued in Semaphore UI…\n");
      setTaskId(body.taskId);
      setPhase("running");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start Semaphore task"
      );
      setPhase("error");
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Semaphore task: ${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== "starting") onClose();
      }}
    >
      <div className="modal-card modal-card-wide">
        <div className="modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div className="app-badge infra">
              {target.mode === "launch" ? (
                <Play size={15} />
              ) : (
                <FileText size={15} />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 className="modal-title" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {title}
              </h2>
              <div className="field-hint mono">{subtitle}</div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <a
              href={semaphoreHistoryUrl}
              target="_blank"
              rel="noreferrer"
              className="card-open-link"
            >
              Semaphore <ArrowUpRight size={13} />
            </a>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              onClick={onClose}
              aria-label="Close modal"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {phase === "confirm" && target.mode === "launch" ? (
            <>
              <p className="modal-desc">
                Run Ansible template <strong>{target.template.name}</strong> in
                Semaphore UI?
              </p>
              <pre className="cmd-preview mono">
                {`Playbook: ${target.template.playbook || "(configured in Semaphore)"}\nProject ID: ${target.projectId} · Template ID: ${target.template.id}`}
              </pre>
              {target.template.description && (
                <p className="modal-desc">{target.template.description}</p>
              )}
            </>
          ) : (
            <>
              <div className="modal-status-row">
                {phase === "starting" || phase === "running" ? (
                  <span className="pill pill-info">
                    <Loader2 size={12} className="spin" />
                    {phase === "starting"
                      ? "Queuing task…"
                      : rawStatus === "waiting"
                        ? "Waiting in queue…"
                        : "Running playbook…"}
                  </span>
                ) : phase === "success" ? (
                  <span className="pill pill-ok">
                    <CheckCircle2 size={12} />
                    Succeeded
                  </span>
                ) : phase === "stopped" ? (
                  <span className="pill pill-warn">
                    <Square size={11} />
                    Stopped
                  </span>
                ) : (
                  <span className="pill pill-danger">
                    <XCircle size={12} />
                    Failed
                  </span>
                )}

                <span className="mono field-hint">
                  <Terminal
                    size={12}
                    style={{ verticalAlign: "-2px", marginRight: 4 }}
                  />
                  {taskId ? `Task #${taskId}` : "Semaphore output"}
                </span>
              </div>

              {error && <div className="test-result fail">{error}</div>}

              <pre ref={logRef} className="build-log mono">
                {loadingInitial
                  ? "Loading task output…"
                  : output || "Waiting for output…"}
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
                id="confirm-semaphore-run-btn"
                className="btn btn-primary"
                onClick={() => void handleStart()}
              >
                <Play size={13} />
                Run Task
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={phase === "starting"}
              onClick={onClose}
            >
              {phase === "running"
                ? "Close (continues in Semaphore)"
                : "Done"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
