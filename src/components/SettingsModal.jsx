import Modal from "./Modal.jsx";
import { parseBackup } from "../store/schema.js";
import { formatDateKey, getLogicalDateKey } from "../utils/dateUtils.js";
import { DEFAULT_THEME } from "../utils/seedData.js";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileJson,
  Lock,
  Monitor,
  Moon,
  Settings,
  Shield,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { hashVaultPin, isValidPin, verifyVaultPin } from "../utils/pinHash.js";

const THEME_OPTIONS = [
  { value: "dark", label: "Tối", icon: Moon },
  { value: "light", label: "Sáng", icon: Sun },
  { value: "system", label: "Theo máy", icon: Monitor },
];
const FOCUS_TARGET_OPTIONS = [60, 90, 120, 180];
const CURFEW_HOUR_OPTIONS = [22, 23];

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
  const [pendingPinAction, setPendingPinAction] = useState(null); // null | "export" | "reset"
  const [actionPin, setActionPin] = useState("");
  const [actionPinError, setActionPinError] = useState("");
  const [verifyingActionPin, setVerifyingActionPin] = useState(false);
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
    setPendingPinAction(null);
    setActionPin("");
    setActionPinError("");
    setVerifyingActionPin(false);
  }, [isOpen, profile?.name]);

  if (!isOpen) return null;

  const currentTheme = settings.theme || DEFAULT_THEME;
  const strictMode = settings.strictMode ?? true;
  const dailyFocusTargetMinutes = settings.dailyFocusTargetMinutes ?? 90;
  const sleepCurfewHour = settings.sleepCurfewHour ?? 23;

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

  const openPinMode = (mode) => {
    cancelActionPin();
    setConfirmReset(false);
    setPinMode(mode);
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

  const cancelActionPin = () => {
    setPendingPinAction(null);
    setActionPin("");
    setActionPinError("");
  };

  const requestExport = () => {
    if (settings.vaultPinHash) {
      setPinMode(null);
      setPendingPinAction("export");
      setActionPin("");
      setActionPinError("");
      return;
    }
    void downloadData();
  };

  const requestResetConfirm = () => {
    if (settings.vaultPinHash) {
      setPinMode(null);
      setPendingPinAction("reset");
      setActionPin("");
      setActionPinError("");
      return;
    }
    void reset();
  };

  const submitActionPin = async (event) => {
    event.preventDefault();
    if (verifyingActionPin) return;
    setActionPinError("");
    if (!isValidPin(actionPin)) {
      setActionPinError("Mã PIN phải gồm đúng 4 chữ số.");
      return;
    }
    setVerifyingActionPin(true);
    try {
      const valid = await verifyVaultPin(actionPin, settings.vaultPinHash);
      if (!valid) {
        setActionPinError("Mã PIN hiện tại không đúng.");
        return;
      }
      const action = pendingPinAction;
      if (action === "export") {
        await downloadData();
        cancelActionPin();
      } else if (action === "reset") {
        await reset();
        cancelActionPin();
      }
    } finally {
      setVerifyingActionPin(false);
    }
  };

  return (
    <Modal label="Cài đặt" onClose={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-zinc-200 bg-white p-4 pb-safe sm:p-5 text-zinc-900 shadow-2xl sm:rounded-3xl dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Settings size={20} /> Cài đặt
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-200 text-zinc-600 hover:text-zinc-900 dark:bg-[#27272A] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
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

          <section
            aria-labelledby="discipline-settings-heading"
            className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-[#27272A] dark:bg-[#09090B]"
          >
            <h3
              id="discipline-settings-heading"
              className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-[#FAFAFA]"
            >
              <Shield size={15} aria-hidden="true" />
              Chế độ Kỷ luật (Siết)
            </h3>

            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                <strong className="block text-sm text-zinc-900 dark:text-[#FAFAFA]">
                  Chế độ Siết
                </strong>
                <small className="block text-xs leading-snug text-zinc-600 dark:text-[#A1A1AA]">
                  Giữ 3 giây + ghi lý do khi hủy phiên, bật cảnh báo giới nghiêm
                  ngủ
                </small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={strictMode}
                aria-label="Bật tắt Chế độ Siết"
                onClick={() =>
                  onUpdateSettings({ strictMode: !strictMode })
                }
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  strictMode
                    ? "bg-rose-600 dark:bg-rose-500"
                    : "bg-zinc-300 dark:bg-[#27272A]"
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${
                    strictMode ? "left-6" : "left-1"
                  }`}
                />
              </button>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Mục tiêu tập trung/ngày
              </p>
              <div
                role="group"
                aria-label="Mục tiêu tập trung mỗi ngày"
                className="grid grid-cols-4 gap-1.5"
              >
                {FOCUS_TARGET_OPTIONS.map((mins) => {
                  const active = dailyFocusTargetMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onUpdateSettings({ dailyFocusTargetMinutes: mins })
                      }
                      className={`min-h-9 rounded-xl border font-mono text-xs font-bold transition-colors ${
                        active
                          ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                          : "border-zinc-300 bg-white text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      }`}
                    >
                      {mins}p
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Giờ giới nghiêm ngủ
              </p>
              <div
                role="group"
                aria-label="Giờ giới nghiêm ngủ"
                className="grid grid-cols-2 gap-1.5"
              >
                {CURFEW_HOUR_OPTIONS.map((hour) => {
                  const active = sleepCurfewHour === hour;
                  return (
                    <button
                      key={hour}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onUpdateSettings({ sleepCurfewHour: hour })
                      }
                      className={`min-h-9 rounded-xl border font-mono text-xs font-bold transition-colors ${
                        active
                          ? "border-violet-600 bg-violet-600 text-white dark:border-violet-400 dark:bg-violet-500"
                          : "border-zinc-300 bg-white text-zinc-700 hover:border-violet-500/60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                      }`}
                    >
                      {hour}:00
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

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
                        onClick={() => openPinMode("change")}
                        className="rounded-xl border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        Đổi PIN
                      </button>
                      <button
                        type="button"
                        onClick={() => openPinMode("remove")}
                        className="rounded-xl border border-rose-500/40 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-300"
                      >
                        Gỡ PIN
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openPinMode("set")}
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
                onClick={requestExport}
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
            {pendingPinAction === "export" && settings.vaultPinHash && (
              <form
                noValidate
                onSubmit={submitActionPin}
                className="mt-2.5 space-y-2 rounded-2xl border border-violet-500/35 bg-zinc-50 p-3 dark:bg-[#09090B]"
              >
                <label className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Nhập PIN 4 số hiện tại để Export JSON
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    autoFocus
                    aria-label="Nhập PIN 4 số hiện tại để Export JSON"
                    value={actionPin}
                    disabled={verifyingActionPin}
                    onChange={(e) => {
                      setActionPinError("");
                      setActionPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                    }}
                    className="mt-1.5 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    required
                  />
                </label>
                {actionPinError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-rose-600 dark:text-rose-300"
                  >
                    {actionPinError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={verifyingActionPin}
                    onClick={cancelActionPin}
                    className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingActionPin}
                    className="rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50 dark:bg-violet-500"
                  >
                    Xác nhận xuất
                  </button>
                </div>
              </form>
            )}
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
                onClick={() => {
                  if (pendingPinAction === "export") cancelActionPin();
                  setConfirmReset(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/35 py-3 text-sm font-bold text-red-600 hover:bg-red-500/10 dark:text-red-400"
              >
                <AlertTriangle size={17} /> Reset toàn bộ dữ liệu
              </button>
            ) : (
              <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5">
                <p className="text-sm text-red-700 dark:text-red-200">
                  Mọi cột mốc, kế hoạch, ghi chú và lịch sử sẽ bị xóa vĩnh viễn.
                </p>
                {pendingPinAction === "reset" && settings.vaultPinHash ? (
                  <form
                    noValidate
                    onSubmit={submitActionPin}
                    className="mt-3 space-y-2 border-t border-red-500/25 pt-3"
                  >
                    <label className="block text-xs font-semibold text-red-800 dark:text-red-200">
                      Nhập PIN 4 số hiện tại để xác nhận reset
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        autoFocus
                        aria-label="Nhập PIN 4 số hiện tại để xác nhận reset"
                        value={actionPin}
                        disabled={verifyingActionPin}
                        onChange={(e) => {
                          setActionPinError("");
                          setActionPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                        }}
                        className="mt-1.5 w-full rounded-xl border border-red-300 bg-white px-3 py-2 font-mono text-sm text-zinc-900 dark:border-red-500/40 dark:bg-zinc-950 dark:text-zinc-100"
                        required
                      />
                    </label>
                    {actionPinError && (
                      <p
                        role="alert"
                        className="text-xs font-medium text-rose-700 dark:text-rose-300"
                      >
                        {actionPinError}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={verifyingActionPin}
                        onClick={() => {
                          cancelActionPin();
                          setConfirmReset(false);
                        }}
                        className="rounded-xl bg-zinc-200 py-2 text-sm font-semibold text-zinc-900 dark:bg-[#27272A] dark:text-[#FAFAFA]"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={verifyingActionPin}
                        className="rounded-xl bg-red-600 py-2 text-sm font-bold text-white dark:bg-red-500"
                      >
                        Xác nhận xóa
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        cancelActionPin();
                        setConfirmReset(false);
                      }}
                      className="rounded-xl bg-zinc-200 py-2 text-sm font-semibold text-zinc-900 dark:bg-[#27272A] dark:text-[#FAFAFA]"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={requestResetConfirm}
                      className="rounded-xl bg-red-600 py-2 text-sm font-bold text-white dark:bg-red-500"
                    >
                      Xác nhận reset
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
