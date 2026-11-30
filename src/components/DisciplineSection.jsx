import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Lock,
  Moon,
  Plus,
  Shield,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  ABORT_REASONS,
  computeDailyDiscipline,
  getYesterdayCarryovers,
} from "../utils/discipline.js";
import { isPlanCompletedOn } from "../utils/scheduleUtils.js";
import Modal from "./Modal.jsx";
import NeonCheckbox from "./NeonCheckbox.jsx";

const HOLD_DURATION_MS = 3000;
const HOLD_TICK_MS = 50;

function padDraftSlots(commitments = []) {
  const slots = [0, 1, 2].map((index) => {
    const existing = commitments[index];
    if (!existing) return { title: "", carriedDays: 0 };
    return {
      title: existing.title || "",
      carriedDays: Number(existing.carriedDays) || 0,
    };
  });
  return slots;
}

export function StrictAbortModal({ onConfirm, onClose }) {
  const [selectedReason, setSelectedReason] = useState("");
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const startTimeRef = useRef(0);
  const intervalRef = useRef(null);
  const timeoutRef = useRef(null);
  const completedRef = useRef(false);

  const clearHoldTimers = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearHoldTimers();
    };
  }, [clearHoldTimers]);

  const cancelHold = useCallback(() => {
    if (completedRef.current || submitting) return;
    clearHoldTimers();
    if (mountedRef.current) {
      setHolding(false);
      setProgress(0);
    }
  }, [clearHoldTimers, submitting]);

  const finishHold = useCallback(
    async (reason) => {
      if (completedRef.current) return;
      completedRef.current = true;
      clearHoldTimers();
      if (mountedRef.current) {
        setHolding(false);
        setProgress(1);
        setSubmitting(true);
      }
      try {
        await onConfirm?.(reason);
        if (mountedRef.current) onClose?.();
      } finally {
        if (mountedRef.current) setSubmitting(false);
      }
    },
    [clearHoldTimers, onClose, onConfirm],
  );

  const startHold = () => {
    if (!selectedReason || holding || submitting || completedRef.current) return;
    const activeReason = selectedReason;
    clearHoldTimers();
    startTimeRef.current = Date.now();
    setHolding(true);
    setProgress(0);

    intervalRef.current = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const ratio = Math.min(1, Math.max(0, elapsed / HOLD_DURATION_MS));
      if (mountedRef.current) setProgress(ratio);
      if (elapsed >= HOLD_DURATION_MS) {
        void finishHold(activeReason);
      }
    }, HOLD_TICK_MS);

    timeoutRef.current = setTimeout(() => {
      void finishHold(activeReason);
    }, HOLD_DURATION_MS);
  };

  const progressPct = Math.round(progress * 100);
  const remainingSec = Math.max(
    0,
    (HOLD_DURATION_MS * (1 - progress)) / 1000,
  ).toFixed(1);

  return (
    <Modal label="Xác nhận phá phiên tập trung" onClose={onClose} centered>
      <div className="w-full max-w-sm space-y-4 rounded-3xl border border-rose-500/35 bg-white p-5 text-zinc-900 shadow-2xl dark:border-rose-400/30 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-rose-700 dark:text-rose-300">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              Xác nhận phá phiên tập trung
            </h2>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Chế độ Siết đang bật. Phá phiên sẽ bị ghi vào nhật ký kỷ luật và
              trừ điểm trong ngày.
            </p>
          </div>
          <button
            type="button"
            aria-label="Đóng xác nhận phá phiên"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <p
            id="abort-reason-heading"
            className="text-xs font-bold text-zinc-800 dark:text-zinc-200"
          >
            1. Chọn lý do phá phiên (bắt buộc)
          </p>
          <div
            role="group"
            aria-labelledby="abort-reason-heading"
            className="grid grid-cols-2 gap-1.5"
          >
            {ABORT_REASONS.map((reason) => {
              const active = selectedReason === reason;
              return (
                <button
                  key={reason}
                  type="button"
                  disabled={submitting}
                  aria-pressed={active}
                  onClick={() => {
                    cancelHold();
                    setSelectedReason(reason);
                  }}
                  className={`min-h-10 rounded-xl border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                    active
                      ? "border-rose-600 bg-rose-600 text-white dark:border-rose-400 dark:bg-rose-500"
                      : "border-zinc-300 bg-zinc-50 text-zinc-800 hover:border-rose-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  }`}
                >
                  {reason}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
            2. Giữ nút 3 giây để xác nhận hủy
          </p>
          <button
            type="button"
            disabled={!selectedReason || submitting}
            aria-label="Giữ 3 giây để hủy"
            onPointerDown={(event) => {
              if (
                typeof event.button === "number" &&
                event.button !== 0 &&
                event.button !== -1
              ) {
                return;
              }
              startHold();
            }}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            onKeyDown={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              if (!event.repeat) startHold();
            }}
            onKeyUp={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              cancelHold();
            }}
            onBlur={cancelHold}
            className="relative flex min-h-12 w-full select-none items-center justify-between overflow-hidden rounded-2xl border border-rose-500/45 bg-rose-600/10 px-4 text-sm font-bold text-rose-700 transition-colors disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-400/40 dark:bg-rose-500/15 dark:text-rose-200"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 bg-rose-600/30 transition-[width] duration-75 dark:bg-rose-500/40"
              style={{ width: `${progressPct}%` }}
            />
            <span className="relative z-10">Giữ 3 giây để hủy</span>
            <span className="relative z-10 font-mono text-xs font-extrabold">
              {remainingSec}s
            </span>
          </button>
          <div
            role="progressbar"
            aria-label="Tiến trình giữ hủy phiên"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
            className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
          >
            <div
              className="h-full rounded-full bg-rose-600 transition-[width] duration-75 dark:bg-rose-400"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={onClose}
          className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-zinc-300 bg-zinc-50 px-4 text-sm font-bold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Quay lại tập trung
        </button>
      </div>
    </Modal>
  );
}

export function SleepCurfewBanner({
  strictMode = true,
  sleepCurfewHour = 23,
  now,
  sleepingSince = null,
  onStartSleep,
}) {
  const currentHour = now instanceof Date ? now.getHours() : new Date().getHours();
  if (!strictMode || currentHour < sleepCurfewHour || Boolean(sleepingSince)) {
    return null;
  }
  return (
    <div
      role="region"
      aria-label="Cảnh báo giới nghiêm ngủ"
      className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/60 bg-rose-600 px-3.5 py-2.5 text-white shadow-sm dark:border-rose-400/50 dark:bg-rose-950/90 dark:text-rose-100"
    >
      <p className="flex min-w-0 items-center gap-2 text-xs font-bold leading-snug">
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="break-words">
          Đã quá {sleepCurfewHour}:00 — Vào giấc ngủ ngay để giữ điểm kỷ luật
        </span>
      </p>
      <button
        type="button"
        onClick={() => onStartSleep?.()}
        className="inline-flex min-h-9 shrink-0 items-center rounded-xl bg-white px-3 text-xs font-extrabold text-rose-700 hover:bg-rose-50 active:scale-95 dark:bg-rose-500 dark:text-white dark:hover:bg-rose-400"
      >
        Đi ngủ ngay
      </button>
    </div>
  );
}

export default function DisciplineSection({
  state,
  strictMode: strictModeProp,
  todayKey,
  todayLog,
  now,
  todayPlans = [],
  deadlines = [],
  sleepingSince = null,
  showCurfewBanner: showCurfewBannerProp = true,
  onStartSleep,
  onLockCommitments,
  onUpdateCommitmentStatus,
  onResolveYesterdayItem,
}) {
  const settings = state?.settings || {};
  const strictMode = strictModeProp ?? settings.strictMode ?? true;
  const sleepCurfewHour = settings.sleepCurfewHour ?? 23;

  const discipline = useMemo(
    () => computeDailyDiscipline(state, todayKey, todayKey),
    [state, todayKey],
  );
  const carryovers = useMemo(
    () => getYesterdayCarryovers(state, todayKey) || [],
    [state, todayKey],
  );

  const todayCommitments = todayLog?.commitments || [];
  const commitmentsLocked = Boolean(todayLog?.commitmentsLocked);

  const commitmentSyncKey = `${todayKey}::${todayCommitments
    .map((item) => `${item.title || ""}\0${item.carriedDays || 0}`)
    .join("|")}`;
  const [prevSync, setPrevSync] = useState({
    todayKey,
    commitmentSyncKey,
  });
  const [drafts, setDrafts] = useState(() => padDraftSlots(todayCommitments));

  if (prevSync.commitmentSyncKey !== commitmentSyncKey) {
    const dayChanged = prevSync.todayKey !== todayKey;
    setPrevSync({ todayKey, commitmentSyncKey });
    if (dayChanged) {
      setDrafts(padDraftSlots(todayCommitments));
    } else {
      setDrafts((current) => {
        const next = current.map((slot) => ({ ...slot }));
        for (const item of todayCommitments) {
          const normalized = (item.title || "").trim();
          if (!normalized) continue;
          const carried = Number(item.carriedDays) || 0;
          const existingIndex = next.findIndex(
            (slot) => slot.title.trim().toLowerCase() === normalized.toLowerCase(),
          );
          if (existingIndex >= 0) {
            next[existingIndex].carriedDays = Math.max(
              next[existingIndex].carriedDays,
              carried,
            );
            continue;
          }
          const emptyIndex = next.findIndex((slot) => !slot.title.trim());
          if (emptyIndex >= 0) {
            next[emptyIndex] = { title: normalized, carriedDays: carried };
          }
        }
        return next;
      });
    }
  }

  const [expanded, setExpanded] = useState(false);
  const [carryoversExpanded, setCarryoversExpanded] = useState(false);

  const [droppingKey, setDroppingKey] = useState(null);
  const [dropReason, setDropReason] = useState("");
  const [dropError, setDropError] = useState("");
  const [resolvingKey, setResolvingKey] = useState(null);

  const [locking, setLocking] = useState(false);
  const [failingId, setFailingId] = useState(null);
  const [failReason, setFailReason] = useState("");
  const [failError, setFailError] = useState("");
  const [updatingId, setUpdatingId] = useState(null);

  const score = discipline?.score ?? 0;
  const status =
    discipline?.status || (score >= 70 ? "passed" : "in_progress");
  const statusMeta =
    status === "passed"
      ? {
          label: "Đạt",
          iconClass: "text-emerald-600 dark:text-emerald-300",
          badgeClass:
            "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        }
      : status === "in_progress"
        ? {
            label: "Đang tích lũy",
            iconClass: "text-amber-600 dark:text-amber-300",
            badgeClass:
              "border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-300",
          }
        : {
            label: "Chưa đạt",
            iconClass: "text-rose-600 dark:text-rose-300",
            badgeClass:
              "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300",
          };
  const stats = discipline?.stats || {};
  const commitmentsDone =
    stats.commitmentsDone ??
    todayCommitments.filter((c) => c.status === "done").length;
  const focusMinutes = stats.focusMinutes ?? todayLog?.focusMinutes ?? 0;
  const focusTarget =
    stats.focusTarget ?? settings.dailyFocusTargetMinutes ?? 90;
  const curfewMet = stats.curfewMet ?? false;
  const abortCount =
    stats.abortCount ?? todayLog?.abortedFocusSessions?.length ?? 0;

  const suggestions = useMemo(() => {
    const usedTitles = new Set(
      drafts.map((slot) => slot.title.trim().toLowerCase()).filter(Boolean),
    );
    const candidates = [];
    const seen = new Set();

    for (const plan of todayPlans) {
      if (!plan?.title || isPlanCompletedOn(plan, todayKey)) continue;
      const key = plan.title.trim().toLowerCase();
      if (usedTitles.has(key) || seen.has(key)) continue;
      seen.add(key);
      candidates.push({
        id: `plan-${plan.id}`,
        title: plan.title.trim(),
        carriedDays: Number(plan.carriedDays) || 0,
      });
    }

    const sortedDeadlines = [...(deadlines || [])]
      .filter((dl) => dl?.title && !dl.completed)
      .sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
    for (const dl of sortedDeadlines) {
      const key = dl.title.trim().toLowerCase();
      if (usedTitles.has(key) || seen.has(key)) continue;
      seen.add(key);
      candidates.push({
        id: `dl-${dl.id}`,
        title: dl.title.trim(),
        carriedDays: 0,
      });
    }

    return candidates.slice(0, 4);
  }, [deadlines, drafts, todayKey, todayPlans]);

  const allSlotsFilled = drafts.every((slot) => slot.title.trim().length > 0);
  const hasEmptySlot = drafts.some((slot) => !slot.title.trim());

  const handleCarryItem = async (item) => {
    const rowKey = `${item.kind}-${item.sourceDate}-${item.id}`;
    setResolvingKey(rowKey);
    try {
      const ok = await onResolveYesterdayItem?.({
        kind: item.kind,
        id: item.id,
        sourceDate: item.sourceDate,
        action: "carry",
      });
      if (ok !== false) {
        setExpanded(true);
        if (droppingKey === rowKey) {
          setDroppingKey(null);
          setDropReason("");
          setDropError("");
        }
      }
    } finally {
      setResolvingKey(null);
    }
  };

  const handleDropSubmit = async (event, item, rowKey) => {
    event.preventDefault();
    const trimmed = dropReason.trim();
    if (!trimmed) {
      setDropError("Nhập lý do bắt buộc trước khi bỏ.");
      return;
    }
    setDropError("");
    setResolvingKey(rowKey);
    try {
      const ok = await onResolveYesterdayItem?.({
        kind: item.kind,
        id: item.id,
        sourceDate: item.sourceDate,
        action: "drop",
        reason: trimmed,
      });
      if (ok !== false) {
        setDroppingKey(null);
        setDropReason("");
      }
    } finally {
      setResolvingKey(null);
    }
  };

  const handleLockCommitments = async (event) => {
    event.preventDefault();
    if (!allSlotsFilled || locking) return;
    setLocking(true);
    try {
      await onLockCommitments?.(
        drafts.map((slot) => ({
          title: slot.title.trim(),
          ...(slot.carriedDays > 0 ? { carriedDays: slot.carriedDays } : {}),
        })),
      );
    } finally {
      setLocking(false);
    }
  };

  const handleFailSubmit = async (event, commitment) => {
    event.preventDefault();
    const trimmed = failReason.trim();
    if (!trimmed) {
      setFailError("Nhập lý do bắt buộc.");
      return;
    }
    setFailError("");
    setUpdatingId(commitment.id);
    try {
      const ok = await onUpdateCommitmentStatus?.(
        commitment.id,
        "failed",
        trimmed,
      );
      if (ok !== false) {
        setFailingId(null);
        setFailReason("");
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const fillNextSlot = (candidate) => {
    setDrafts((prev) => {
      const emptyIndex = prev.findIndex((slot) => !slot.title.trim());
      if (emptyIndex < 0) return prev;
      const next = [...prev];
      next[emptyIndex] = {
        title: candidate.title,
        carriedDays: candidate.carriedDays || 0,
      };
      return next;
    });
  };

  return (
    <section aria-label="Kỷ luật hôm nay" className="space-y-2.5">
      {showCurfewBannerProp && (
        <SleepCurfewBanner
          strictMode={strictMode}
          sleepCurfewHour={sleepCurfewHour}
          now={now}
          sleepingSince={sleepingSince}
          onStartSleep={onStartSleep}
        />
      )}

      {/* Hộp "Nợ việc hôm qua" — dải nhắc gọn ngay phía trên thanh Kỷ luật */}
      {carryovers.length > 0 && (
        <section
          aria-label="Nợ việc hôm qua"
          className="rounded-2xl border border-rose-500/45 bg-rose-50/85 px-3 py-2 text-zinc-900 dark:border-rose-500/35 dark:bg-rose-950/25 dark:text-zinc-100"
        >
          <button
            type="button"
            aria-expanded={carryoversExpanded}
            aria-controls="carryover-items-panel"
            onClick={() => setCarryoversExpanded((prev) => !prev)}
            className="flex w-full min-h-8 items-center justify-between gap-2 text-left text-xs font-extrabold text-rose-700 dark:text-rose-300"
          >
            <span className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Nợ việc hôm qua ({carryovers.length})
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold">
              <span>{carryoversExpanded ? "Thu gọn" : "Xử lý ngay"}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${
                  carryoversExpanded ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </span>
          </button>

          {carryoversExpanded && (
            <ul id="carryover-items-panel" className="mt-2 space-y-2">
              {carryovers.map((item) => {
                const rowKey = `${item.kind}-${item.sourceDate}-${item.id}`;
                const isDropping = droppingKey === rowKey;
                const busy = resolvingKey === rowKey;
                return (
                  <li
                    key={rowKey}
                    className="space-y-2 rounded-2xl border border-rose-200 bg-white p-2.5 dark:border-rose-500/25 dark:bg-zinc-900/90"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        <span className="break-words text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.title}
                        </span>
                        {item.carriedDays > 0 && (
                          <span className="shrink-0 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            Trễ +{item.carriedDays + 1} ngày
                          </span>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCarryItem(item)}
                          className="inline-flex min-h-8 items-center rounded-xl border border-violet-500/45 bg-violet-500/10 px-2.5 text-xs font-bold text-violet-700 hover:bg-violet-500/20 disabled:opacity-50 dark:text-violet-300"
                        >
                          Dời hôm nay
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-expanded={isDropping}
                          onClick={() => {
                            if (isDropping) {
                              setDroppingKey(null);
                              setDropReason("");
                              setDropError("");
                            } else {
                              setDroppingKey(rowKey);
                              setDropReason("");
                              setDropError("");
                            }
                          }}
                          className="inline-flex min-h-8 items-center rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                        >
                          Bỏ hẳn
                        </button>
                      </div>
                    </div>

                    {isDropping && (
                      <form
                        noValidate
                        onSubmit={(event) => handleDropSubmit(event, item, rowKey)}
                        className="space-y-1.5 border-t border-rose-200/80 pt-2 dark:border-rose-500/20"
                      >
                        <div className="flex flex-wrap gap-1.5">
                          <input
                            type="text"
                            aria-label={`Lý do bỏ ${item.title}`}
                            placeholder="Nhập lý do bỏ hẳn (bắt buộc)..."
                            value={dropReason}
                            disabled={busy}
                            onChange={(event) => {
                              setDropError("");
                              setDropReason(event.target.value);
                            }}
                            className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex min-h-8 shrink-0 items-center rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50 dark:bg-rose-500"
                          >
                            Xác nhận bỏ
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDroppingKey(null);
                              setDropReason("");
                              setDropError("");
                            }}
                            className="inline-flex min-h-8 shrink-0 items-center rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
                          >
                            Hủy
                          </button>
                        </div>
                        {dropError && (
                          <p
                            role="alert"
                            className="text-xs font-medium text-rose-600 dark:text-rose-300"
                          >
                            {dropError}
                          </p>
                        )}
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Thanh tổng quan Điểm Kỷ luật + Cam kết Top 3 (thu gọn mặc định) */}
      <div className="rounded-3xl border border-zinc-200 bg-white px-3.5 py-2.5 text-zinc-900 dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-100">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="discipline-details-panel"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex w-full min-h-10 flex-wrap items-center justify-between gap-2 text-left"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <Shield
              className={`h-4 w-4 shrink-0 ${statusMeta.iconClass}`}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap text-xs font-extrabold sm:text-sm">
              Kỷ luật <span className="font-mono">{score}/100</span>
            </span>
            <span
              className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span
              className={`whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                commitmentsLocked
                  ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                  : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              }`}
            >
              {commitmentsLocked
                ? `Top 3: ${commitmentsDone}/3`
                : "Chưa chốt 0/3"}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${
                expanded ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            />
          </div>
        </button>

        {expanded && (
          <div
            id="discipline-details-panel"
            className="mt-3 space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800"
          >
            <div className="grid grid-cols-4 gap-1.5">
              <div className="rounded-xl bg-zinc-100 px-1.5 py-1.5 text-center dark:bg-zinc-950/70">
                <span className="block text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Top 3{" "}
                </span>
                <span className="font-mono text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                  ({commitmentsDone}/3)
                </span>
              </div>
              <div className="rounded-xl bg-zinc-100 px-1.5 py-1.5 text-center dark:bg-zinc-950/70">
                <span className="block text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Học{" "}
                </span>
                <span className="font-mono text-[11px] font-bold text-zinc-900 dark:text-zinc-100">
                  ({focusMinutes}/{focusTarget}p)
                </span>
              </div>
              <div className="rounded-xl bg-zinc-100 px-1.5 py-1.5 text-center dark:bg-zinc-950/70">
                <span className="block text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Ngủ{" "}
                </span>
                <span
                  className={`font-mono text-[11px] font-bold ${
                    curfewMet
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  ({curfewMet ? "Đạt" : "Chưa"})
                </span>
              </div>
              <div className="rounded-xl bg-zinc-100 px-1.5 py-1.5 text-center dark:bg-zinc-950/70">
                <span className="block text-[10px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Phá phiên{" "}
                </span>
                <span
                  className={`font-mono text-[11px] font-bold ${
                    abortCount > 0
                      ? "text-rose-600 dark:text-rose-300"
                      : "text-zinc-900 dark:text-zinc-100"
                  }`}
                >
                  ({abortCount})
                </span>
              </div>
            </div>

            <section
              aria-labelledby="top3-commitments-heading"
              className={`rounded-2xl border bg-zinc-50/70 p-3 text-zinc-900 dark:bg-zinc-950/50 dark:text-zinc-100 ${
                !commitmentsLocked
                  ? "border-rose-400/55 dark:border-rose-500/40"
                  : "border-zinc-200 dark:border-[#27272A]"
              }`}
            >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="top3-commitments-heading"
              className="flex items-center gap-1.5 text-sm font-extrabold"
            >
              {commitmentsLocked ? (
                <Lock
                  className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300"
                  aria-hidden="true"
                />
              )}
              <span>Cam kết Top 3 hôm nay</span>
            </h2>
            {!commitmentsLocked && (
              <p className="mt-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                Chốt 3 việc bắt buộc hôm nay
              </p>
            )}
          </div>

          {commitmentsLocked && (
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/35 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                Đã khóa
              </span>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-mono text-xs font-bold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                {commitmentsDone}/3
              </span>
            </div>
          )}
        </div>

        {!commitmentsLocked ? (
          <form onSubmit={handleLockCommitments} className="mt-3 space-y-2.5">
            <div className="space-y-2">
              {drafts.map((slot, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-zinc-100 font-mono text-xs font-extrabold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                    {index + 1}
                  </span>
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <input
                      type="text"
                      aria-label={`Cam kết bắt buộc ${index + 1}`}
                      placeholder={`Việc bắt buộc số ${index + 1}...`}
                      value={slot.title}
                      disabled={locking}
                      onChange={(event) => {
                        const value = event.target.value;
                        setDrafts((prev) =>
                          prev.map((row, idx) =>
                            idx === index
                              ? {
                                  title: value,
                                  carriedDays: value.trim()
                                    ? row.carriedDays
                                    : 0,
                                }
                              : row,
                          ),
                        );
                      }}
                      className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    {slot.carriedDays > 0 && (
                      <span className="shrink-0 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                        Trễ +{slot.carriedDays} ngày
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {suggestions.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Gợi ý nhanh (chạm để điền):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!hasEmptySlot || locking}
                      aria-label={`Điền gợi ý ${item.title}`}
                      onClick={() => fillNextSlot(item)}
                      className="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full border border-zinc-300 bg-zinc-50 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:border-violet-500/60 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    >
                      <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!allSlotsFilled || locking}
              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-2xl bg-violet-600 px-4 text-sm font-bold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-violet-500 dark:hover:bg-violet-400"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              Khóa 3 cam kết
            </button>
          </form>
        ) : (
          <ul className="mt-3 space-y-2">
            {todayCommitments.map((item) => {
              const isDone = item.status === "done";
              const isFailed = item.status === "failed";
              const isPending = !isDone && !isFailed;
              const isFailing = failingId === item.id && isPending;
              const busy = updatingId === item.id;

              return (
                <li
                  key={item.id}
                  className={`space-y-2 rounded-2xl border px-3 py-2.5 ${
                    isFailed
                      ? "border-rose-500/45 bg-rose-500/10"
                      : "border-zinc-200 bg-zinc-100/80 dark:border-zinc-800 dark:bg-zinc-800/60"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <NeonCheckbox
                      variant="button"
                      checked={isDone}
                      onChange={async (checked) => {
                        if (busy) return;
                        if (failingId === item.id) {
                          setFailingId(null);
                          setFailReason("");
                          setFailError("");
                        }
                        setUpdatingId(item.id);
                        try {
                          await onUpdateCommitmentStatus?.(
                            item.id,
                            checked ? "done" : "pending",
                          );
                        } finally {
                          setUpdatingId(null);
                        }
                      }}
                      label={`Hoàn thành cam kết ${item.title}`}
                      className="mt-0.5"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p
                          className={`break-words text-sm font-semibold ${
                            isDone
                              ? "text-zinc-500 line-through dark:text-zinc-400"
                              : isFailed
                                ? "text-rose-700 dark:text-rose-300"
                                : "text-zinc-900 dark:text-zinc-100"
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.carriedDays > 0 && (
                          <span className="shrink-0 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            Trễ +{item.carriedDays} ngày
                          </span>
                        )}
                      </div>
                      {isFailed && item.failReason && (
                        <p className="mt-1 break-words text-xs font-medium text-rose-700 dark:text-rose-300">
                          Lý do: {item.failReason}
                        </p>
                      )}
                    </div>

                    {isPending && (
                      <button
                        type="button"
                        disabled={busy}
                        aria-expanded={isFailing}
                        onClick={() => {
                          if (isFailing) {
                            setFailingId(null);
                            setFailReason("");
                            setFailError("");
                          } else {
                            setFailingId(item.id);
                            setFailReason("");
                            setFailError("");
                          }
                        }}
                        className="inline-flex min-h-8 shrink-0 items-center rounded-xl border border-rose-500/40 bg-rose-500/10 px-2.5 text-xs font-bold text-rose-700 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                      >
                        Thất bại
                      </button>
                    )}
                  </div>

                  {isFailing && (
                    <form
                      noValidate
                      onSubmit={(event) => handleFailSubmit(event, item)}
                      className="space-y-1.5 border-t border-zinc-200 pt-2 dark:border-zinc-700"
                    >
                      <div className="flex flex-wrap gap-1.5">
                        <input
                          type="text"
                          aria-label={`Lý do thất bại ${item.title}`}
                          placeholder="Nhập lý do thất bại (bắt buộc)..."
                          value={failReason}
                          disabled={busy}
                          onChange={(event) => {
                            setFailError("");
                            setFailReason(event.target.value);
                          }}
                          className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="inline-flex min-h-8 shrink-0 items-center rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50 dark:bg-rose-500"
                        >
                          Xác nhận
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setFailingId(null);
                            setFailReason("");
                            setFailError("");
                          }}
                          className="inline-flex min-h-8 shrink-0 items-center rounded-xl border border-zinc-300 px-2.5 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
                        >
                          Hủy
                        </button>
                      </div>
                      {failError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-rose-600 dark:text-rose-300"
                        >
                          {failError}
                        </p>
                      )}
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
            </section>
          </div>
        )}
      </div>
    </section>
  );
}
