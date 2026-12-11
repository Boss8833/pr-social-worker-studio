import { useState, useEffect, useCallback } from "react";
import { UserPlus, UserMinus, RefreshCw, ChevronRight, ChevronLeft } from "lucide-react";
import type { PrAccount, SessionInfo } from "../types/prsocial";

interface AccountsViewProps {
  session: SessionInfo;
}

const PLATFORMS = [
  { id: "instagram", label: "إنستغرام (Instagram)" },
  { id: "telegram", label: "تيليغرام (Telegram)" },
  { id: "tiktok", label: "تيك توك (TikTok)" },
  { id: "youtube", label: "يوتيوب (YouTube)" },
  { id: "x", label: "إكس (X / Twitter)" },
];

export function AccountsView({ session }: AccountsViewProps) {
  const [platform, setPlatform] = useState("instagram");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [accounts, setAccounts] = useState<PrAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bulkPlatform, setBulkPlatform] = useState("instagram");
  const [bulkInput, setBulkInput] = useState("");
  const [submittingBulk, setSubmittingBulk] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [selectedUsernames, setSelectedUsernames] = useState<Set<string>>(new Set());

  const loadAccounts = useCallback(async () => {
    if (!session.connected) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (platform) params.set("platform", platform);
      if (statusFilter) params.set("status", statusFilter);
      params.set("page", String(page));
      params.set("limit", "50");

      const res = await fetch(`/api/pr/accounts?${params.toString()}`);
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok || typeof json.error === "string") {
        setError(String(json.message ?? json.error ?? "تعذر تحميل الحسابات"));
        setAccounts([]);
      } else {
        const list = Array.isArray(json.accounts)
          ? (json.accounts as PrAccount[])
          : Array.isArray(json.data)
          ? (json.data as PrAccount[])
          : Array.isArray(json)
          ? (json as PrAccount[])
          : [];
        setAccounts(list);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الشبكة");
    } finally {
      setLoading(false);
    }
  }, [session.connected, platform, statusFilter, page]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const parsedUsernames = bulkInput
    .split(/[\n,]+/)
    .map((u) => u.trim())
    .filter(Boolean);

  const handleBulkAdd = async () => {
    if (parsedUsernames.length === 0) return;
    setSubmittingBulk(true);
    setBulkFeedback(null);
    try {
      const res = await fetch("/api/pr/accounts/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: bulkPlatform,
          usernames: parsedUsernames,
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok || typeof json.error === "string") {
        setBulkFeedback({
          type: "err",
          text: String(json.message ?? json.error ?? "فشل ربط الحسابات"),
        });
      } else {
        const added = Number(json.added ?? 0);
        const reactivated = Number(json.reactivated ?? 0);
        const alreadyYours = Number(json.already_yours ?? 0);
        const totalActive = Number(json.total_active ?? 0);
        const onSite = Array.isArray(json.on_site) ? (json.on_site as string[]) : [];
        const taken = Array.isArray(json.taken) ? (json.taken as string[]) : [];
        const invalid = Array.isArray(json.invalid) ? (json.invalid as string[]) : [];
        const limitReached = Array.isArray(json.limit_reached) ? (json.limit_reached as string[]) : [];
        const confirm = Array.isArray(json.confirm) ? (json.confirm as unknown[]) : [];

        const parts: string[] = [];
        if (added > 0) parts.push(`تمت إضافة: ${added}`);
        if (reactivated > 0) parts.push(`أُعيد تفعيله: ${reactivated}`);
        if (alreadyYours > 0) parts.push(`مرتبط مسبقًا بك: ${alreadyYours}`);
        if (onSite.length > 0)
          parts.push(`مستخدم على الموقع الرئيسي ولا يضاف للـ API (on_site): ${onSite.join(", ")}`);
        if (taken.length > 0) parts.push(`مرتبط بمفتاح آخر (taken): ${taken.join(", ")}`);
        if (invalid.length > 0) parts.push(`غير صالح (invalid): ${invalid.join(", ")}`);
        if (limitReached.length > 0) parts.push(`تجاوز الحد الأقصى: ${limitReached.join(", ")}`);
        if (confirm.length > 0) parts.push(`ينتظر التأكيد (confirm): ${confirm.length}`);
        parts.push(`إجمالي النشط: ${totalActive}`);

        const hasWarnings =
          added === 0 &&
          reactivated === 0 &&
          alreadyYours === 0 &&
          (onSite.length > 0 || taken.length > 0 || invalid.length > 0 || limitReached.length > 0);

        setBulkFeedback({
          type: hasWarnings ? "err" : "ok",
          text: parts.join(" · "),
        });
        if (!hasWarnings) {
          setBulkInput("");
        }
        await loadAccounts();
      }
    } catch (err) {
      setBulkFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "خطأ أثناء الربط",
      });
    } finally {
      setSubmittingBulk(false);
    }
  };

  const handleUnlinkSelected = async (targetUsernames: string[]) => {
    if (targetUsernames.length === 0) return;
    setError(null);
    try {
      const res = await fetch("/api/pr/accounts/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          usernames: targetUsernames,
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok || typeof json.error === "string") {
        setError(String(json.message ?? json.error ?? "تعذر فك الارتباط"));
      } else {
        setSelectedUsernames(new Set());
        await loadAccounts();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ أثناء فك الارتباط");
    }
  };

  const toggleUsername = (name: string) => {
    setSelectedUsernames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Bulk Link Panel */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
          <div>
            <h2 className="text-base font-bold text-[#141414]">
              ربط أسطول الحسابات (POST /accounts/add)
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              أضف حتى 1,000 حساب في الاستدعاء الواحد بصيغة{" "}
              <code className="font-mono" dir="ltr">name</code> أو{" "}
              <code className="font-mono" dir="ltr">@name</code> أو رابط الملف الشخصي (حتى 500 حساب إنستغرام للمفتاح).
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#6B7280]">
            {parsedUsernames.length} / 1000 حساب جاهز
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 pt-4">
          <div>
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">المنصة</label>
            <select
              value={bulkPlatform}
              onChange={(e) => setBulkPlatform(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
            >
              {PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkAdd}
              disabled={!session.connected || parsedUsernames.length === 0 || submittingBulk}
              className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] transition-colors disabled:opacity-45"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{submittingBulk ? "جارٍ الربط..." : "ربط الحسابات بالمفتاح"}</span>
            </button>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-xs font-medium text-[#4B5563] mb-1.5">
              قائمة أسماء المستخدمين (كل اسم في سطر أو مفصول بفاصلة)
            </label>
            <textarea
              rows={4}
              value={bulkInput}
              onChange={(e) => setBulkInput(e.target.value)}
              placeholder={"acc_one\n@acc_two\nhttps://instagram.com/acc_three"}
              className="w-full p-3 text-sm font-mono bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#F95721]"
              dir="ltr"
            />
          </div>
        </div>

        {bulkFeedback && (
          <div
            className={`mt-4 px-3.5 py-2.5 rounded-lg text-xs border ${
              bulkFeedback.type === "ok"
                ? "bg-[#16A34A]/5 border-[#16A34A]/20 text-[#16A34A]"
                : "bg-[#DC2626]/5 border-[#DC2626]/20 text-[#DC2626]"
            }`}
          >
            {bulkFeedback.text}
          </div>
        )}
      </section>

      {/* Accounts Table */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold text-[#141414]">الحسابات المرتبطة (GET /accounts)</h2>
            <select
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg"
            >
              {PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg"
            >
              <option value="">كل الحالات</option>
              <option value="active">نشط / مفحوص</option>
              <option value="pending">قيد المراجعة</option>
              <option value="failed">فشل المراجعة</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            {selectedUsernames.size > 0 && (
              <button
                type="button"
                onClick={() => handleUnlinkSelected(Array.from(selectedUsernames))}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#DC2626] rounded-lg hover:opacity-90 whitespace-nowrap"
              >
                <UserMinus className="w-3.5 h-3.5" />
                <span>فك ربط المحدد ({selectedUsernames.size})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => loadAccounts()}
              disabled={!session.connected || loading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141414] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] disabled:opacity-45 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="px-5 py-3 bg-[#DC2626]/5 border-b border-[#DC2626]/20 text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        {accounts.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-[#141414]">لا توجد حسابات معروضة</p>
            <p className="text-xs text-[#6B7280] mt-1">
              {session.connected
                ? "أضف حسابات جديدة من القسم أعلاه أو غيّر تصفية المنصة."
                : "اربط مفتاح API أولاً لعرض وإدارة حساباتك."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-xs font-medium text-[#6B7280]">
                  <th className="py-2.5 px-4 w-10">تحديد</th>
                  <th className="py-2.5 px-4">اسم المستخدم</th>
                  <th className="py-2.5 px-4">المنصة</th>
                  <th className="py-2.5 px-4">الحالة</th>
                  <th className="py-2.5 px-4">المهام المنجزة</th>
                  <th className="py-2.5 px-4">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-xs">
                {accounts.map((acc, idx) => {
                  const username = String(acc.username ?? acc.account ?? `#${idx}`);
                  return (
                    <tr key={username} className="hover:bg-[#F9FAFB]">
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={selectedUsernames.has(username)}
                          onChange={() => toggleUsername(username)}
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono font-medium text-[#141414]" dir="ltr">
                        {username}
                      </td>
                      <td className="py-2.5 px-4 text-[#4B5563]">
                        {String(acc.platform ?? platform)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-medium text-[#141414]">
                          {String(acc.status ?? (acc.verified ? "verified" : "-"))}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[#141414]">
                        {String(acc.completed ?? acc.orders_done ?? 0)}
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => handleUnlinkSelected([username])}
                          className="text-[#DC2626] hover:underline font-medium"
                        >
                          فك الربط
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-5 py-3 border-t border-[#E5E7EB] flex items-center justify-between text-xs text-[#6B7280]">
          <span className="font-mono tabular-nums">صفحة {page}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 px-2.5 py-1 bg-[#F7F8FA] border border-[#E5E7EB] rounded disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>السابق</span>
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              className="flex items-center gap-1 px-2.5 py-1 bg-[#F7F8FA] border border-[#E5E7EB] rounded"
            >
              <span>التالي</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
