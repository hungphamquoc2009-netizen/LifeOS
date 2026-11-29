import { Search, Settings } from "lucide-react";
import MorningDashboard from "./MorningDashboard.jsx";
import ThemeSwitch from "./ThemeSwitch.jsx";

export default function HomeTab({
  profile,
  todayKey,
  todayLog,
  isDark = false,
  onToggleTheme,
  lastExportedAt = null,
  hasPersonalData = false,
  dailyTools,
  schedulePlans,
  deadlines,
  recurringChores,
  birthdays,
  onMarkChoreDone,
  onTogglePlan,
  onOpenSchedule,
  onOpenTrain,
  onStartSleep,
  onEndSleep,
  onAddTransaction,
  onSaveReflection,
  timetable,
  onCheckIn,
  onSaveLesson,
  onDeleteLesson,
  onOpenSettings,
  onOpenSearch,
}) {
  return (
    <div className="space-y-4 px-4 pb-6 pt-4">
      <header className="flex items-center justify-between gap-3">
        <p className="font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
          LifeOS
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Tìm kiếm nhanh"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition-colors hover:text-zinc-900 active:scale-95 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
          >
            <Search className="h-4 w-4" />
          </button>
          <ThemeSwitch isDark={isDark} onToggle={onToggleTheme} />
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Mở cài đặt"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition-colors hover:text-zinc-900 active:scale-95 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      <MorningDashboard
        name={profile.name}
        sleepingSince={profile.sleepingSince}
        todayKey={todayKey}
        todayLog={todayLog}
        lastExportedAt={lastExportedAt}
        hasPersonalData={hasPersonalData}
        onOpenSettings={onOpenSettings}
        onSaveReflection={onSaveReflection}
        dailyTools={dailyTools}
        onCheckIn={onCheckIn}
        onStartSleep={onStartSleep}
        onEndSleep={onEndSleep}
        onAddTransaction={onAddTransaction}
        onOpenTrain={onOpenTrain}
        schedulePlans={schedulePlans}
        deadlines={deadlines}
        recurringChores={recurringChores}
        birthdays={birthdays}
        onMarkChoreDone={onMarkChoreDone}
        onTogglePlan={onTogglePlan}
        onOpenSchedule={onOpenSchedule}
        timetable={timetable}
        onSaveLesson={onSaveLesson}
        onDeleteLesson={onDeleteLesson}
      />
    </div>
  );
}
