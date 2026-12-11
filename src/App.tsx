import { useState, useEffect, useCallback } from "react";
import { X, KeyRound } from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { OverviewWorkerView } from "./components/OverviewWorkerView";
import { ServicesView } from "./components/ServicesView";
import { AccountsView } from "./components/AccountsView";
import { SingleModeView } from "./components/SingleModeView";
import { BotCodeAndDocsView } from "./components/BotCodeAndDocsView";
import type { NavTabId, PrService, SessionInfo, WorkerState } from "./types/prsocial";

const INITIAL_WORKER: WorkerState = {
  status: "idle",
  serviceId: 1,
  count: 200,
  pollIntervalSeconds: 15,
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

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>("worker");
  const [session, setSession] = useState<SessionInfo>({
    connected: false,
    maskedToken: null,
    source: "none",
  });
  const [worker, setWorker] = useState<WorkerState>(INITIAL_WORKER);
  const [services, setServices] = useState<PrService[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesError, setServicesError] = useState<string | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<number>(1);

  const [healthStatus, setHealthStatus] = useState<"unknown" | "healthy" | "error">("unknown");
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [tokenModalOpen, setTokenModalOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [savingToken, setSavingToken] = useState(false);

  const fetchSession = useCallback(async () => {
    const res = await fetch("/api/pr/session");
    if (res.ok) {
      const data = (await res.json()) as SessionInfo;
      setSession(data);
    }
  }, []);

  const fetchWorkerState = useCallback(async () => {
    const res = await fetch("/api/worker/state");
    if (res.ok) {
      const data = (await res.json()) as WorkerState;
      setWorker(data);
      if (data.serviceId) setSelectedServiceId(data.serviceId);
    }
  }, []);

  const fetchServices = useCallback(async () => {
    setServicesLoading(true);
    setServicesError(null);
    try {
      const res = await fetch("/api/pr/services");
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok || typeof json.error === "string") {
        setServicesError(String(json.message ?? json.error ?? "تعذر جلب الخدمات"));
      } else {
        const list = Array.isArray(json.services)
          ? (json.services as PrService[])
          : Array.isArray(json.data)
          ? (json.data as PrService[])
          : Array.isArray(json)
          ? (json as PrService[])
          : [];
        setServices(list);
      }
    } catch (err) {
      setServicesError(err instanceof Error ? err.message : "تعذر الاتصال بالخادم");
    } finally {
      setServicesLoading(false);
    }
  }, []);

  const checkHealth = useCallback(async () => {
    setCheckingHealth(true);
    const start = performance.now();
    try {
      const res = await fetch("/api/pr/health");
      const elapsed = Math.round(performance.now() - start);
      setHealthLatencyMs(elapsed);
      setHealthStatus(res.ok ? "healthy" : "error");
    } catch {
      setHealthStatus("error");
      setHealthLatencyMs(null);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void fetchSession();
    void fetchWorkerState();
    void checkHealth();
  }, [fetchSession, fetchWorkerState, checkHealth]);

  useEffect(() => {
    if (session.connected) {
      void fetchServices();
    }
  }, [session.connected, session.maskedToken, fetchServices]);

  useEffect(() => {
    const pollMs =
      worker.status === "running" || worker.status === "waiting_retry" ? 2500 : 8000;
    const timer = setInterval(() => {
      void fetchWorkerState();
      void fetchSession();
    }, pollMs);
    return () => clearInterval(timer);
  }, [worker.status, fetchWorkerState, fetchSession]);

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokenError(null);
    setSavingToken(true);
    try {
      const res = await fetch("/api/pr/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenInput.trim() }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        setTokenError(String(json.message ?? json.error ?? "مفتاح غير صالح"));
      } else {
        setSession(json as unknown as SessionInfo);
        setTokenInput("");
        setTokenModalOpen(false);
      }
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : "تعذر حفظ المفتاح");
    } finally {
      setSavingToken(false);
    }
  };

  const handleDisconnectToken = async () => {
    const res = await fetch("/api/pr/session", { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as SessionInfo;
      setSession(data);
      setServices([]);
      await fetchWorkerState();
    }
  };

  const handleStartWorker = async (config: {
    serviceId: number;
    count: number;
    pollIntervalSeconds: number;
    executorWebhookUrl: string;
  }) => {
    const res = await fetch("/api/worker/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(String(json.message ?? json.error ?? "تعذر تشغيل البوت"));
    }
    setWorker(json as unknown as WorkerState);
  };

  const handleStopWorker = async () => {
    const res = await fetch("/api/worker/stop", { method: "POST" });
    if (res.ok) {
      setWorker((await res.json()) as WorkerState);
    }
  };

  const handleManualBatchFetch = async (serviceId: number, count: number) => {
    const res = await fetch("/api/pr/orders/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service_id: serviceId, count }),
    });
    const json = (await res.json()) as Record<string, unknown>;
    await fetchWorkerState();
    if (!res.ok || typeof json.error === "string") {
      throw new Error(String(json.message ?? json.error ?? "تعذر جلب الطلبات"));
    }
  };

  const handleReportSelected = async (
    items: Array<{ order_id: number | string; account: string }>
  ) => {
    const res = await fetch("/api/pr/orders/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reports: items }),
    });
    const json = (await res.json()) as Record<string, unknown>;
    await fetchWorkerState();
    if (!res.ok || typeof json.error === "string") {
      throw new Error(String(json.message ?? json.error ?? "فشل إرسال التقرير"));
    }
  };

  const handleSingleAction = async (
    action: "ignore" | "cancel",
    orderId: number | string,
    account: string
  ) => {
    const qs = new URLSearchParams({
      order_id: String(orderId),
      account_identity: account,
    });
    await fetch(`/api/pr/order/${action}?${qs.toString()}`);
    await fetchWorkerState();
  };

  const handleClearLogs = async () => {
    const res = await fetch("/api/worker/clear-logs", { method: "POST" });
    if (res.ok) setWorker((await res.json()) as WorkerState);
  };

  const handleClearCompleted = async () => {
    const res = await fetch("/api/worker/clear-completed", { method: "POST" });
    if (res.ok) setWorker((await res.json()) as WorkerState);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F7F8FA] text-[#141414]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        healthStatus={healthStatus}
        healthLatencyMs={healthLatencyMs}
        onCheckHealth={checkHealth}
        checkingHealth={checkingHealth}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeTab={activeTab}
          session={session}
          worker={worker}
          onOpenTokenModal={() => setTokenModalOpen(true)}
          onDisconnectToken={handleDisconnectToken}
          onQuickStartWorker={() =>
            void handleStartWorker({
              serviceId: selectedServiceId,
              count: worker.count || 200,
              pollIntervalSeconds: worker.pollIntervalSeconds || 15,
              executorWebhookUrl: worker.executorWebhookUrl ?? "",
            })
          }
          onStopWorker={() => void handleStopWorker()}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1280px] w-full mx-auto">
          {activeTab === "worker" && (
            <OverviewWorkerView
              session={session}
              worker={worker}
              services={services}
              selectedServiceId={selectedServiceId}
              onChangeServiceId={setSelectedServiceId}
              onOpenTokenModal={() => setTokenModalOpen(true)}
              onStartWorker={handleStartWorker}
              onStopWorker={handleStopWorker}
              onManualBatchFetch={handleManualBatchFetch}
              onReportSelected={handleReportSelected}
              onSingleAction={handleSingleAction}
              onClearLogs={handleClearLogs}
              onClearCompleted={handleClearCompleted}
            />
          )}

          {activeTab === "services" && (
            <ServicesView
              session={session}
              services={services}
              loading={servicesLoading}
              error={servicesError}
              selectedServiceId={selectedServiceId}
              onRefresh={fetchServices}
              onSelectService={(id) => {
                setSelectedServiceId(id);
                setActiveTab("worker");
              }}
            />
          )}

          {activeTab === "accounts" && <AccountsView session={session} />}

          {activeTab === "single" && (
            <SingleModeView session={session} defaultServiceId={selectedServiceId} />
          )}

          {activeTab === "docs" && <BotCodeAndDocsView defaultServiceId={selectedServiceId} />}
        </main>
      </div>

      {/* API Token Modal */}
      {tokenModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="token-modal-title"
        >
          <div className="bg-white border border-[#E5E7EB] rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#F95721]" />
                <h2 id="token-modal-title" className="text-base font-bold text-[#141414]">
                  ربط مفتاح PR.social API
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTokenModalOpen(false)}
                className="text-[#6B7280] hover:text-[#141414]"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveToken} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
                  مفتاح المطور (يبدأ بـ prsa_)
                </label>
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="prsa_xxxxxxxxxxxxxxxxxxxxxxxx"
                  autoFocus
                  className="w-full px-3 py-2.5 text-sm font-mono bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
                  dir="ltr"
                />
                <p className="text-xs text-[#6B7280] mt-2 leading-relaxed">
                  يُحفظ المفتاح في ذاكرة الخادم النشطة فقط لإجراء طلبات PR.social بأمان دون كشفه في المتصفح.
                </p>
              </div>

              {tokenError && (
                <div className="px-3 py-2 rounded-lg bg-[#DC2626]/5 border border-[#DC2626]/20 text-xs text-[#DC2626]">
                  {tokenError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTokenModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#4B5563] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF]"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={savingToken || !tokenInput.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] disabled:opacity-45"
                >
                  {savingToken ? "جارٍ الحفظ..." : "حفظ وربط"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
