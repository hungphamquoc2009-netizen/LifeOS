import { useEffect, useState } from "react";
import { Lock, MessageSquareText, X } from "lucide-react";
import { parseBankNotificationText } from "../utils/bankMessageParser.js";
import { formatDateKey } from "../utils/dateUtils.js";
import { FINANCE_CATEGORY_LABELS } from "../utils/financeStats.js";
import { isValidPin, verifyVaultPin } from "../utils/pinHash.js";
import Modal from "./Modal.jsx";
import NeonCheckbox from "./NeonCheckbox.jsx";

const fieldClass =
  "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-violet-400";

function buildDraft(initialData, todayKey) {
  const category =
    initialData?.category &&
    Object.hasOwn(FINANCE_CATEGORY_LABELS, initialData.category)
      ? initialData.category
      : "other";
  return {
    type: initialData?.type === "income" ? "income" : "expense",
    amount: initialData?.amount ? String(initialData.amount) : "",
    account: initialData?.account === "cash" ? "cash" : "bank",
    category,
    title: initialData?.title || "",
    dateKey: initialData?.dateKey || todayKey,
  };
}

/**
 * Shared confirmation modal for iOS Shortcut URL imports (?import_tx=...)
 * and pasted bank notification SMS/alerts inside VaultTab.
 */
