import {
  BatteryLow,
  BookHeart,
  CheckCircle2,
  ChevronRight,
  Coins,
  Flame,
  Settings,
  Shield,
  Sparkles,
  Timer,
} from "lucide-react";
import { STAT_META, STREAK_MIN_FOCUS_MINUTES } from "../utils/gameMath.js";

const STAT_KEYS = ["INT", "STR", "DIS"];

export default function HomeTab({
  profile,
  settings,
  habits,
  todayLog,
  characterLevel,
  statLevels,
  isTodayQualified,
  onToggleMinimumViable,
  onOpenSettings,
  onOpenReview,
  onNavigateTab,
}) {
  const visibleHabits = settings.minimumViableMode ? habits.filter(h => h.isMinimumViable) : habits;
  const completedHabitsCount = visibleHabits.filter((h) =>
    (todayLog.completedHabitIds || []).includes(h.id)
  ).length;
  const totalHabitsCount = visibleHabits.length;
  const hasReviewedToday = Boolean(todayLog.review);

  return (
    <div className="space-y-4 px-4 pb-6 pt-4">
      {/* Header: Name + Currencies + Settings */}
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
            LifeOS RPG
          </p>
          <h1 className="truncate text-xl font-bold tracking-tight text-[#FAFAFA]">
            {profile.name}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateTab("shop")}
            title="Số dư Xu"
            className="flex items-center gap-1.5 rounded-full border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-sm font-semibold text-[#EAB308] transition-transform active:scale-95"
          >
            <Coins className="h-4 w-4" />
            <span>{profile.coins}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab("shop")}
            title="Khiên Streak Freeze"
            className="flex items-center gap-1.5 rounded-full border border-[#27272A] bg-[#18181B] px-3 py-1.5 text-sm font-semibold text-sky-400 transition-transform active:scale-95"
          >
            <Shield className="h-4 w-4" />
            <span>{profile.streakFreezes}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Mở cài đặt"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#27272A] bg-[#18181B] text-[#A1A1AA] transition-colors hover:text-[#FAFAFA] active:scale-95"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Character Card */}
      <section className="rounded-3xl border border-[#27272A] bg-gradient-to-br from-[#18181B] via-[#18181B] to-zinc-900/90 p-5 shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-500/30 bg-blue-500/15 text-blue-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-[#3B82F6]/20 px-2.5 py-0.5 text-xs font-bold tracking-wide text-[#3B82F6]">
                  LV. {characterLevel.level}
                </span>
                <span className="text-xs text-[#A1A1AA]">
                  Tổng {characterLevel.totalXp.toLocaleString("vi-VN")} XP
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-[#FAFAFA]">
                Hồ sơ nhân vật
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="text-sm font-bold text-[#FAFAFA]">
              {characterLevel.progressPercent}%
            </span>
            <p className="text-[11px] text-[#A1A1AA]">lên cấp</p>
          </div>
        </div>

        <div className="mt-4">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#09090B]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#3B82F6] via-[#A855F7] to-[#F97316] transition-all duration-500"
              style={{ width: `${characterLevel.progressPercent}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>
              {characterLevel.currentLevelXp} / {characterLevel.nextLevelXp} XP
            </span>
            <span>Cấp kế tiếp: LV. {characterLevel.level + 1}</span>
          </div>
        </div>
      </section>

      {/* 3 Stat Bars: INT, STR, DIS */}
      <section className="rounded-3xl border border-[#27272A] bg-[#18181B] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Chỉ số cốt lõi
          </h2>
          <span className="text-xs text-[#A1A1AA]">
            +{todayLog.xpEarned || 0} XP hôm nay
          </span>
        </div>

        <div className="space-y-3.5">
          {STAT_KEYS.map((key) => {
            const meta = STAT_META[key];
            const info = statLevels[key];

            return (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold ${meta.bgClass} ${meta.textClass}`}
                    >
                      {meta.short}
                    </span>
                    <span className="font-medium text-[#FAFAFA]">
                      {meta.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#A1A1AA]">
                      {info.currentLevelXp}/{info.nextLevelXp} XP
                    </span>
                    <span className="font-bold text-[#FAFAFA]">
                      LV.{info.level}
                    </span>
                  </div>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-[#09090B]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${info.progressPercent}%`,
                      backgroundColor: meta.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Minimum Viable Day Toggle */}
      <section
        className={`rounded-3xl border p-4 transition-colors ${
          settings.minimumViableMode
            ? "border-amber-500/40 bg-amber-500/10"
            : "border-[#27272A] bg-[#18181B]"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                settings.minimumViableMode
                  ? "bg-amber-500/20 text-amber-400"
                  : "bg-[#27272A] text-[#A1A1AA]"
              }`}
            >
              <BatteryLow className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#FAFAFA]">
                Chế độ Ngày tối thiểu
              </p>
              <p className="text-xs text-[#A1A1AA]">
                {settings.minimumViableMode
                  ? "Đang lọc chỉ hiện thói quen cốt lõi"
                  : "Bật khi mệt mỏi để giữ đà không đứt chuỗi"}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.minimumViableMode}
            aria-label="Bật tắt chế độ Ngày tối thiểu"
            onClick={onToggleMinimumViable}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors ${
              settings.minimumViableMode ? "bg-amber-500" : "bg-[#27272A]"
            }`}
          >
            <span
              className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.minimumViableMode ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </section>

      {/* 3 Today Stats Cards */}
      <section className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigateTab("focus")}
          className="flex flex-col items-start justify-between rounded-2xl border border-[#27272A] bg-[#18181B] p-3.5 text-left transition-transform active:scale-95"
        >
          <div className="flex w-full items-center justify-between">
            <Timer className="h-4 w-4 text-[#3B82F6]" />
            <span className="text-[10px] font-medium text-[#A1A1AA]">
              Hôm nay
            </span>
          </div>
          <div className="mt-2.5">
            <p className="text-lg font-bold leading-tight text-[#FAFAFA]">
              {todayLog.focusMinutes || 0}p
            </p>
            <p className="text-[11px] text-[#A1A1AA]">Phút Focus</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("quests")}
          className="flex flex-col items-start justify-between rounded-2xl border border-[#27272A] bg-[#18181B] p-3.5 text-left transition-transform active:scale-95"
        >
          <div className="flex w-full items-center justify-between">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span className="text-[10px] font-medium text-[#A1A1AA]">
              Habits
            </span>
          </div>
          <div className="mt-2.5">
            <p className="text-lg font-bold leading-tight text-[#FAFAFA]">
              {completedHabitsCount}/{totalHabitsCount}
            </p>
            <p className="text-[11px] text-[#A1A1AA]">Thói quen</p>
          </div>
        </button>

        <div className="flex flex-col items-start justify-between rounded-2xl border border-[#27272A] bg-[#18181B] p-3.5">
          <div className="flex w-full items-center justify-between">
            <Flame className="h-4 w-4 text-[#F97316]" />
            <span
              className={`h-2 w-2 rounded-full ${
                isTodayQualified ? "bg-emerald-400" : "bg-zinc-600"
              }`}
              title={
                isTodayQualified
                  ? "Đã đạt chuẩn giữ chuỗi hôm nay"
                  : `Cần xong 1 Habit hoặc ${STREAK_MIN_FOCUS_MINUTES}p Focus`
              }
            />
          </div>
          <div className="mt-2.5">
            <p className="text-lg font-bold leading-tight text-[#FAFAFA]">
              {profile.currentStreak || 0} ngày
            </p>
            <p className="text-[11px] text-[#A1A1AA]">
              {isTodayQualified ? "Đã giữ chuỗi" : "Streak 🔥"}
            </p>
          </div>
        </div>
      </section>

      {/* 1-Minute Review Button */}
      <button
        type="button"
        onClick={onOpenReview}
        className="flex w-full items-center justify-between rounded-3xl border border-[#27272A] bg-[#18181B] p-4 text-left transition-all hover:border-purple-500/40 active:scale-[0.99]"
      >
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
              hasReviewedToday
                ? "bg-emerald-500/15 text-emerald-400"
                : "bg-[#A855F7]/15 text-[#A855F7]"
            }`}
          >
            <BookHeart className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#FAFAFA]">
              1-Minute Review
            </p>
            <p className="text-xs text-[#A1A1AA]">
              {hasReviewedToday
                ? `Đã tổng kết hôm nay (${todayLog.review.mood}/10) • Chạm để sửa`
                : "Nhìn lại nhanh cuối ngày (+15 DIS XP, +10 Xu)"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!hasReviewedToday && (
            <span className="rounded-full bg-[#A855F7]/20 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
              +15 XP
            </span>
          )}
          <ChevronRight className="h-4 w-4 text-[#A1A1AA]" />
        </div>
      </button>
    </div>
  );
}
