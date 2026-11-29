// Lucian UX/UI Prompt #459 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#459
import { useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { elapsedAt, remainingAt } from "../store/focus.js";
import { MIN_EARLY_COMPLETE_MINUTES } from "../utils/gameMath.js";
import Modal from "./Modal.jsx";
import "./FocusDynamicIsland.css";

const ACTIVITIES = ["timer", "session", "sleep"];
const SIZE = {
  c: [206, 36, 18],
  te: [316, 84, 42],
  me: [316, 160, 46],
  ce: [316, 84, 42],
  oe: [316, 84, 42],
};

function fmtSeconds(totalSeconds) {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function fmtMinutes(minutes) {
  const safe = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h}g ${m}p`;
}

export default function FocusDynamicIsland({
  timer,
  tags = [],
  todayFocusMinutes = 0,
  todaySessionsCount = 0,
  sleepingSince = null,
  todaySleepMinutes = 0,
  onStartTimer,
  onPauseTimer,
  onCancelTimer,
  onCompleteTimerEarly,
  onSelectTag,
  onStartSleep,
  onEndSleep,
}) {
  const [act, setAct] = useState(() =>
    timer.status === "idle" && sleepingSince ? 2 : 0,
  );
  const [expanded, setExpanded] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [liveNotice, setLiveNotice] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isEarlyModalOpen, setIsEarlyModalOpen] = useState(false);

  const rootRef = useRef(null);
  const atRef = useRef(null);
  const islandRef = useRef(null);
  const tapRef = useRef(null);
  const dragRef = useRef(null);
  const swipedRef = useRef(false);
  const tagInfoRef = useRef(null);
  const didMountRef = useRef(false);

  const isRunning = timer.status === "running";
  const isIdle = timer.status === "idle";

  useEffect(() => {
    if (!isRunning && !sleepingSince) return undefined;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, [isRunning, timer.targetEndTime, sleepingSince]);

  const isStopwatch = timer.mode === "stopwatch";
  const remainingMs = remainingAt(timer, nowMs);
  const elapsedMs = elapsedAt(timer, nowMs);
  const plannedSeconds = Math.max(1, timer.plannedMinutes * 60);
  const remainingSeconds = isStopwatch
    ? 0
    : Math.max(0, Math.ceil(remainingMs / 1000));
  const elapsedSeconds = isStopwatch
    ? Math.floor(elapsedMs / 1000)
    : Math.max(0, plannedSeconds - remainingSeconds);
  const displaySeconds = isStopwatch ? elapsedSeconds : remainingSeconds;
  const elapsedMinutes = Math.max(0, Math.floor(elapsedMs / 60000));
  const progressRatio = isStopwatch
    ? 0
    : Math.max(0, Math.min(1, elapsedSeconds / plannedSeconds));
  const ringOffset = (56.55 * (1 - progressRatio)).toFixed(2);

  const sleepSeconds = sleepingSince
    ? Math.max(0, Math.floor((nowMs - Date.parse(sleepingSince)) / 1000))
    : 0;

  const activeTag = tags.find((t) => t.id === timer.tagId) || tags[0];
  const activeIndex = Math.max(
    0,
    tags.findIndex((t) => t.id === activeTag?.id),
  );

  const activityKey = () => {
    const mode = ACTIVITIES[act];
    if (mode === "sleep") {
      return `${sleepingSince ? "o" : "c"}${expanded ? "e" : "c"}`;
    }
    if (mode === "session") return `m${expanded ? "e" : "c"}`;
    return `t${expanded ? "e" : "c"}`;
  };

  const currentKey = activityKey();
  const dimensions = expanded ? SIZE[currentKey] || SIZE.te : SIZE.c;

  const getAriaLabel = () => {
    const mode = ACTIVITIES[act];
    let base;
    if (mode === "timer") {
      base = `${isStopwatch ? "Đồng hồ bấm giờ" : "Đồng hồ tập trung"} ${fmtSeconds(displaySeconds)}`;
    } else if (mode === "session") {
      base = `Nhãn ${activeTag?.name || "Tập trung"}, hôm nay ${todayFocusMinutes} phút`;
    } else if (sleepingSince) {
      base = `Đang ngủ ${fmtSeconds(sleepSeconds)}`;
    } else {
      base = `Giấc ngủ hôm nay ${fmtMinutes(todaySleepMinutes)}`;
    }
    return `${base}${expanded ? ", đang mở rộng" : ""}`;
  };

  const reducedMotion = () =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;

  const nudge = (dir) => {
    const el = atRef.current;
    if (!el?.animate || reducedMotion()) return;
    el.animate(
      [
        { transform: `translateX(${dir * 14}px)` },
        { transform: `translateX(${-dir * 4}px)`, offset: 0.55 },
        { transform: "none" },
      ],
      { duration: 520, easing: "ease-out" },
    );
  };

  const switchActivity = (dir, quiet = false) => {
    setAct((prev) => (prev + dir + ACTIVITIES.length) % ACTIVITIES.length);
    setExpanded(false);
    if (!quiet) nudge(dir);
  };

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    setLiveNotice(getAriaLabel());
    // Announce only when activity, expanded state, or sleep mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act, expanded, sleepingSince]);

  const animateTagChange = () => {
    const el = tagInfoRef.current;
    if (!el?.animate || reducedMotion()) return;
    el.animate(
      [
        { opacity: 0, transform: "translateY(6px)", filter: "blur(3px)" },
        { opacity: 1, transform: "none", filter: "blur(0)" },
      ],
      { duration: 360, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" },
    );
  };

  const stepTag = (delta) => {
    if (!isIdle || tags.length <= 1) return;
    const nextIndex = (activeIndex + delta + tags.length) % tags.length;
    animateTagChange();
    onSelectTag?.(tags[nextIndex].id);
  };

  const handleTapKeyDown = (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      switchActivity(event.key === "ArrowRight" ? 1 : -1);
    } else if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setExpanded(false);
    }
  };

  const handlePointerDown = (event) => {
    if (event.button !== 0 || event.target.closest(".u459-v button")) return;
    const root = rootRef.current;
    const island = islandRef.current;
    const scale =
      root && root.offsetWidth
        ? root.getBoundingClientRect().width / root.offsetWidth
        : 1;
    dragRef.current = {
      x: event.clientX,
      k: scale || 1,
      dx: 0,
      id: event.pointerId,
      cap: false,
    };
    setPressed(true);
    setDragging(true);
    if (island) island.dataset.dragging = "true";
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    drag.dx = (event.clientX - drag.x) / drag.k;
    const offset = Math.sign(drag.dx) * Math.min(48, Math.abs(drag.dx) * 0.4);
    if (atRef.current) {
      atRef.current.style.transform = `translateX(${offset.toFixed(1)}px)`;
    }
    if (Math.abs(drag.dx) > 8) {
      setPressed(false);
      if (!drag.cap && islandRef.current?.setPointerCapture) {
        drag.cap = true;
        try {
          islandRef.current.setPointerCapture(drag.id);
        } catch {
          // Ignore pointer capture restrictions on synthetic events.
        }
      }
    }
  };

  const endDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = drag.dx;
    dragRef.current = null;
    setPressed(false);
    setDragging(false);
    if (atRef.current) atRef.current.style.transform = "";
    if (Math.abs(delta) > 36) {
      swipedRef.current = true;
      setTimeout(() => {
        swipedRef.current = false;
      }, 0);
      switchActivity(delta < 0 ? 1 : -1, true);
    }
  };

  const handleIslandClick = (event) => {
    if (event.target.closest(".u459-v button")) return;
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    setExpanded((prev) => !prev);
  };

  const focusToggleLabel = isRunning
    ? "Tạm dừng"
    : timer.status === "paused"
      ? "Tiếp tục"
      : "Bắt đầu";

  const handleTimerAction = (event, action) => {
    const btn = event.currentTarget;
    const hadFocus = document.activeElement === btn;
    action();
    if (hadFocus) {
      requestAnimationFrame(() => {
        if (!btn.closest(".u459-v")?.classList.contains("is-on")) {
          tapRef.current?.focus({ preventScroll: true });
        }
      });
    }
  };

  const handleEarlyComplete = () => {
    if (elapsedMinutes < MIN_EARLY_COMPLETE_MINUTES) {
      setIsEarlyModalOpen(true);
      return;
    }
    void onCompleteTimerEarly?.();
  };

  return (
    <>
      <div className="u459" ref={rootRef}>
        <div className={`u459-at${dragging ? " is-drag" : ""}`} ref={atRef}>
          <div
            ref={islandRef}
            className={`u459-i${pressed ? " is-press" : ""}${
              !isRunning ? " is-paused" : ""
            }`}
            style={{
              width: expanded
                ? `min(${dimensions[0]}px, 100%)`
                : `${dimensions[0]}px`,
              height: `${dimensions[1]}px`,
              borderRadius: `${dimensions[2]}px`,
            }}
            onClick={handleIslandClick}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            onPointerLeave={() => {
              if (dragRef.current && !dragRef.current.cap) endDrag();
            }}
          >
            <button
              ref={tapRef}
              type="button"
              className="u459-tap"
              aria-expanded={expanded}
              aria-label={getAriaLabel()}
              onKeyDown={handleTapKeyDown}
            />

            {/* Compact Timer */}
            <div
              className={`u459-v u459-cp${currentKey === "tc" ? " is-on" : ""}`}
              data-v="tc"
              aria-hidden={currentKey !== "tc"}
            >
              {!isStopwatch ? (
                <svg
                  className="u459-ring"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <circle
                    className="fg"
                    cx="12"
                    cy="12"
                    r="9"
                    style={{ strokeDashoffset: ringOffset }}
                  />
                </svg>
              ) : (
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#ff9f0a]"
                  aria-hidden="true"
                />
              )}
              <b className="u459-tt u459-org" aria-hidden="true">
                {fmtSeconds(displaySeconds)}
              </b>
            </div>

            {/* Expanded Timer */}
            <div
              className={`u459-v u459-xp${currentKey === "te" ? " is-on" : ""}`}
              data-v="te"
              aria-hidden={currentKey !== "te"}
            >
              <div className="u459-bs">
                <button
                  type="button"
                  tabIndex={currentKey === "te" ? 0 : -1}
                  className={`u459-cb is-org u459-pp${
                    !isRunning ? " is-paused" : ""
                  }`}
                  data-a="pause"
                  aria-label={focusToggleLabel}
                  onClick={(e) =>
                    handleTimerAction(e, () =>
                      isRunning ? onPauseTimer?.() : onStartTimer?.(),
                    )
                  }
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path className="u459-st" d="M8.5 6v12M15.5 6v12" />
                    <path
                      className="u459-fl"
                      d="M8 5.6v12.8c0 .6.6.9 1.1.6l9.9-6.4c.5-.3.5-.9 0-1.2L9.1 5c-.5-.3-1.1 0-1.1.6Z"
                    />
                  </svg>
                  <span className="sr-only">{focusToggleLabel}</span>
                </button>

                {!isIdle && (
                  <>
                    <button
                      type="button"
                      tabIndex={currentKey === "te" ? 0 : -1}
                      className="u459-cb is-grn"
                      data-a="complete"
                      aria-label="Hoàn thành sớm"
                      onClick={(e) =>
                        handleTimerAction(e, handleEarlyComplete)
                      }
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          className="u459-st"
                          d="M5.5 12.5l4.2 4.2L18.5 8"
                        />
                      </svg>
                      <span className="sr-only">Hoàn thành sớm</span>
                    </button>
                    <button
                      type="button"
                      tabIndex={currentKey === "te" ? 0 : -1}
                      className="u459-cb is-gry"
                      data-a="cancel"
                      aria-label="Hủy phiên"
                      onClick={(e) =>
                        handleTimerAction(e, () => onCancelTimer?.())
                      }
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path className="u459-st" d="M7.5 7.5l9 9M16.5 7.5l-9 9" />
                      </svg>
                      <span className="sr-only">Hủy</span>
                    </button>
                  </>
                )}
              </div>

              <div className="u459-tr" aria-hidden="true">
                <small>{activeTag?.name || "Tập trung"}</small>
                <b className="u459-tt u459-org">
                  {fmtSeconds(displaySeconds)}
                </b>
              </div>
            </div>

            {/* Compact Session / Tag */}
            <div
              className={`u459-v u459-cp${currentKey === "mc" ? " is-on" : ""}`}
              data-v="mc"
              aria-hidden={currentKey !== "mc"}
            >
              <span
                className={`u459-art${activeIndex % 2 === 1 ? " is-b" : ""}`}
                aria-hidden="true"
              />
              <span className="u459-eq" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </div>

            {/* Expanded Session / Tag */}
            <div
              className={`u459-v u459-mx${currentKey === "me" ? " is-on" : ""}`}
              data-v="me"
              aria-hidden={currentKey !== "me"}
            >
              <div className="u459-mt">
                <span
                  className={`u459-art is-lg${
                    activeIndex % 2 === 1 ? " is-b" : ""
                  }`}
                  aria-hidden="true"
                />
                <span className="u459-mi" ref={tagInfoRef}>
                  <b>{activeTag?.name || "Tập trung"}</b>
                  <small>
                    Hôm nay: {todayFocusMinutes}p · {todaySessionsCount} phiên
                  </small>
                </span>
                <span className="u459-eq" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              </div>

              <div className="u459-pg" aria-hidden="true">
                <small className="u459-p0">{fmtSeconds(elapsedSeconds)}</small>
                <span className="u459-bar">
                  <i
                    style={{
                      "--u459-p": `${(progressRatio * 100).toFixed(2)}%`,
                    }}
                  />
                </span>
                <small className="u459-p1">
                  {isStopwatch ? "Bấm giờ" : `-${fmtSeconds(remainingSeconds)}`}
                </small>
              </div>

              <div className="u459-ctl">
                <button
                  type="button"
                  tabIndex={currentKey === "me" ? 0 : -1}
                  disabled={!isIdle || tags.length <= 1}
                  data-a="prev"
                  aria-label="Nhãn trước"
                  onClick={() => stepTag(-1)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      className="u459-fl"
                      d="M3.5 6.6v10.8c0 .6.6.9 1.1.6l7.4-5.2v4.6c0 .6.6.9 1.1.6l7.6-5.4c.4-.3.4-.9 0-1.2L13.1 6c-.5-.3-1.1 0-1.1.6v4.6L4.6 6c-.5-.3-1.1 0-1.1.6Z"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  tabIndex={currentKey === "me" ? 0 : -1}
                  data-a="play"
                  className="is-big"
                  aria-label={isRunning ? "Tạm dừng đồng hồ" : "Chạy đồng hồ"}
                  onClick={() =>
                    isRunning ? onPauseTimer?.() : onStartTimer?.()
                  }
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      className="u459-fl"
                      d={
                        isRunning
                          ? "M7 5h3.2v14H7zM13.8 5H17v14h-3.2z"
                          : "M8 5.6v12.8c0 .6.6.9 1.1.6l9.9-6.4c.5-.3.5-.9 0-1.2L9.1 5c-.5-.3-1.1 0-1.1.6Z"
                      }
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  tabIndex={currentKey === "me" ? 0 : -1}
                  disabled={!isIdle || tags.length <= 1}
                  data-a="next"
                  aria-label="Nhãn tiếp theo"
                  onClick={() => stepTag(1)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      className="u459-fl"
                      d="M3.5 6.6v10.8c0 .6.6.9 1.1.6l7.4-5.2v4.6c0 .6.6.9 1.1.6l7.6-5.4c.4-.3.4-.9 0-1.2L13.1 6c-.5-.3-1.1 0-1.1.6v4.6L4.6 6c-.5-.3-1.1 0-1.1.6Z"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* Compact Sleep (Awake) */}
            <div
              className={`u459-v u459-cp${currentKey === "cc" ? " is-on" : ""}`}
              data-v="cc"
              aria-hidden={currentKey !== "cc"}
            >
              <span className="u459-av" aria-hidden="true">
                <Moon size={13} />
              </span>
              <Sun className="u459-ph is-ring" aria-hidden="true" />
            </div>

            {/* Expanded Sleep (Awake) */}
            <div
              className={`u459-v u459-xp${currentKey === "ce" ? " is-on" : ""}`}
              data-v="ce"
              aria-hidden={currentKey !== "ce"}
            >
              <div className="u459-who">
                <span className="u459-av is-lg" aria-hidden="true">
                  <Moon size={22} />
                </span>
                <span className="u459-wt">
                  <small>Giấc ngủ hôm nay</small>
                  <b>{fmtMinutes(todaySleepMinutes)}</b>
                </span>
              </div>
              <div className="u459-bs">
                <button
                  type="button"
                  tabIndex={currentKey === "ce" ? 0 : -1}
                  className="u459-cb is-gry"
                  aria-label="Quay lại đồng hồ"
                  onClick={() => {
                    setAct(0);
                    setExpanded(true);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path className="u459-st" d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
                <button
                  type="button"
                  tabIndex={currentKey === "ce" ? 0 : -1}
                  className="u459-cb is-grn"
                  aria-label="Đi ngủ ngay"
                  onClick={(e) => handleTimerAction(e, () => onStartSleep?.())}
                >
                  <Moon size={20} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Compact Sleep (Sleeping) */}
            <div
              className={`u459-v u459-cp${currentKey === "oc" ? " is-on" : ""}`}
              data-v="oc"
              aria-hidden={currentKey !== "oc"}
            >
              <Moon className="u459-ph" aria-hidden="true" />
              <b className="u459-ct u459-grn" aria-hidden="true">
                {fmtSeconds(sleepSeconds)}
              </b>
            </div>

            {/* Expanded Sleep (Sleeping) */}
            <div
              className={`u459-v u459-xp${currentKey === "oe" ? " is-on" : ""}`}
              data-v="oe"
              aria-hidden={currentKey !== "oe"}
            >
              <div className="u459-who">
                <span className="u459-av is-lg" aria-hidden="true">
                  <Moon size={22} />
                </span>
                <span className="u459-wt">
                  <b>Đang ngủ</b>
                  <small className="u459-ct u459-grn">
                    {fmtSeconds(sleepSeconds)}
                  </small>
                </span>
              </div>
              <div className="u459-bs">
                <button
                  type="button"
                  tabIndex={currentKey === "oe" ? 0 : -1}
                  className="u459-cb is-red"
                  aria-label="Thức dậy ngay"
                  onClick={(e) => handleTimerAction(e, () => onEndSleep?.())}
                >
                  <Sun size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
        <p className="u459-live" role="status">
          {liveNotice}
        </p>
      </div>

      {isEarlyModalOpen && (
        <Modal
          label="Hoàn thành sớm"
          onClose={() => setIsEarlyModalOpen(false)}
          centered
        >
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-zinc-200 bg-white p-5 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <h2 className="text-base font-bold">Chưa đủ 5 phút</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              Phiên hiện tại mới chạy được {elapsedMinutes} phút (cần tối thiểu{" "}
              {MIN_EARLY_COMPLETE_MINUTES} phút để lưu kết quả). Bạn muốn tiếp
              tục hay hủy phiên này?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEarlyModalOpen(false)}
                className="inline-flex min-h-10 items-center rounded-xl border border-zinc-300 px-3.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              >
                Tiếp tục
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEarlyModalOpen(false);
                  void onCancelTimer?.();
                }}
                className="inline-flex min-h-10 items-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500"
              >
                Hủy phiên
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
