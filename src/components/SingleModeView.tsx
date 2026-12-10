import { useState } from "react";
import { Play, CheckCircle2, EyeOff, Ban, ExternalLink } from "lucide-react";
import type { SessionInfo } from "../types/prsocial";

interface SingleModeViewProps {
  session: SessionInfo;
  defaultServiceId: number;
}

export function SingleModeView({ session, defaultServiceId }: SingleModeViewProps) {
  const [serviceId, setServiceId] = useState<number>(defaultServiceId);
  const [accountIdentity, setAccountIdentity] = useState("");
  const [orderId, setOrderId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [responseJson, setResponseJson] = useState<Record<string, unknown> | null>(null);

  const runSingleFetch = async () => {
    if (!accountIdentity.trim()) return;
    setBusy("getOrder");
    try {
      const qs = new URLSearchParams({
        service_id: String(serviceId),
        account_identity: accountIdentity.trim(),
      });
      const res = await fetch(`/api/pr/order/single?${qs.toString()}`);
      const json = (await res.json()) as Record<string, unknown>;
      setResponseJson(json);
      if (json.order_id !== undefined) {
        setOrderId(String(json.order_id));
      } else if (typeof json.order === "object" && json.order !== null && "order_id" in json.order) {
        setOrderId(String((json.order as { order_id: unknown }).order_id));
      }
    } finally {
      setBusy(null);
    }
  };

  const runOrderAction = async (action: "check" | "ignore" | "cancel") => {
    if (!orderId.trim() || !accountIdentity.trim()) return;
    setBusy(action);
    try {
      const qs = new URLSearchParams({
        order_id: orderId.trim(),
        account_identity: accountIdentity.trim(),
      });
      const res = await fetch(`/api/pr/order/${action}?${qs.toString()}`);
      const json = (await res.json()) as Record<string, unknown>;
      setResponseJson(json);
    } finally {
      setBusy(null);
    }
  };

  const rawUrl =
    typeof responseJson?.url === "string"
      ? responseJson.url
      : typeof (responseJson?.order as Record<string, unknown> | undefined)?.url === "string"
      ? String((responseJson?.order as Record<string, unknown>).url)
      : null;

  let safeUrl: string | null = null;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        safeUrl = parsed.toString();
      }
    } catch {
      safeUrl = null;
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 space-y-5">
        <div>
          <h2 className="text-base font-bold text-[#141414]">
            التشغيل الفردي (GET /getOrder + /check)
          </h2>
          <p className="text-xs text-[#6B7280] mt-1">
            أبسط طريقة لاختبار حساب واحد والحصول على طلب واحد وتأكيده أو تجاهله أو إلغاء الرابط المعطّل.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              معرف الخدمة (service_id)
            </label>
            <input
              type="number"
              min={1}
              value={serviceId}
              onChange={(e) => setServiceId(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
              dir="ltr"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              هوية الحساب (account_identity)
            </label>
            <input
              type="text"
              value={accountIdentity}
              onChange={(e) => setAccountIdentity(e.target.value)}
              placeholder="@my_account أو acc_one"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
              dir="ltr"
            />
          </div>

          <button
            type="button"
            onClick={runSingleFetch}
            disabled={!session.connected || !accountIdentity.trim() || busy !== null}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] transition-colors disabled:opacity-45"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{busy === "getOrder" ? "جارٍ السحب..." : "سحب طلب واحد (GET /getOrder)"}</span>
          </button>

          <div className="pt-4 border-t border-[#E5E7EB] space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
                رقم الطلب المستلم (order_id)
              </label>
              <input
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="يُملأ تلقائيًا بعد /getOrder"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
                dir="ltr"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => runOrderAction("check")}
                disabled={!session.connected || !orderId.trim() || !accountIdentity.trim() || busy !== null}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#16A34A] rounded-lg hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تأكيد (/check)</span>
              </button>

              <button
                type="button"
                onClick={() => runOrderAction("ignore")}
                disabled={!session.connected || !orderId.trim() || !accountIdentity.trim() || busy !== null}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#141414] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] disabled:opacity-40 whitespace-nowrap"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>تجاهل (/ignore)</span>
              </button>

              <button
                type="button"
                onClick={() => runOrderAction("cancel")}
                disabled={!session.connected || !orderId.trim() || !accountIdentity.trim() || busy !== null}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] bg-[#DC2626]/5 border border-[#DC2626]/20 rounded-lg hover:bg-[#DC2626]/10 disabled:opacity-40 whitespace-nowrap"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>تعطل (/cancel)</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5 flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
          <h2 className="text-sm font-bold text-[#141414]">استجابة الخادم الفورية (JSON)</h2>
          {safeUrl && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
              dir="ltr"
            >
              <span>فتح الرابط المستهدف</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <pre
          className="mt-4 flex-1 p-4 rounded-lg bg-[#141414] text-[#E5E7EB] text-xs font-mono overflow-auto min-h-[260px]"
          dir="ltr"
        >
          {responseJson
            ? JSON.stringify(responseJson, null, 2)
            : "// ستظهر استجابة /getOrder أو /check أو /ignore أو /cancel هنا"}
        </pre>
      </section>
    </div>
  );
}
