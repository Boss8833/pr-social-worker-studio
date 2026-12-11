import { useState, useEffect } from "react";
import {
  Play,
  Square,
  Download,
  CheckCheck,
  EyeOff,
  Ban,
  ExternalLink,
  Trash2,
} from "lucide-react";
import type { PrService, SessionInfo, WorkerState } from "../types/prsocial";

interface OverviewWorkerViewProps {
  session: SessionInfo;
  worker: WorkerState;
  services: PrService[];
  selectedServiceId: number;
  onChangeServiceId: (id: number) => void;
  onOpenTokenModal: () => void;
  onStartWorker: (config: {
    serviceId: number;
    count: number;
    pollIntervalSeconds: number;
    executorWebhookUrl: string;
  }) => Promise<void>;
  onStopWorker: () => Promise<void>;
  onManualBatchFetch: (serviceId: number, count: number) => Promise<void>;
  onReportSelected: (items: Array<{ order_id: number | string; account: string }>) => Promise<void>;
  onSingleAction: (
    action: "ignore" | "cancel",
    orderId: number | string,
    account: string
  ) => Promise<void>;
  onClearLogs: () => Promise<void>;
  onClearCompleted: () => Promise<void>;
}

function safeExternalHref(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function OverviewWorkerView({
  session,
  worker,
  services,
  selectedServiceId,
  onChangeServiceId,
  onOpenTokenModal,
  onStartWorker,
  onStopWorker,
  onManualBatchFetch,
  onReportSelected,
  onSingleAction,
  onClearLogs,
  onClearCompleted,
}: OverviewWorkerViewProps) {
  const [batchCount, setBatchCount] = useState<number>(worker.count || 200);
  const [pollInterval, setPollInterval] = useState<number>(worker.pollIntervalSeconds || 5);
  const [webhookUrl, setWebhookUrl] = useState<string>(worker.executorWebhookUrl ?? "");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [nowMs, setNowMs] = useState<number>(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const isRunning = worker.status === "running" || worker.status === "waiting_retry";
  const pendingOrders = worker.queue.filter((o) => o.status === "pending");
  const activeService = services.find((s) => Number(s.id ?? s.service_id) === selectedServiceId);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllPending = () => {
    if (selectedKeys.size === pendingOrders.length && pendingOrders.length > 0) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(pendingOrders.map((o) => `${o.order_id}:${o.account}`)));
    }
  };

  const handleStart = async () => {
    setActionMessage(null);
    setBusyAction("start");
    try {
      await onStartWorker({
        serviceId: selectedServiceId,
        count: batchCount,
        pollIntervalSeconds: pollInterval,
        executorWebhookUrl: webhookUrl,
      });
    } catch (err) {
      setActionMessage({
        type: "err",
        text: err instanceof Error ? err.message : "تعذر تشغيل البوت",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualFetch = async () => {
    setActionMessage(null);
    setBusyAction("fetch");
    try {
      await onManualBatchFetch(selectedServiceId, batchCount);
      setActionMessage({ type: "ok", text: "تم تنفيذ استدعاء POST /getOrders." });
    } catch (err) {
      setActionMessage({
        type: "err",
        text: err instanceof Error ? err.message : "تعذر جلب الطلبات",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleReportBatch = async () => {
    const chosen = pendingOrders.filter((o) =>
      selectedKeys.has(`${o.order_id}:${o.account}`)
    );
    if (chosen.length === 0) return;
    setActionMessage(null);
    setBusyAction("report");
    try {
      await onReportSelected(
        chosen.map((c) => ({ order_id: c.order_id, account: c.account }))
      );
      setSelectedKeys(new Set());
      setActionMessage({
        type: "ok",
        text: `تم إرسال تقرير لـ ${chosen.length} طلب عبر POST /report.`,
      });
    } catch (err) {
      setActionMessage({
        type: "err",
        text: err instanceof Error ? err.message : "فشل إرسال التقرير",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const nextPollRemaining =
    worker.nextPollAt && worker.nextPollAt > nowMs
      ? Math.ceil((worker.nextPollAt - nowMs) / 1000)
      : null;

  const statusLabel =
    worker.status === "running"
      ? "نشط (جلب مستمر)"
      : worker.status === "waiting_retry"
      ? "في انتظار retry_after"
      : worker.status === "error"
      ? "توقف بسبب خطأ"
      : "متوقف";

  const statusColor =
    worker.status === "running"
      ? "text-[#16A34A]"
      : worker.status === "waiting_retry"
      ? "text-[#D97706]"
      : worker.status === "error"
      ? "text-[#DC2626]"
      : "text-[#6B7280]";

  return (
    <div className="space-y-6">
      {!session.connected && (
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#141414]">ابدأ بربط مفتاح PR.social API</h2>
            <p className="text-sm text-[#6B7280] mt-1">
              أدخل مفتاح المطور الخاص بك (يبدأ بـ{" "}
              <code className="font-mono text-[#141414]" dir="ltr">prsa_</code>
              ) لتفعيل جلب الخدمات، إدارة الحسابات، وتشغيل حلقة الطلبات.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenTokenModal}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] transition-colors whitespace-nowrap"
          >
            إدخال مفتاح API
          </button>
        </div>
      )}

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-xs text-[#6B7280]">حالة محرك البوت</div>
          <div className={`text-base font-bold mt-1.5 ${statusColor}`}>{statusLabel}</div>
          <div className="text-xs text-[#6B7280] mt-1 font-mono tabular-nums">
            {nextPollRemaining !== null
              ? `السحب التالي خلال ${nextPollRemaining} ث`
              : `إجمالي السحبات: ${worker.stats.polls}`}
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-xs text-[#6B7280]">الطلبات المسندة بالانتظار</div>
          <div className="text-2xl font-bold text-[#141414] mt-1 font-mono tabular-nums">
            {pendingOrders.length}
          </div>
          <div className="text-xs text-[#6B7280] mt-1 font-mono tabular-nums">
            مجلوب إجمالي: {worker.stats.fetchedOrders}
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-xs text-[#6B7280]">الطلبات المسوّاة (المدفوعة)</div>
          <div className="text-2xl font-bold text-[#16A34A] mt-1 font-mono tabular-nums">
            {worker.stats.settledOrders}
          </div>
          <div className="text-xs text-[#6B7280] mt-1 font-mono tabular-nums">
            تجاهل: {worker.stats.ignoredOrders} · إلغاء: {worker.stats.cancelledOrders}
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-xl p-4">
          <div className="text-xs text-[#6B7280]">الخدمة النشطة والفاصل</div>
          <div className="text-2xl font-bold text-[#141414] mt-1 font-mono tabular-nums" dir="ltr">
            #{selectedServiceId}
          </div>
          <div className="text-xs text-[#6B7280] mt-1 font-mono tabular-nums">
            {activeService?.delay !== undefined
              ? `delay: ${activeService.delay} ث · أخطاء: ${worker.stats.errorsCount}`
              : `أخطاء: ${worker.stats.errorsCount}`}
          </div>
        </div>
      </div>

      {/* Worker Configuration Panel */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
          <div>
            <h2 className="text-base font-bold text-[#141414]">إعدادات حلقة البوت (Batch Mode)</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              يستدعي POST /getOrders تلقائيًا، يحترم retry_after عند empty أو flood، ويحفظ الطلبات ضمن مهلة 10 دقائق.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleManualFetch}
              disabled={!session.connected || busyAction !== null}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#141414] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] transition-colors disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyAction === "fetch" ? "جارٍ الجلب..." : "جلب دفعة واحدة الآن"}</span>
            </button>
            {isRunning ? (
              <button
                type="button"
                onClick={onStopWorker}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#141414] rounded-lg hover:bg-[#2A2A2A] transition-colors whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5" />
                <span>إيقاف الحلقة</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStart}
                disabled={!session.connected || busyAction !== null}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] transition-colors disabled:opacity-45 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{busyAction === "start" ? "جارٍ البدء..." : "بدء التشغيل التلقائي"}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4">
          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              معرف الخدمة (service_id)
            </label>
            {services.length > 0 ? (
              <select
                value={selectedServiceId}
                onChange={(e) => onChangeServiceId(Number(e.target.value))}
                disabled={isRunning}
                className="w-full px-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721] disabled:bg-[#F7F8FA]"
              >
                {services.map((s) => {
                  const id = Number(s.id ?? s.service_id);
                  const title = s.name ?? s.title ?? `Service #${id}`;
                  return (
                    <option key={id} value={id}>
                      #{id} — {String(title)} ({s.platform ?? "عام"})
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                value={selectedServiceId}
                disabled={isRunning}
                onChange={(e) => onChangeServiceId(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721] disabled:bg-[#F7F8FA]"
                dir="ltr"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              حجم الدفعة (1 – 200)
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={batchCount}
              disabled={isRunning}
              onChange={(e) => setBatchCount(Math.min(200, Math.max(1, Number(e.target.value) || 1)))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721] disabled:bg-[#F7F8FA]"
              dir="ltr"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              الفاصل بين الدورات (ثانية)
            </label>
            <input
              type="number"
              min={3}
              max={3600}
              value={pollInterval}
              disabled={isRunning}
              onChange={(e) => setPollInterval(Math.max(3, Number(e.target.value) || 5))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721] disabled:bg-[#F7F8FA]"
              dir="ltr"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              رابط المنفذ الخارجي Webhook (اختياري HTTPS)
            </label>
            <input
              type="url"
              placeholder="https://your-executor.example.com/run"
              value={webhookUrl}
              disabled={isRunning}
              onChange={(e) => setWebhookUrl(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721] disabled:bg-[#F7F8FA]"
              dir="ltr"
            />
          </div>
        </div>

        {(worker.lastError || actionMessage) && (
          <div
            className={`mt-4 px-3.5 py-2.5 rounded-lg text-xs border ${
              actionMessage?.type === "ok"
                ? "bg-[#16A34A]/5 border-[#16A34A]/20 text-[#16A34A]"
                : "bg-[#D97706]/5 border-[#D97706]/25 text-[#92400E]"
            }`}
          >
            <div>{actionMessage ? actionMessage.text : worker.lastError}</div>
            {!actionMessage &&
              worker.lastError?.includes("api_key_not_active") &&
              session.source === "env" && (
                <div className="mt-1 text-[#78350F]">
                  ملاحظة: هذا المفتاح محمّل من متغير البيئة{" "}
                  <code className="font-mono" dir="ltr">PR_SOCIAL_API_TOKEN</code>{" "}
                  (في Secrets). حدّثه من إعدادات Secrets بالأعلى أو استخدم «تغيير المفتاح».
                </div>
              )}
          </div>
        )}
      </section>

      {/* Pending Queue + Logs Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Pending Orders Queue */}
        <section className="xl:col-span-2 bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#141414]">
                طابور الطلبات المسندة ({worker.queue.length})
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                حدّد الطلبات المكتملة لإرسالها عبر POST /report أو تجاهلها / إلغاء الروابط المعطلة.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReportBatch}
                disabled={selectedKeys.size === 0 || busyAction === "report"}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>تأكيد وتسوية ({selectedKeys.size})</span>
              </button>
              <button
                type="button"
                onClick={onClearCompleted}
                className="px-3 py-1.5 text-xs font-medium text-[#4B5563] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] transition-colors whitespace-nowrap"
              >
                إخفاء المنتهية
              </button>
            </div>
          </div>

          {worker.queue.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#141414]">لا توجد طلبات في الطابور حاليًا</p>
              <p className="text-xs text-[#6B7280] mt-1">
                اضغط على «جلب دفعة واحدة الآن» أو شغّل الحلقة التلقائية لاستلام الطلبات من PR.social.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-xs font-medium text-[#6B7280]">
                    <th className="py-2.5 px-3 w-10">
                      <input
                        type="checkbox"
                        checked={
                          pendingOrders.length > 0 &&
                          selectedKeys.size === pendingOrders.length
                        }
                        onChange={toggleSelectAllPending}
                        aria-label="تحديد الكل"
                      />
                    </th>
                    <th className="py-2.5 px-3">رقم الطلب</th>
                    <th className="py-2.5 px-3">الحساب</th>
                    <th className="py-2.5 px-3">الرابط المستهدف</th>
                    <th className="py-2.5 px-3">المهلة / الحالة</th>
                    <th className="py-2.5 px-3">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-xs">
                  {worker.queue.slice(0, 60).map((order, idx) => {
                    const key = `${order.order_id}:${order.account}`;
                    const rowKey = `${key}:${order.fetchedAt}:${idx}`;
                    const secLeft = Math.max(0, Math.floor((order.expiresAt - nowMs) / 1000));
                    const minStr = String(Math.floor(secLeft / 60)).padStart(2, "0");
                    const secStr = String(secLeft % 60).padStart(2, "0");
                    const safeHref = safeExternalHref(order.url);

                    return (
                      <tr key={rowKey} className="hover:bg-[#F9FAFB]">
                        <td className="py-2.5 px-3">
                          {order.status === "pending" && (
                            <input
                              type="checkbox"
                              checked={selectedKeys.has(key)}
                              onChange={() => toggleSelect(key)}
                              aria-label={`تحديد الطلب ${order.order_id}`}
                            />
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-[#141414]" dir="ltr">
                          #{order.order_id}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#141414]" dir="ltr">
                          {order.account}
                        </td>
                        <td className="py-2.5 px-3 max-w-[220px] truncate" dir="ltr">
                          {safeHref ? (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#2563EB] hover:underline"
                            >
                              <span className="truncate">{order.url}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-[#6B7280]">{order.url}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          {order.status === "pending" ? (
                            <span className={secLeft < 120 ? "text-[#DC2626] font-semibold" : "text-[#141414]"}>
                              {minStr}:{secStr} متبقية
                            </span>
                          ) : order.status === "settled" ? (
                            <span className="text-[#16A34A] font-medium">تمت التسوية</span>
                          ) : order.status === "ignored" ? (
                            <span className="text-[#D97706]">مُتجاهَل</span>
                          ) : order.status === "cancelled" ? (
                            <span className="text-[#DC2626]">ملغي (رابط معطل)</span>
                          ) : (
                            <span className="text-[#6B7280]">انتهت المهلة</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {order.status === "pending" && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  onReportSelected([
                                    { order_id: order.order_id, account: order.account },
                                  ])
                                }
                                title="تأكيد الإتمام"
                                className="text-[#16A34A] hover:underline font-medium whitespace-nowrap"
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSingleAction("ignore", order.order_id, order.account)
                                }
                                title="تجاهل لمدة 24 ساعة"
                                className="text-[#6B7280] hover:text-[#141414]"
                              >
                                <EyeOff className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSingleAction("cancel", order.order_id, order.account)
                                }
                                title="إبلاغ عن رابط معطل"
                                className="text-[#DC2626] hover:opacity-80"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Real Execution Logs */}
        <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#141414]">سجل العمليات الفعلي</h2>
            <button
              type="button"
              onClick={onClearLogs}
              className="flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#141414]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح</span>
            </button>
          </div>

          {worker.logs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B7280]">
              ستظهر استجابات الخادم وأحداث السحب والتسوية هنا فور بدء التشغيل.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] max-h-[440px] overflow-y-auto">
              {worker.logs.map((entry) => (
                <div key={entry.id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`font-mono font-semibold ${
                        entry.level === "success"
                          ? "text-[#16A34A]"
                          : entry.level === "warn"
                          ? "text-[#D97706]"
                          : entry.level === "error"
                          ? "text-[#DC2626]"
                          : "text-[#141414]"
                      }`}
                      dir="ltr"
                    >
                      {entry.event}
                    </span>
                    <span className="text-[#6B7280] font-mono tabular-nums" dir="ltr">
                      {new Date(entry.timestamp).toLocaleTimeString("en-GB", {
                        hour12: false,
                      })}
                    </span>
                  </div>
                  <p className="text-[#4B5563] leading-relaxed">{entry.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
