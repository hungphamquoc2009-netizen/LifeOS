import {
  Suspense,
  lazy,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { StorageErrorContext } from "./components/storageErrorContext.js";
import BottomNav from "./components/BottomNav.jsx";
import FocusDynamicIsland from "./components/FocusDynamicIsland.jsx";
import GlobalSearchModal from "./components/GlobalSearchModal.jsx";
import HomeTab from "./components/HomeTab.jsx";
import NotificationModal from "./components/NotificationModal.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import ShortcutImportModal from "./components/ShortcutImportModal.jsx";
import ToastNotification from "./components/ToastNotification.jsx";
import { useLifeOSStore } from "./hooks/useLifeOSStore.js";

const ScheduleTab = lazy(() => import("./components/ScheduleTab.jsx"));
const TrainTab = lazy(() => import("./components/TrainTab.jsx"));
const VaultTab = lazy(() => import("./components/VaultTab.jsx"));
const HistoryTab = lazy(() => import("./components/HistoryTab.jsx"));
import { parseTransactionUrlParams } from "./utils/bankMessageParser.js";
import { formatDateKey } from "./utils/dateUtils.js";
import {
  collectDueReminders,
  getNotificationPermission,
  readDeliveredReminderKeys,
  sendDeviceNotification,
  writeDeliveredReminderKeys,
} from "./utils/notifications.js";
import { DEFAULT_THEME } from "./utils/seedData.js";
import { isVaultUnlocked } from "./utils/pinHash.js";

function subscribeSystemDark(callback) {
  const query = window.matchMedia?.("(prefers-color-scheme: dark)");
  if (!query) return () => {};
  query.addEventListener?.("change", callback);
  return () => query.removeEventListener?.("change", callback);
}

function getSystemDark() {
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? true;
}

export default function App() {
  const store = useLifeOSStore();
  const [{ tab: activeTab, subTabTarget }, setNavigation] = useState({
    tab: "home",
    subTabTarget: null,
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [shortcutImport, setShortcutImport] = useState(null);
  const [unlockedPinHash, setUnlockedPinHash] = useState(null);
  const [swUpdate, setSwUpdate] = useState(null);
  const systemDark = useSyncExternalStore(subscribeSystemDark, getSystemDark);
  const { vaultPinHash } = store.state.settings;
  const vaultLocked =
    Boolean(vaultPinHash) && !isVaultUnlocked(vaultPinHash, unlockedPinHash);

  useEffect(() => {
    const consumeUrlImport = () => {
      if (!window.location.search) return;
      const parsed = parseTransactionUrlParams(window.location.search);
      if (!parsed) return;
      window.history.replaceState({}, "", window.location.pathname);
      setShortcutImport(parsed);
    };
    consumeUrlImport();
    window.addEventListener("popstate", consumeUrlImport);
    return () => window.removeEventListener("popstate", consumeUrlImport);
  }, []);

  useEffect(() => {
    if (unlockedPinHash !== null && unlockedPinHash !== vaultPinHash) {
      setUnlockedPinHash(null);
    }
  }, [unlockedPinHash, vaultPinHash]);

  const themeSetting = store.state.settings.theme || DEFAULT_THEME;
  const resolvedTheme =
    themeSetting === "system" ? (systemDark ? "dark" : "light") : themeSetting;

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.setAttribute("data-theme", resolvedTheme);
    root.style.colorScheme = resolvedTheme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        "content",
        resolvedTheme === "dark" ? "#09090B" : "#F4F4F5",
      );
    }
  }, [resolvedTheme]);

  useEffect(() => {
    let mounted = true;
    const onSwUpdate = (event) => {
      if (event.detail?.worker) setSwUpdate(event.detail);
    };
    window.addEventListener("lifeos:sw-update", onSwUpdate);
    // The registration may already have announced an update before React mounted.
    navigator.serviceWorker
      ?.getRegistration?.()
      .then((registration) => {
        if (mounted && registration?.active && registration.waiting) {
          setSwUpdate({ registration, worker: registration.waiting });
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
      window.removeEventListener("lifeos:sw-update", onSwUpdate);
    };
  }, []);

  const applySwUpdate = () => {
    const worker = swUpdate.registration?.waiting ?? swUpdate.worker;
    const serviceWorker = navigator.serviceWorker;
    setSwUpdate(null);
    if (serviceWorker.controller === worker) {
      window.location.reload();
    } else if (worker.state !== "redundant") {
      serviceWorker.addEventListener(
        "controllerchange",
        () => window.location.reload(),
        { once: true },
      );
      worker.postMessage({ type: "SKIP_WAITING" });
    }
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!store.state.settings.notificationsEnabled) return;
    const flush = () => {
      if (getNotificationPermission() !== "granted") return;
      const delivered = readDeliveredReminderKeys();
      const due = collectDueReminders(store.state, Date.now(), delivered);
      if (!due.length) return;
      for (const item of due) {
        delivered.add(item.key);
        void sendDeviceNotification(item);
      }
      writeDeliveredReminderKeys(delivered);
    };
    const onShow = () => {
      if (!document.hidden) flush();
    };
    flush();
    const interval = setInterval(flush, 60000);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [store.state]);

  const showDynamicIsland =
    activeTab !== "train" &&
    (store.timer.status !== "idle" ||
      Boolean(store.state.profile.sleepingSince));

  function navigate(tab, subTab) {
    setNavigation((current) => {
      if (subTab) {
        return {
          tab,
          subTabTarget: {
            key: subTab,
            request: (current.subTabTarget?.request ?? 0) + 1,
          },
        };
      }
      return current.tab === tab ? current : { tab, subTabTarget: null };
    });
  }

  return (
    <StorageErrorContext.Provider value={store.storageError}>
      <div className="min-h-[100dvh] w-full overflow-x-clip bg-zinc-100 text-zinc-900 dark:bg-[#09090B] dark:text-[#FAFAFA]">
        <ToastNotification
          toast={store.toast}
          onDismiss={store.dismissToast}
          onUndo={(undo) => {
            store.dismissToast();
            void store.restoreDeletedItem(undo);
          }}
        />

        {showDynamicIsland && (
          <FocusDynamicIsland
            timer={store.timer}
            tags={store.state.tags}
            todayFocusMinutes={store.todayLog.focusMinutes || 0}
            todaySessionsCount={store.todayLog.focusSessions?.length || 0}
            sleepingSince={store.state.profile.sleepingSince}
            todaySleepMinutes={store.todayLog.sleepMinutes || 0}
            onStartTimer={store.startTimer}
            onPauseTimer={store.pauseTimer}
            onCancelTimer={store.cancelTimer}
            onCompleteTimerEarly={store.completeTimerEarly}
            onSelectTag={store.setTimerTag}
            onStartSleep={store.startSleep}
            onEndSleep={store.endSleep}
          />
        )}

        <div
          className={
            showDynamicIsland
              ? "pt-[calc(3.25rem+env(safe-area-inset-top,0px))]"
              : "pt-safe"
          }
        >
          {swUpdate && (
            <div
              role="region"
              aria-label="Cập nhật ứng dụng"
              className="mx-auto flex max-w-md items-center justify-between gap-3 border-b border-blue-500/30 bg-blue-500/15 px-4 py-2.5 text-sm text-blue-950 dark:text-blue-100"
            >
              <span className="font-medium">Đã có bản cập nhật mới</span>
              <button
                type="button"
                onClick={applySwUpdate}
                className="shrink-0 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 dark:bg-blue-400 dark:text-zinc-950 dark:hover:bg-blue-300"
              >
                Tải lại
              </button>
            </div>
          )}

          {store.storageError && (
            <p
              role="alert"
              className="mx-auto max-w-md bg-amber-950 px-4 py-3 text-sm text-amber-100"
            >
              {store.storageError}
            </p>
          )}
          <main
            id={activeTab}
            tabIndex={-1}
            className="mx-auto min-h-[100dvh] max-w-md pb-[calc(7rem+env(safe-area-inset-bottom,0px))]"
          >
          {activeTab === "home" && (
            <HomeTab
              profile={store.state.profile}
              todayKey={store.todayKey}
              todayLog={store.todayLog}
              dailyLogs={store.state.dailyLogs}
              isDark={resolvedTheme === "dark"}
              onToggleTheme={(nextDark) =>
                store.updateSettings({ theme: nextDark ? "dark" : "light" })
              }
              notificationsActive={
                Boolean(store.state.settings.notificationsEnabled) &&
                getNotificationPermission() === "granted"
              }
              onOpenNotifications={() => setIsNotificationOpen(true)}
              lastExportedAt={store.state.settings.lastExportedAt}
              hasPersonalData={
                (store.state.schedulePlans?.length || 0) +
                  (store.state.deadlines?.length || 0) +
                  (store.state.transactions?.length || 0) +
                  (store.state.vaultNotes?.length || 0) >
                0
              }
              onOpenSearch={() => setIsSearchOpen(true)}
              onSaveReflection={store.saveDailyReflection}
              dailyTools={{
                countdown: {
                  items: store.state.countdowns,
                  onSave: store.saveCountdown,
                  onPin: store.setCountdownPinned,
                  onDelete: store.deleteCountdown,
                },
                notes: {
                  notes: store.state.quickNotes,
                  onAdd: store.addQuickNote,
                  onDelete: store.deleteQuickNote,
                  onConvertToPlan: store.convertQuickNoteToPlan,
                },
                onSetBedtimeStep: store.setBedtimeStep,
              }}
              schedulePlans={store.state.schedulePlans}
              deadlines={store.state.deadlines}
              recurringChores={store.state.recurringChores}
              birthdays={store.state.birthdays}
              onMarkChoreDone={store.markChoreDone}
              onTogglePlan={store.toggleSchedulePlan}
              onSavePlan={store.saveSchedulePlan}
              onOpenSchedule={() => navigate("schedule")}
              onOpenTimetable={() => navigate("schedule", "timetable")}
              onOpenTrain={() => navigate("train")}
              onOpenIelts={() => navigate("train", "ielts")}
              onSaveIeltsLog={store.saveIeltsLog}
              onDeleteIeltsLog={store.deleteIeltsLog}
              onStartSleep={store.startSleep}
              onEndSleep={store.endSleep}
              onAddTransaction={store.addTransaction}
              timetable={store.state.timetable}
              onCheckIn={store.checkInToday}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          )}
          {activeTab !== "home" && (
            <Suspense
              key={activeTab}
              fallback={
                <div className="p-6 text-center text-xs text-zinc-500">
                  Đang tải…
                </div>
              }
            >
              {activeTab === "schedule" && (
                <ScheduleTab
                  subTabTarget={subTabTarget}
                  todayKey={store.todayKey}
                  plans={store.state.schedulePlans}
                  deadlines={store.state.deadlines}
                  timetable={store.state.timetable}
                  dailyLogs={store.state.dailyLogs}
                  reminderLeadMinutes={store.state.settings.reminderLeadMinutes ?? 15}
                  onSavePlan={store.saveSchedulePlan}
                  onTogglePlan={store.toggleSchedulePlan}
                  onDeletePlan={store.deleteSchedulePlan}
                  onSaveDeadline={store.saveDeadline}
                  onToggleDeadline={store.toggleDeadline}
                  onToggleDeadlineSubtask={store.toggleDeadlineSubtask}
                  onDeleteDeadline={store.deleteDeadline}
                  onCreateSpacedReview={store.createSpacedReviewPlans}
                />
              )}
              {activeTab === "train" && (
                <TrainTab
                  subTabTarget={subTabTarget}
                  state={store.state}
                  vaultLocked={vaultLocked}
                  timer={store.timer}
                  todayKey={store.todayKey}
                  todayLog={store.todayLog}
                  onStartTimer={store.startTimer}
                  onPauseTimer={store.pauseTimer}
                  onCancelTimer={store.cancelTimer}
                  onCompleteTimerEarly={store.completeTimerEarly}
                  onSetTimerConfig={store.setTimerConfig}
                  onExtendTimer={store.extendTimer}
                  onSetTimerTag={store.setTimerTag}
                  onSetTimerMode={store.setTimerMode}
                  onSetTimerDeadline={store.setTimerDeadline}
                  onAddTag={store.addTag}
                  onDeleteTag={store.deleteTag}
                  onStartSleep={store.startSleep}
                  onEndSleep={store.endSleep}
                  onAddWorkout={store.addWorkout}
                  onSaveWorkout={store.saveWorkout}
                  onDeleteWorkout={store.deleteWorkout}
                  onSaveExamLog={store.saveExamLog}
                  onDeleteExamLog={store.deleteExamLog}
                  onSaveIeltsLog={store.saveIeltsLog}
                  onDeleteIeltsLog={store.deleteIeltsLog}
                  onUpdateSettings={store.updateSettings}
                />
              )}
              {activeTab === "vault" && (
                <VaultTab
                  subTabTarget={subTabTarget}
                  state={store.state}
                  vaultPinHash={vaultPinHash}
                  vaultUnlocked={isVaultUnlocked(vaultPinHash, unlockedPinHash)}
                  onUnlockVault={() => setUnlockedPinHash(vaultPinHash)}
                  onLockVault={() => setUnlockedPinHash(null)}
                  onAddTransaction={store.addTransaction}
                  onSaveTransaction={store.saveTransaction}
                  onDeleteTransaction={store.deleteTransaction}
                  onSetWalletBalances={store.setWalletBalances}
                  onTransferWalletFunds={store.transferWalletFunds}
                  onSyncBankTransactions={store.syncBankTransactions}
                  onSaveDebt={store.saveDebt}
                  onToggleDebtSettled={store.toggleDebtSettled}
                  onDeleteDebt={store.deleteDebt}
                  onSaveSavingsGoal={store.saveSavingsGoal}
                  onAdjustSavingsGoal={store.adjustSavingsGoal}
                  onDeleteSavingsGoal={store.deleteSavingsGoal}
                  onSaveChore={store.saveChore}
                  onMarkChoreDone={store.markChoreDone}
                  onDeleteChore={store.deleteChore}
                  onSaveBirthday={store.saveBirthday}
                  onDeleteBirthday={store.deleteBirthday}
                  onSaveVaultNote={store.saveVaultNote}
                  onDeleteVaultNote={store.deleteVaultNote}
                  onCreateSpacedReview={store.createSpacedReviewPlans}
                  onSavePrepList={store.savePrepList}
                  onTogglePrepListItem={store.togglePrepListItem}
                  onResetPrepList={store.resetPrepList}
                  onDeletePrepList={store.deletePrepList}
                  onUpdateSettings={store.updateSettings}
                />
              )}
              {activeTab === "history" && (
                <HistoryTab
                  state={store.state}
                  todayKey={store.todayKey}
                  vaultLocked={vaultLocked}
                  onNavigate={navigate}
                />
              )}
            </Suspense>
          )}
          </main>
        </div>
        <BottomNav
          activeTab={activeTab}
          onSelectTab={navigate}
          isTimerRunning={store.timer.status !== "idle"}
        />

        <GlobalSearchModal
          isOpen={isSearchOpen}
          state={store.state}
          vaultLocked={vaultLocked}
          onNavigate={navigate}
          onClose={() => setIsSearchOpen(false)}
        />

        <NotificationModal
          isOpen={isNotificationOpen}
          state={store.state}
          onClose={() => setIsNotificationOpen(false)}
          onUpdateSettings={store.updateSettings}
        />

        <SettingsModal
          isOpen={isSettingsOpen}
          profile={store.state.profile}
          settings={store.state.settings}
          onClose={() => setIsSettingsOpen(false)}
          onUpdateName={store.updateProfileName}
          onUpdateSettings={store.updateSettings}
          onExportData={store.exportData}
          onMarkBackupExported={store.markBackupExported}
          onImportData={store.importData}
          onResetAllData={store.resetAllData}
        />

        {shortcutImport && (
          <ShortcutImportModal
            initialData={shortcutImport}
            showPasteInput={false}
            todayKey={formatDateKey(new Date())}
            walletBalances={store.state.walletBalances}
            vaultLocked={vaultLocked}
            vaultPinHash={vaultPinHash}
            onUnlockVault={() => setUnlockedPinHash(vaultPinHash)}
            onSaveTransaction={store.saveTransaction}
            onSetWalletBalances={store.setWalletBalances}
            onClose={() => setShortcutImport(null)}
          />
        )}
      </div>
    </StorageErrorContext.Provider>
  );
}
