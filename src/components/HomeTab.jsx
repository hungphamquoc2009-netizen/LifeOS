import { Settings } from "lucide-react";
import MorningDashboard from "./MorningDashboard.jsx";

export default function HomeTab({
  profile,
  todayKey,
  todayLog,
  dailyTools,
  schedulePlans,
  onTogglePlan,
  onOpenSchedule,
  timetable,
  onCheckIn,
  onSaveLesson,
  onDeleteLesson,
  onOpenSettings,
}) {
  return (
    <div className="space-y-4 px-4 pb-6 pt-4">
      <header className="flex items-center justify-between gap-3">
        <p className="font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
          LifeOS
        </p>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Mở cài đặt"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 transition-colors hover:text-zinc-900 active:scale-95 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
        >
          <Settings className="h-4 w-4" />
        </button>
      </header>

      <MorningDashboard
        name={profile.name}
        todayKey={todayKey}
        todayLog={todayLog}
        dailyTools={dailyTools}
        onCheckIn={onCheckIn}
        schedulePlans={schedulePlans}
        onTogglePlan={onTogglePlan}
        onOpenSchedule={onOpenSchedule}
        timetable={timetable}
        onSaveLesson={onSaveLesson}
        onDeleteLesson={onDeleteLesson}
      />
    </div>
  );
}
