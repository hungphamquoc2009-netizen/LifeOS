import Modal from "./Modal.jsx";
import { parseBackup } from "../store/schema.js";
import { getLogicalDateKey } from "../utils/dateUtils.js";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileJson,
  Settings,
  Upload,
  X,
} from "lucide-react";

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
      const data = parseBackup(
        await file.text(),
        getLogicalDateKey(new Date(), settings.resetHour),
      );
      if (
        !window.confirm(
          "Khôi phục từ " +
            file.name +
            "? Toàn bộ tiến trình hiện tại sẽ bị thay thế và phiên Focus sẽ dừng.",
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
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#27272A] bg-[#18181B] p-5 pb-safe shadow-2xl sm:rounded-3xl"
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold text-[#FAFAFA]">
            <Settings size={20} /> Cài đặt
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA]"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-5">
          <label className="block text-sm font-semibold text-[#FAFAFA]">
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
              className="mt-2 w-full rounded-2xl border border-[#27272A] bg-[#09090B] px-3.5 py-3 font-normal text-[#FAFAFA] outline-none focus:border-[#3B82F6]"
            />
          </label>

          <label className="block text-sm font-semibold text-[#FAFAFA]">
            Giờ reset ngày{" "}
            <span className="font-normal text-[#A1A1AA]">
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
            <span className="mt-1 flex justify-between text-xs font-normal text-[#A1A1AA]">
              <span>00:00</span>
              <span>06:00</span>
            </span>
          </label>

          <div className="flex items-center justify-between rounded-2xl border border-[#27272A] bg-[#09090B] p-3.5">
            <span>
              <strong className="block text-sm text-[#FAFAFA]">
                Âm thanh phản hồi
              </strong>
              <small className="text-xs text-[#A1A1AA]">
                Tick, hoàn thành, lên cấp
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
                settings.soundEnabled ? "bg-[#3B82F6]" : "bg-[#27272A]"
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
            <h3 className="mb-2 text-sm font-bold text-[#FAFAFA]">
              Sao lưu dữ liệu
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={downloadData}
                className="flex items-center justify-center gap-2 rounded-2xl border border-[#27272A] bg-[#09090B] py-3 text-sm font-semibold text-[#FAFAFA] hover:border-zinc-600"
              >
                <Download size={16} /> Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-2xl border border-[#27272A] bg-[#09090B] py-3 text-sm font-semibold text-[#FAFAFA] hover:border-zinc-600"
              >
                <Upload size={16} /> Import JSON
              </button>
            </div>
            {fileError && (
              <p role="alert" className="my-2 text-sm text-amber-300">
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
            <p className="mt-2 flex items-center gap-1 text-xs text-[#A1A1AA]">
              <FileJson size={13} /> Import sẽ kiểm tra định dạng trước khi khôi
              phục.
            </p>
          </div>

          <div className="border-t border-[#27272A] pt-5">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/30 py-3 text-sm font-bold text-red-400 hover:bg-red-500/10"
              >
                <AlertTriangle size={17} /> Reset toàn bộ dữ liệu
              </button>
            ) : (
              <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3.5">
                <p className="text-sm text-red-200">
                  Mọi tiến trình, Xu và lịch sử sẽ bị xóa vĩnh viễn.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-xl bg-[#27272A] py-2 text-sm font-semibold text-[#FAFAFA]"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={reset}
                    className="rounded-xl bg-red-500 py-2 text-sm font-bold text-white"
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
