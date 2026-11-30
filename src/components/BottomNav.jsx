import { CalendarRange, History, Home, Timer, Wallet } from "lucide-react";
import "./BottomNav.css";

const TABS = [
  { id: "home", label: "Home", icon: Home },
  { id: "schedule", label: "Kế hoạch", icon: CalendarRange },
  { id: "train", label: "Rèn luyện", icon: Timer },
  { id: "vault", label: "Ví & Kho", icon: Wallet },
  { id: "history", label: "Lịch sử", icon: History },
];

export default function BottomNav({
  activeTab = "home",
  onSelectTab,
  isTimerRunning = false,
}) {
  return (
    <nav className="life-bottom-nav" aria-label="Điều hướng chính">
      <div className="life-bottom-nav-frame">
        <div className="life-bottom-nav-bar">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const showDot = tab.id === "train" && isTimerRunning;
            return (
              <button
                key={tab.id}
                type="button"
                className={`life-bottom-nav-item${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectTab?.(tab.id)}
              >
                <span className="life-bottom-nav-pill" aria-hidden="true">
                  <Icon size={19} />
                  {showDot && <span className="life-bottom-nav-dot" />}
                </span>
                <span className="life-bottom-nav-label">{tab.label}</span>
                {showDot && <span className="sr-only"> (đang đếm giờ)</span>}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
