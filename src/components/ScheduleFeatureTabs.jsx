// Lucian UX/UI Prompt #213 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#213
import { useEffect, useId, useRef, useState } from "react";
import "./ScheduleFeatureTabs.css";

const TAB_DURATION = 4200;

export default function ScheduleFeatureTabs({
  heading,
  tabs,
  tabListLabel = "Chế độ xem",
  autoAdvance = false,
  initialTabKey,
  paused = false,
}) {
  const id = useId();
  const rootRef = useRef(null);
  const tabListRef = useRef(null);
  const tabRefs = useRef([]);
  const progressRef = useRef(null);
  const pointerOverPreview = useRef(false);
  const [active, setActive] = useState(() =>
    Math.max(0, tabs.findIndex((tab) => tab.key === initialTabKey)),
  );
  const tabCount = tabs.length;

  useEffect(() => {
    if (!autoAdvance || tabCount < 2) return;

    const root = rootRef.current;
    const progress = progressRef.current;
    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let visible = true;
    let elapsed = 0;
    let last = 0;
    let frame = 0;

    function tick(now) {
      if (
        root.dataset.paused !== "true" &&
        !pointerOverPreview.current &&
        !root.contains(document.activeElement)
      ) {
        elapsed = Math.min(TAB_DURATION, elapsed + Math.min(64, now - last));
        progress.style.transform = `scaleX(${elapsed / TAB_DURATION})`;
      }
      last = now;

      if (elapsed >= TAB_DURATION) {
        frame = 0;
        setActive((current) =>
          current === active ? (active + 1) % tabCount : current,
        );
      } else {
        frame = requestAnimationFrame(tick);
      }
    }

    function syncClock() {
      cancelAnimationFrame(frame);
      frame = 0;
      if (visible && !document.hidden && !motion?.matches) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }

    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            syncClock();
          })
        : null;
    observer?.observe(tabListRef.current);
    document.addEventListener("visibilitychange", syncClock);
    motion?.addEventListener?.("change", syncClock);
    syncClock();

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncClock);
      motion?.removeEventListener?.("change", syncClock);
    };
  }, [active, autoAdvance, tabCount]);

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
    <div
      className="u213"
      data-auto-advance={autoAdvance}
      data-paused={paused}
      ref={rootRef}
    >
      <header className="u213-heading">{heading}</header>
      <div
        className="u213-tabs"
        role="tablist"
        aria-label={tabListLabel}
        ref={tabListRef}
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
              {active === index && <span ref={progressRef} />}
            </span>
          </button>
        ))}
      </div>
      <div
        className="u213-preview"
        onPointerEnter={(event) => {
          if (event.pointerType !== "touch") pointerOverPreview.current = true;
        }}
        onPointerLeave={() => {
          pointerOverPreview.current = false;
        }}
      >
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
