import Modal from "./Modal.jsx";
import { isPositiveInteger, parseBackup } from "../store/schema.js";
import { formatDateKey, getLogicalDateKey } from "../utils/dateUtils.js";
import { DEFAULT_THEME } from "../utils/seedData.js";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Download,
  FileJson,
  Lock,
  Monitor,
  Moon,
  Send,
  Settings,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { hashVaultPin, isValidPin, verifyVaultPin } from "../utils/pinHash.js";
import {
  ensureNotificationPermission,
  getNotificationPermission,
  PERMISSION_STATUS,
  REMINDER_LEAD_OPTIONS,
  sendDeviceNotification,
} from "../utils/notifications.js";

const THEME_OPTIONS = [
  { value: "dark", label: "Tối", icon: Moon },
  { value: "light", label: "Sáng", icon: Sun },
  { value: "system", label: "Theo máy", icon: Monitor },
];

function SpendingBudgetSetting({ budget, periodDays, onSave }) {
  const [value, setValue] = useState(String(budget));
  const [saving, setSaving] = useState(false);
  const number = Number(value);
  const save = async (event) => {
    event.preventDefault();
    if (!isPositiveInteger(number) || number === budget) return;
    setSaving(true);
    try {
      await onSave(number);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={save} className="flex items-end gap-2">
      <label className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        Ngân sách chi tiêu (VNĐ)
        <span className="ml-1 text-xs font-normal text-zinc-600 dark:text-zinc-400">
          / {periodDays} ngày
        </span>
        <input
          type="number"
          name="weeklyBudget"
          min="1"
          step="1"
          required
          value={value}
          disabled={saving}
          onChange={(event) => setValue(event.target.value)}
          className="mt-2 w-full min-w-0 rounded-2xl border border-zinc-300 bg-zinc-50 px-3.5 py-3 font-mono text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-100"
        />
      </label>
      <button
        type="submit"
        disabled={saving || !isPositiveInteger(number) || number === budget}
        className="min-h-11 rounded-xl border border-zinc-300 px-3 text-sm font-semibold text-emerald-700 disabled:opacity-50 dark:border-[#3f3f46] dark:text-emerald-300"
      >
        Lưu ngân sách
      </button>
    </form>
  );
}

export default function SettingsModal({
  isOpen,
  profile,
  settings,
  onClose,
  onUpdateName,
  onUpdateSettings,
  onExportData,
  onMarkBackupExported,
  onImportData,
  onResetAllData,
}) {
  const [name, setName] = useState(profile?.name || "");
  const [confirmReset, setConfirmReset] = useState(false);
  const [fileError, setFileError] = useState("");
  const [pinMode, setPinMode] = useState(null); // null | "set" | "change" | "remove"
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [notifFeedback, setNotifFeedback] = useState("");
  const [notifPermission, setNotifPermission] = useState(() =>
    getNotificationPermission(),
  );
  const fileRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(profile?.name || "");
    setConfirmReset(false);
    setPinMode(null);
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setPinError("");
    setNotifFeedback("");
    setNotifPermission(getNotificationPermission());
  }, [isOpen, profile?.name]);

  if (!isOpen) return null;

  const currentTheme = settings.theme || DEFAULT_THEME;

  const toggleDeviceNotifications = async () => {
    setNotifFeedback("");
    if (settings.notificationsEnabled) {
      await onUpdateSettings({ notificationsEnabled: false });
      return;
    }
    const check = await ensureNotificationPermission();
    setNotifPermission(check.permission);
    if (!check.ok) {
      setNotifFeedback(check.message);
      return;
    }
    await onUpdateSettings({ notificationsEnabled: true });
    setNotifFeedback(check.message);
  };

  const sendTestNotification = async () => {
    setNotifFeedback("");
    const check = await ensureNotificationPermission();
    setNotifPermission(check.permission);
    if (!check.ok) {
      setNotifFeedback(check.message);
      return;
    }
    if (!settings.notificationsEnabled) {
      await onUpdateSettings({ notificationsEnabled: true });
    }
    const sent = await sendDeviceNotification({
      title: "LifeOS · Nhắc nhở đang hoạt động",
      body: `Sẽ nhắc trước lịch học & kế hoạch ${settings.reminderLeadMinutes ?? 15} phút.`,
      tag: "lifeos-test-notification",
    });
    setNotifFeedback(
      sent
        ? "Đã gửi thông báo thử tới thiết bị."
        : "Không gửi được thông báo tới thiết bị.",
    );
  };

  const saveName = () => {
    const trimmed = name.trim();
    if (trimmed) {
      onUpdateName(trimmed);
    } else {
      setName(profile?.name || "");
    }
  };

  const downloadData = async () => {
    const blob = new Blob([await onExportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `lifeos-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    await onMarkBackupExported?.();
  };

  const resetPinForm = () => {
    setPinMode(null);
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setPinError("");
  };

  const submitPin = async (event) => {
    event.preventDefault();
    setPinError("");
    if (pinMode === "change" || pinMode === "remove") {
      if (!(await verifyVaultPin(currentPin, settings.vaultPinHash))) {
        setPinError("Mã PIN hiện tại không đúng.");
        return;
      }
    }
    if (pinMode === "remove") {
      const ok = await onUpdateSettings({ vaultPinHash: null });
      if (ok) resetPinForm();
      return;
    }
    if (!isValidPin(newPin)) {
      setPinError("Mã PIN phải gồm đúng 4 chữ số.");
      return;
    }
    if (newPin !== confirmPin) {
      setPinError("Mã PIN xác nhận không khớp.");
      return;
    }
    const vaultPinHash = await hashVaultPin(newPin);
    const ok = await onUpdateSettings({ vaultPinHash });
    if (ok) resetPinForm();
  };

  const readImport = async (event) => {
    setFileError("");
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    try {
      const now = new Date();
      const data = parseBackup(
        await file.text(),
        getLogicalDateKey(now, settings.resetHour),
        formatDateKey(now),
      );
      if (
        !window.confirm(
          "Khôi phục từ " +
            file.name +
            "? Toàn bộ dữ liệu và lịch trình hiện tại sẽ bị thay thế.",
        )
      )
        return;
      if (await onImportData(data)) onClose();
    } catch (error) {
      setFileError(error.message || "Không đọc được tệp sao lưu.");
    }
  };

  const reset = async () => {
    if (!(await onResetAllData())) return;
    setConfirmReset(false);
    onClose?.();
  };

  return (
    <Modal label="Cài đặt" onClose={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-5 pb-safe text-zinc-900 shadow-2xl sm:rounded-3xl dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Settings size={20} /> Cài đặt
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-200 text-zinc-600 hover:text-zinc-900 dark:bg-[#27272A] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5">
          <div>
            <p
              id="theme-setting-label"
              className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]"
            >
              Giao diện
            </p>
            <div
              role="radiogroup"
              aria-labelledby="theme-setting-label"
              className="mt-2 grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100 p-1 dark:border-[#27272A] dark:bg-[#09090B]"
            >
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = currentTheme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onUpdateSettings({ theme: option.value })}
                    className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors ${
                      selected
                        ? "bg-white text-zinc-900 shadow-sm dark:bg-[#27272A] dark:text-[#FAFAFA]"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                    }`}
                  >
                    <Icon size={14} aria-hidden="true" />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
            Tên nhân vật
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={saveName}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
              }}
              className="mt-2 w-full rounded-2xl border border-zinc-300 bg-zinc-50 px-3.5 py-3 font-normal text-zinc-900 outline-none focus:border-[#3B82F6] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
            />
          </label>

          <label className="block text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
            Giờ reset ngày{" "}
            <span className="font-normal text-zinc-600 dark:text-[#A1A1AA]">
              ({settings.resetHour}:00)
            </span>
            <input
              type="range"
              min="0"
              max="6"
              value={settings.resetHour}
              onChange={(event) =>
                onUpdateSettings({ resetHour: Number(event.target.value) })
              }
              className="mt-3 w-full cursor-pointer accent-[#3B82F6]"
            />
            <span className="mt-1 flex justify-between text-xs font-normal text-zinc-600 dark:text-[#A1A1AA]">
              <span>00:00</span>
              <span>06:00</span>
            </span>
          </label>

          <SpendingBudgetSetting
            key={settings.weeklyBudget ?? 500000}
            budget={settings.weeklyBudget ?? 500000}
            periodDays={settings.budgetPeriodDays ?? 7}
            onSave={(weeklyBudget) => onUpdateSettings({ weeklyBudget })}
          />

          <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
            <span>
              <strong className="block text-sm text-zinc-900 dark:text-[#FAFAFA]">
                Âm thanh phản hồi
              </strong>
              <small className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                Tick, điểm danh, đạt mục tiêu
              </small>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              onClick={() =>
                onUpdateSettings({ soundEnabled: !settings.soundEnabled })
              }
              className={`relative h-7 w-12 rounded-full transition ${
                settings.soundEnabled
                  ? "bg-[#3B82F6]"
                  : "bg-zinc-300 dark:bg-[#27272A]"
              }`}
              aria-label="Bật tắt âm thanh"
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                  settings.soundEnabled ? "left-6" : "left-1"
                }`}
              />
            </button>
          </div>

          <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                <strong className="flex items-center gap-1.5 text-sm text-zinc-900 dark:text-[#FAFAFA]">
                  <Bell size={15} aria-hidden="true" />
                  Thông báo nhắc nhở thiết bị
                </strong>
                <small className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                  Trạng thái:{" "}
                  {(PERMISSION_STATUS[notifPermission] || PERMISSION_STATUS.unsupported).label}
                </small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.notificationsEnabled)}
                onClick={toggleDeviceNotifications}
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  settings.notificationsEnabled && notifPermission === "granted"
                    ? "bg-[#3B82F6]"
                    : "bg-zinc-300 dark:bg-[#27272A]"
                }`}
                aria-label="Bật tắt thông báo thiết bị"
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                    settings.notificationsEnabled && notifPermission === "granted"
                      ? "left-6"
                      : "left-1"
                  }`}
                />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <span>Nhắc trước</span>
                <select
                  aria-label="Thời gian nhắc trước"
                  value={settings.reminderLeadMinutes ?? 15}
                  onChange={(event) =>
                    onUpdateSettings({
                      reminderLeadMinutes: Number(event.target.value),
                    })
                  }
                  className="rounded-xl border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {REMINDER_LEAD_OPTIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {minutes === 0 ? "Đúng giờ" : `${minutes} phút`}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={sendTestNotification}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-2.5 text-xs font-semibold text-sky-700 hover:bg-sky-500/20 dark:text-sky-300"
              >
                <Send size={13} aria-hidden="true" />
                Gửi thử thông báo
              </button>
            </div>
            {notifFeedback && (
              <p className="text-xs text-zinc-700 dark:text-zinc-300">
                {notifFeedback}
              </p>
            )}
          </div>

          <div className="space-y-2.5 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                <Lock size={15} aria-hidden="true" />
                Khóa Ví &amp; Kho (PIN 4 số)
              </span>
              {!pinMode && (
                <div className="flex gap-1.5">
                  {settings.vaultPinHash ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPinMode("change")}
                        className="rounded-xl border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        Đổi PIN
                      </button>
                      <button
                        type="button"
                        onClick={() => setPinMode("remove")}
                        className="rounded-xl border border-rose-500/40 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-300"
                      >
                        Gỡ PIN
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPinMode("set")}
                      className="rounded-xl border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300"
                    >
                      Đặt mã PIN
                    </button>
                  )}
                </div>
              )}
            </div>

            {pinMode && (
              <form onSubmit={submitPin} className="space-y-2 pt-1">
                {(pinMode === "change" || pinMode === "remove") && (
                  <label className="block text-xs text-zinc-700 dark:text-zinc-300">
                    PIN hiện tại (4 số)
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      name="currentPin"
                      value={currentPin}
                      onChange={(e) => {
                        setPinError("");
                        setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                      }}
                      className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      required
                    />
                  </label>
                )}
                {pinMode !== "remove" && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="min-w-0 text-xs text-zinc-700 dark:text-zinc-300">
                      PIN mới (4 số)
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        name="newPin"
                        value={newPin}
                        onChange={(e) => {
                          setPinError("");
                          setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                        }}
                        className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        required
                      />
                    </label>
                    <label className="min-w-0 text-xs text-zinc-700 dark:text-zinc-300">
                      Xác nhận PIN
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        name="confirmPin"
                        value={confirmPin}
                        onChange={(e) => {
                          setPinError("");
                          setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                        }}
                        className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        required
                      />
                    </label>
                  </div>
                )}
                {pinError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
                    {pinError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={resetPinForm}
                    className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white dark:bg-violet-500"
                  >
                    {pinMode === "remove" ? "Xác nhận gỡ" : "Lưu PIN"}
                  </button>
                </div>
              </form>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-bold text-zinc-900 dark:text-[#FAFAFA]">
              Sao lưu dữ liệu
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={downloadData}
                className="flex items-center justify-center gap-2 rounded-2xl border border-zinc-300 bg-zinc-50 py-3 text-sm font-semibold text-zinc-900 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-zinc-600"
              >
                <Download size={16} /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-2xl border border-zinc-300 bg-zinc-50 py-3 text-sm font-semibold text-zinc-900 hover:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-zinc-600"
              >
                <Upload size={16} /> Import JSON
              </button>
            </div>
            {fileError && (
              <p
                role="alert"
                className="my-2 text-sm text-amber-700 dark:text-amber-300"
              >
                {fileError}
              </p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={readImport}
              className="hidden"
            />
            <p className="mt-2 flex items-center gap-1 text-xs text-zinc-600 dark:text-[#A1A1AA]">
              <FileJson size={13} /> Import sẽ kiểm tra định dạng trước khi khôi
              phục.
            </p>
          </div>

          <div className="border-t border-zinc-200 pt-5 dark:border-[#27272A]">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/35 py-3 text-sm font-bold text-red-600 hover:bg-red-500/10 dark:text-red-400"
              >
                <AlertTriangle size={17} /> Reset toàn bộ dữ liệu
              </button>
            ) : (
              <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5">
                <p className="text-sm text-red-700 dark:text-red-200">
                  Mọi cột mốc, kế hoạch, ghi chú và lịch sử sẽ bị xóa vĩnh viễn.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-xl bg-zinc-200 py-2 text-sm font-semibold text-zinc-900 dark:bg-[#27272A] dark:text-[#FAFAFA]"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="rounded-xl bg-red-600 py-2 text-sm font-bold text-white dark:bg-red-500"
                  >
                    Xác nhận reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
