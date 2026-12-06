import http from "node:http";
import https from "node:https";

export interface HttpResponseData {
  status: number;
  body: string;
  latencyMs: number;
}

export function requestText(
  urlStr: string,
  options: {
    method?: "GET" | "HEAD";
    headers?: Record<string, string>;
    timeoutMs?: number;
    allowInsecureTls?: boolean;
  } = {}
): Promise<HttpResponseData> {
  const {
    method = "GET",
    headers = {},
    timeoutMs = 4500,
    allowInsecureTls = false,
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

    const req = mod.request(
      parsed,
      {
        method,
        headers: {
          Accept: "application/json, text/plain, */*",
          "User-Agent": "HomelabDash/1.0",
          ...headers,
        },
        timeout: timeoutMs,
        ...(isHttps ? { rejectUnauthorized: !allowInsecureTls } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
            latencyMs: Date.now() - started,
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

    req.end();
  });
}

export async function requestJson<T>(
  urlStr: string,
  options: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    allowInsecureTls?: boolean;
  } = {}
): Promise<{ data: T; status: number; latencyMs: number }> {
  const res = await requestText(urlStr, { ...options, method: "GET" });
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
