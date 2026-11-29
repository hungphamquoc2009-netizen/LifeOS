import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CirclePause,
  CirclePlay,
  Clock3,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { remainingAt, validMinutes } from "../store/focus.js";
import { calculateFocusRewards } from "../utils/gameMath.js";

function formatTime(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

export default function FocusTab({
  timer,
  tags,
  visible,
  onSetTimerConfig: setTimerConfig,
  onSetTimerTag: setTimerTag,
  onStartTimer: startTimer,
  onPauseTimer: pauseTimer,
  onCancelTimer: cancelTimer,
  onCompleteEarly: completeTimerEarly,
  onAddTag: addTag,
  onDeleteTag: deleteTag,
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!visible || timer.status !== "running") return;
    const tick = () => setNow(Date.now());
    tick();
    const handle = setInterval(tick, 500);
    return () => clearInterval(handle);
  }, [visible, timer.status, timer.targetEndTime]);
  const remainingMs = remainingAt(timer, now);
  const availableTags = tags || [];
  const [customMinutes, setCustomMinutes] = useState(
    String(timer.plannedMinutes || 25),
  );
  const [showTagForm, setShowTagForm] = useState(false);
  const [tagName, setTagName] = useState("");
  const [tagStat, setTagStat] = useState("INT");

  useEffect(() => {
    if (timer.status === "idle") setCustomMinutes(String(timer.plannedMinutes));
  }, [timer.plannedMinutes, timer.status]);

  const selectedTag =
    availableTags.find((tag) => tag.id === timer.tagId) || availableTags[0];
  const isActive = timer.status !== "idle";
  const minutes = Number(customMinutes);
  const invalid = !isActive && !validMinutes(minutes);
  const rewards = useMemo(
    () =>
      calculateFocusRewards(
        isActive ? timer.plannedMinutes : invalid ? 0 : minutes,
        true,
      ),
    [timer.plannedMinutes, isActive, invalid, minutes],
  );
  const progress =
    timer.plannedMinutes > 0
      ? Math.min(
          100,
          Math.max(0, (remainingMs / (timer.plannedMinutes * 60000)) * 100),
        )
      : 0;

  const chooseMinutes = (minutes) => {
    setCustomMinutes(String(minutes));
    setTimerConfig(minutes, timer.tagId);
  };

  const submitTag = async (event) => {
    event.preventDefault();
    if (!tagName.trim()) return;
    if (!(await addTag(tagName, tagStat))) return;
    setTagName("");
    setShowTagForm(false);
  };

  return (
    <section className="space-y-5 px-4 pt-4 text-zinc-100">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-400">
          Deep work
        </p>
        <h1 className="mt-1 text-2xl font-bold">Focus Timer</h1>
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {availableTags.map((tag) => {
          const selected = tag.id === timer.tagId;
          return (
            <div
              key={tag.id}
              className="flex shrink-0 items-center rounded-full border border-zinc-700"
            >
              <button
                type="button"
                aria-pressed={selected}
                disabled={isActive}
                onClick={() => setTimerTag(tag.id)}
                className="flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
                {tag.name} {selected && <Check size={14} />}
              </button>
              {!isActive && availableTags.length > 1 && (
                <button
                  aria-label={`Xóa nhãn ${tag.name}`}
                  onClick={() => deleteTag(tag.id)}
                  className="grid h-11 w-11 place-items-center text-zinc-400"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => setShowTagForm((value) => !value)}
          className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-zinc-700 px-4 py-2 text-sm text-zinc-400"
        >
          <Plus size={16} /> Nhãn
        </button>
      </div>

      {showTagForm && (
        <form
          onSubmit={submitTag}
          className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
        >
          <div className="flex gap-2">
            <input
              value={tagName}
              onChange={(event) => setTagName(event.target.value)}
              aria-label="Tên nhãn mới"
              placeholder="Tên nhãn mới"
              className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-blue-500"
              autoFocus
            />
            <select
              aria-label="Chỉ số của nhãn"
              value={tagStat}
              onChange={(event) => setTagStat(event.target.value)}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-2 text-sm"
            >
              <option value="INT">INT</option>
              <option value="STR">STR</option>
              <option value="DIS">DIS</option>
            </select>
          </div>
          <button
            type="submit"
            className="mt-3 w-full rounded-xl bg-blue-500 py-2 text-sm font-bold text-white"
          >
            Thêm nhãn
          </button>
        </form>
      )}

      <div
        className="relative mx-auto flex aspect-square max-w-[290px] items-center justify-center rounded-full"
        style={{
          background: `conic-gradient(#3b82f6 ${progress}%, #27272a 0)`,
        }}
      >
        <div className="absolute inset-[9px] flex flex-col items-center justify-center rounded-full bg-zinc-950">
          <Clock3 size={20} className="mb-3 text-blue-400" />
          <span className="font-mono text-6xl font-bold tracking-tight">
            {formatTime(remainingMs)}
          </span>
          <span className="mt-2 text-sm text-zinc-400">
            {timer.status === "running"
              ? "Đang tập trung"
              : timer.status === "paused"
                ? "Đã tạm dừng"
                : selectedTag?.name || "Focus"}
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex gap-2">
          {[15, 25, 50, 90].map((minutes) => (
            <button
              key={minutes}
              aria-pressed={Number(customMinutes) === minutes}
              type="button"
              disabled={isActive}
              onClick={() => chooseMinutes(minutes)}
              className={`flex-1 rounded-xl py-2 text-sm font-bold ${Number(customMinutes) === minutes && !isActive ? "bg-blue-500 text-white" : "bg-zinc-800 text-zinc-300"} disabled:opacity-50`}
            >
              {minutes}p
            </button>
          ))}
        </div>
        <label className="mt-3 block text-xs text-zinc-400">
          Thời lượng tùy chỉnh (1-180 phút)
          <input
            type="number"
            min="1"
            max="180"
            value={customMinutes}
            aria-invalid={invalid}
            aria-describedby={invalid ? "minutes-error" : undefined}
            onBlur={() => {
              if (!isActive && validMinutes(minutes)) setTimerConfig(minutes);
            }}
            disabled={isActive}
            onChange={(event) => setCustomMinutes(event.target.value)}
            className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none"
          />
        </label>
        {invalid && (
          <p
            id="minutes-error"
            role="alert"
            className="mt-2 text-sm text-amber-300"
          >
            Nhập số phút nguyên từ 1 đến 180.
          </p>
        )}
        <div className="mt-3 flex justify-between text-sm">
          <span className="text-zinc-400">Phần thưởng dự kiến</span>
          <span className="font-bold text-yellow-400">
            +{rewards.totalXp} XP · +{rewards.coins} Xu
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={invalid}
          onClick={() =>
            timer.status === "running"
              ? pauseTimer()
              : startTimer(isActive ? undefined : minutes)
          }
          className="flex items-center justify-center gap-2 rounded-2xl bg-blue-500 py-4 font-bold text-white shadow-lg shadow-blue-500/20 disabled:opacity-45"
        >
          {timer.status === "running" ? (
            <>
              <CirclePause size={20} /> Tạm dừng
            </>
          ) : (
            <>
              <CirclePlay size={20} />{" "}
              {timer.status === "paused" ? "Tiếp tục" : "Bắt đầu"}
            </>
          )}
        </button>
        <button
          type="button"
          onClick={cancelTimer}
          disabled={!isActive}
          className="flex items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-900 py-4 font-bold text-zinc-300 disabled:opacity-40"
        >
          <RotateCcw size={18} /> Hủy
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          const elapsed =
            timer.plannedMinutes * 60000 - remainingAt(timer, Date.now());
          if (elapsed >= 300000) completeTimerEarly();
          else if (
            window.confirm(
              "Chưa đủ 5 phút để nhận thưởng. Bạn muốn bỏ phiên này? Chọn Hủy để giữ đồng hồ.",
            )
          )
            cancelTimer();
        }}
        disabled={!isActive}
        className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold text-zinc-400 disabled:opacity-30"
      >
        <Check size={16} /> Hoàn thành sớm
      </button>
      {selectedTag && !isActive && (
        <p className="text-center text-xs text-zinc-400">
          Nhãn đang chọn: {selectedTag.name}
        </p>
      )}
    </section>
  );
}
