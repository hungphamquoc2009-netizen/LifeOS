// Lucian UX/UI Prompt #213 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#213
import { useId, useRef, useState } from "react";
import "./ScheduleFeatureTabs.css";

export default function ScheduleFeatureTabs({ heading, tabs }) {
  const id = useId();
  const tabRefs = useRef([]);
  const [active, setActive] = useState(0);

  function handleTabKey(event, index) {
    const last = tabs.length - 1;
    const next = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="u213">
      <header className="u213-heading">{heading}</header>
      <div
        className="u213-tabs"
        role="tablist"
        aria-label="Chế độ xem lịch trình"
      >
        {tabs.map(({ key, label, icon: Icon }, index) => (
          <button
            key={key}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${key}`}
            aria-controls={`${id}-panel-${key}`}
            aria-selected={active === index}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => handleTabKey(event, index)}
          >
            <Icon aria-hidden="true" />
            {label}
            <span className="u213-track" aria-hidden="true">
              {active === index && <span />}
            </span>
          </button>
        ))}
      </div>
      <div className="u213-preview">
        {tabs.map(({ key, content }, index) => (
          <div
            key={key}
            className="u213-panel"
            role="tabpanel"
            id={`${id}-panel-${key}`}
            aria-labelledby={`${id}-tab-${key}`}
            hidden={active !== index}
            tabIndex={active === index ? 0 : -1}
          >
            {active === index && content}
          </div>
        ))}
      </div>
    </div>
  );
}
