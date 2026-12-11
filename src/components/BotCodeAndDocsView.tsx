import { useState } from "react";
import { Copy, Check, Download } from "lucide-react";
import {
  WORKFLOW_STEPS,
  API_ENDPOINTS,
  ERROR_CODES,
  ANTI_BAN_RULES,
  buildPythonBotCode,
  buildNodeBotCode,
  buildWebhookExecutorCode,
} from "../data/docsReference";

interface BotCodeAndDocsViewProps {
  defaultServiceId: number;
}

export function BotCodeAndDocsView({ defaultServiceId }: BotCodeAndDocsViewProps) {
  const [lang, setLang] = useState<"python" | "node" | "webhook">("python");
  const [serviceId, setServiceId] = useState<number>(defaultServiceId);
  const [platform, setPlatform] = useState<string>("instagram");
  const [batchCount, setBatchCount] = useState<number>(200);
  const [copied, setCopied] = useState(false);
  const [errFilter, setErrFilter] = useState<"all" | "ليس خطأ" | "أصلح في البوت" | "من جهتنا">("all");

  const code =
    lang === "python"
      ? buildPythonBotCode(serviceId, platform, batchCount)
      : lang === "node"
      ? buildNodeBotCode(serviceId, platform, batchCount)
      : buildWebhookExecutorCode();

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const ext = lang === "node" ? "mjs" : "py";
    const filename =
      lang === "webhook"
        ? "webhook_executor.py"
        : `prsocial_worker_${serviceId}.${ext}`;
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredErrors = ERROR_CODES.filter((e) =>
    errFilter === "all" ? true : e.category === errFilter
  );

  return (
    <div className="space-y-6">
      {/* Code Exporter */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#141414]">مولّد كود البوت والمنفّذ الخارجي</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              اختر البوت المستقل (Python / Node.js) أو <code className="font-mono" dir="ltr">Webhook Executor</code> لتنفيذ طلبات إنستغرام تلقائيًا وربطه بهذا التطبيق.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 p-1 bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg">
              <button
                type="button"
                onClick={() => setLang("python")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === "python" ? "bg-[#141414] text-white" : "text-[#4B5563]"
                }`}
              >
                Python
              </button>
              <button
                type="button"
                onClick={() => setLang("node")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === "node" ? "bg-[#141414] text-white" : "text-[#4B5563]"
                }`}
              >
                Node.js
              </button>
              <button
                type="button"
                onClick={() => setLang("webhook")}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  lang === "webhook" ? "bg-[#141414] text-white" : "text-[#4B5563]"
                }`}
              >
                Webhook Executor
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141414] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "تم النسخ" : "نسخ"}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تنزيل الملف</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-3 bg-[#F7F8FA] border-b border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-[#6B7280] mb-1">service_id</label>
            <input
              type="number"
              min={1}
              value={serviceId}
              onChange={(e) => setServiceId(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg"
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-xs text-[#6B7280] mb-1">platform</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#E5E7EB] rounded-lg"
              dir="ltr"
            >
              <option value="instagram">instagram</option>
              <option value="telegram">telegram</option>
              <option value="tiktok">tiktok</option>
              <option value="youtube">youtube</option>
              <option value="x">x</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#6B7280] mb-1">batch count (max 200)</label>
            <input
              type="number"
              min={1}
              max={200}
              value={batchCount}
              onChange={(e) => setBatchCount(Math.min(200, Math.max(1, Number(e.target.value) || 1)))}
              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#E5E7EB] rounded-lg"
              dir="ltr"
            />
          </div>
        </div>

        <pre
          className="p-5 bg-[#141414] text-[#F3F4F6] text-xs font-mono overflow-x-auto leading-relaxed max-h-[380px]"
          dir="ltr"
        >
          {code}
        </pre>
      </section>

      {/* Workflow & Anti-Ban Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#141414] pb-3 border-b border-[#E5E7EB]">
            دورة العمل في PR.social Worker API
          </h3>
          <div className="divide-y divide-[#E5E7EB]">
            {WORKFLOW_STEPS.map((item) => (
              <div key={item.step} className="py-3.5 flex items-start gap-3">
                <span className="w-6 h-6 rounded-md bg-[#F95721]/10 text-[#F95721] font-mono tabular-nums text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {item.step}
                </span>
                <div>
                  <div className="text-sm font-semibold text-[#141414]">{item.title}</div>
                  <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-[#E5E7EB] rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#141414] pb-3 border-b border-[#E5E7EB]">
            قواعد تجنب حظر البوت وحدود التشغيل
          </h3>
          <div className="divide-y divide-[#E5E7EB]">
            {ANTI_BAN_RULES.map((rule) => (
              <div key={rule.title} className="py-3.5">
                <div className="text-sm font-semibold text-[#141414]">{rule.title}</div>
                <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">{rule.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* All Endpoints Reference */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB]">
          <h3 className="text-sm font-bold text-[#141414]">
            مرجع جميع نقاط النهاية (https://api.pr.social/api/v1)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-xs font-medium text-[#6B7280]">
                <th className="py-2.5 px-4">الطريقة</th>
                <th className="py-2.5 px-4">المسار</th>
                <th className="py-2.5 px-4">المعاملات</th>
                <th className="py-2.5 px-4">الوضع</th>
                <th className="py-2.5 px-4">الوصف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] text-xs">
              {API_ENDPOINTS.map((ep) => (
                <tr key={ep.path} className="hover:bg-[#F9FAFB]">
                  <td className="py-2.5 px-4 font-mono font-bold" dir="ltr">
                    <span className={ep.method === "POST" ? "text-[#F95721]" : "text-[#16A34A]"}>
                      {ep.method}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#141414]" dir="ltr">
                    {ep.path}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#4B5563]" dir="ltr">
                    {ep.params}
                  </td>
                  <td className="py-2.5 px-4 text-[#6B7280]">{ep.mode}</td>
                  <td className="py-2.5 px-4 text-[#141414]">{ep.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Error Codes Taxonomy */}
      <section className="bg-white border border-[#E5E7EB] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#141414]">جدول رموز الأخطاء ومعالجتها في البوت</h3>
          <div className="flex items-center gap-1 p-1 bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg">
            {(["all", "ليس خطأ", "أصلح في البوت", "من جهتنا"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setErrFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  errFilter === cat ? "bg-[#141414] text-white" : "text-[#4B5563]"
                }`}
              >
                {cat === "all" ? "الكل" : cat}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-xs font-medium text-[#6B7280]">
                <th className="py-2.5 px-4">الرمز (error)</th>
                <th className="py-2.5 px-4">التصنيف</th>
                <th className="py-2.5 px-4">المعنى والإجراء المطلوب</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] text-xs">
              {filteredErrors.map((err) => (
                <tr key={err.code} className="hover:bg-[#F9FAFB]">
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#141414]" dir="ltr">
                    {err.code}
                  </td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`font-medium ${
                        err.category === "ليس خطأ"
                          ? "text-[#4B5563]"
                          : err.category === "أصلح في البوت"
                          ? "text-[#D97706]"
                          : "text-[#DC2626]"
                      }`}
                    >
                      {err.category}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-[#141414]">{err.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
