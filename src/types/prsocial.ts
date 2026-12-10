export type NavTabId =
  | "worker"
  | "services"
  | "accounts"
  | "single"
  | "docs";

export interface SessionInfo {
  connected: boolean;
  maskedToken: string | null;
  source: "session" | "env" | "none";
}

export interface PrService {
  id: number;
  service_id?: number;
  name?: string;
  title?: string;
  platform?: string;
  type?: string;
  action?: string;
  price?: number;
  rate?: number;
  delay?: number;
  pending?: number;
  orders_count?: number;
  [key: string]: unknown;
}

export interface PrAccount {
  id?: number | string;
  username?: string;
  account?: string;
  platform?: string;
  status?: string;
  verified?: boolean;
  completed?: number;
  orders_done?: number;
  created_at?: string;
  [key: string]: unknown;
}

export interface QueuedOrder {
  order_id: number | string;
  url: string;
  account: string;
  service_id: number;
  fetchedAt: number;
  expiresAt: number;
  status: "pending" | "settled" | "ignored" | "cancelled" | "expired";
}

export interface WorkerLogEntry {
  id: string;
  timestamp: number;
  level: "info" | "success" | "warn" | "error";
  event: string;
  detail: string;
}

export interface WorkerState {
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
