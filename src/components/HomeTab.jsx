import { Bell, Search, Settings } from "lucide-react";
import MorningDashboard from "./MorningDashboard.jsx";
import ThemeSwitch from "./ThemeSwitch.jsx";

export default function HomeTab({
  state,
  profile,
  todayKey,
  todayLog,
  dailyLogs,
  strictMode = true,
  isDark = false,
  onToggleTheme,
  notificationsActive = false,
  onOpenNotifications,
  lastExportedAt = null,
  hasPersonalData = false,
  dailyTools,
  schedulePlans,
  deadlines,
  recurringChores,
  birthdays,
  onMarkChoreDone,
  onTogglePlan,
  onSavePlan,
  onLockCommitments,
  onUpdateCommitmentStatus,
  onResolveYesterdayItem,
  onOpenSchedule,
  onOpenTimetable,
  onOpenTrain,
  onStartSleep,
  onEndSleep,
  onAddTransaction,
  onSaveReflection,
  timetable,
  onCheckIn,
  onOpenSettings,
  onOpenSearch,
}) {
  return (
    <div className="space-y-2.5 px-4 pb-6 pt-3">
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
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label="Thông báo nhắc nhở"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition-colors hover:text-zinc-900 active:scale-95 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
          >
            <Bell className="h-4 w-4" />
            {notificationsActive && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500"
              />
            )}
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
        state={state}
        strictMode={strictMode}
        name={profile.name}
        sleepingSince={profile.sleepingSince}
        todayKey={todayKey}
        todayLog={todayLog}
        dailyLogs={dailyLogs}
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
        onSavePlan={onSavePlan}
        onLockCommitments={onLockCommitments}
        onUpdateCommitmentStatus={onUpdateCommitmentStatus}
        onResolveYesterdayItem={onResolveYesterdayItem}
        onOpenSchedule={onOpenSchedule}
        onOpenTimetable={onOpenTimetable}
        timetable={timetable}
      />
    </div>
  );
}
