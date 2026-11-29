import { useCallback, useEffect, useMemo, useState } from "react";
import { actionNames, transition } from "../store/actions.js";
import {
  exclusive,
  fresh,
  readSnapshot,
  STORAGE_KEY,
  transact,
} from "../store/storage.js";
import { elapsedAt, remainingAt } from "../store/focus.js";
import { getLogicalDateKey } from "../utils/dateUtils.js";
import { createEmptyDailyLog } from "../utils/seedData.js";
import {
  playPurchase,
  playSuccess,
  playTick,
  playTimerDone,
} from "../utils/sound.js";
import {
  getFocusCompletionBody,
  sendDeviceNotification,
} from "../utils/notifications.js";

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
    if (result.notices.length) {
      setQueue((items) =>
        result.notices.some((n) => n.undo)
          ? [...result.notices, ...items]
          : [...items, ...result.notices],
      );
    }
    const enabled = result.state.settings.soundEnabled;
    sounds[result.sound]?.(enabled);
    if (result.vibrate) navigator.vibrate?.(50);
    if (result.sound === "timer" && result.state.settings.notificationsEnabled) {
      void sendDeviceNotification({
        title: "Hoàn thành phiên tập trung!",
        body: getFocusCompletionBody(result.notices),
        tag: "lifeos-focus-done",
      });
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
      timer.status === "running" &&
      timer.mode !== "stopwatch" &&
      timer.targetEndTime
        ? Math.min(+reset, timer.targetEndTime)
        : +reset;
    let handle;
    function schedule() {
      handle = setTimeout(() => {
        if (Date.now() < target) schedule();
        else void run("sync");
      }, Math.max(storageError ? 30000 : 10, target - Date.now() + 100));
    }
    schedule();
    return () => clearTimeout(handle);
  }, [
    state.profile.lastEvaluatedDate,
    state.settings.resetHour,
    timer.status,
    timer.mode,
    timer.targetEndTime,
    run,
    storageError,
  ]);
  const { status, mode, remainingMs, targetEndTime, elapsedMs, startedAt } =
    timer;
  useEffect(() => {
    const update = () => {
      const snapshotTimer = {
        status,
        mode,
        remainingMs,
        targetEndTime,
        elapsedMs,
        startedAt,
      };
      const seconds =
        mode === "stopwatch"
          ? Math.floor(elapsedAt(snapshotTimer, Date.now()) / 1000)
          : Math.ceil(remainingAt(snapshotTimer, Date.now()) / 1000);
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
  }, [status, mode, remainingMs, targetEndTime, elapsedMs, startedAt]);
  useEffect(() => {
    if (!toast) return;
    const delay = toast.undo ? 5500 : 4500;
    const handle = setTimeout(dismissToast, delay);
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
