import http from "node:http";
import https from "node:https";

export interface HttpResponseData {
  status: number;
  body: string;
  latencyMs: number;
  headers: Record<string, string | string[] | undefined>;
}

export function requestText(
  urlStr: string,
  options: {
    method?: "GET" | "HEAD" | "POST";
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    allowInsecureTls?: boolean;
    maxRedirects?: number;
  } = {}
): Promise<HttpResponseData> {
  const {
    method = "GET",
    headers = {},
    body,
    timeoutMs = 4500,
    allowInsecureTls = false,
    maxRedirects = 4,
  } = options;

  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch {
      reject(new Error(`Invalid URL: ${urlStr}`));
      return;
    }

    const isHttps = parsed.protocol === "https:";
    const mod = isHttps ? https : http;
    const started = Date.now();
    const payloadBuf = body !== undefined ? Buffer.from(body, "utf8") : null;

    const req = mod.request(
      parsed,
      {
        method,
        headers: {
          Accept: "application/json, text/plain, */*",
          "User-Agent": "HomelabDash/1.0",
          ...(payloadBuf !== null
            ? { "Content-Length": String(payloadBuf.byteLength) }
            : method === "POST"
              ? { "Content-Length": "0" }
              : {}),
          ...headers,
        },
        timeout: timeoutMs,
        ...(isHttps ? { rejectUnauthorized: !allowInsecureTls } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (
          (method === "GET" || method === "HEAD") &&
          location &&
          maxRedirects > 0 &&
          (status === 301 || status === 302 || status === 303 || status === 307 || status === 308)
        ) {
          res.resume();
          let nextUrl: string;
          try {
            nextUrl = new URL(location, parsed).toString();
          } catch {
            reject(new Error(`Invalid redirect location: ${location}`));
            return;
          }
          const elapsed = Date.now() - started;
          const remaining = Math.max(1000, timeoutMs - elapsed);
          requestText(nextUrl, {
            method,
            headers,
            timeoutMs: remaining,
            allowInsecureTls,
            maxRedirects: maxRedirects - 1,
          }).then(
            (r) => resolve({ ...r, latencyMs: Date.now() - started }),
            reject
          );
          return;
        }

        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            status,
            body: Buffer.concat(chunks).toString("utf8"),
            latencyMs: Date.now() - started,
            headers: res.headers,
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });

    req.on("error", (err) => {
      reject(err);
    });

    if (payloadBuf !== null) {
      req.write(payloadBuf);
    }
    req.end();
  });
}

export async function requestJson<T>(
  urlStr: string,
  options: {
    method?: "GET" | "POST";
    headers?: Record<string, string>;
    body?: unknown;
    timeoutMs?: number;
    allowInsecureTls?: boolean;
  } = {}
): Promise<{ data: T; status: number; latencyMs: number }> {
  const hasBody = options.body !== undefined;
  const serialized = hasBody ? JSON.stringify(options.body) : undefined;
  const res = await requestText(urlStr, {
    ...options,
    method: options.method || "GET",
    body: serialized,
    headers: {
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  if (res.status < 200 || res.status >= 300) {
    let detail = "";
    try {
      const parsed = JSON.parse(res.body) as { error?: string; message?: string };
      detail = parsed.error || parsed.message || "";
    } catch {
      detail = res.body.trim().slice(0, 140);
    }
    throw new Error(
      detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status}`
    );
  }
  try {
    const data = JSON.parse(res.body) as T;
    return { data, status: res.status, latencyMs: res.latencyMs };
  } catch {
    throw new Error("Received non-JSON response");
  }
}

export function trimTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/**
 * Lightweight HTTP/HTTPS reachability probe: issues a GET and resolves as soon
 * as response headers arrive (avoiding HEAD 501 rejections on Proxmox pveproxy
 * and avoiding body-download timeouts on large or streaming pages).
 */
export function probeHttpUrl(
  urlStr: string,
  options: { timeoutMs?: number; allowInsecureTls?: boolean } = {}
): Promise<{
  ok: boolean;
  status: number | null;
  latencyMs: number | null;
  error: string | null;
}> {
  const { timeoutMs = 3500, allowInsecureTls = true } = options;

  return new Promise((resolve) => {
    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch {
      resolve({ ok: false, status: null, latencyMs: null, error: "Invalid URL" });
      return;
    }

    let settled = false;
    const finish = (result: {
      ok: boolean;
      status: number | null;
      latencyMs: number | null;
      error: string | null;
    }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const isHttps = parsed.protocol === "https:";
    const mod = isHttps ? https : http;
    const started = Date.now();

    const req = mod.request(
      parsed,
      {
        method: "GET",
        headers: {
          Accept: "*/*",
          Connection: "close",
          "User-Agent": "HomelabDash/1.0",
        },
        timeout: timeoutMs,
        ...(isHttps ? { rejectUnauthorized: !allowInsecureTls } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const latencyMs = Date.now() - started;
        const ok = status > 0 && status < 500;
        res.resume();
        req.destroy();
        finish({
          ok,
          status,
          latencyMs,
          error: ok ? null : `HTTP ${status}`,
        });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      finish({
        ok: false,
        status: null,
        latencyMs: null,
        error: `Timed out (${timeoutMs}ms)`,
      });
    });

    req.on("error", (err) => {
      finish({
        ok: false,
        status: null,
        latencyMs: null,
        error: err.message || "Connection failed",
      });
    });

    req.end();
  });
}
