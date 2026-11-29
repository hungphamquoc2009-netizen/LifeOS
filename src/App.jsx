import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { StorageErrorContext } from "./components/storageErrorContext.js";
import BottomNav from "./components/BottomNav.jsx";
import HomeTab from "./components/HomeTab.jsx";
import ScheduleTab from "./components/ScheduleTab.jsx";
import SettingsModal from "./components/SettingsModal.jsx";
import ToastNotification from "./components/ToastNotification.jsx";
import { useLifeOSStore } from "./hooks/useLifeOSStore.js";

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
  const [activeTab, setActiveTab] = useState("home");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [swUpdate, setSwUpdate] = useState(null);
  const systemDark = useSyncExternalStore(subscribeSystemDark, getSystemDark);

  const themeSetting = store.state.settings.theme || "dark";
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

  return (
    <StorageErrorContext.Provider value={store.storageError}>
      <div className="min-h-[100dvh] bg-zinc-100 text-zinc-900 dark:bg-[#09090B] dark:text-[#FAFAFA]">
        <ToastNotification toast={store.toast} onDismiss={store.dismissToast} />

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
          className="mx-auto min-h-[100dvh] max-w-md pb-[calc(7rem+env(safe-area-inset-bottom,0px))] pt-safe"
        >
          {activeTab === "home" ? (
            <HomeTab
              profile={store.state.profile}
              todayKey={store.todayKey}
              todayLog={store.todayLog}
              dailyTools={{
                countdown: {
                  items: store.state.countdowns,
                  onSave: store.saveCountdown,
                  onPin: store.setCountdownPinned,
                  onDelete: store.deleteCountdown,
                },
                wellness: {
                  waterGoal: store.state.settings.waterGoal,
                  onAdjustWater: store.adjustWaterCups,
                  onSetSupplement: store.setSupplement,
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
              onTogglePlan={store.toggleSchedulePlan}
              onOpenSchedule={() => setActiveTab("schedule")}
              timetable={store.state.timetable}
              onCheckIn={store.checkInToday}
              onSaveLesson={store.saveTimetableLesson}
              onDeleteLesson={store.deleteTimetableLesson}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          ) : (
            <ScheduleTab
              todayKey={store.todayKey}
              plans={store.state.schedulePlans}
              timetable={store.state.timetable}
              onSavePlan={store.saveSchedulePlan}
              onTogglePlan={store.toggleSchedulePlan}
              onDeletePlan={store.deleteSchedulePlan}
            />
          )}
        </main>
        <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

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
      </div>
    </StorageErrorContext.Provider>
  );
}
