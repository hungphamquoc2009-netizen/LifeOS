import { useMemo, useState } from "react";
import { StorageErrorContext } from "./components/storageErrorContext.js";
import BottomNav from "./components/BottomNav.jsx";
import FocusTab from "./components/FocusTab.jsx";
import HomeTab from "./components/HomeTab.jsx";
import LevelUpModal from "./components/LevelUpModal.jsx";
import QuestsTab from "./components/QuestsTab.jsx";
import ReviewModal from "./components/ReviewModal.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import StatsShopTab from "./components/StatsShopTab.jsx";
import ToastNotification from "./components/ToastNotification.jsx";
import { useLifeOSStore } from "./hooks/useLifeOSStore.js";

export default function App() {
  const store = useLifeOSStore();
  const [activeTab, setActiveTab] = useState("home");
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [reviewDraft, setReviewDraft] = useState(null);
  const [statsView, setStatsView] = useState("stats");
  const navigate = (tab) => {
    if (tab === "shop") {
      setStatsView("shop");
      setActiveTab("stats");
    } else setActiveTab(tab);
  };
  const pendingQuestsCount = useMemo(() => {
    const visibleHabits = store.state.settings.minimumViableMode
      ? store.state.habits.filter((h) => h.isMinimumViable)
      : store.state.habits;
    const completedIds = store.todayLog.completedHabitIds || [];
    const pendingHabits = visibleHabits.filter(
      (h) => !completedIds.includes(h.id),
    ).length;
    const pendingTasks = store.state.tasks.filter((t) => !t.completed).length;
    return (
      pendingHabits +
      (store.state.settings.minimumViableMode ? 0 : pendingTasks)
    );
  }, [
    store.state.settings.minimumViableMode,
    store.state.habits,
    store.state.tasks,
    store.todayLog.completedHabitIds,
  ]);

  return (
    <StorageErrorContext.Provider value={store.storageError}>
      <div className="min-h-[100dvh] bg-[#09090B] text-[#FAFAFA]">
        <ToastNotification toast={store.toast} onDismiss={store.dismissToast} />

        {store.storageError && (
          <p
            role="alert"
            className="mx-auto max-w-md bg-amber-950 px-4 py-3 text-sm text-amber-100"
          >
            {store.storageError}
          </p>
        )}
        <main className="mx-auto min-h-[100dvh] max-w-md pb-24 pt-safe">
          {activeTab === "home" && (
            <HomeTab
              profile={store.state.profile}
              settings={store.state.settings}
              habits={store.state.habits}
              todayLog={store.todayLog}
              characterLevel={store.characterLevel}
              statLevels={store.statLevels}
              isTodayQualified={store.isTodayQualified}
              onToggleMinimumViable={store.toggleMinimumViableMode}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onOpenReview={() => setIsReviewOpen(true)}
              onNavigateTab={navigate}
            />
          )}

          <div hidden={activeTab !== "focus"}>
            <FocusTab
              timer={store.timer}
              tags={store.state.tags}
              visible={activeTab === "focus"}
              onSetTimerConfig={store.setTimerConfig}
              onSetTimerTag={store.setTimerTag}
              onStartTimer={store.startTimer}
              onPauseTimer={store.pauseTimer}
              onCancelTimer={store.cancelTimer}
              onCompleteEarly={store.completeTimerEarly}
              onAddTag={store.addTag}
              onDeleteTag={store.deleteTag}
            />
          </div>

          <div hidden={activeTab !== "quests"}>
            <QuestsTab
              habits={store.state.habits}
              tasks={store.state.tasks}
              completedHabitIds={store.todayLog.completedHabitIds || []}
              minimumViableMode={store.state.settings.minimumViableMode}
              getHabitStreak={store.getHabitStreak}
              onToggleHabit={(id, desired) =>
                store.toggleHabit(id, desired, store.todayKey)
              }
              onAddHabit={store.addHabit}
              onUpdateHabit={store.updateHabit}
              onDeleteHabit={store.deleteHabit}
              onToggleTask={store.toggleTask}
              onAddTask={store.addTask}
              onDeleteTask={store.deleteTask}
              onToggleMinimumViable={store.toggleMinimumViableMode}
            />
          </div>

          <div hidden={activeTab !== "stats"}>
            <StatsShopTab
              visible={activeTab === "stats"}
              tab={statsView}
              onTabChange={setStatsView}
              tasks={store.state.tasks}
              todayKey={store.todayKey}
              dailyLogs={store.state.dailyLogs}
              tags={store.state.tags}
              habits={store.state.habits}
              coins={store.state.profile.coins}
              streakFreezes={store.state.profile.streakFreezes}
              rewards={store.state.rewards}
              redemptions={store.state.redemptions}
              onBuyStreakFreeze={store.buyStreakFreeze}
              onRedeemReward={store.redeemReward}
              onAddReward={store.addReward}
              onDeleteReward={store.deleteReward}
            />
          </div>
        </main>

        <BottomNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          timerStatus={store.timer.status}
          pendingQuestsCount={pendingQuestsCount}
        />

        {isReviewOpen && (
          <ReviewModal
            isOpen={isReviewOpen}
            key={store.todayKey}
            existingReview={store.todayLog.review}
            draft={reviewDraft?.day === store.todayKey ? reviewDraft : null}
            onClose={(draft) => {
              setReviewDraft(draft ? { ...draft, day: store.todayKey } : null);
              setIsReviewOpen(false);
            }}
            onSave={store.saveDailyReview}
          />
        )}

        <SettingsModal
          isOpen={isSettingsOpen}
          profile={store.state.profile}
          settings={store.state.settings}
          onClose={() => setIsSettingsOpen(false)}
          onUpdateName={store.updateProfileName}
          onUpdateSettings={store.updateSettings}
          onExportData={store.exportData}
          onImportData={store.importData}
          onResetAllData={store.resetAllData}
        />

        <LevelUpModal
          isOpen={Boolean(store.levelUpInfo)}
          levelUpInfo={store.levelUpInfo}
          onClose={store.dismissLevelUp}
        />
      </div>
    </StorageErrorContext.Provider>
  );
}
