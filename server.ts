import express from "express";
import type { Request, Response } from "express";
import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import net from "node:net";
import { fileURLToPath } from "node:url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PR_API_BASE = "https://api.pr.social/api/v1";
const PORT = Number(process.env.PORT) || 3000;

interface QueuedOrder {
  order_id: number | string;
  url: string;
  account: string;
  service_id: number;
  fetchedAt: number;
  expiresAt: number;
  status: "pending" | "settled" | "ignored" | "cancelled" | "expired";
}

interface WorkerLogEntry {
  id: string;
  timestamp: number;
  level: "info" | "success" | "warn" | "error";
  event: string;
  detail: string;
}

interface WorkerState {
  status: "idle" | "running" | "waiting_retry" | "error";
  serviceId: number | null;
  count: number;
  pollIntervalSeconds: number;
  executorWebhookUrl: string | null;
  nextPollAt: number | null;
  lastError: string | null;
  stats: {
    polls: number;
    fetchedOrders: number;
    settledOrders: number;
    ignoredOrders: number;
    cancelledOrders: number;
    errorsCount: number;
  };
  queue: QueuedOrder[];
  logs: WorkerLogEntry[];
}

let sessionApiToken: string | null = null;
let workerTimer: ReturnType<typeof setTimeout> | null = null;
let isPollingNow = false;

const workerState: WorkerState = {
  status: "idle",
  serviceId: 1,
  count: 200,
  pollIntervalSeconds: 5,
  executorWebhookUrl: null,
  nextPollAt: null,
  lastError: null,
  stats: {
    polls: 0,
    fetchedOrders: 0,
    settledOrders: 0,
    ignoredOrders: 0,
    cancelledOrders: 0,
    errorsCount: 0,
  },
  queue: [],
  logs: [],
};

function getActiveToken(req?: Request): string | null {
  const headerToken = req?.header("x-pr-token")?.trim();
  if (headerToken) return headerToken;
  if (sessionApiToken) return sessionApiToken;
  const envToken = process.env.PR_SOCIAL_API_TOKEN?.trim();
  if (envToken) return envToken;
  return null;
}

function maskToken(token: string | null): string | null {
  if (!token) return null;
  if (token.length <= 10) return "prsa_••••";
  return `${token.slice(0, 7)}••••${token.slice(-4)}`;
}

function addLog(
  level: WorkerLogEntry["level"],
  event: string,
  detail: string
): void {
  workerState.logs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    level,
    event,
    detail,
  });
  if (workerState.logs.length > 120) {
    workerState.logs.length = 120;
  }
}

function pruneExpiredQueue(): void {
  const now = Date.now();
  for (const item of workerState.queue) {
    if (item.status === "pending" && item.expiresAt <= now) {
      item.status = "expired";
    }
  }
  if (workerState.queue.length > 500) {
    workerState.queue = workerState.queue.slice(0, 500);
  }
}

function mergeQueuedOrders(incoming: QueuedOrder[]): number {
  const existingKeys = new Set(
    workerState.queue.map((q) => `${q.order_id}:${q.account}`)
  );
  const map = new Map<string, QueuedOrder>();
  for (const item of incoming) {
    map.set(`${item.order_id}:${item.account}`, item);
  }
  const incomingKeys = new Set(map.keys());
  const remaining = workerState.queue.filter(
    (q) => !incomingKeys.has(`${q.order_id}:${q.account}`)
  );
  workerState.queue = [...Array.from(map.values()), ...remaining].slice(0, 500);

  let addedNew = 0;
  for (const key of incomingKeys) {
    if (!existingKeys.has(key)) addedNew += 1;
  }
  return addedNew;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split(".").map((n) => Number(n));
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
  }
  if (ipVersion === 6) {
    if (
      lower === "::1" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80")
    ) {
      return true;
    }
  }
  return false;
}

function validateExecutorWebhookUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("رابط Webhook غير صالح.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("يجب أن يستخدم رابط Webhook بروتوكول HTTPS الآمن.");
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw new Error("غير مسموح بعناوين الشبكة الداخلية أو المحلية في Webhook.");
  }
  return parsed.toString();
}

