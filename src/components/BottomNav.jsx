import { CalendarRange, Home } from "lucide-react";
import "./BottomNav.css";

const TABS = [
  { id: "home", label: "Home", icon: Home },
  { id: "schedule", label: "Kế hoạch", icon: CalendarRange },
];

export default function BottomNav({ activeTab = "home", onSelectTab }) {
  return (
    <nav className="life-bottom-nav" aria-label="Điều hướng chính">
      <div className="life-bottom-nav-frame">
        <div className="life-bottom-nav-bar">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`life-bottom-nav-item${active ? " is-active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectTab?.(tab.id)}
              >
                <span className="life-bottom-nav-pill" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