export default function ShortcutImportModal({
  initialData = null,
  showPasteInput = !initialData,
  todayKey = formatDateKey(new Date()),
  walletBalances = { cash: 0, bank: 0 },
  vaultLocked = false,
  vaultPinHash = null,
  onUnlockVault,
  onSaveTransaction,
  onSetWalletBalances,
  onClose,
}) {
  const [rawText, setRawText] = useState("");
  const [parseStatus, setParseStatus] = useState(
    initialData ? "parsed" : "idle",
  );
  const [draft, setDraft] = useState(() => buildDraft(initialData, todayKey));
  const [reportedBalance, setReportedBalance] = useState(
    () => initialData?.reportedBalance ?? null,
  );
  const [syncBalance, setSyncBalance] = useState(
    () => initialData?.reportedBalance != null,
  );
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!initialData) return;
    setDraft(buildDraft(initialData, todayKey));
    const nextBalance = initialData.reportedBalance ?? null;
    setReportedBalance(nextBalance);
    setSyncBalance(nextBalance != null);
    setParseStatus("parsed");
    setError("");
  }, [initialData, todayKey]);

  const handleRawTextChange = (value) => {
    setRawText(value);
    setError("");
    if (!value.trim()) {
      setReportedBalance(null);
      setSyncBalance(false);
      setParseStatus("idle");
      return;
    }
    const parsed = parseBankNotificationText(value);
    if (!parsed) {
      setReportedBalance(null);
      setSyncBalance(false);
      setParseStatus("unparsed");
      return;
    }
    setDraft((prev) => ({
      ...buildDraft(parsed, prev.dateKey || todayKey),
      dateKey: prev.dateKey || todayKey,
    }));
    const nextBalance = parsed.reportedBalance ?? null;
    setReportedBalance(nextBalance);
    setSyncBalance(nextBalance != null);
    setParseStatus("parsed");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const numeric = Number(draft.amount);
    if (!Number.isSafeInteger(numeric) || numeric <= 0 || !draft.title.trim()) {
      setError("Nhập nội dung và số tiền nguyên dương.");
      return;
    }
    if (vaultLocked) {
      if (!isValidPin(pin)) {
        setError("Nhập đủ mã PIN 4 số để mở khóa Ví & Kho.");
        return;
      }
      setPending(true);
      const verified = await verifyVaultPin(pin, vaultPinHash);
      if (!verified) {
        setPending(false);
        setPin("");
        setError("Mã PIN không đúng.");
        return;
      }
      onUnlockVault?.();
    } else {
      setPending(true);
    }

    setError("");
    const txDateKey = draft.dateKey || todayKey;
    const ok = await onSaveTransaction?.(null, {
      type: draft.type,
      amount: numeric,
      category: draft.category,
      title: draft.title.trim(),
      account: draft.account,
      dateKey: txDateKey,
    });
    if (ok && syncBalance && reportedBalance != null && onSetWalletBalances) {
      const baseCash = walletBalances?.cash ?? 0;
      const nextCash =
        draft.account === "cash"
          ? Math.max(0, baseCash + (draft.type === "income" ? numeric : -numeric))
          : baseCash;
      await onSetWalletBalances({
        ...walletBalances,
        cash: nextCash,
        bank: reportedBalance,
      });
    }
    setPending(false);
    if (ok) {
      onClose?.();
    } else {
      setError("Không thể lưu giao dịch. Vui lòng kiểm tra lại dữ liệu.");
    }
  };

  const modalTitle = showPasteInput
    ? "Dán tin nhắn ngân hàng"
    : "Nhập giao dịch từ Shortcut";

  return (
    <Modal label={modalTitle} onClose={onClose}>
      <div className="w-full max-w-md space-y-3.5 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <MessageSquareText
              className="h-5 w-5 text-violet-600 dark:text-violet-300"
              aria-hidden="true"
            />
            {modalTitle}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu nhập giao dịch"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            {showPasteInput && (
              <label className="block text-sm text-zinc-700 dark:text-zinc-300">
                Dán tin nhắn biến động số dư
                <textarea
                  rows={3}
                  name="rawMessage"
                  aria-label="Tin nhắn biến động số dư ngân hàng"
                  placeholder="Ví dụ: VCB -45.000đ Cà phê SD 1.250.000đ"
                  value={rawText}
                  onChange={(e) => handleRawTextChange(e.target.value)}
                  className={fieldClass}
                />
                {parseStatus === "parsed" && (
                  <span className="mt-1 block text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Đã tự động bóc tách số liệu — kiểm tra lại bên dưới.
                  </span>
                )}
                {parseStatus === "unparsed" && (
                  <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">
                    Chưa tự nhận diện được số tiền; bạn có thể điền hoặc sửa trực tiếp bên dưới.
                  </span>
                )}
              </label>
            )}

            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                aria-pressed={draft.type === "expense"}
                onClick={() => setDraft((prev) => ({ ...prev, type: "expense" }))}
                className={`min-h-9 rounded-lg text-xs font-bold ${
                  draft.type === "expense"
                    ? "bg-white text-rose-600 shadow-sm dark:bg-zinc-800 dark:text-rose-300"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                Chi tiêu
              </button>
              <button
                type="button"
                aria-pressed={draft.type === "income"}
                onClick={() => setDraft((prev) => ({ ...prev, type: "income" }))}
                className={`min-h-9 rounded-lg text-xs font-bold ${
                  draft.type === "income"
                    ? "bg-white text-emerald-600 shadow-sm dark:bg-zinc-800 dark:text-emerald-300"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                Thu nhập
              </button>
            </div>

            <div className="space-y-1">
              <span className="block text-sm text-zinc-700 dark:text-zinc-300">
                Nguồn tiền
              </span>
              <div
                role="group"
                aria-label="Nguồn tiền"
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950"
              >
                {[
                  ["bank", "Tài khoản ngân hàng"],
                  ["cash", "Tiền mặt"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={draft.account === value}
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, account: value }))
                    }
                    className={`min-h-9 rounded-lg px-2 text-xs font-bold ${
                      draft.account === value
                        ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300"
                        : "text-zinc-600 dark:text-zinc-400"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Số tiền (VNĐ)
                <input
                  className={`${fieldClass} font-mono`}
                  type="number"
                  min="1"
                  step="1"
                  name="amount"
                  value={draft.amount}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({ ...prev, amount: e.target.value }));
                  }}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Danh mục
                <select
                  className={fieldClass}
                  name="category"
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, category: e.target.value }))
                  }
                >
                  {Object.entries(FINANCE_CATEGORY_LABELS).map(
                    ([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Nội dung
                <input
                  className={fieldClass}
                  name="title"
                  placeholder="Chuyển khoản, ăn uống..."
                  value={draft.title}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({ ...prev, title: e.target.value }));
                  }}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Ngày
                <input
                  className={`${fieldClass} font-mono`}
                  type="date"
                  name="dateKey"
                  value={draft.dateKey}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, dateKey: e.target.value }))
                  }
                  required
                />
              </label>
            </div>

            {reportedBalance != null && (
              <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                <NeonCheckbox
                  checked={syncBalance}
                  onChange={setSyncBalance}
                />
                <span>
                  Đồng bộ số dư ngân hàng thành{" "}
                  {reportedBalance.toLocaleString("vi-VN")}₫
                </span>
              </label>
            )}

            {vaultLocked && (
              <div className="space-y-1.5 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3">
                <label className="block text-xs font-bold text-amber-900 dark:text-amber-200">
                  <span className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Ví &amp; Kho đang khóa PIN — nhập mã PIN 4 số để lưu
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    aria-label="Mã PIN 4 số"
                    placeholder="••••"
                    value={pin}
                    onChange={(e) => {
                      setError("");
                      setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
                    }}
                    className="mt-1.5 w-full rounded-xl border border-amber-500/40 bg-white px-3 py-2 text-center font-mono text-base tracking-[0.4em] text-zinc-900 focus:border-violet-500 focus:outline-none dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </label>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="text-sm font-semibold text-rose-600 dark:text-rose-300"
              >
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-10 items-center rounded-xl border border-zinc-300 px-3.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="inline-flex min-h-10 items-center rounded-xl bg-violet-600 px-4 text-sm font-bold text-white hover:bg-violet-500 dark:bg-violet-500"
              >
                Lưu giao dịch
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}