async function callPrSocial(
  endpointPath: string,
  options: {
    method: "GET" | "POST";
    token?: string | null;
    query?: Record<string, string | number | undefined>;
    body?: Record<string, unknown>;
  }
): Promise<{ httpStatus: number; retryAfterHeader: string | null; data: Record<string, unknown> }> {
  const url = new URL(`${PR_API_BASE}${endpointPath}`);
  if (options.token) {
    url.searchParams.set("api_token", options.token);
  }
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const fetchInit: RequestInit = {
    method: options.method,
    headers: {
      Accept: "application/json",
      ...(options.method === "POST" ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(20000),
  };

  if (options.method === "POST" && options.body) {
    fetchInit.body = JSON.stringify(options.body);
  }

  const upstream = await fetch(url.toString(), fetchInit);
  const retryAfterHeader = upstream.headers.get("retry-after");
  const text = await upstream.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {
      error: "invalid_upstream_response",
      raw: text.slice(0, 400),
    };
  }
  return {
    httpStatus: upstream.status,
    retryAfterHeader,
    data: parsed,
  };
}

function scheduleNextPoll(delaySeconds: number): void {
  if (workerTimer) {
    clearTimeout(workerTimer);
    workerTimer = null;
  }
  if (workerState.status === "idle") {
    workerState.nextPollAt = null;
    return;
  }
  const safeDelayMs = Math.max(2, delaySeconds) * 1000;
  workerState.nextPollAt = Date.now() + safeDelayMs;
  workerTimer = setTimeout(() => {
    void runWorkerIteration();
  }, safeDelayMs);
}

async function runWorkerIteration(): Promise<void> {
  if (workerState.status === "idle" || isPollingNow) return;
  const token = getActiveToken();
  if (!token) {
    workerState.status = "error";
    workerState.lastError = "مفتاح API غير مضبوط.";
    addLog("error", "worker_stopped", "تم إيقاف البوت لعدم وجود مفتاح API نشط.");
    return;
  }

  if (!workerState.serviceId) {
    workerState.status = "error";
    workerState.lastError = "يرجى تحديد service_id صالح.";
    return;
  }

  isPollingNow = true;
  pruneExpiredQueue();

  try {
    workerState.stats.polls += 1;
    const { httpStatus, retryAfterHeader, data } = await callPrSocial("/getOrders", {
      method: "POST",
      token,
      body: {
        service_id: workerState.serviceId,
        count: workerState.count,
      },
    });

    if (httpStatus === 429) {
      const waitSec = Number(retryAfterHeader ?? data.retry_after ?? 60) || 60;
      workerState.status = "waiting_retry";
      workerState.lastError = `تجاوز حد الطلبات (429) — انتظار ${waitSec} ثانية`;
      addLog("warn", "http_429", `انتظار ${waitSec} ثانية بسبب ضغط الطلبات.`);
      scheduleNextPoll(waitSec);
      return;
    }

    if (typeof data.error === "string") {
      const errCode = data.error;
      const retrySec = Number(data.retry_after ?? 60) || 60;

      if (errCode === "empty" || errCode === "flood") {
        workerState.status = "waiting_retry";
        workerState.lastError =
          errCode === "empty"
            ? `لا توجد طلبات متاحة حاليًا — إعادة المحاولة بعد ${retrySec} ث`
            : `تهدئة الطلبات (flood) — انتظار ${retrySec} ث`;
        addLog("info", errCode, `الرد ${errCode} — الانتظار ${retrySec} ثانية.`);
        scheduleNextPoll(retrySec);
        return;
      }

      workerState.stats.errorsCount += 1;
      const upstreamMsg =
        typeof data.message === "string" && data.message.trim() ? ` (${data.message.trim()})` : "";
      const friendlyHint =
        errCode === "account_not_confirmed"
          ? "account_not_confirmed: لا يوجد حساب مؤكد لهذه الخدمة حاليًا — تأكد من إضافة الحساب في «أسطول الحسابات» واجتيازه الفحص، أو تأكيد حسابك على PR.social."
          : errCode === "account_not_linked"
          ? "account_not_linked: الحساب غير مرتبط بهذا المفتاح — أضفه أولاً من «أسطول الحسابات»."
          : `${errCode}${upstreamMsg}`;

      workerState.lastError = friendlyHint;
      addLog("error", errCode, `فشل جلب الطلبات: ${friendlyHint}`);

      if (
        errCode === "api_token_invalid" ||
        errCode === "api_key_not_active" ||
        errCode === "service_id_invalid" ||
        errCode === "account_not_confirmed" ||
        errCode === "account_not_linked" ||
        errCode === "account_check_failed"
      ) {
        workerState.status = "error";
        workerState.nextPollAt = null;
        return;
      }

      workerState.status = "waiting_retry";
      scheduleNextPoll(retrySec);
      return;
    }

    const orders = Array.isArray(data.orders)
      ? (data.orders as Array<{ order_id: number | string; url: string; account: string }>)
      : [];

    workerState.status = "running";
    workerState.lastError = null;

    if (orders.length > 0) {
      const now = Date.now();
      const expiresAt = now + 10 * 60 * 1000;
      workerState.stats.fetchedOrders += orders.length;

      const queuedBatch: QueuedOrder[] = orders.map((o) => ({
        order_id: o.order_id,
        url: o.url,
        account: o.account,
        service_id: workerState.serviceId!,
        fetchedAt: now,
        expiresAt,
        status: "pending",
      }));

      mergeQueuedOrders(queuedBatch);
      addLog(
        "success",
        "orders_fetched",
        `تم جلب ${orders.length} طلب للخدمة #${workerState.serviceId}.`
      );

      if (workerState.executorWebhookUrl) {
        try {
          const execRes = await fetch(workerState.executorWebhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              service_id: workerState.serviceId,
              orders,
            }),
            signal: AbortSignal.timeout(15000),
          });
          if (execRes.ok) {
            const execJson = (await execRes.json()) as {
              completed?: Array<{ order_id: number | string; account: string }>;
            };
            const completed = Array.isArray(execJson.completed)
              ? execJson.completed
              : [];
            if (completed.length > 0) {
              const chunks: Array<Array<{ order_id: number | string; account: string }>> = [];
              for (let i = 0; i < completed.length; i += 500) {
                chunks.push(completed.slice(i, i + 500));
              }
              for (const chunk of chunks) {
                const rep = await callPrSocial("/report", {
                  method: "POST",
                  token,
                  body: { reports: chunk },
                });
                const settled = Number(rep.data.settled ?? 0);
                workerState.stats.settledOrders += settled;
                const doneIds = new Set(chunk.map((c) => `${c.order_id}:${c.account}`));
                for (const q of workerState.queue) {
                  if (doneIds.has(`${q.order_id}:${q.account}`)) {
                    q.status = "settled";
                  }
                }
                addLog(
                  "success",
                  "webhook_settled",
                  `تم تسوية ${settled}/${chunk.length} طلب عبر المنفذ الخارجي.`
                );
              }
            }
          } else {
            addLog(
              "warn",
              "webhook_http_error",
              `استجاب Webhook برمز HTTP ${execRes.status}`
            );
          }
        } catch (hookErr) {
          addLog(
            "warn",
            "webhook_failed",
            hookErr instanceof Error ? hookErr.message : "تعذر الاتصال بالمنفذ الخارجي."
          );
        }
      }
    } else {
      addLog("info", "poll_ok", "استدعاء ناجح بدون طلبات جديدة.");
    }

    scheduleNextPoll(workerState.pollIntervalSeconds);
  } catch (err) {
    workerState.stats.errorsCount += 1;
    const msg = err instanceof Error ? err.message : "خطأ غير متوقع في الاتصال";
    workerState.status = "waiting_retry";
    workerState.lastError = msg;
    addLog("error", "network_error", msg);
    scheduleNextPoll(Math.max(15, workerState.pollIntervalSeconds));
  } finally {
    isPollingNow = false;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // --- Session / Token Management (kept strictly in server memory) ---
  app.get("/api/pr/session", (_req: Request, res: Response) => {
    const envToken = process.env.PR_SOCIAL_API_TOKEN?.trim() || null;
    const active = sessionApiToken || envToken;
    res.json({
      connected: Boolean(active),
      maskedToken: maskToken(active),
      source: sessionApiToken ? "session" : envToken ? "env" : "none",
    });
  });

  app.post("/api/pr/session", (req: Request, res: Response) => {
    const raw = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!raw) {
      res.status(400).json({ error: "token_required", message: "يرجى إدخال مفتاح API." });
      return;
    }
    if (!raw.startsWith("prsa_") || raw.length < 10 || raw.length > 200) {
      res.status(400).json({
        error: "api_token_format_invalid",
        message: "يجب أن يبدأ مفتاح PR.social بـ prsa_.",
      });
      return;
    }
    sessionApiToken = raw;
    if (workerState.status === "error") {
      workerState.status = "idle";
    }
    workerState.lastError = null;
    addLog("info", "token_updated", `تم ربط مفتاح API (${maskToken(raw)}).`);
    res.json({
      connected: true,
      maskedToken: maskToken(raw),
      source: "session",
    });
  });

  app.delete("/api/pr/session", (_req: Request, res: Response) => {
    sessionApiToken = null;
    if (workerTimer) {
      clearTimeout(workerTimer);
      workerTimer = null;
    }
    workerState.status = "idle";
    workerState.nextPollAt = null;
    addLog("info", "token_cleared", "تم فصل مفتاح API من الجلسة.");
    const envToken = process.env.PR_SOCIAL_API_TOKEN?.trim() || null;
    res.json({
      connected: Boolean(envToken),
      maskedToken: maskToken(envToken),
      source: envToken ? "env" : "none",
    });
  });

  // --- PR.social Proxy Endpoints ---
  app.get("/api/pr/health", async (_req: Request, res: Response) => {
    try {
      const result = await callPrSocial("/health", { method: "GET" });
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر الوصول إلى PR.social",
      });
    }
  });

  app.get("/api/pr/services", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    try {
      const result = await callPrSocial("/services", { method: "GET", token });
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر جلب الخدمات.",
      });
    }
  });

  app.get("/api/pr/accounts", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    try {
      const platform = typeof req.query.platform === "string" ? req.query.platform : undefined;
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const page = typeof req.query.page === "string" ? req.query.page : undefined;
      const limit = typeof req.query.limit === "string" ? req.query.limit : undefined;
      const result = await callPrSocial("/accounts", {
        method: "GET",
        token,
        query: { platform, status, page, limit },
      });
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر جلب الحسابات.",
      });
    }
  });

  app.post("/api/pr/accounts/add", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    const platform = typeof req.body?.platform === "string" ? req.body.platform.trim() : "";
    const usernames = Array.isArray(req.body?.usernames)
      ? req.body.usernames
          .filter((u: unknown): u is string => typeof u === "string")
          .map((u: string) => u.trim())
          .filter(Boolean)
      : [];

    if (!platform) {
      res.status(400).json({ error: "platform_invalid", message: "يرجى اختيار المنصة." });
      return;
    }
    if (usernames.length === 0) {
      res.status(400).json({ error: "usernames_required", message: "يرجى إدخال اسم مستخدم واحد على الأقل." });
      return;
    }
    if (usernames.length > 1000) {
      res.status(400).json({ error: "too_many_accounts", message: "الحد الأقصى 1,000 حساب في الاستدعاء الواحد." });
      return;
    }

    try {
      const result = await callPrSocial("/accounts/add", {
        method: "POST",
        token,
        body: { platform, usernames },
      });
      addLog("info", "accounts_add", `تم إرسال ${usernames.length} حساب لمنصة ${platform}.`);
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر ربط الحسابات.",
      });
    }
  });

  app.post("/api/pr/accounts/unlink", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    const platform = typeof req.body?.platform === "string" ? req.body.platform.trim() : "";
    const usernames = Array.isArray(req.body?.usernames)
      ? req.body.usernames
          .filter((u: unknown): u is string => typeof u === "string")
          .map((u: string) => u.trim())
          .filter(Boolean)
      : [];

    if (!platform || usernames.length === 0) {
      res.status(400).json({ error: "invalid_payload", message: "المنصة وأسماء المستخدمين مطلوبة." });
      return;
    }

    try {
      const result = await callPrSocial("/accounts/unlink", {
        method: "POST",
        token,
        body: { platform, usernames },
      });
      addLog("info", "accounts_unlink", `تم فك ربط ${usernames.length} حساب من ${platform}.`);
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر فك ربط الحسابات.",
      });
    }
  });

  app.post("/api/pr/orders/batch", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    const serviceId = Number(req.body?.service_id);
    const count = Math.min(200, Math.max(1, Number(req.body?.count ?? 50)));
    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      res.status(400).json({ error: "service_id_invalid", message: "معرف الخدمة غير صالح." });
      return;
    }

    try {
      const result = await callPrSocial("/getOrders", {
        method: "POST",
        token,
        body: { service_id: serviceId, count },
      });
      if (Array.isArray(result.data.orders)) {
        const now = Date.now();
        const expiresAt = now + 10 * 60 * 1000;
        const orders = result.data.orders as Array<{
          order_id: number | string;
          url: string;
          account: string;
        }>;
        workerState.stats.fetchedOrders += orders.length;
        const queued: QueuedOrder[] = orders.map((o) => ({
          order_id: o.order_id,
          url: o.url,
          account: o.account,
          service_id: serviceId,
          fetchedAt: now,
          expiresAt,
          status: "pending",
        }));
        mergeQueuedOrders(queued);
        addLog("success", "manual_batch_fetch", `تم جلب ${orders.length} طلب يدويًا للخدمة #${serviceId}.`);
      }
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر جلب الدفعة.",
      });
    }
  });

  app.post("/api/pr/orders/report", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    const reports = Array.isArray(req.body?.reports) ? req.body.reports : [];
    if (reports.length === 0) {
      res.status(400).json({ error: "reports_required", message: "قائمة التقارير فارغة." });
      return;
    }
    if (reports.length > 500) {
      res.status(400).json({ error: "too_many_reports", message: "الحد الأقصى 500 تقرير في الاستدعاء الواحد." });
      return;
    }

    try {
      const result = await callPrSocial("/report", {
        method: "POST",
        token,
        body: { reports },
      });
      const settled = Number(result.data.settled ?? 0);
      if (settled > 0) {
        workerState.stats.settledOrders += settled;
        const keys = new Set(
          reports.map(
            (r: { order_id: number | string; account: string }) =>
              `${r.order_id}:${r.account}`
          )
        );
        for (const item of workerState.queue) {
          if (keys.has(`${item.order_id}:${item.account}`)) {
            item.status = "settled";
          }
        }
        addLog("success", "batch_report", `تم تسوية ${settled}/${reports.length} طلب.`);
      }
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر إرسال التقرير.",
      });
    }
  });

  app.get("/api/pr/order/single", async (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
      return;
    }
    const serviceId = typeof req.query.service_id === "string" ? req.query.service_id.trim() : "";
    const accountIdentity =
      typeof req.query.account_identity === "string" ? req.query.account_identity.trim() : "";
    if (!serviceId || !accountIdentity) {
      res.status(400).json({ error: "missing_params", message: "service_id و account_identity مطلوبان." });
      return;
    }
    try {
      const result = await callPrSocial("/getOrder", {
        method: "GET",
        token,
        query: { service_id: serviceId, account_identity: accountIdentity },
      });
      res.status(result.httpStatus).json(result.data);
    } catch (err) {
      res.status(502).json({
        error: "service_unavailable",
        message: err instanceof Error ? err.message : "تعذر جلب الطلب الفردي.",
      });
    }
  });

  for (const action of ["check", "ignore", "cancel"] as const) {
    app.get(`/api/pr/order/${action}`, async (req: Request, res: Response) => {
      const token = getActiveToken(req);
      if (!token) {
        res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API أولاً." });
        return;
      }
      const orderId = typeof req.query.order_id === "string" ? req.query.order_id.trim() : "";
      const accountIdentity =
        typeof req.query.account_identity === "string" ? req.query.account_identity.trim() : "";
      if (!orderId || !accountIdentity) {
        res.status(400).json({ error: "missing_params", message: "order_id و account_identity مطلوبان." });
        return;
      }
      try {
        const result = await callPrSocial(`/${action}`, {
          method: "GET",
          token,
          query: { order_id: orderId, account_identity: accountIdentity },
        });
        if (!result.data.error) {
          if (action === "check") workerState.stats.settledOrders += 1;
          if (action === "ignore") workerState.stats.ignoredOrders += 1;
          if (action === "cancel") workerState.stats.cancelledOrders += 1;
          for (const item of workerState.queue) {
            if (String(item.order_id) === orderId && item.account === accountIdentity) {
              item.status =
                action === "check" ? "settled" : action === "ignore" ? "ignored" : "cancelled";
            }
          }
          addLog("info", `single_${action}`, `تم تنفيذ ${action} على الطلب #${orderId}.`);
        }
        res.status(result.httpStatus).json(result.data);
      } catch (err) {
        res.status(502).json({
          error: "service_unavailable",
          message: err instanceof Error ? err.message : `تعذر تنفيذ ${action}.`,
        });
      }
    });
  }

  // --- Worker Engine Controls ---
  app.get("/api/worker/state", (_req: Request, res: Response) => {
    pruneExpiredQueue();
    res.json(workerState);
  });

  app.post("/api/worker/start", (req: Request, res: Response) => {
    const token = getActiveToken(req);
    if (!token) {
      res.status(401).json({ error: "api_token_missing", message: "يرجى ربط مفتاح API قبل تشغيل البوت." });
      return;
    }
    const serviceId = Number(req.body?.serviceId);
    const count = Math.min(200, Math.max(1, Number(req.body?.count ?? 200)));
    const pollIntervalSeconds = Math.min(3600, Math.max(3, Number(req.body?.pollIntervalSeconds ?? 5)));
    if (!Number.isInteger(serviceId) || serviceId <= 0) {
      res.status(400).json({ error: "service_id_invalid", message: "يرجى إدخال معرف خدمة صحيح." });
      return;
    }

    let webhookUrl: string | null = null;
    try {
      webhookUrl = validateExecutorWebhookUrl(req.body?.executorWebhookUrl);
    } catch (err) {
      res.status(400).json({
        error: "invalid_webhook_url",
        message: err instanceof Error ? err.message : "رابط Webhook غير صالح.",
      });
      return;
    }

    workerState.serviceId = serviceId;
    workerState.count = count;
    workerState.pollIntervalSeconds = pollIntervalSeconds;
    workerState.executorWebhookUrl = webhookUrl;
    workerState.status = "running";
    workerState.lastError = null;
    addLog(
      "info",
      "worker_started",
      `بدأ تشغيل حلقة البوت للخدمة #${serviceId} (دفعة ${count}، كل ${pollIntervalSeconds} ث).`
    );

    void runWorkerIteration();
    res.json(workerState);
  });

  app.post("/api/worker/stop", (_req: Request, res: Response) => {
    if (workerTimer) {
      clearTimeout(workerTimer);
      workerTimer = null;
    }
    workerState.status = "idle";
    workerState.nextPollAt = null;
    addLog("info", "worker_stopped", "تم إيقاف حلقة البوت يدويًا.");
    res.json(workerState);
  });

  app.post("/api/worker/clear-logs", (_req: Request, res: Response) => {
    workerState.logs = [];
    res.json(workerState);
  });

  app.post("/api/worker/clear-completed", (_req: Request, res: Response) => {
    workerState.queue = workerState.queue.filter((q) => q.status === "pending");
    res.json(workerState);
  });

  // --- Vite / Static Frontend Serving ---
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PR.social Worker Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
