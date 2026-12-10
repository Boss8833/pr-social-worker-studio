import { useState } from "react";
import { RefreshCw, Search, ArrowLeft } from "lucide-react";
import type { PrService, SessionInfo } from "../types/prsocial";

interface ServicesViewProps {
  session: SessionInfo;
  services: PrService[];
  loading: boolean;
  error: string | null;
  selectedServiceId: number;
  onRefresh: () => Promise<void>;
  onSelectService: (serviceId: number) => void;
}

export function ServicesView({
  session,
  services,
  loading,
  error,
  selectedServiceId,
  onRefresh,
  onSelectService,
}: ServicesViewProps) {
  const [query, setQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");

  const platforms = Array.from(
    new Set(
      services
        .map((s) => (typeof s.platform === "string" ? s.platform.toLowerCase() : ""))
        .filter(Boolean)
    )
  );

  const filtered = services.filter((s) => {
    const p = typeof s.platform === "string" ? s.platform.toLowerCase() : "";
    if (platformFilter !== "all" && p !== platformFilter) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      String(s.id ?? s.service_id ?? "").includes(q) ||
      String(s.name ?? s.title ?? "").toLowerCase().includes(q) ||
      p.includes(q) ||
      String(s.type ?? s.action ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#141414]">الخدمات المتاحة عبر GET /services</h2>
          <p className="text-xs text-[#6B7280] mt-1">
            يُعرض هنا سعر كل إجراء، الفاصل الزمني المطلوب لحماية الحسابات (delay)، وحجم الطلبات المنتظرة.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={!session.connected || loading}
          className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#141414] rounded-lg hover:bg-[#2A2A2A] transition-colors disabled:opacity-45 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{loading ? "جارٍ التحديث..." : "تحديث الخدمات"}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-[#6B7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث برقم الخدمة أو الاسم أو المنصة..."
            className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E5E7EB] rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setPlatformFilter("all")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              platformFilter === "all"
                ? "bg-[#141414] text-white"
                : "text-[#4B5563] hover:text-[#141414]"
            }`}
          >
            الكل ({services.length})
          </button>
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatformFilter(p)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                platformFilter === p
                  ? "bg-[#141414] text-white"
                  : "text-[#4B5563] hover:text-[#141414]"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-white border border-[#DC2626]/30 text-[#DC2626] rounded-xl p-4 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        {loading && services.length === 0 ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-10 bg-[#F3F4F6] rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#141414]">لا توجد خدمات مطابقة</p>
            <p className="text-xs text-[#6B7280] mt-1">
              {session.connected
                ? "جرّب تحديث القائمة أو تغيير كلمات البحث."
                : "اربط مفتاح API أولاً لتحميل الخدمات من الخادم."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-xs font-medium text-[#6B7280]">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">الخدمة</th>
                  <th className="py-3 px-4">المنصة / النوع</th>
                  <th className="py-3 px-4">الأجر</th>
                  <th className="py-3 px-4">الفاصل (delay)</th>
                  <th className="py-3 px-4">العمل المنتظر</th>
                  <th className="py-3 px-4">اختيار</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-sm">
                {filtered.map((svc) => {
                  const id = Number(svc.id ?? svc.service_id);
                  const isSelected = id === selectedServiceId;
                  const price = svc.price ?? svc.rate;
                  const pending = svc.pending ?? svc.orders_count;
                  return (
                    <tr key={id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#141414]" dir="ltr">
                        #{id}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#141414]">
                        {String(svc.name ?? svc.title ?? `Service ${id}`)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6B7280]">
                        {String(svc.platform ?? "-")} · {String(svc.type ?? svc.action ?? "-")}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#16A34A] font-semibold" dir="ltr">
                        {price !== undefined ? String(price) : "-"}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#4B5563]">
                        {svc.delay !== undefined ? `${svc.delay} ث` : "-"}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#141414]">
                        {pending !== undefined ? String(pending) : "-"}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectService(id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                            isSelected
                              ? "bg-[#F95721] text-white"
                              : "bg-[#F7F8FA] text-[#141414] border border-[#E5E7EB] hover:bg-[#EFEFEF]"
                          }`}
                        >
                          <span>{isSelected ? "محددة للبوت" : "تشغيل للبوت"}</span>
                          {!isSelected && <ArrowLeft className="w-3 h-3" />}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
