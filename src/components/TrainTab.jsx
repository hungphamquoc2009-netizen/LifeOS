import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  BarChart3,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Dumbbell,
  Flag,
  Flame,
  Lock,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  Shield,
  Sparkles,
  Square,
  Sun,
  Tag,
  Timer,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { elapsedAt, remainingAt } from "../store/focus.js";
import {
  stopAmbientSound,
  setAmbientVolume,
  startAmbientSound,
} from "../utils/ambientSound.js";
import {
  formatDateKey,
  formatDisplayDate,
  getLastNDaysKeys,
  getLogicalDateKey,
  getWeekdayShort,
} from "../utils/dateUtils.js";
import { MIN_EARLY_COMPLETE_MINUTES } from "../utils/gameMath.js";
import { playTimerDone } from "../utils/sound.js";
import { requestScreenWakeLock } from "../utils/wakeLock.js";
import {
  computeMonthlySummary,
  computeWeeklySummary,
} from "../utils/weeklySummary.js";
import { getWorkoutHeatmap, getWorkoutRecords } from "../utils/workoutStats.js";
import { StrictAbortModal } from "./DisciplineSection.jsx";
import FlipFocusTimer from "./FlipFocusTimer.jsx";
import Modal from "./Modal.jsx";
import ScheduleFeatureTabs from "./ScheduleFeatureTabs.jsx";

const PRESETS = [15, 25, 50, 90];
const STAT_TYPES = [
  { value: "INT", label: "Trí tuệ" },
  { value: "STR", label: "Thể lực" },
  { value: "DIS", label: "Kỷ luật" },
];
const WORKOUT_UNITS = ["cái", "phút", "km"];
const AMBIENT_MODES = [
  { value: "off", label: "Tắt" },
  { value: "rain", label: "Mưa" },
  { value: "brown", label: "Ồn nâu" },
];

const clockFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatDuration(minutes) {
  const safe = Math.max(0, Math.round(minutes || 0));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}p`;
  if (mins === 0) return `${hours}g`;
  return `${hours}g ${mins}p`;
}

function formatMoney(value) {
  return `${Number(value || 0).toLocaleString("vi-VN")}₫`;
}

function shiftMonthKey(monthKey, delta) {
  const [year, month] = monthKey.split("-").map(Number);
  const d = new Date(year, month - 1 + delta, 1, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function ExamTrendChart({ entries }) {
  if (entries.length < 2) return null;
  const recent = [...entries]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-10);
  const width = 260;
  const height = 74;
  const padX = 12;
  const padY = 10;
  const points = recent.map((item, idx) => {
    const pct = Math.min(100, Math.max(0, (100 * item.score) / item.maxScore));
    const x =
      recent.length === 1
        ? width / 2
        : padX + (idx / (recent.length - 1)) * (width - padX * 2);
    const y = padY + ((100 - pct) / 100) * (height - padY * 2);
    return { x, y, pct: Math.round(pct), id: item.id };
  });
  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <div className="u213-row rounded-2xl border p-3">
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold u213-muted">
        <span>Xu hướng điểm (%)</span>
        <span className="font-mono">{points.at(-1).pct}% gần nhất</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-16 w-full overflow-visible"
        role="img"
        aria-label="Biểu đồ xu hướng điểm luyện đề"
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke="#8b5cf6"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {points.map((pt) => (
          <circle
            key={pt.id}
            cx={pt.x}
            cy={pt.y}
            r="3.2"
            fill="#8b5cf6"
          />
        ))}
      </svg>
    </div>
  );
}

export default function TrainTab({
  subTabTarget,
  state,
  strictMode: strictModeProp,
  vaultLocked = false,
  timer,
  todayKey,
  todayLog,
  onStartTimer,
  onPauseTimer,
  onCancelTimer,
  onCompleteTimerEarly,
  onSetTimerConfig,
  onExtendTimer,
  onSetTimerTag,
  onSetTimerMode,
  onSetTimerDeadline,
  onAddTag,
  onDeleteTag,
  onStartSleep,
  onEndSleep,
  onAddWorkout,
  onSaveWorkout,
  onDeleteWorkout,
  onSaveExamLog,
  onDeleteExamLog,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customMinutes, setCustomMinutes] = useState(
    String(timer.plannedMinutes),
  );
  const [showCustomDuration, setShowCustomDuration] = useState(false);
  const [showDeadlinePicker, setShowDeadlinePicker] = useState(false);
  const [showAmbientPicker, setShowAmbientPicker] = useState(false);
  const [showAddTag, setShowAddTag] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagStat, setNewTagStat] = useState("INT");
  const [isEarlyModalOpen, setIsEarlyModalOpen] = useState(false);
  const [isAbortModalOpen, setIsAbortModalOpen] = useState(false);
  const [breakTimer, setBreakTimer] = useState(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const prevBreakStatusRef = useRef(null);

  const [ambientMode, setAmbientMode] = useState("off");
  const [ambientVol, setAmbientVol] = useState(35);
  const ambientVolumeRef = useRef(ambientVol);
  const prevTimerStatusRef = useRef(timer.status);
  const previousCountdownEnd = useRef(null);
  const [completedCountdown, setCompletedCountdown] = useState(null);

  const [editingWorkout, setEditingWorkout] = useState(null);
  const [workoutName, setWorkoutName] = useState("");
  const [workoutValue, setWorkoutValue] = useState("");
  const [workoutUnit, setWorkoutUnit] = useState("cái");
  const [workoutError, setWorkoutError] = useState("");

  const [summaryMode, setSummaryMode] = useState("week");
  const [pickedMonthKey, setPickedMonthKey] = useState(null);
  const selectedMonthKey = pickedMonthKey ?? todayKey.slice(0, 7);

  const [showExamForm, setShowExamForm] = useState(false);
  const [examSubjectFilter, setExamSubjectFilter] = useState("all");
  const [editingExamId, setEditingExamId] = useState(null);
  const [examSubject, setExamSubject] = useState("");
  const [examTitle, setExamTitle] = useState("");
  const [examScore, setExamScore] = useState("");
  const [examMaxScore, setExamMaxScore] = useState("10");
  const [examDateKey, setExamDateKey] = useState(() => formatDateKey(new Date()));
  const [examMistakeNote, setExamMistakeNote] = useState("");
  const [examError, setExamError] = useState("");

  useEffect(() => {
    setCustomMinutes(String(timer.plannedMinutes));
  }, [timer.plannedMinutes]);

  const sleepingSince = state.profile?.sleepingSince;
  const isBreakRunning = breakTimer?.status === "running";
  const shouldKeepAwake = timer.status === "running" || isBreakRunning;

  useEffect(() => {
    if (timer.status === "running") {
      setBreakTimer(null);
    }
  }, [timer.status]);

  useEffect(() => {
    const prev = prevBreakStatusRef.current;
    const current = breakTimer?.status ?? null;
    prevBreakStatusRef.current = current;
    if (prev === "running" && current === "done") {
      playTimerDone(state.settings.soundEnabled);
    }
  }, [breakTimer?.status, state.settings.soundEnabled]);

  useEffect(() => {
    if (timer.status !== "running" && !sleepingSince && !isBreakRunning) {
      return undefined;
    }
    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      setBreakTimer((prev) => {
        if (!prev || prev.status !== "running") return prev;
        if (current >= prev.targetEndTime) {
          return {
            ...prev,
            status: "done",
            targetEndTime: null,
            remainingMs: 0,
          };
        }
        return prev;
      });
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [
    timer.status,
    timer.targetEndTime,
    timer.startedAt,
    sleepingSince,
    isBreakRunning,
    breakTimer?.targetEndTime,
  ]);

  useEffect(() => {
    if (!shouldKeepAwake) {
      setWakeLockActive(false);
      return undefined;
    }
    let cancelled = false;
    let currentLock = null;

    const acquire = async () => {
      const previous = currentLock;
      currentLock = null;
      if (previous) {
        await previous.release?.().catch(() => {});
      }
      const lock = await requestScreenWakeLock().catch(() => null);
      if (cancelled) {
        await lock?.release?.().catch(() => {});
        return;
      }
      currentLock = lock;
      setWakeLockActive(Boolean(lock?.active));
    };

    const handleVisibility = () => {
      if (!document.hidden && !cancelled) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      setWakeLockActive(false);
      if (currentLock) {
        const toRelease = currentLock;
        currentLock = null;
        void toRelease.release?.().catch(() => {});
      }
    };
  }, [shouldKeepAwake]);

  useEffect(() => {
    if (ambientMode === "off") {
      stopAmbientSound();
      return undefined;
    }
    startAmbientSound(ambientMode, ambientVolumeRef.current / 100);
    return undefined;
  }, [ambientMode]);

  useEffect(() => {
    const prev = prevTimerStatusRef.current;
    prevTimerStatusRef.current = timer.status;
    if (prev !== "idle" && timer.status === "idle" && ambientMode !== "off") {
      setAmbientMode("off");
      stopAmbientSound();
    }
  }, [timer.status, ambientMode]);

  useEffect(() => () => stopAmbientSound(), []);

  const isStopwatch = timer.mode === "stopwatch";
  const isIdle = timer.status === "idle";
  const strictMode = strictModeProp ?? state?.settings?.strictMode ?? true;
  const { status: timerStatus, targetEndTime, plannedMinutes } = timer;
  const {
    dailyLogs,
    settings: { resetHour },
  } = state;

  useLayoutEffect(() => {
    const previousEnd = previousCountdownEnd.current;
    previousCountdownEnd.current =
      !isStopwatch && timerStatus === "running" ? targetEndTime : null;
    if (!isIdle || isStopwatch) {
      setCompletedCountdown(null);
    } else if (previousEnd !== null) {
      // The store saves natural countdown completions at the original deadline.
      const end = new Date(previousEnd);
      const day = getLogicalDateKey(end, resetHour);
      const session = dailyLogs[day]?.focusSessions?.find(
        (item) =>
          item.isComplete &&
          item.minutes === plannedMinutes &&
          item.completedAt === end.toISOString(),
      );
      if (session) setCompletedCountdown(session);
    }
  }, [
    dailyLogs,
    isIdle,
    isStopwatch,
    plannedMinutes,
    resetHour,
    targetEndTime,
    timerStatus,
  ]);

  const completion =
    isIdle && !isStopwatch && completedCountdown?.minutes === plannedMinutes
      ? completedCountdown.id
      : null;
  const currentElapsedMs = elapsedAt(timer, nowMs);
  const plannedMs = Math.max(1, timer.plannedMinutes * 60000);
  const remainingMs = Math.min(plannedMs, remainingAt(timer, nowMs));
  const elapsedMinutes = Math.max(0, Math.floor(currentElapsedMs / 60000));
  const displaySeconds = isStopwatch
    ? Math.floor(currentElapsedMs / 1000)
    : completion === null
      ? Math.ceil(remainingMs / 1000)
      : 0;
  const progress =
    completion === null ? Math.min(1, remainingMs / plannedMs) : 0;

  const tags = state.tags || [];
  const activeTag = tags.find((tag) => tag.id === timer.tagId) || tags[0];
  const openDeadlines = useMemo(
    () => (state.deadlines || []).filter((item) => !item.completed),
    [state.deadlines],
  );
  const linkedDeadline = (state.deadlines || []).find(
    (item) => item.id === timer.deadlineId,
  );
  function setTimerMinutes(minutes) {
    setCompletedCountdown(null);
    void onSetTimerConfig(minutes);
  }

  const applyCustomMinutes = (event) => {
    event.preventDefault();
    const mins = Number(customMinutes);
    if (!Number.isInteger(mins) || mins < 1 || mins > 180) return;
    setTimerMinutes(mins);
    setShowCustomDuration(false);
  };

  const submitTag = async (event) => {
    event.preventDefault();
    if (!newTagName.trim()) return;
    const ok = await onAddTag(newTagName.trim(), newTagStat);
    if (ok) {
      setNewTagName("");
      setShowAddTag(false);
    }
  };

  const handleEarlyComplete = () => {
    if (elapsedMinutes < MIN_EARLY_COMPLETE_MINUTES) {
      setIsEarlyModalOpen(true);
      return;
    }
    void onCompleteTimerEarly();
  };

  const requestCancelTimer = () => {
    if (strictMode && (timerStatus === "running" || timerStatus === "paused")) {
      setIsAbortModalOpen(true);
      return;
    }
    void onCancelTimer?.();
  };

  const startBreak = (minutes) => {
    const durationMs = minutes * 60000;
    const now = Date.now();
    setNowMs(now);
    setBreakTimer({
      durationMinutes: minutes,
      status: "running",
      targetEndTime: now + durationMs,
      remainingMs: durationMs,
    });
  };

  const toggleBreakPause = () => {
    const now = Date.now();
    setNowMs(now);
    setBreakTimer((prev) => {
      if (!prev || prev.status === "done") return prev;
      if (prev.status === "running") {
        return {
          ...prev,
          status: "paused",
          targetEndTime: null,
          remainingMs: Math.max(0, prev.targetEndTime - now),
        };
      }
      return {
        ...prev,
        status: "running",
        targetEndTime: now + prev.remainingMs,
      };
    });
  };

  const resetWorkoutForm = () => {
    setEditingWorkout(null);
    setWorkoutName("");
    setWorkoutValue("");
    setWorkoutUnit("cái");
    setWorkoutError("");
  };

  const submitWorkout = async (event) => {
    event.preventDefault();
    const numeric = Number(workoutValue);
    if (
      !workoutName.trim() ||
      !Number.isInteger(numeric) ||
      numeric <= 0 ||
      !workoutUnit.trim()
    ) {
      setWorkoutError("Nhập tên bài tập và số lượng nguyên dương.");
      return;
    }
    setWorkoutError("");
    const draft = {
      name: workoutName.trim(),
      value: numeric,
      unit: workoutUnit.trim(),
    };
    const ok = editingWorkout
      ? await onSaveWorkout?.(editingWorkout.dayKey, editingWorkout.id, draft)
      : await onAddWorkout(draft);
    if (ok) resetWorkoutForm();
  };

  const resetExamForm = () => {
    setEditingExamId(null);
    setExamSubject("");
    setExamTitle("");
    setExamScore("");
    setExamMaxScore("10");
    setExamDateKey(formatDateKey(new Date()));
    setExamMistakeNote("");
    setExamError("");
  };

  const submitExam = async (event) => {
    event.preventDefault();
    const scoreNum = Number(examScore);
    const maxNum = Number(examMaxScore);
    if (
      !examSubject.trim() ||
      !examTitle.trim() ||
      !Number.isFinite(scoreNum) ||
      scoreNum < 0 ||
      !Number.isFinite(maxNum) ||
      maxNum <= 0 ||
      scoreNum > maxNum
    ) {
      setExamError("Kiểm tra môn, tên đề và điểm hợp lệ (0 ≤ điểm ≤ tối đa).");
      return;
    }
    setExamError("");
    const ok = await onSaveExamLog?.(editingExamId, {
      subject: examSubject.trim(),
      title: examTitle.trim(),
      score: scoreNum,
      maxScore: maxNum,
      dateKey: examDateKey,
      mistakeNote: examMistakeNote.trim(),
    });
    if (ok) {
      resetExamForm();
      setShowExamForm(false);
    }
  };

  const last7Keys = useMemo(() => getLastNDaysKeys(7, todayKey), [todayKey]);
  const sleepDays = useMemo(
    () =>
      last7Keys.map((key) => ({
        key,
        label: getWeekdayShort(key),
        minutes: state.dailyLogs?.[key]?.sleepMinutes ?? 0,
      })),
    [last7Keys, state.dailyLogs],
  );
  const maxSleep = Math.max(480, ...sleepDays.map((d) => d.minutes));

  const recentWorkouts = useMemo(
    () =>
      [...last7Keys]
        .reverse()
        .map((key) => ({
          key,
          items: [...(state.dailyLogs?.[key]?.workouts || [])].reverse(),
        }))
        .filter((group) => group.items.length > 0),
    [last7Keys, state.dailyLogs],
  );

  const workoutRecords = useMemo(
    () => getWorkoutRecords(state.dailyLogs).slice(0, 6),
    [state.dailyLogs],
  );
  const workoutHeatmap = useMemo(
    () => getWorkoutHeatmap(state.dailyLogs, todayKey, 12),
    [state.dailyLogs, todayKey],
  );

  const examLogs = useMemo(() => state.examLogs || [], [state.examLogs]);
  const examSubjects = useMemo(
    () => [...new Set(examLogs.map((item) => item.subject))].sort(),
    [examLogs],
  );
  const filteredExams = useMemo(
    () =>
      [...examLogs]
        .filter(
          (item) =>
            examSubjectFilter === "all" || item.subject === examSubjectFilter,
        )
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    [examLogs, examSubjectFilter],
  );

  const weeklySummary = useMemo(
    () => computeWeeklySummary(state, todayKey),
    [state, todayKey],
  );
  const monthlySummary = useMemo(
    () => computeMonthlySummary(state, selectedMonthKey),
    [state, selectedMonthKey],
  );

  const breakRemainingMs = breakTimer
    ? breakTimer.status === "running"
      ? Math.max(0, breakTimer.targetEndTime - nowMs)
      : breakTimer.remainingMs
    : 0;
  const breakSeconds = Math.ceil(breakRemainingMs / 1000);
  const breakMinStr = String(Math.floor(breakSeconds / 60)).padStart(2, "0");
  const breakSecStr = String(breakSeconds % 60).padStart(2, "0");

  const sessionsToday = [...(todayLog.focusSessions || [])].reverse();
  const completeButtonLabel = isStopwatch ? "Lưu phiên" : "Hoàn thành sớm";

  const focusContent = (
    <div className="space-y-4 u213-section">
      {breakTimer && (
        <section
          aria-label="Đồng hồ nghỉ ngắn"
          className="u213-row space-y-2.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-950 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-100"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold">
              <Coffee
                className="h-4 w-4 text-emerald-600 dark:text-emerald-300"
                aria-hidden="true"
              />
              Nghỉ ngắn ({breakTimer.durationMinutes}p)
            </span>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              {breakTimer.status === "done"
                ? "Đã hết giờ nghỉ"
                : breakTimer.status === "paused"
                  ? "Đã tạm dừng"
                  : "Đang nghỉ"}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <time
              role="timer"
              aria-label={`Thời gian nghỉ còn lại ${Math.floor(breakSeconds / 60)} phút ${breakSeconds % 60} giây`}
              className="font-mono text-2xl font-extrabold tracking-tight"
            >
              {breakMinStr}:{breakSecStr}
            </time>
            <div className="flex items-center gap-1.5">
              {breakTimer.status !== "done" && (
                <button
                  type="button"
                  onClick={toggleBreakPause}
                  className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-bold"
                >
                  {breakTimer.status === "running" ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Tạm dừng
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Tiếp tục
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setBreakTimer(null)}
                className="inline-flex min-h-8 items-center gap-1 rounded-xl bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                Kết thúc nghỉ
              </button>
            </div>
          </div>
        </section>
      )}

      {isIdle && (
        <div
          role="group"
          aria-label="Chế độ đồng hồ"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border u213-divider p-1"
        >
          {[
            ["countdown", "Đếm ngược"],
            ["stopwatch", "Bấm giờ"],
          ].map(([modeKey, label]) => (
            <button
              key={modeKey}
              type="button"
              aria-pressed={(timer.mode || "countdown") === modeKey}
              onClick={() => onSetTimerMode?.(modeKey)}
              className={`min-h-9 rounded-xl text-xs font-bold ${
                (timer.mode || "countdown") === modeKey
                  ? "bg-violet-600 text-white dark:bg-violet-500"
                  : "u213-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {strictMode && (
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300">
            <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
            Chế độ Siết
          </span>
        </div>
      )}

      <FlipFocusTimer
        seconds={displaySeconds}
        progress={progress}
        status={timerStatus}
        isStopwatch={isStopwatch}
        completion={completion}
        sessionCount={sessionsToday.length}
        onToggle={() => {
          if (timerStatus === "running") {
            onPauseTimer();
          } else {
            setBreakTimer(null);
            onStartTimer();
          }
        }}
        onReset={() => {
          if (completion !== null) setCompletedCountdown(null);
          else requestCancelTimer();
        }}
        onComplete={handleEarlyComplete}
        context={
          (activeTag || linkedDeadline) && (
            <div className="u100-context">
              {activeTag && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold u213-muted">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: activeTag.color }}
                    aria-hidden="true"
                  />
                  {activeTag.name}
                </span>
              )}
              {linkedDeadline && (
                <span className="max-w-full break-words text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                  {linkedDeadline.title}
                </span>
              )}
            </div>
          )
        }
        configuration={
          !isStopwatch && (
            <div className="u100-config space-y-2.5">
              <div
                className="u100-presets"
                role="group"
                aria-label="Thời lượng (phút)"
              >
                {isIdle &&
                  PRESETS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      aria-pressed={plannedMinutes === minutes}
                      onClick={() => setTimerMinutes(minutes)}
                    >
                      {minutes}p
                    </button>
                  ))}
                <button
                  type="button"
                  className="u100-more"
                  onClick={() => onExtendTimer()}
                  disabled={plannedMinutes >= 180}
                >
                  +1 phút
                </button>
                {isIdle && (
                  <button
                    type="button"
                    className="u100-more"
                    aria-expanded={showCustomDuration}
                    onClick={() => setShowCustomDuration((prev) => !prev)}
                  >
                    Tùy chỉnh
                  </button>
                )}
              </div>
              {isIdle && showCustomDuration && (
                <form onSubmit={applyCustomMinutes} className="flex gap-2">
                  <input
                    type="number"
                    min="1"
                    max="180"
                    step="1"
                    aria-label="Số phút tùy chỉnh"
                    value={customMinutes}
                    onChange={(e) => setCustomMinutes(e.target.value)}
                    className="u213-control min-w-0 flex-1 rounded-xl px-3 py-1.5 font-mono text-xs"
                    placeholder="1–180 phút"
                  />
                  <button
                    type="submit"
                    className="u213-control rounded-xl px-3 text-xs font-bold"
                  >
                    Đặt
                  </button>
                </form>
              )}
            </div>
          )
        }
      />

      {wakeLockActive && (
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Sun className="h-3 w-3" aria-hidden="true" />
            Đang giữ sáng màn hình
          </span>
        </div>
      )}

      {isIdle && !breakTimer && (
        <div
          role="group"
          aria-label="Nghỉ ngắn"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-xs transition-colors ${
            completion !== null
              ? "border-emerald-500/45 bg-emerald-500/10 text-emerald-900 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-100"
              : "u213-row"
          }`}
        >
          <span className="font-semibold">
            {completion !== null ? "Nghỉ ngắn sau phiên:" : "Nghỉ ngắn:"}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => startBreak(5)}
              className={`min-h-8 rounded-xl px-3 font-mono text-xs font-bold ${
                completion !== null
                  ? "bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                  : "u213-control"
              }`}
            >
              5p
            </button>
            <span aria-hidden="true" className="u213-muted">
              ·
            </span>
            <button
              type="button"
              onClick={() => startBreak(10)}
              className={`min-h-8 rounded-xl px-3 font-mono text-xs font-bold ${
                completion !== null
                  ? "bg-emerald-600 text-white hover:bg-emerald-500 dark:bg-emerald-500 dark:text-zinc-950"
                  : "u213-control"
              }`}
            >
              10p
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2 border-t u213-divider pt-3">
        <div className="flex flex-wrap gap-1.5">
          {isIdle && openDeadlines.length > 0 && (
            <button
              type="button"
              aria-expanded={showDeadlinePicker}
              onClick={() => setShowDeadlinePicker((prev) => !prev)}
              className={`inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                showDeadlinePicker || linkedDeadline
                  ? "border-violet-600 bg-violet-500/10 text-violet-700 dark:border-violet-400 dark:text-violet-300"
                  : "u213-control"
              }`}
            >
              <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {linkedDeadline ? linkedDeadline.title : "Gắn Deadline"}
              </span>
            </button>
          )}
          <button
            type="button"
            aria-expanded={showAmbientPicker}
            onClick={() => setShowAmbientPicker((prev) => !prev)}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              showAmbientPicker || ambientMode !== "off"
                ? "border-violet-600 bg-violet-500/10 text-violet-700 dark:border-violet-400 dark:text-violet-300"
                : "u213-control"
            }`}
          >
            <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {ambientMode !== "off"
                ? `Âm thanh: ${AMBIENT_MODES.find((opt) => opt.value === ambientMode)?.label}`
                : "Âm thanh"}
            </span>
          </button>
        </div>

        {showDeadlinePicker && isIdle && openDeadlines.length > 0 && (
          <div className="u213-row space-y-1.5 rounded-2xl border p-2.5">
            <label className="flex items-center gap-1.5 text-xs font-bold u213-muted">
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              Gắn với Deadline (tùy chọn)
            </label>
            <select
              aria-label="Gắn với Deadline"
              value={timer.deadlineId || ""}
              onChange={(e) => onSetTimerDeadline?.(e.target.value || null)}
              className="u213-control w-full rounded-xl px-2.5 py-2 text-xs"
            >
              <option value="">Không gắn deadline</option>
              {openDeadlines.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} ({formatDisplayDate(item.dueDate, true)})
                </option>
              ))}
            </select>
          </div>
        )}

        {showAmbientPicker && (
          <div className="u213-row space-y-2 rounded-2xl border p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold u213-muted">
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Âm thanh nền offline
              </span>
              <div className="flex gap-1">
                {AMBIENT_MODES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={ambientMode === opt.value}
                    onClick={() => setAmbientMode(opt.value)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      ambientMode === opt.value
                        ? "bg-violet-600 text-white dark:bg-violet-500"
                        : "u213-control"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {ambientMode !== "off" && (
              <label className="flex items-center gap-2 text-xs u213-muted">
                <span>Âm lượng</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={ambientVol}
                  aria-label="Âm lượng âm thanh nền"
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    ambientVolumeRef.current = next;
                    setAmbientVol(next);
                    setAmbientVolume(next / 100);
                  }}
                  className="flex-1 cursor-pointer accent-violet-500"
                />
                <span className="w-8 text-right font-mono">{ambientVol}%</span>
              </label>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t u213-divider pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold u213-muted">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            Nhãn tập trung
          </span>
          <div className="flex items-center gap-1.5">
            {tags.length > 1 && (
              <button
                type="button"
                aria-pressed={editingTags}
                onClick={() => setEditingTags((prev) => !prev)}
                className="u213-control inline-flex h-8 items-center rounded-xl px-2.5 text-xs font-semibold"
              >
                {editingTags ? "Xong" : "Sửa"}
              </button>
            )}
            {isIdle && (
              <button
                type="button"
                onClick={() => setShowAddTag((prev) => !prev)}
                className="u213-control inline-flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Thêm nhãn
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => {
            const selected = tag.id === timer.tagId;
            return (
              <div
                key={tag.id}
                className="inline-flex items-center gap-1 rounded-xl border u213-divider px-1.5 py-1"
              >
                <button
                  type="button"
                  disabled={!isIdle}
                  aria-pressed={selected}
                  onClick={() => onSetTimerTag(tag.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ${
                    selected ? "u213-ink font-bold" : "u213-muted"
                  } disabled:opacity-70`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: tag.color }}
                    aria-hidden="true"
                  />
                  {tag.name}
                </button>
                {editingTags && tags.length > 1 && (isIdle || !selected) && (
                  <button
                    type="button"
                    aria-label={`Xóa nhãn ${tag.name}`}
                    onClick={() => {
                      if (tags.length <= 2) setEditingTags(false);
                      onDeleteTag(tag.id);
                    }}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg u213-muted hover:text-rose-500"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showAddTag && isIdle && (
          <form
            onSubmit={submitTag}
            className="flex flex-wrap items-center gap-2 rounded-2xl border u213-divider p-2.5"
          >
            <input
              type="text"
              aria-label="Tên nhãn mới"
              placeholder="Tên nhãn..."
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              maxLength={40}
              required
              className="u213-control min-w-0 flex-1 rounded-xl px-2.5 py-1.5 text-xs"
            />
            <select
              aria-label="Nhóm nhãn"
              value={newTagStat}
              onChange={(e) => setNewTagStat(e.target.value)}
              className="u213-control rounded-xl px-2 py-1.5 text-xs"
            >
              {STAT_TYPES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <button type="submit" className="u213-add min-h-8 px-3 text-xs">
              Lưu
            </button>
          </form>
        )}
      </div>

      <div className="space-y-2 border-t u213-divider pt-3">
        <div className="flex items-center justify-between text-xs font-bold u213-muted">
          <span>Phiên hôm nay</span>
          <span className="font-mono">
            {formatDuration(todayLog.focusMinutes)}
          </span>
        </div>
        {sessionsToday.length ? (
          <ul className="space-y-1.5">
            {sessionsToday.map((session) => (
              <li
                key={session.id}
                className="u213-row flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2 font-semibold u213-ink">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: session.color || "#8b5cf6" }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{session.tagName || "Tập trung"}</span>
                </span>
                <span className="shrink-0 font-mono u213-muted">
                  {session.minutes}p ·{" "}
                  {clockFormat.format(new Date(session.completedAt))}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs u213-muted">
            Chưa có phiên tập trung nào hôm nay.
          </p>
        )}
      </div>
    </div>
  );

  const bodyContent = (
    <div className="space-y-4 u213-section">
      <section aria-labelledby="sleep-card-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="sleep-card-heading"
              className="flex items-center gap-1.5 text-sm font-bold u213-ink"
            >
              <Moon className="h-4 w-4 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
              Giấc ngủ hôm nay
            </h2>
            <p className="text-xs u213-muted">
              {sleepingSince
                ? `Đang ngủ từ ${clockFormat.format(new Date(sleepingSince))}`
                : `Đã ngủ: ${formatDuration(todayLog.sleepMinutes)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => (sleepingSince ? onEndSleep() : onStartSleep())}
            className={
              sleepingSince
                ? "inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 text-xs font-bold text-amber-800 dark:text-amber-200"
                : "u213-add"
            }
          >
            {sleepingSince ? (
              <>
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                Thức dậy
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                Bắt đầu đi ngủ
              </>
            )}
          </button>
        </div>

        <div
          className="u213-chart"
          role="group"
          aria-label="Biểu đồ giấc ngủ 7 ngày"
        >
          {sleepDays.map((day) => (
            <div key={day.key} className="u213-chart-day text-center">
              <span className="font-mono text-[10px] u213-muted">
                {day.minutes > 0 ? `${(day.minutes / 60).toFixed(1)}g` : "–"}
              </span>
              <span className="u213-bar-track" aria-hidden="true">
                <span
                  className="u213-bar"
                  style={{
                    height: `${Math.round((100 * day.minutes) / maxSleep)}%`,
                  }}
                />
              </span>
              <span>{day.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="workout-card-heading"
        className="space-y-3 border-t u213-divider pt-3"
      >
        <h2
          id="workout-card-heading"
          className="flex items-center gap-1.5 text-sm font-bold u213-ink"
        >
          <Dumbbell className="h-4 w-4 text-orange-500 dark:text-orange-300" aria-hidden="true" />
          Vận động
        </h2>

        <form onSubmit={submitWorkout} className="space-y-2">
          {editingWorkout && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-violet-700 dark:text-violet-300">
                Đang sửa buổi tập
              </span>
              <button
                type="button"
                onClick={resetWorkoutForm}
                className="font-semibold u213-muted underline"
              >
                Hủy sửa
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              aria-label="Tên bài tập"
              placeholder="Kéo xà, Chống đẩy, Đạp xe..."
              value={workoutName}
              onChange={(e) => {
                setWorkoutError("");
                setWorkoutName(e.target.value);
              }}
              className="u213-control min-w-[120px] flex-1 rounded-xl px-2.5 py-2 text-xs"
              required
            />
            <input
              type="number"
              min="1"
              step="1"
              aria-label="Số lượng"
              placeholder="Số"
              value={workoutValue}
              onChange={(e) => {
                setWorkoutError("");
                setWorkoutValue(e.target.value);
              }}
              className="u213-control w-16 rounded-xl px-2 py-2 font-mono text-xs"
              required
            />
            <select
              aria-label="Đơn vị"
              value={workoutUnit}
              onChange={(e) => setWorkoutUnit(e.target.value)}
              className="u213-control rounded-xl px-2 py-2 text-xs"
            >
              {[...new Set([...WORKOUT_UNITS, workoutUnit])].map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
            <button type="submit" className="u213-add min-h-9 px-3 text-xs">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {editingWorkout ? "Cập nhật" : "Ghi"}
            </button>
          </div>
          {workoutError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
              {workoutError}
            </p>
          )}
        </form>

        {workoutRecords.length > 0 && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1 text-[11px] font-bold u213-muted">
              <Award className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              Kỷ lục cá nhân (PR)
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {workoutRecords.map((rec) => (
                <div
                  key={rec.key}
                  className="u213-row flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate font-semibold u213-ink">
                    {rec.name}
                  </span>
                  <span className="shrink-0 font-mono font-bold text-amber-600 dark:text-amber-300">
                    {rec.maxValue} {rec.unit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold u213-muted">
            <span className="flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              Bản đồ nhiệt 12 tuần
            </span>
            <span className="font-mono">
              {workoutHeatmap.activeDays} ngày · {workoutHeatmap.totalWorkouts} buổi
            </span>
          </div>
          <div
            role="img"
            aria-label={`Bản đồ nhiệt vận động 12 tuần: ${workoutHeatmap.activeDays} ngày có tập`}
            className="grid grid-cols-12 gap-1 rounded-xl border u213-divider p-2"
          >
            {workoutHeatmap.columns.map((col, colIdx) => (
              <div key={colIdx} className="grid gap-1">
                {col.map((cell) => {
                  const tone =
                    cell.count === 0
                      ? "bg-zinc-200 dark:bg-zinc-800"
                      : cell.count === 1
                        ? "bg-emerald-300 dark:bg-emerald-800"
                        : cell.count === 2
                          ? "bg-emerald-500 dark:bg-emerald-600"
                          : "bg-emerald-700 dark:bg-emerald-400";
                  return (
                    <span
                      key={cell.dateKey}
                      title={`${formatDisplayDate(cell.dateKey, true)}: ${cell.count} buổi`}
                      className={`block aspect-square w-full rounded-[3px] ${tone}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {recentWorkouts.length ? (
          <div className="space-y-2.5">
            {recentWorkouts.map((group) => (
              <div key={group.key} className="space-y-1.5">
                <p className="text-[11px] font-bold u213-muted">
                  {group.key === todayKey
                    ? "Hôm nay"
                    : formatDisplayDate(group.key, true)}
                </p>
                <ul className="space-y-1.5">
                  {group.items.map((item) => (
                    <li
                      key={item.id}
                      className="u213-row flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                    >
                      <span className="min-w-0 truncate font-semibold u213-ink">
                        {item.name}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <span className="mr-1 font-mono u213-muted">
                          {item.value} {item.unit}
                        </span>
                        <button
                          type="button"
                          aria-label={`Sửa ${item.name}`}
                          onClick={() => {
                            setEditingWorkout({ dayKey: group.key, id: item.id });
                            setWorkoutName(item.name);
                            setWorkoutValue(String(item.value));
                            setWorkoutUnit(item.unit);
                            setWorkoutError("");
                          }}
                          className="u213-control inline-flex h-7 w-7 items-center justify-center rounded-lg"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa ${item.name}`}
                          onClick={() => {
                            if (
                              editingWorkout?.dayKey === group.key &&
                              editingWorkout?.id === item.id
                            ) {
                              resetWorkoutForm();
                            }
                            onDeleteWorkout(group.key, item.id);
                          }}
                          className="u213-control u213-delete inline-flex h-7 w-7 items-center justify-center rounded-lg"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs u213-muted">
            Chưa ghi nhận buổi vận động nào trong 7 ngày qua.
          </p>
        )}
      </section>
    </div>
  );

  const examsContent = (
    <div className="space-y-3 u213-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold u213-muted">
          {examLogs.length
            ? `${examLogs.length} bài luyện đề`
            : "Theo dõi tiến bộ luyện đề"}
        </p>
        {!showExamForm && (
          <button
            type="button"
            onClick={() => {
              resetExamForm();
              setShowExamForm(true);
            }}
            className="u213-add min-h-9 px-3 text-xs"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Ghi đề mới
          </button>
        )}
      </div>

      {showExamForm && (
        <form
          onSubmit={submitExam}
          className="u213-row space-y-2.5 rounded-2xl border p-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold u213-ink">
              {editingExamId ? "Sửa kết quả luyện đề" : "Ghi điểm luyện đề mới"}
            </p>
            <button
              type="button"
              onClick={() => {
                resetExamForm();
                setShowExamForm(false);
              }}
              className="text-xs font-semibold u213-muted underline"
            >
              Hủy
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              aria-label="Môn học luyện đề"
              placeholder="Môn (VD: Toán, IELTS)"
              value={examSubject}
              onChange={(e) => {
                setExamError("");
                setExamSubject(e.target.value);
              }}
              className="u213-control rounded-xl px-2.5 py-1.5 text-xs"
              required
            />
            <input
              type="text"
              aria-label="Tên đề thi"
              placeholder="Tên đề / mã đề"
              value={examTitle}
              onChange={(e) => {
                setExamError("");
                setExamTitle(e.target.value);
              }}
              className="u213-control rounded-xl px-2.5 py-1.5 text-xs"
              required
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min="0"
              step="0.01"
              aria-label="Điểm đạt được"
              placeholder="Điểm"
              value={examScore}
              onChange={(e) => {
                setExamError("");
                setExamScore(e.target.value);
              }}
              className="u213-control rounded-xl px-2 py-1.5 font-mono text-xs"
              required
            />
            <input
              type="number"
              min="0.01"
              step="0.01"
              aria-label="Thang điểm"
              placeholder="Thang điểm"
              value={examMaxScore}
              onChange={(e) => {
                setExamError("");
                setExamMaxScore(e.target.value);
              }}
              className="u213-control rounded-xl px-2 py-1.5 font-mono text-xs"
              required
            />
            <input
              type="date"
              aria-label="Ngày làm đề"
              value={examDateKey}
              onChange={(e) => setExamDateKey(e.target.value)}
              className="u213-control rounded-xl px-2 py-1.5 font-mono text-xs"
              required
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Lỗi sai cần tránh"
              placeholder="Lỗi sai cần tránh..."
              value={examMistakeNote}
              onChange={(e) => setExamMistakeNote(e.target.value)}
              className="u213-control min-w-0 flex-1 rounded-xl px-2.5 py-1.5 text-xs"
            />
            <button type="submit" className="u213-add min-h-8 px-3 text-xs">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {editingExamId ? "Cập nhật" : "Lưu đề"}
            </button>
          </div>
          {examError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
              {examError}
            </p>
          )}
        </form>
      )}

      {examSubjects.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {["all", ...examSubjects].map((subj) => (
            <button
              key={subj}
              type="button"
              aria-pressed={examSubjectFilter === subj}
              onClick={() => setExamSubjectFilter(subj)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                examSubjectFilter === subj
                  ? "bg-violet-600 text-white dark:bg-violet-500"
                  : "u213-control"
              }`}
            >
              {subj === "all" ? "Tất cả" : subj}
            </button>
          ))}
        </div>
      )}

      <ExamTrendChart entries={filteredExams} />

      {filteredExams.length ? (
        <ul className="space-y-2">
          {filteredExams.map((item) => {
            const pct = Math.round((100 * item.score) / item.maxScore);
            return (
              <li
                key={item.id}
                className="u213-row space-y-1 rounded-2xl border p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                        {item.subject}
                      </span>
                      <span className="font-mono text-[11px] u213-muted">
                        {formatDisplayDate(item.dateKey, true)}
                      </span>
                    </div>
                    <p className="mt-1 break-words font-bold u213-ink">
                      {item.title}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="mr-1 font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                      {item.score}/{item.maxScore} ({pct}%)
                    </span>
                    <button
                      type="button"
                      aria-label={`Sửa ${item.title}`}
                      onClick={() => {
                        setEditingExamId(item.id);
                        setExamSubject(item.subject);
                        setExamTitle(item.title);
                        setExamScore(String(item.score));
                        setExamMaxScore(String(item.maxScore));
                        setExamDateKey(item.dateKey);
                        setExamMistakeNote(item.mistakeNote || "");
                        setExamError("");
                        setShowExamForm(true);
                      }}
                      className="u213-control inline-flex h-7 w-7 items-center justify-center rounded-lg"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa ${item.title}`}
                      onClick={() => {
                        if (editingExamId === item.id) {
                          resetExamForm();
                          setShowExamForm(false);
                        }
                        onDeleteExamLog?.(item.id);
                      }}
                      className="u213-control u213-delete inline-flex h-7 w-7 items-center justify-center rounded-lg"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                {item.mistakeNote && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-200">
                    Lỗi sai cần tránh: {item.mistakeNote}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs u213-muted">
          Chưa có bài luyện đề nào. Hãy lưu đề đầu tiên để theo dõi tiến bộ!
        </p>
      )}
    </div>
  );

  const budgetRatio = weeklySummary.weeklyBudget
    ? Math.min(
        100,
        Math.round(
          (100 * weeklySummary.weeklyExpense) / weeklySummary.weeklyBudget,
        ),
      )
    : weeklySummary.weeklyExpense > 0
      ? 100
      : 0;

  const [monthYear, monthNum] = selectedMonthKey.split("-");
  const expenseDelta = monthlySummary.expenseDeltaPercent;

  const weeklyContent = (
    <div className="space-y-3 u213-section">
      <div
        role="group"
        aria-label="Chế độ tổng kết"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border u213-divider p-1"
      >
        {[
          ["week", "7 ngày"],
          ["month", "Tháng"],
        ].map(([modeKey, label]) => (
          <button
            key={modeKey}
            type="button"
            aria-pressed={summaryMode === modeKey}
            onClick={() => setSummaryMode(modeKey)}
            className={`min-h-8 rounded-xl text-xs font-bold ${
              summaryMode === modeKey
                ? "bg-violet-600 text-white dark:bg-violet-500"
                : "u213-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {summaryMode === "week" ? (
        <>
          <p className="text-xs font-semibold u213-muted">
            Tổng kết 7 ngày gần nhất
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Tập trung</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {formatDuration(weeklySummary.focusMinutes)}
              </p>
              <p className="mt-0.5 truncate text-[11px] u213-muted">
                Chăm nhất: {weeklySummary.topFocusTag || "Chưa có"}
              </p>
            </div>

            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Giấc ngủ TB</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {weeklySummary.avgSleepMinutes > 0
                  ? formatDuration(weeklySummary.avgSleepMinutes)
                  : "Chưa có"}
              </p>
              <p className="mt-0.5 text-[11px] u213-muted">Mỗi đêm có ghi nhận</p>
            </div>

            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Vận động</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {weeklySummary.workoutCount} buổi
              </p>
              <p className="mt-0.5 text-[11px] u213-muted">
                Điểm danh: {weeklySummary.checkInDays}/7 ngày
              </p>
            </div>

            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Deadline xong</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {weeklySummary.completedDeadlines} việc
              </p>
              <p className="mt-0.5 text-[11px] u213-muted">
                Năng lượng TB:{" "}
                {weeklySummary.avgEnergy > 0 ? `${weeklySummary.avgEnergy}/5` : "–"}
              </p>
            </div>
          </div>

          {vaultLocked ? (
            <p className="u213-row flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-medium u213-muted">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Số liệu chi tiêu đang khóa PIN · Mở khóa tại Ví &amp; Kho để xem.</span>
            </p>
          ) : (
            <div className="u213-row space-y-2 rounded-2xl border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-bold u213-ink">Chi tiêu tuần</span>
                <span className="font-mono text-xs font-semibold u213-muted">
                  {formatMoney(weeklySummary.weeklyExpense)} /{" "}
                  {formatMoney(weeklySummary.weeklyBudget)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    weeklySummary.weeklyExpense > weeklySummary.weeklyBudget
                      ? "bg-rose-500"
                      : budgetRatio >= 80
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                  }`}
                  style={{ width: `${budgetRatio}%` }}
                />
              </div>
              {weeklySummary.weeklyIncome > 0 && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Thu nhập tuần: +{formatMoney(weeklySummary.weeklyIncome)}
                </p>
              )}
            </div>
          )}

          {weeklySummary.highlights?.length > 0 && (
            <div className="u213-row space-y-1.5 rounded-2xl border p-3">
              <p className="flex items-center gap-1.5 text-xs font-bold u213-ink">
                <Sparkles className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
                Điểm sáng cuối ngày
              </p>
              <ul className="space-y-1 text-xs">
                {weeklySummary.highlights.map((item) => (
                  <li key={item.dateKey} className="flex gap-2 u213-muted">
                    <span className="shrink-0 font-mono font-semibold">
                      {formatDisplayDate(item.dateKey, true)}
                    </span>
                    <span className="min-w-0 break-words u213-ink">{item.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() =>
                setPickedMonthKey(shiftMonthKey(selectedMonthKey, -1))
              }
              className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-xl"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono text-xs font-bold u213-ink">
              Tháng {monthNum}/{monthYear}
            </span>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() =>
                setPickedMonthKey(shiftMonthKey(selectedMonthKey, 1))
              }
              className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-xl"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Tập trung tháng</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {formatDuration(monthlySummary.focusMinutes)}
              </p>
              <p className="mt-0.5 truncate text-[11px] u213-muted">
                Chăm nhất: {monthlySummary.topFocusTag || "Chưa có"}
              </p>
            </div>

            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Giấc ngủ TB</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {monthlySummary.avgSleepMinutes > 0
                  ? formatDuration(monthlySummary.avgSleepMinutes)
                  : "Chưa có"}
              </p>
              <p className="mt-0.5 text-[11px] u213-muted">Mỗi đêm có ghi nhận</p>
            </div>

            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Vận động</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {monthlySummary.workoutCount} buổi
              </p>
              <p className="mt-0.5 text-[11px] u213-muted">
                Điểm danh: {monthlySummary.checkInDays} ngày
              </p>
            </div>

            <div className="u213-row rounded-2xl border p-3">
              <p className="text-[11px] font-bold u213-muted">Deadline xong</p>
              <p className="mt-1 font-mono text-lg font-extrabold u213-ink">
                {monthlySummary.completedDeadlines} việc
              </p>
              <p className="mt-0.5 text-[11px] u213-muted">
                Năng lượng TB:{" "}
                {monthlySummary.avgEnergy > 0
                  ? `${monthlySummary.avgEnergy}/5`
                  : "–"}
              </p>
            </div>
          </div>

          {vaultLocked ? (
            <p className="u213-row flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-xs font-medium u213-muted">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Số liệu chi tiêu đang khóa PIN · Mở khóa tại Ví &amp; Kho để xem.</span>
            </p>
          ) : (
            <div className="u213-row space-y-1.5 rounded-2xl border p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs font-bold u213-ink">Chi tiêu tháng</span>
                <span className="font-mono text-sm font-extrabold u213-ink">
                  {formatMoney(monthlySummary.monthlyExpense)}
                </span>
              </div>
              {expenseDelta !== null ? (
                <p
                  className={`text-xs font-semibold ${
                    expenseDelta > 0
                      ? "text-rose-600 dark:text-rose-300"
                      : expenseDelta < 0
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "u213-muted"
                  }`}
                >
                  {expenseDelta > 0 ? `+${expenseDelta}` : expenseDelta}% so với tháng trước
                </p>
              ) : (
                <p className="text-xs u213-muted">
                  Chưa có chi tiêu tháng trước để so sánh
                </p>
              )}
              {monthlySummary.monthlyIncome > 0 && (
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Thu nhập tháng: +{formatMoney(monthlySummary.monthlyIncome)}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="px-4 pb-6 pt-4">
      <ScheduleFeatureTabs
        key={subTabTarget?.request}
        initialTabKey={subTabTarget?.key}
        tabListLabel="Chế độ rèn luyện"
        heading={<h1 className="u213-title">Rèn luyện &amp; Tập trung</h1>}
        tabs={[
          {
            key: "focus",
            label: "Tập trung",
            icon: Timer,
            content: focusContent,
          },
          {
            key: "body",
            label: "Ngủ & Tập",
            icon: Activity,
            content: bodyContent,
          },
          {
            key: "exams",
            label: "Luyện đề",
            icon: BookOpenCheck,
            content: examsContent,
          },
          {
            key: "weekly",
            label: "Tổng kết",
            icon: BarChart3,
            content: weeklyContent,
          },
        ]}
      />

      {isEarlyModalOpen && (
        <Modal
          label={completeButtonLabel}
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
                  requestCancelTimer();
                }}
                className="inline-flex min-h-10 items-center rounded-xl bg-rose-600 px-4 text-sm font-bold text-white hover:bg-rose-500"
              >
                Hủy phiên
              </button>
            </div>
          </div>
        </Modal>
      )}

      {isAbortModalOpen && !isIdle && (
        <StrictAbortModal
          onConfirm={(reason) => onCancelTimer?.(reason)}
          onClose={() => setIsAbortModalOpen(false)}
        />
      )}
    </div>
  );
}
