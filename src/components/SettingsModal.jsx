import Modal from "./Modal.jsx";
import { isWaterGoal, parseBackup } from "../store/schema.js";
import { formatDateKey, getLogicalDateKey } from "../utils/dateUtils.js";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileJson,
  Monitor,
  Moon,
  Settings,
  Sun,
  Upload,
  X,
} from "lucide-react";

const THEME_OPTIONS = [
  { value: "dark", label: "Tối", icon: Moon },
  { value: "light", label: "Sáng", icon: Sun },
  { value: "system", label: "Theo máy", icon: Monitor },
];

function WaterGoalSetting({ goal, onSave }) {
  const [value, setValue] = useState(String(goal));
  const [saving, setSaving] = useState(false);
  const number = Number(value);
  const save = async (event) => {
    event.preventDefault();
    if (!isWaterGoal(number) || number === goal) return;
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
        Mục tiêu nước (cốc/ngày)
        <input
          type="number"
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
        disabled={saving || !isWaterGoal(number) || number === goal}
        className="min-h-11 rounded-xl border border-zinc-300 px-3 text-sm font-semibold text-sky-700 disabled:opacity-50 dark:border-[#3f3f46] dark:text-sky-200"
      >
        Lưu mục tiêu nước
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
  onImportData,
  onResetAllData,
}) {
  const [name, setName] = useState(profile?.name || "");
  const [confirmReset, setConfirmReset] = useState(false);
  const [fileError, setFileError] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(profile?.name || "");
    setConfirmReset(false);
  }, [isOpen, profile?.name]);

  if (!isOpen) return null;

  const currentTheme = settings.theme || "dark";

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

          <WaterGoalSetting
            key={settings.waterGoal}
            goal={settings.waterGoal}
            onSave={(waterGoal) => onUpdateSettings({ waterGoal })}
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
