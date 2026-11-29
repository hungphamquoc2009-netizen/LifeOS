import { useCallback, useEffect, useMemo, useState } from "react";
import { actionNames, transition } from "../store/actions.js";
import {
  exclusive,
  fresh,
  readSnapshot,
  STORAGE_KEY,
  transact,
} from "../store/storage.js";
import { habitStreak, qualifies } from "../store/progress.js";
import { remainingAt } from "../store/focus.js";
import { getLogicalDateKey } from "../utils/dateUtils.js";
import { createEmptyDailyLog } from "../utils/seedData.js";
import { getLevelInfo } from "../utils/gameMath.js";
import {
  playLevelUp,
  playPurchase,
  playSuccess,
  playTick,
  playTimerDone,
} from "../utils/sound.js";

const sounds = {
  tick: playTick,
  success: playSuccess,
  purchase: playPurchase,
  timer: playTimerDone,
};
const storageWarning =
  "Không lưu được tiến độ. Hãy xuất bản sao lưu trong Cài đặt và kiểm tra dung lượng hoặc quyền lưu trữ.";
function load() {
  try {
    return readSnapshot(window.localStorage, Date.now());
  } catch {
    return fresh(Date.now());
  }
}
export function useLifeOSStore() {
  const [snapshot, setSnapshot] = useState(load);
  const [queue, setQueue] = useState([]);
  const [storageError, setStorageError] = useState("");
  const [levelUpInfo, setLevelUpInfo] = useState(null);
  const { state, timer } = snapshot;
  const todayKey = getLogicalDateKey(new Date(), state.settings.resetHour);
  const toast = queue[0];
  const dismissToast = useCallback(
    () => setQueue((items) => items.slice(1)),
    [],
  );
  const run = useCallback(async (type, ...args) => {
    let result;
    try {
      const id =
        globalThis.crypto?.randomUUID?.() ||
        Date.now().toString(36) + Math.random().toString(36).slice(2);
      result = await transact({
        lock: exclusive,
        clock: Date.now,
        reduce: transition,
        command: { type, args, id },
      });
    } catch (error) {
      setStorageError(storageWarning + " " + error.message);
      return false;
    }
    setStorageError("");
    setSnapshot({ state: result.state, timer: result.timer });
    if (result.notices.length)
      setQueue((items) => [...items, ...result.notices]);
    const enabled = result.state.settings.soundEnabled;
    sounds[result.sound]?.(enabled);
    if (result.vibrate) navigator.vibrate?.(50);
    if (result.levelUp) {
      setLevelUpInfo(result.levelUp);
      playLevelUp(enabled);
    }
    return result.ok;
  }, []);
  const actions = useMemo(
    () =>
      Object.fromEntries(
        actionNames.map((type) => [type, (...args) => run(type, ...args)]),
      ),
    [run],
  );
  useEffect(() => {
    const sync = () => {
      void run("sync");
    };
    const onShow = () => {
      if (!document.hidden) sync();
    };
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY || event.key === null) sync();
    };
    sync();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [run]);
  useEffect(() => {
    const now = new Date();
    const reset = new Date(now);
    reset.setHours(state.settings.resetHour, 0, 0, 0);
    if (reset <= now) reset.setDate(reset.getDate() + 1);
    const target =
      timer.status === "running"
        ? Math.min(+reset, timer.targetEndTime)
        : +reset;
    const handle = setTimeout(
      () => run("sync"),
      Math.max(storageError ? 30000 : 10, target - now),
    );
    return () => clearTimeout(handle);
  }, [
    todayKey,
    state.settings.resetHour,
    timer.status,
    timer.targetEndTime,
    run,
    storageError,
  ]);
  const { status, remainingMs, targetEndTime } = timer;
  useEffect(() => {
    const update = () => {
      const seconds = Math.ceil(
        remainingAt({ status, remainingMs, targetEndTime }, Date.now()) / 1000,
      );
      document.title =
        status === "idle"
          ? "LifeOS"
          : String(Math.floor(seconds / 60)).padStart(2, "0") +
            ":" +
            String(seconds % 60).padStart(2, "0") +
            " • LifeOS";
    };
    update();
    if (status !== "running") return;
    const handle = setInterval(update, 1000);
    return () => clearInterval(handle);
  }, [status, remainingMs, targetEndTime]);
  useEffect(() => {
    if (!toast) return;
    const handle = setTimeout(dismissToast, 4500);
    return () => clearTimeout(handle);
  }, [toast, dismissToast]);
  const todayLog = state.dailyLogs[todayKey] || createEmptyDailyLog();
  return {
    ...actions,
    state,
    timer,
    storageError,
    todayKey,
    todayLog,
    toast,
    dismissToast,
    levelUpInfo,
    dismissLevelUp: () => setLevelUpInfo(null),
    isTodayQualified: qualifies(todayLog),
    getHabitStreak: (id) => habitStreak(state, todayKey, id),
    characterLevel: getLevelInfo(state.profile.totalXp),
    statLevels: Object.fromEntries(
      Object.entries(state.stats).map(([stat, xp]) => [stat, getLevelInfo(xp)]),
    ),
    exportData: async () => {
      try {
        const saved = await exclusive(
          (view) => readSnapshot(view, Date.now()).state,
        );
        return JSON.stringify(saved, null, 2);
      } catch {
        // Preserve unreadable bytes for recovery. Otherwise use the last confirmed view.
        try {
          const raw = window.localStorage.getItem(STORAGE_KEY);
          try {
            readSnapshot(window.localStorage, Date.now());
          } catch {
            if (raw) return raw;
          }
        } catch {
          /* Storage may be unavailable. */
        }
        return JSON.stringify(state, null, 2);
      }
    },
  };
}
