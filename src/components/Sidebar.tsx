import {
  Activity,
  Layers,
  Users,
  Terminal,
  BookOpen,
  HeartPulse,
} from "lucide-react";
import type { NavTabId } from "../types/prsocial";

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  healthStatus: "unknown" | "healthy" | "error";
  healthLatencyMs: number | null;
  onCheckHealth: () => void;
  checkingHealth: boolean;
}

const NAV_ITEMS: Array<{
  id: NavTabId;
  label: string;
  icon: typeof Activity;
}> = [
  { id: "worker", label: "تشغيل البوت والطابور", icon: Activity },
  { id: "services", label: "الخدمات والأسعار", icon: Layers },
  { id: "accounts", label: "أسطول الحسابات", icon: Users },
  { id: "single", label: "الوضع الفردي", icon: Terminal },
  { id: "docs", label: "كود البوت والدليل", icon: BookOpen },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  healthStatus,
  healthLatencyMs,
  onCheckHealth,
  checkingHealth,
}: SidebarProps) {
  return (
    <aside className="w-full lg:w-[260px] shrink-0 bg-white border-b lg:border-b-0 lg:border-l border-[#E5E7EB] flex flex-col justify-between">
      <div>
        <div className="px-5 py-5 border-b border-[#E5E7EB] flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#141414] text-white font-mono font-bold text-sm flex items-center justify-center shrink-0">
            PR
          </div>
          <span className="text-base font-bold text-[#141414] whitespace-nowrap">
            PR.social Worker
          </span>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto" aria-label="التنقل الرئيسي">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 text-right ${
                  isActive
                    ? "bg-[#F95721]/10 text-[#F95721]"
                    : "text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#141414]"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden lg:block p-4 border-t border-[#E5E7EB]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-medium text-[#6B7280]">حالة PR.social API</span>
          <span
            className={`text-xs font-medium ${
              healthStatus === "healthy"
                ? "text-[#16A34A]"
                : healthStatus === "error"
                ? "text-[#DC2626]"
                : "text-[#6B7280]"
            }`}
          >
            {healthStatus === "healthy"
              ? "متصل"
              : healthStatus === "error"
              ? "غير متاح"
              : "غير مفحوص"}
          </span>
        </div>
        <div className="text-xs text-[#6B7280] font-mono tabular-nums mb-3" dir="ltr">
          {healthLatencyMs !== null ? `api.pr.social · ${healthLatencyMs} ms` : "https://api.pr.social/api/v1"}
        </div>
        <button
          type="button"
          onClick={onCheckHealth}
          disabled={checkingHealth}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#141414] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <HeartPulse className="w-3.5 h-3.5" />
          <span>{checkingHealth ? "جارٍ الفحص..." : "فحص /health"}</span>
        </button>
      </div>
    </aside>
  );
}
