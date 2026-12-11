import { KeyRound, Play, Square, LogOut } from "lucide-react";
import type { NavTabId, SessionInfo, WorkerState } from "../types/prsocial";

interface TopBarProps {
  activeTab: NavTabId;
  session: SessionInfo;
  worker: WorkerState;
  onOpenTokenModal: () => void;
  onDisconnectToken: () => void;
  onQuickStartWorker: () => void;
  onStopWorker: () => void;
}

const TAB_TITLES: Record<NavTabId, string> = {
  worker: "لوحة تشغيل البوت والطابور",
  services: "الخدمات المفتوحة والأسعار",
  accounts: "إدارة أسطول الحسابات",
  single: "التشغيل الفردي وفحص الطلبات",
  docs: "تصدير كود البوت والوثائق",
};

export function TopBar({
  activeTab,
  session,
  worker,
  onOpenTokenModal,
  onDisconnectToken,
  onQuickStartWorker,
  onStopWorker,
}: TopBarProps) {
  const isRunning = worker.status === "running" || worker.status === "waiting_retry";

  return (
    <header className="bg-white border-b border-[#E5E7EB] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-2 text-sm min-w-0">
        <span className="text-[#6B7280] whitespace-nowrap">مساحة العمل</span>
        <span className="text-[#D1D5DB]" aria-hidden="true">/</span>
        <h1 className="font-bold text-[#141414] truncate">{TAB_TITLES[activeTab]}</h1>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {session.connected ? (
          <div className="flex items-center gap-2 text-xs text-[#4B5563]">
            <span className="font-mono tabular-nums text-[#141414]" dir="ltr">
              {session.maskedToken}
            </span>
            <span className="text-[#6B7280]">
              ({session.source === "env" ? "من Secrets" : "جلسة مؤقتة"})
            </span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onOpenTokenModal}
              className="text-[#141414] hover:text-[#F95721] font-medium whitespace-nowrap"
            >
              تغيير المفتاح
            </button>
            {session.source === "session" && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onDisconnectToken}
                  title="فصل مفتاح الجلسة"
                  className="text-[#DC2626] hover:underline flex items-center gap-1 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>فصل</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenTokenModal}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#141414] bg-[#F7F8FA] border border-[#E5E7EB] rounded-lg hover:bg-[#EFEFEF] transition-colors whitespace-nowrap shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>ربط مفتاح API</span>
          </button>
        )}

        {isRunning ? (
          <button
            type="button"
            onClick={onStopWorker}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#141414] rounded-lg hover:bg-[#2A2A2A] transition-colors whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5" />
            <span>إيقاف البوت</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onQuickStartWorker}
            disabled={!session.connected}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#F95721] rounded-lg hover:bg-[#E04815] transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>تشغيل البوت</span>
          </button>
        )}
      </div>
    </header>
  );
}
