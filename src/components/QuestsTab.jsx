import Modal from "./Modal.jsx";
import { useRef, useState } from "react";
import {
  BatteryLow,
  Bike,
  BookOpen,
  Brain,
  Check,
  Dumbbell,
  Flame,
  Heart,
  Pencil,
  Plus,
  Sparkles,
  Target,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  DIFFICULTY_REWARDS,
  STAT_META,
  TASK_REWARDS,
} from "../utils/gameMath.js";

const HABIT_ICONS = {
  Sparkles,
  Bike,
  Dumbbell,
  Flame,
  BookOpen,
  Brain,
  Heart,
  Target,
  Zap,
};

const ICON_OPTIONS = Object.keys(HABIT_ICONS);
const STAT_OPTIONS = ["INT", "STR", "DIS"];
const HABIT_DIFFICULTIES = ["easy", "medium", "hard"];
const TASK_DIFFICULTIES = ["default", "easy", "medium", "hard"];

export default function QuestsTab({
  habits,
  tasks,
  completedHabitIds = [],
  minimumViableMode = false,
  getHabitStreak,
  onToggleHabit,
  onAddHabit,
  onUpdateHabit,
  onDeleteHabit,
  onToggleTask,
  onAddTask,
  onDeleteTask,
  onToggleMinimumViable,
}) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formKind, setFormKind] = useState("habit"); // "habit" | "task"
  const [editingHabitId, setEditingHabitId] = useState(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);

  // Form fields
  const [title, setTitle] = useState("");
  const [stat, setStat] = useState("INT");
  const [difficulty, setDifficulty] = useState("medium");
  const [isMinimumViable, setIsMinimumViable] = useState(false);
  const [icon, setIcon] = useState("Sparkles");

  const visibleHabits = minimumViableMode
    ? habits.filter((h) => h.isMinimumViable)
    : habits;

  const pendingTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => t.completed);
  const orderedTasks = [...pendingTasks, ...completedTasks];

  const drafts = useRef(new Map());
  function openForm(kind, habit) {
    const draft = drafts.current.get(habit?.id || kind) || habit;
    setEditingHabitId(habit?.id || null);
    setFormKind(kind);
    setTitle(draft?.title ?? "");
    setStat(draft?.stat ?? (kind === "habit" ? "INT" : "DIS"));
    setDifficulty(
      draft?.difficulty ?? (kind === "habit" ? "medium" : "default"),
    );
    setIsMinimumViable(draft?.isMinimumViable ?? false);
    setIcon(draft?.icon ?? "Sparkles");
    setIsFormOpen(true);
  }
  const openCreateModal = (kind = "habit") => openForm(kind);
  const openEditHabitModal = (habit) => openForm("habit", habit);
  const closeForm = () => {
    drafts.current.set(editingHabitId || formKind, {
      title,
      stat,
      difficulty,
      isMinimumViable,
      icon,
    });
    setIsFormOpen(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;

    if (formKind === "habit") {
      if (editingHabitId) {
        if (
          !(await onUpdateHabit(editingHabitId, {
            title: title.trim(),
            stat,
            difficulty,
            isMinimumViable,
            icon,
          }))
        )
          return;
      } else {
        if (
          !(await onAddHabit({
            title: title.trim(),
            stat,
            difficulty,
            isMinimumViable,
            icon,
          }))
        )
          return;
      }
    } else {
      if (
        !(await onAddTask({
          title: title.trim(),
          stat,
          difficulty,
        }))
      )
        return;
    }

    drafts.current.delete(editingHabitId || formKind);
    setIsFormOpen(false);
  };

  const handleDeleteClick = (key, callback) => {
    if (confirmDeleteKey === key) {
      callback();
      setConfirmDeleteKey(null);
    } else {
      setConfirmDeleteKey(key);
      setTimeout(() => {
        setConfirmDeleteKey((current) => (current === key ? null : current));
      }, 3000);
    }
  };

  return (
    <div className="space-y-5 px-4 pb-24 pt-4">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#FAFAFA]">
            Quests
          </h1>
          <p className="text-xs text-[#A1A1AA]">
            Hoàn thành nhiệm vụ để cày XP & giữ chuỗi
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal("habit")}
          className="flex items-center gap-1.5 rounded-full border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-xs font-semibold text-[#FAFAFA] transition-transform active:scale-95"
        >
          <Plus className="h-3.5 w-3.5 text-[#3B82F6]" />
          <span>Thêm mới</span>
        </button>
      </header>

      {/* Minimum Viable Day Encouraging Banner */}
      {minimumViableMode && (
        <div className="flex items-start justify-between gap-3 rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-400">
              <BatteryLow className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-amber-200">
                Chế độ Ngày tối thiểu đang bật
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-amber-100/80">
                Những ngày năng lượng thấp, chỉ cần hoàn thành 1 việc nhỏ cũng
                đã là chiến thắng để giữ vững nhịp điệu.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMinimumViable}
            className="shrink-0 rounded-full border border-amber-400/30 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 active:scale-95"
          >
            Tắt
          </button>
        </div>
      )}

      {/* Section 1: Daily Habits */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Daily Habits ({visibleHabits.length})
          </h2>
          <span className="text-xs text-[#A1A1AA]">
            Đã xong{" "}
            {
              visibleHabits.filter((h) => completedHabitIds.includes(h.id))
                .length
            }
            /{visibleHabits.length}
          </span>
        </div>

        {visibleHabits.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#27272A] bg-[#18181B]/60 p-6 text-center">
            <p className="text-sm font-medium text-[#FAFAFA]">
              {minimumViableMode
                ? "Chưa có thói quen nào được đánh dấu Ngày tối thiểu."
                : "Chưa có thói quen hằng ngày nào."}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              {minimumViableMode
                ? "Tắt chế độ Ngày tối thiểu hoặc gắn nhãn MVD cho thói quen cốt lõi."
                : "Nhấn nút + để tạo thói quen đầu tiên của bạn."}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleHabits.map((habit) => {
              const isDone = completedHabitIds.includes(habit.id);
              const meta = STAT_META[habit.stat] || STAT_META.INT;
              const reward =
                DIFFICULTY_REWARDS[habit.difficulty] ||
                DIFFICULTY_REWARDS.medium;
              const streak = getHabitStreak ? getHabitStreak(habit.id) : 0;
              const IconComponent = HABIT_ICONS[habit.icon] || Sparkles;
              const deleteKey = `habit-${habit.id}`;
              const isConfirming = confirmDeleteKey === deleteKey;

              return (
                <div
                  key={habit.id}
                  className={`flex items-center gap-3 rounded-3xl border p-3.5 transition-all ${
                    isDone
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : "border-[#27272A] bg-[#18181B]"
                  }`}
                >
                  {/* Large 1-tap checkbox */}
                  <button
                    type="button"
                    onClick={() => onToggleHabit(habit.id, !isDone)}
                    aria-pressed={isDone}
                    aria-label={
                      isDone
                        ? `Bỏ hoàn thành ${habit.title}`
                        : `Hoàn thành ${habit.title}`
                    }
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 transition-all active:scale-90 ${
                      isDone
                        ? "border-emerald-500 bg-emerald-500 text-zinc-950"
                        : "border-[#27272A] bg-[#09090B] text-transparent hover:border-zinc-500"
                    }`}
                  >
                    <Check className="h-5 w-5" strokeWidth={3} />
                  </button>

                  {/* Content */}
                  <div
                    onClick={() => onToggleHabit(habit.id, !isDone)}
                    className="min-w-0 flex-1 cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-1.5">
                      <IconComponent
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: meta.color }}
                      />
                      <p
                        className={`truncate text-sm font-semibold ${
                          isDone
                            ? "text-[#A1A1AA] line-through"
                            : "text-[#FAFAFA]"
                        }`}
                      >
                        {habit.title}
                      </p>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${meta.bgClass} ${meta.textClass}`}
                      >
                        {meta.short}
                      </span>

                      <span className="rounded-md bg-[#27272A] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                        {reward.label} +{reward.xp}XP • +{reward.coins}Xu
                      </span>

                      {habit.isMinimumViable && (
                        <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                          MVD
                        </span>
                      )}

                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#F97316]">
                        <Flame className="h-3 w-3" />
                        {streak}
                      </span>
                    </div>
                  </div>

                  {/* Edit & Delete */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditHabitModal(habit)}
                      aria-label={`Sửa ${habit.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-xl text-[#A1A1AA] hover:bg-[#27272A] hover:text-[#FAFAFA] active:scale-90"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleDeleteClick(deleteKey, () =>
                          onDeleteHabit(habit.id),
                        )
                      }
                      aria-label={`Xóa ${habit.title}`}
                      className={`flex h-8 items-center justify-center rounded-xl px-2 text-xs font-semibold transition-colors active:scale-90 ${
                        isConfirming
                          ? "bg-red-500/20 text-red-400"
                          : "w-8 text-[#A1A1AA] hover:bg-[#27272A] hover:text-red-400"
                      }`}
                    >
                      {isConfirming ? (
                        "Xóa?"
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: One-off Tasks */}
      {!minimumViableMode && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
              One-off Tasks ({pendingTasks.length} chờ)
            </h2>
            <button
              type="button"
              onClick={() => openCreateModal("task")}
              className="text-xs font-semibold text-[#3B82F6] hover:underline"
            >
              + Thêm Task
            </button>
          </div>

          {orderedTasks.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#27272A] bg-[#18181B]/60 p-5 text-center">
              <p className="text-xs text-[#A1A1AA]">
                Chưa có nhiệm vụ phát sinh nào. Dùng nút + để thêm việc cần làm
                trong ngày.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {orderedTasks.map((task) => {
                const meta = STAT_META[task.stat] || STAT_META.DIS;
                const reward =
                  TASK_REWARDS[task.difficulty] || TASK_REWARDS.default;
                const deleteKey = `task-${task.id}`;
                const isConfirming = confirmDeleteKey === deleteKey;

                return (
                  <div
                    key={task.id}
                    className={`flex items-center gap-3 rounded-2xl border p-3 transition-all ${
                      task.completed
                        ? "border-zinc-800 bg-[#18181B]/50 opacity-75"
                        : "border-[#27272A] bg-[#18181B]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id, !task.completed)}
                      aria-pressed={task.completed}
                      aria-label={
                        task.completed
                          ? `Bỏ hoàn thành ${task.title}`
                          : `Hoàn thành ${task.title}`
                      }
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 transition-all active:scale-90 ${
                        task.completed
                          ? "border-emerald-500 bg-emerald-500 text-zinc-950"
                          : "border-[#27272A] bg-[#09090B] text-transparent hover:border-zinc-500"
                      }`}
                    >
                      <Check className="h-4 w-4" strokeWidth={3} />
                    </button>

                    <div
                      onClick={() => onToggleTask(task.id, !task.completed)}
                      className="min-w-0 flex-1 cursor-pointer select-none"
                    >
                      <p
                        className={`truncate text-sm font-medium ${
                          task.completed
                            ? "text-[#A1A1AA] line-through"
                            : "text-[#FAFAFA]"
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.bgClass} ${meta.textClass}`}
                        >
                          {meta.short}
                        </span>
                        <span className="text-[11px] text-[#A1A1AA]">
                          +{reward.xp} XP • +{reward.coins} Xu
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleDeleteClick(deleteKey, () =>
                          onDeleteTask(task.id),
                        )
                      }
                      aria-label={`Xóa ${task.title}`}
                      className={`flex h-8 shrink-0 items-center justify-center rounded-xl px-2 text-xs font-semibold transition-colors active:scale-90 ${
                        isConfirming
                          ? "bg-red-500/20 text-red-400"
                          : "w-8 text-[#A1A1AA] hover:bg-[#27272A] hover:text-red-400"
                      }`}
                    >
                      {isConfirming ? (
                        "Xóa?"
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Floating + Button */}
      <button
        type="button"
        onClick={() => openCreateModal("habit")}
        aria-label="Tạo thói quen hoặc nhiệm vụ mới"
        className="fixed bottom-24 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#3B82F6] text-white shadow-lg shadow-blue-500/30 transition-transform hover:bg-blue-500 active:scale-90 sm:right-[max(1rem,calc(50%-210px))]"
      >
        <Plus className="h-6 w-6" strokeWidth={2.5} />
      </button>

      {/* Add / Edit Modal */}
      {isFormOpen && (
        <Modal
          label={editingHabitId ? "Sửa thói quen" : "Thêm Quest mới"}
          onClose={closeForm}
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[#27272A] bg-[#18181B] p-5 pb-safe shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#FAFAFA]">
                {editingHabitId ? "Chỉnh sửa Habit" : "Tạo Quest mới"}
              </h3>
              <button
                type="button"
                onClick={closeForm}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Kind Switcher (hidden when editing existing habit) */}
            {!editingHabitId && (
              <div className="mt-4 grid grid-cols-2 rounded-2xl bg-[#09090B] p-1">
                <button
                  type="button"
                  aria-pressed={formKind === "habit"}
                  onClick={() => {
                    setFormKind("habit");
                    setDifficulty("medium");
                  }}
                  className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                    formKind === "habit"
                      ? "bg-[#27272A] text-[#FAFAFA]"
                      : "text-[#A1A1AA]"
                  }`}
                >
                  Daily Habit
                </button>
                <button
                  type="button"
                  aria-pressed={formKind === "task"}
                  onClick={() => {
                    setFormKind("task");
                    setDifficulty("default");
                  }}
                  className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                    formKind === "task"
                      ? "bg-[#27272A] text-[#FAFAFA]"
                      : "text-[#A1A1AA]"
                  }`}
                >
                  One-off Task
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {/* Title */}
              <div>
                <label
                  htmlFor="quest-title"
                  className="mb-1.5 block text-xs font-medium text-[#A1A1AA]"
                >
                  Tên {formKind === "habit" ? "thói quen" : "nhiệm vụ"}
                </label>
                <input
                  type="text"
                  required
                  id="quest-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    formKind === "habit"
                      ? "VD: Đọc sách 20 phút"
                      : "VD: Nộp báo cáo tuần"
                  }
                  className="w-full rounded-2xl border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder-zinc-500 focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              {/* Stat Selection */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#A1A1AA]">
                  Chỉ số cộng thưởng
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {STAT_OPTIONS.map((key) => {
                    const meta = STAT_META[key];
                    const selected = stat === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setStat(key)}
                        className={`rounded-2xl border px-3 py-2 text-xs font-semibold transition-all ${
                          selected
                            ? `${meta.borderClass} ${meta.bgClass} ${meta.textClass}`
                            : "border-[#27272A] bg-[#09090B] text-[#A1A1AA]"
                        }`}
                      >
                        {meta.short} • {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Difficulty Selection */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#A1A1AA]">
                  Độ khó & Phần thưởng
                </label>
                <div
                  className={`grid gap-2 ${
                    formKind === "habit" ? "grid-cols-3" : "grid-cols-2"
                  }`}
                >
                  {(formKind === "habit"
                    ? HABIT_DIFFICULTIES
                    : TASK_DIFFICULTIES
                  ).map((diffKey) => {
                    const info =
                      formKind === "habit"
                        ? DIFFICULTY_REWARDS[diffKey]
                        : TASK_REWARDS[diffKey];
                    const selected = difficulty === diffKey;
                    return (
                      <button
                        key={diffKey}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setDifficulty(diffKey)}
                        className={`rounded-2xl border px-3 py-2 text-left transition-all ${
                          selected
                            ? "border-[#3B82F6] bg-[#3B82F6]/15 text-[#FAFAFA]"
                            : "border-[#27272A] bg-[#09090B] text-[#A1A1AA]"
                        }`}
                      >
                        <p className="text-xs font-semibold">{info.label}</p>
                        <p className="text-[10px] opacity-80">
                          +{info.xp}XP / +{info.coins}Xu
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Habit specific: Icon & Minimum Viable */}
              {formKind === "habit" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#A1A1AA]">
                      Biểu tượng
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ICON_OPTIONS.map((iconKey) => {
                        const IconComp = HABIT_ICONS[iconKey];
                        const selected = icon === iconKey;
                        return (
                          <button
                            key={iconKey}
                            type="button"
                            aria-label={iconKey}
                            aria-pressed={selected}
                            onClick={() => setIcon(iconKey)}
                            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                              selected
                                ? "border-[#3B82F6] bg-[#3B82F6]/20 text-[#3B82F6]"
                                : "border-[#27272A] bg-[#09090B] text-[#A1A1AA]"
                            }`}
                          >
                            <IconComp className="h-4 w-4" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-[#27272A] bg-[#09090B] px-3.5 py-3">
                    <div>
                      <p className="text-xs font-semibold text-[#FAFAFA]">
                        Giữ trong Ngày tối thiểu (MVD)
                      </p>
                      <p className="text-[11px] text-[#A1A1AA]">
                        Vẫn hiển thị khi bật chế độ năng lượng thấp
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={isMinimumViable}
                      onChange={(e) => setIsMinimumViable(e.target.checked)}
                      className="h-4 w-4 accent-amber-500"
                    />
                  </label>
                </>
              )}

              <button
                type="submit"
                className="w-full rounded-2xl bg-[#3B82F6] py-3 text-sm font-bold text-white transition-transform hover:bg-blue-500 active:scale-[0.98]"
              >
                {editingHabitId ? "Lưu thay đổi" : "Thêm Quest"}
              </button>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
