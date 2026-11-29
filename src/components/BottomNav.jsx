import { BarChart3, CheckSquare, Home, Timer } from "lucide-react";

const TABS = [
  { id: "home", label: "Home", Icon: Home },
  { id: "focus", label: "Focus", Icon: Timer },
  { id: "quests", label: "Quests", Icon: CheckSquare },
  { id: "stats", label: "Stats", Icon: BarChart3 },
];

export default function BottomNav({
  activeTab,
  onSelectTab,
  timerStatus = "idle",
  pendingQuestsCount = 0,
}) {
  return (
    <nav
      aria-label="Điều hướng chính"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#27272A] bg-[#09090B]/85 backdrop-blur-xl pb-safe"
    >
      <div className="mx-auto grid max-w-md grid-cols-4 px-2 py-1.5">
        {TABS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          const showTimerDot = id === "focus" && timerStatus !== "idle";
          const showQuestBadge = id === "quests" && pendingQuestsCount > 0;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? "page" : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-2xl px-2 py-1.5 transition-all active:scale-95 select-none ${
                isActive
                  ? "text-[#FAFAFA]"
                  : "text-[#A1A1AA] hover:text-zinc-200"
              }`}
            >
              {isActive && (
                <span className="absolute top-0.5 h-0.5 w-8 rounded-full bg-[#3B82F6]" />
              )}

              <div className="relative">
                <Icon
                  className={`h-5 w-5 transition-transform ${
                    isActive ? "scale-110 text-[#3B82F6]" : ""
                  }`}
                  strokeWidth={isActive ? 2.3 : 1.9}
                />

                {showTimerDot && (
                  <span
                    className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-[#09090B] ${
                      timerStatus === "running"
                        ? "animate-pulse bg-emerald-400"
                        : "bg-amber-400"
                    }`}
                  />
                )}

                {showQuestBadge && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#27272A] px-1 text-[10px] font-semibold text-[#FAFAFA]">
                    {pendingQuestsCount > 9 ? "9+" : pendingQuestsCount}
                  </span>
                )}
              </div>

              <span
                className={`text-[11px] leading-none tracking-tight ${
                  isActive ? "font-semibold text-[#FAFAFA]" : "font-medium"
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
