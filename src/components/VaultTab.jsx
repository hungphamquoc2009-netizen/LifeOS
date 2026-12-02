import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Cake,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  HandCoins,
  Landmark,
  ListChecks,
  Lock,
  MessageSquareText,
  Minus,
  Pencil,
  PiggyBank,
  Pin,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  formatDateKey,
  formatDisplayDate,
  getLastNDaysKeys,
} from "../utils/dateUtils.js";
import {
  FINANCE_CATEGORY_LABELS as TX_CATEGORIES,
  computeCategoryBreakdown,
  downloadTransactionsCsv,
} from "../utils/financeStats.js";
import { verifyVaultPin } from "../utils/pinHash.js";
import {
  daysUntilBirthday,
  getChoreStatus,
  isBirthdayDate,
} from "../utils/scheduleUtils.js";
import Modal from "./Modal.jsx";
import NeonCheckbox from "./NeonCheckbox.jsx";
import ScheduleFeatureTabs from "./ScheduleFeatureTabs.jsx";
import ShortcutImportModal from "./ShortcutImportModal.jsx";

const VAULT_TAGS = {
  study: "Học tập",
  idea: "Ý tưởng",
  watch: "Phim/Sách",
  doc: "Tài liệu",
  other: "Khác",
};

const inputStyle =
  "mt-1 w-full min-w-0 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-violet-400";

const BUDGET_PRESETS = [
  { amount: 500000, label: "500k" },
  { amount: 1000000, label: "1 triệu" },
  { amount: 2000000, label: "2 triệu" },
  { amount: 5000000, label: "5 triệu" },
];

const PERIOD_PRESETS = [
  { days: 7, label: "7 ngày" },
  { days: 14, label: "14 ngày" },
  { days: 30, label: "30 ngày" },
];

const QUICK_AMOUNT_DELTAS = [
  { value: 10000, label: "+10k" },
  { value: 20000, label: "+20k" },
  { value: 50000, label: "+50k" },
  { value: 100000, label: "+100k" },
];

const SEPAY_SYNC_KEY_STORAGE = "lifeos_sepay_sync_key";
const INVALID_SEPAY_SYNC_KEY = "Khóa đồng bộ SePay không đúng hoặc chưa nhập.";
const AUTO_SYNC_COOLDOWN_MS = 60_000;
// A request can outlive the tab instance if the user navigates away.
let sepayRequestInFlight = false;

function readSepaySyncKey() {
  try {
    return window.localStorage.getItem(SEPAY_SYNC_KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

function formatMoney(amount) {
  return `${Number(amount || 0).toLocaleString("vi-VN")}₫`;
}

function formatBankSyncLabel(lastBankSyncAt) {
  if (!lastBankSyncAt) return "Chưa đồng bộ SePay";
  const date = new Date(lastBankSyncAt);
  if (Number.isNaN(date.getTime())) return "Chưa đồng bộ SePay";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  return `Đồng bộ SePay: ${hh}:${mm} ${dd}/${mo}`;
}

function VaultDisclosure({ title, icon: Icon, summary, children }) {
  return (
    <details className="group border-t u213-divider">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 [&::-webkit-details-marker]:hidden">
        <Icon className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-sm font-bold u213-ink">{title}</span>
        <span className="min-w-0 max-w-[45%] break-words text-right text-xs u213-muted">
          {summary}
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 u213-muted motion-safe:transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-2.5 pb-2 pt-1">{children}</div>
    </details>
  );
}

function BudgetSetupForm({
  initialBudget,
  initialDays,
  onSave,
  onCancel,
  onDone,
  cancelLabel = "Hủy",
  submitLabel = "Lưu ngân sách",
}) {
  const [budgetValue, setBudgetValue] = useState(
    String(initialBudget || 500000),
  );
  const [daysValue, setDaysValue] = useState(String(initialDays || 7));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const numericBudget = Number(budgetValue);
  const numericDays = Number(daysValue);
  const dailyAllowance =
    Number.isSafeInteger(numericBudget) &&
    numericBudget > 0 &&
    Number.isSafeInteger(numericDays) &&
    numericDays >= 1 &&
    numericDays <= 3650
      ? Math.round(numericBudget / numericDays)
      : 0;

  const submit = async (event) => {
    event.preventDefault();
    if (
      !Number.isSafeInteger(numericBudget) ||
      numericBudget <= 0 ||
      !Number.isSafeInteger(numericDays) ||
      numericDays < 1 ||
      numericDays > 3650
    ) {
      setError("Nhập ngân sách nguyên dương và số ngày từ 1 đến 3650.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave({
      weeklyBudget: numericBudget,
      budgetPeriodDays: numericDays,
      budgetConfigured: true,
    });
    setPending(false);
    if (ok) onDone?.();
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset className="space-y-3" disabled={pending}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Bạn có ngân sách bao nhiêu? (VNĐ)
              <input
                className={`${inputStyle} font-mono`}
                type="number"
                name="budgetAmount"
                min="1"
                step="1"
                value={budgetValue}
                onChange={(e) => {
                  setError("");
                  setBudgetValue(e.target.value);
                }}
                required
              />
            </label>
            <div className="flex flex-wrap gap-1">
              {BUDGET_PRESETS.map((preset) => (
                <button
                  key={preset.amount}
                  type="button"
                  onClick={() => {
                    setError("");
                    setBudgetValue(String(preset.amount));
                  }}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    numericBudget === preset.amount
                      ? "border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-200"
                      : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Dùng trong bao nhiêu ngày?
              <input
                className={`${inputStyle} font-mono`}
                type="number"
                name="budgetPeriodDays"
                min="1"
                max="3650"
                step="1"
                value={daysValue}
                onChange={(e) => {
                  setError("");
                  setDaysValue(e.target.value);
                }}
                required
              />
            </label>
            <div className="flex flex-wrap gap-1">
              {PERIOD_PRESETS.map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => {
                    setError("");
                    setDaysValue(String(preset.days));
                  }}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                    numericDays === preset.days
                      ? "border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-200"
                      : "border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {dailyAllowance > 0 && (
          <p className="text-xs font-semibold u213-muted">
            Mức chi trung bình:{" "}
            <span className="font-mono u213-ink">
              ~{formatMoney(dailyAllowance)}/ngày
            </span>
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-10 items-center rounded-xl border border-zinc-300 px-3.5 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              {cancelLabel}
            </button>
          )}
          <button
            type="submit"
            className="inline-flex min-h-10 items-center rounded-xl bg-violet-600 px-4 text-sm font-bold text-white hover:bg-violet-500 dark:bg-violet-500"
          >
            {submitLabel}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function BudgetModal({ initialBudget, initialDays, onSave, onClose }) {
  return (
    <Modal label="Thiết lập ngân sách" onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Thiết lập ngân sách</h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu ngân sách"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <BudgetSetupForm
          initialBudget={initialBudget}
          initialDays={initialDays}
          onSave={onSave}
          onCancel={onClose}
          onDone={onClose}
        />
      </div>
    </Modal>
  );
}

function TransactionModal({ initialTransaction, todayKey, onSave, onClose }) {
  const isEditing = Boolean(initialTransaction?.id);
  const [draft, setDraft] = useState(() =>
    initialTransaction
      ? {
          type: initialTransaction.type || "expense",
          amount: String(initialTransaction.amount ?? ""),
          account: initialTransaction.account === "bank" ? "bank" : "cash",
          category: initialTransaction.category || "other",
          title: initialTransaction.title || "",
          dateKey: initialTransaction.dateKey || todayKey,
        }
      : {
          type: "expense",
          amount: "",
          account: "cash",
          category: "other",
          title: "",
          dateKey: todayKey,
        },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const addQuickAmount = (delta) => {
    const current = Number(draft.amount);
    const base =
      Number.isFinite(current) && current > 0 ? Math.trunc(current) : 0;
    setError("");
    setDraft((prev) => ({ ...prev, amount: String(base + delta) }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const numeric = Number(draft.amount);
    if (!Number.isSafeInteger(numeric) || numeric <= 0 || !draft.title.trim()) {
      setError("Nhập nội dung và số tiền nguyên dương.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialTransaction?.id ?? null, {
      type: draft.type,
      amount: numeric,
      account: draft.account,
      category: draft.category,
      title: draft.title.trim(),
      dateKey: draft.dateKey,
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal label={isEditing ? "Sửa thu chi" : "Ghi thu chi"} onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa thu / chi" : "Ghi thu / chi"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu thu chi"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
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
                  ["cash", "Tiền mặt"],
                  ["bank", "Ngân hàng"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={draft.account === value}
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, account: value }))
                    }
                    className={`min-h-9 rounded-lg text-xs font-bold ${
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

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Số tiền (VNĐ)
              <input
                className={`${inputStyle} font-mono`}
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

            <div
              role="group"
              aria-label="Cộng nhanh số tiền"
              className="grid grid-cols-4 gap-1.5"
            >
              {QUICK_AMOUNT_DELTAS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => addQuickAmount(value)}
                  className="min-h-9 rounded-xl border border-zinc-300 bg-zinc-50 font-mono text-xs font-semibold text-zinc-700 transition-colors hover:border-violet-500/60 active:scale-95 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-violet-400/60"
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Nội dung
              <input
                className={inputStyle}
                name="title"
                placeholder="Gửi xe, tài liệu, đi chơi..."
                value={draft.title}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({ ...prev, title: e.target.value }));
                }}
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Danh mục
                <select
                  className={inputStyle}
                  name="category"
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, category: e.target.value }))
                  }
                >
                  {Object.entries(TX_CATEGORIES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Ngày
                <input
                  className={`${inputStyle} font-mono`}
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

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                {isEditing ? "Cập nhật" : "Lưu"}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function parseBalanceInput(rawValue) {
  if (typeof rawValue !== "string") return null;
  const text = rawValue.trim().toLowerCase().replace(/\s+/g, " ");
  if (!text) return null;
  const match =
    /^(\d+(?:[.,]\d+)*)\s*(k|tr(?:iệu|ieu)?|vn[dđ]|đ|₫)?$/u.exec(text);
  if (!match) return null;
  const [, numberText, unit = ""] = match;
  const multiplier = unit === "k" ? 1000 : unit.startsWith("tr") ? 1000000 : 1;
  let numeric;
  if (multiplier > 1) {
    const decimalMatch = /^(\d+)(?:[.,](\d+))?$/.exec(numberText);
    if (!decimalMatch) return null;
    const suffixDigits = multiplier === 1000 ? 3 : 6;
    const decimals = (decimalMatch[2] || "").replace(/0+$/, "");
    if (decimals.length > suffixDigits) return null;
    numeric = Number(decimalMatch[1] + decimals.padEnd(suffixDigits, "0"));
  } else {
    if (!/^(?:\d+|\d{1,3}([.,])\d{3}(?:\1\d{3})*)$/.test(numberText)) {
      return null;
    }
    numeric = Number(numberText.replace(/[.,]/g, ""));
  }
  return Number.isSafeInteger(numeric) && numeric >= 0 ? numeric : null;
}

function BalanceModal({ initialBalances, onSave, onClose }) {
  const [bank, setBank] = useState(String(initialBalances?.bank ?? 0));
  const [cash, setCash] = useState(String(initialBalances?.cash ?? 0));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const nextBank = parseBalanceInput(bank);
    const nextCash = parseBalanceInput(cash);
    if (nextBank === null || nextCash === null) {
      setError("Nhập số dư nguyên không âm cho cả hai ví.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave({ bank: nextBank, cash: nextCash });
    setPending(false);
    if (ok) onClose();
    else setError("Không thể cập nhật số dư.");
  };

  return (
    <Modal label="Cập nhật số dư ví" onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Cập nhật số dư thực tế</h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu số dư"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tài khoản ngân hàng (VNĐ)
              <input
                className={`${inputStyle} font-mono`}
                type="text"
                inputMode="text"
                name="bank"
                value={bank}
                onChange={(e) => {
                  setError("");
                  setBank(e.target.value);
                }}
                required
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tiền mặt (VNĐ)
              <input
                className={`${inputStyle} font-mono`}
                type="text"
                inputMode="text"
                name="cash"
                value={cash}
                onChange={(e) => {
                  setError("");
                  setCash(e.target.value);
                }}
                required
              />
            </label>

            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Hỗ trợ nhập nhanh như 43k, 1.5tr hoặc số VNĐ đầy đủ.
            </p>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu số dư
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function TransferModal({ walletBalances, onTransfer, onClose }) {
  const [from, setFrom] = useState("bank");
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const to = from === "bank" ? "cash" : "bank";
  const available = walletBalances?.[from] ?? 0;

  const submit = async (event) => {
    event.preventDefault();
    const numeric = Number(amount);
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
      setError("Nhập số tiền chuyển nguyên dương.");
      return;
    }
    if (numeric > available) {
      setError("Số dư nguồn không đủ để chuyển.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onTransfer({ from, to, amount: numeric });
    setPending(false);
    if (ok) onClose();
    else setError("Không thể thực hiện chuyển tiền.");
  };

  return (
    <Modal label="Chuyển tiền giữa 2 ví" onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Chuyển tiền nội bộ</h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu chuyển tiền"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <div
              role="group"
              aria-label="Chiều chuyển tiền"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950"
            >
              {[
                ["bank", "Ngân hàng → Tiền mặt"],
                ["cash", "Tiền mặt → Ngân hàng"],
              ].map(([source, label]) => (
                <button
                  key={source}
                  type="button"
                  aria-pressed={from === source}
                  onClick={() => {
                    setError("");
                    setFrom(source);
                  }}
                  className={`min-h-9 rounded-lg px-2 text-xs font-bold ${
                    from === source
                      ? "bg-white text-violet-700 shadow-sm dark:bg-zinc-800 dark:text-violet-300"
                      : "text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Khả dụng tại {from === "bank" ? "Ngân hàng" : "Tiền mặt"}:{" "}
              <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                {formatMoney(available)}
              </strong>
            </p>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Số tiền chuyển (VNĐ)
              <input
                className={`${inputStyle} font-mono`}
                type="number"
                min="1"
                step="1"
                name="amount"
                value={amount}
                onChange={(e) => {
                  setError("");
                  setAmount(e.target.value);
                }}
                required
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Xác nhận chuyển
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function DebtModal({ initialDebt, todayKey, onSave, onClose }) {
  const isEditing = Boolean(initialDebt?.id);
  const [draft, setDraft] = useState(() =>
    initialDebt
      ? {
          direction: initialDebt.direction,
          person: initialDebt.person,
          amount: String(initialDebt.amount),
          note: initialDebt.note || "",
          dateKey: initialDebt.dateKey,
        }
      : {
          direction: "lent",
          person: "",
          amount: "",
          note: "",
          dateKey: todayKey,
        },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const numeric = Number(draft.amount);
    if (!draft.person.trim() || !Number.isSafeInteger(numeric) || numeric <= 0) {
      setError("Nhập tên người và số tiền nguyên dương.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialDebt?.id ?? null, {
      direction: draft.direction,
      person: draft.person.trim(),
      amount: numeric,
      note: draft.note.trim(),
      dateKey: draft.dateKey,
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal label={isEditing ? "Sửa khoản vay mượn" : "Thêm vay mượn"} onClose={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa khoản vay mượn" : "Thêm khoản vay / mượn"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu vay mượn"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                aria-pressed={draft.direction === "lent"}
                onClick={() => setDraft((prev) => ({ ...prev, direction: "lent" }))}
                className={`min-h-9 rounded-lg text-xs font-bold ${
                  draft.direction === "lent"
                    ? "bg-white text-emerald-700 shadow-sm dark:bg-zinc-800 dark:text-emerald-300"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                Cho mượn
              </button>
              <button
                type="button"
                aria-pressed={draft.direction === "borrowed"}
                onClick={() =>
                  setDraft((prev) => ({ ...prev, direction: "borrowed" }))
                }
                className={`min-h-9 rounded-lg text-xs font-bold ${
                  draft.direction === "borrowed"
                    ? "bg-white text-amber-700 shadow-sm dark:bg-zinc-800 dark:text-amber-300"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                Đang vay
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Người liên quan
                <input
                  className={inputStyle}
                  name="person"
                  placeholder="Tên bạn / người quen"
                  value={draft.person}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({ ...prev, person: e.target.value }));
                  }}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Số tiền (VNĐ)
                <input
                  className={`${inputStyle} font-mono`}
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
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Ngày
                <input
                  className={`${inputStyle} font-mono`}
                  type="date"
                  name="dateKey"
                  value={draft.dateKey}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, dateKey: e.target.value }))
                  }
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Ghi chú
                <input
                  className={inputStyle}
                  name="note"
                  placeholder="Vé xe, mua đồ, ứng hộ..."
                  value={draft.note}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, note: e.target.value }))
                  }
                />
              </label>
            </div>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function SavingsGoalModal({ initialGoal, onSave, onClose }) {
  const isEditing = Boolean(initialGoal?.id);
  const [draft, setDraft] = useState(() =>
    initialGoal
      ? {
          title: initialGoal.title,
          targetAmount: String(initialGoal.targetAmount),
          savedAmount: String(initialGoal.savedAmount),
          note: initialGoal.note || "",
        }
      : {
          title: "",
          targetAmount: "",
          savedAmount: "0",
          note: "",
        },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const target = Number(draft.targetAmount);
    const saved = Number(draft.savedAmount || 0);
    if (
      !draft.title.trim() ||
      !Number.isSafeInteger(target) ||
      target <= 0 ||
      !Number.isSafeInteger(saved) ||
      saved < 0
    ) {
      setError("Nhập tên mục tiêu và số tiền hợp lệ.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialGoal?.id ?? null, {
      title: draft.title.trim(),
      targetAmount: target,
      savedAmount: saved,
      note: draft.note.trim(),
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa mục tiêu tiết kiệm" : "Thêm mục tiêu tiết kiệm"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa mục tiêu" : "Thêm mục tiêu tiết kiệm"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu tiết kiệm"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tên mục tiêu
              <input
                className={inputStyle}
                name="title"
                placeholder="Laptop mới, Quỹ dự phòng..."
                value={draft.title}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({ ...prev, title: e.target.value }));
                }}
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Mục tiêu (VNĐ)
                <input
                  className={`${inputStyle} font-mono`}
                  type="number"
                  min="1"
                  step="1"
                  name="targetAmount"
                  value={draft.targetAmount}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({
                      ...prev,
                      targetAmount: e.target.value,
                    }));
                  }}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Đã có (VNĐ)
                <input
                  className={`${inputStyle} font-mono`}
                  type="number"
                  min="0"
                  step="1"
                  name="savedAmount"
                  value={draft.savedAmount}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({
                      ...prev,
                      savedAmount: e.target.value,
                    }));
                  }}
                  required
                />
              </label>
            </div>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Ghi chú (tùy chọn)
              <input
                className={inputStyle}
                name="note"
                value={draft.note}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, note: e.target.value }))
                }
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function AdjustGoalModal({ goal, mode, onAdjust, onClose }) {
  const [amount, setAmount] = useState("50000");
  const [recordTx, setRecordTx] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const isAdd = mode === "add";

  const submit = async (event) => {
    event.preventDefault();
    const numeric = Number(amount);
    if (!Number.isSafeInteger(numeric) || numeric <= 0) {
      setError("Nhập số tiền nguyên dương.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onAdjust(goal.id, isAdd ? numeric : -numeric, recordTx);
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal label={isAdd ? "Nạp thêm quỹ" : "Rút bớt quỹ"} onClose={onClose} centered>
      <div className="w-full max-w-sm space-y-3 rounded-3xl border border-zinc-200 bg-white p-4 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">
            {isAdd ? `Nạp thêm: ${goal.title}` : `Rút bớt: ${goal.title}`}
          </h2>
          <button
            type="button"
            aria-label="Đóng điều chỉnh quỹ"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {[50000, 100000, 500000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(String(preset))}
                className="min-h-8 rounded-xl border border-zinc-300 font-mono text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              >
                {formatMoney(preset)}
              </button>
            ))}
          </div>
          <label className="block text-sm text-zinc-700 dark:text-zinc-300">
            Số tiền (VNĐ)
            <input
              className={`${inputStyle} font-mono`}
              type="number"
              min="1"
              step="1"
              name="delta"
              value={amount}
              onChange={(e) => {
                setError("");
                setAmount(e.target.value);
              }}
              required
            />
          </label>
          <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            <NeonCheckbox checked={recordTx} onChange={setRecordTx} />
            <span>Ghi vào lịch sử Thu/Chi</span>
          </label>
          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-9 items-center rounded-xl border border-zinc-300 px-3 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:text-zinc-300"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={pending}
              className="inline-flex min-h-9 items-center rounded-xl bg-violet-600 px-4 text-xs font-bold text-white dark:bg-violet-500"
            >
              Xác nhận
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

function ChoreModal({ initialChore, onSave, onClose }) {
  const isEditing = Boolean(initialChore?.id);
  const [draft, setDraft] = useState(() =>
    initialChore
      ? {
          title: initialChore.title,
          intervalDays: String(initialChore.intervalDays),
          note: initialChore.note || "",
        }
      : { title: "", intervalDays: "7", note: "" },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const interval = Number(draft.intervalDays);
    if (!draft.title.trim() || !Number.isInteger(interval) || interval <= 0) {
      setError("Nhập tên việc và chu kỳ số ngày nguyên dương.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialChore?.id ?? null, {
      title: draft.title.trim(),
      intervalDays: interval,
      note: draft.note.trim(),
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa việc định kỳ" : "Thêm việc định kỳ"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa việc định kỳ" : "Thêm việc định kỳ"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu việc định kỳ"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tên việc
              <input
                className={inputStyle}
                name="title"
                placeholder="Thay ga giường, Rửa xe, Dọn phòng..."
                value={draft.title}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({ ...prev, title: e.target.value }));
                }}
                required
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Lặp lại mỗi (ngày)
              <input
                className={`${inputStyle} font-mono`}
                type="number"
                min="1"
                step="1"
                name="intervalDays"
                value={draft.intervalDays}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({
                    ...prev,
                    intervalDays: e.target.value,
                  }));
                }}
                required
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Ghi chú (tùy chọn)
              <input
                className={inputStyle}
                name="note"
                value={draft.note}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, note: e.target.value }))
                }
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function BirthdayModal({ initialBirthday, onSave, onClose }) {
  const isEditing = Boolean(initialBirthday?.id);
  const [draft, setDraft] = useState(() =>
    initialBirthday
      ? {
          name: initialBirthday.name,
          day: String(initialBirthday.day),
          month: String(initialBirthday.month),
          note: initialBirthday.note || "",
        }
      : { name: "", day: "1", month: "1", note: "" },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const day = Number(draft.day);
    const month = Number(draft.month);
    if (!draft.name.trim() || !isBirthdayDate({ month, day })) {
      setError("Nhập tên và ngày/tháng sinh hợp lệ.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialBirthday?.id ?? null, {
      name: draft.name.trim(),
      day,
      month,
      note: draft.note.trim(),
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa sinh nhật" : "Thêm sinh nhật"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa sinh nhật" : "Thêm sinh nhật"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu sinh nhật"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tên người thân / bạn bè
              <input
                className={inputStyle}
                name="name"
                placeholder="Minh Anh, Mẹ..."
                value={draft.name}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({ ...prev, name: e.target.value }));
                }}
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Ngày
                <input
                  className={`${inputStyle} font-mono`}
                  type="number"
                  min="1"
                  max="31"
                  step="1"
                  name="day"
                  value={draft.day}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({ ...prev, day: e.target.value }));
                  }}
                  required
                />
              </label>

              <label className="min-w-0 text-sm text-zinc-700 dark:text-zinc-300">
                Tháng
                <input
                  className={`${inputStyle} font-mono`}
                  type="number"
                  min="1"
                  max="12"
                  step="1"
                  name="month"
                  value={draft.month}
                  onChange={(e) => {
                    setError("");
                    setDraft((prev) => ({ ...prev, month: e.target.value }));
                  }}
                  required
                />
              </label>
            </div>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Ghi chú / Quà gợi ý (tùy chọn)
              <input
                className={inputStyle}
                name="note"
                value={draft.note}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, note: e.target.value }))
                }
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function VaultNoteModal({ initialNote, onSave, onClose }) {
  const isEditing = Boolean(initialNote?.id);
  const [draft, setDraft] = useState(() =>
    initialNote
      ? {
          title: initialNote.title,
          tag: initialNote.tag || "other",
          content: initialNote.content || "",
          url: initialNote.url || "",
          pinned: Boolean(initialNote.pinned),
        }
      : { title: "", tag: "other", content: "", url: "", pinned: false },
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const trimmedUrl = draft.url.trim();
    if (!draft.title.trim()) {
      setError("Nhập tiêu đề ghi chú.");
      return;
    }
    if (
      trimmedUrl &&
      (!/^https?:\/\/[^\s]+$/i.test(trimmedUrl) || !URL.canParse(trimmedUrl))
    ) {
      setError("Liên kết phải bắt đầu bằng http:// hoặc https://.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialNote?.id ?? null, {
      title: draft.title.trim(),
      tag: draft.tag,
      content: draft.content.trim(),
      url: trimmedUrl,
      pinned: draft.pinned,
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa ghi chú kho" : "Thêm vào kho lưu trữ"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa mục lưu trữ" : "Thêm vào kho lưu trữ"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu kho lưu trữ"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tiêu đề
              <input
                className={inputStyle}
                name="title"
                placeholder="Sách hay, Tài liệu ôn thi..."
                value={draft.title}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({ ...prev, title: e.target.value }));
                }}
                required
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Thẻ phân loại
              <select
                className={inputStyle}
                name="tag"
                value={draft.tag}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, tag: e.target.value }))
                }
              >
                {Object.entries(VAULT_TAGS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Nội dung (tùy chọn)
              <textarea
                rows={3}
                className={inputStyle}
                name="content"
                placeholder="Tóm tắt, ghi chú..."
                value={draft.content}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, content: e.target.value }))
                }
              />
            </label>

            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Liên kết URL (tùy chọn)
              <input
                className={inputStyle}
                name="url"
                type="url"
                placeholder="https://..."
                value={draft.url}
                onChange={(e) => {
                  setError("");
                  setDraft((prev) => ({ ...prev, url: e.target.value }));
                }}
              />
            </label>

            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-zinc-800 dark:text-zinc-200">
              <NeonCheckbox
                checked={draft.pinned}
                onChange={(checked) =>
                  setDraft((prev) => ({ ...prev, pinned: checked }))
                }
              />
              <span>Ghim lên đầu</span>
            </label>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function PrepListModal({ initialList, onSave, onClose }) {
  const isEditing = Boolean(initialList?.id);
  const [title, setTitle] = useState(initialList?.title || "");
  const [items, setItems] = useState(() =>
    initialList?.items?.length
      ? initialList.items.map((entry) => ({ ...entry }))
      : [{ text: "", done: false }],
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    const cleaned = items
      .map((entry) => ({ ...entry, text: entry.text.trim() }))
      .filter((entry) => entry.text.length > 0);
    if (!title.trim() || cleaned.length === 0) {
      setError("Nhập tên checklist và ít nhất 1 mục cần chuẩn bị.");
      return;
    }
    setPending(true);
    setError("");
    const ok = await onSave(initialList?.id ?? null, {
      title: title.trim(),
      items: cleaned,
    });
    setPending(false);
    if (ok) onClose();
  };

  return (
    <Modal
      label={isEditing ? "Sửa checklist chuẩn bị" : "Tạo checklist chuẩn bị"}
      onClose={onClose}
    >
      <div className="w-full max-w-md space-y-4 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 sm:rounded-3xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {isEditing ? "Sửa checklist chuẩn bị" : "Tạo checklist chuẩn bị"}
          </h2>
          <button
            type="button"
            aria-label="Đóng biểu mẫu checklist"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <fieldset className="space-y-3" disabled={pending}>
            <label className="block text-sm text-zinc-700 dark:text-zinc-300">
              Tên checklist
              <input
                className={inputStyle}
                name="prepTitle"
                placeholder="Đi học, Đi tập, Về quê..."
                value={title}
                onChange={(e) => {
                  setError("");
                  setTitle(e.target.value);
                }}
                required
              />
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Danh sách đồ / bước
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => [...prev, { text: "", done: false }])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1 text-xs font-semibold dark:border-zinc-700"
                >
                  <Plus className="h-3 w-3" /> Thêm dòng
                </button>
              </div>
              {items.map((item, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label={`Mục chuẩn bị ${idx + 1}`}
                    placeholder={`Mục ${idx + 1} (VD: Sạc dự phòng)`}
                    value={item.text}
                    onChange={(e) => {
                      setError("");
                      const nextVal = e.target.value;
                      setItems((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx ? { ...row, text: nextVal } : row,
                        ),
                      );
                    }}
                    className="w-full min-w-0 flex-1 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Xóa dòng ${idx + 1}`}
                      onClick={() =>
                        setItems((prev) => prev.filter((_, rIdx) => rIdx !== idx))
                      }
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-300 text-rose-600 dark:border-zinc-700 dark:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {error && (
              <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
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
                Lưu
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Modal>
  );
}

function VaultPinLock({ expectedHash, onUnlock }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  const attemptUnlock = async (candidate) => {
    if (candidate.length !== 4 || checking) return;
    setChecking(true);
    setError("");
    const ok = await verifyVaultPin(candidate, expectedHash);
    setChecking(false);
    if (ok) {
      setPin("");
      onUnlock?.();
    } else {
      setError("Mã PIN không đúng.");
      setPin("");
    }
  };

  const pushDigit = (digit) => {
    if (pin.length >= 4 || checking) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) void attemptUnlock(next);
  };

  return (
    <div className="px-4 pb-6 pt-4">
      <section
        aria-label="Mở khóa Ví và Kho"
        className="mx-auto max-w-sm space-y-4 rounded-3xl border border-zinc-200 bg-white p-5 text-center text-zinc-900 shadow-lg dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-600 dark:text-violet-300">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-extrabold">Ví &amp; Kho đang khóa</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Nhập mã PIN 4 số để truy cập dữ liệu tài chính và ghi chú.
          </p>
        </div>

        <div className="flex justify-center gap-3" aria-hidden="true">
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`h-3.5 w-3.5 rounded-full border ${
                idx < pin.length
                  ? "border-violet-600 bg-violet-600 dark:border-violet-400 dark:bg-violet-400"
                  : "border-zinc-300 dark:border-zinc-700"
              }`}
            />
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void attemptUnlock(pin);
          }}
          className="space-y-3"
        >
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            aria-label="Nhập mã PIN 4 số"
            placeholder="••••"
            value={pin}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, "").slice(0, 4);
              setError("");
              setPin(cleaned);
              if (cleaned.length === 4) void attemptUnlock(cleaned);
            }}
            className="mx-auto block w-36 rounded-xl border border-zinc-300 bg-zinc-50 px-3 py-2 text-center font-mono text-lg tracking-[0.4em] text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />

          <div className="mx-auto grid max-w-[230px] grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => pushDigit(d)}
                className="min-h-11 rounded-2xl border border-zinc-200 bg-zinc-50 font-mono text-base font-bold hover:border-violet-500 dark:border-zinc-800 dark:bg-zinc-950"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setError("");
                setPin("");
              }}
              className="min-h-11 rounded-2xl border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
            >
              Xóa
            </button>
            <button
              type="button"
              onClick={() => pushDigit("0")}
              className="min-h-11 rounded-2xl border border-zinc-200 bg-zinc-50 font-mono text-base font-bold hover:border-violet-500 dark:border-zinc-800 dark:bg-zinc-950"
            >
              0
            </button>
            <button
              type="button"
              aria-label="Xóa 1 số"
              onClick={() => setPin((p) => p.slice(0, -1))}
              className="min-h-11 rounded-2xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
            >
              ⌫
            </button>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-300">
              {error}
            </p>
          )}
        </form>
      </section>
    </div>
  );
}

export default function VaultTab({
  subTabTarget,
  state,
  vaultPinHash = null,
  vaultUnlocked = true,
  onUnlockVault,
  onLockVault,
  onAddTransaction,
  onSaveTransaction,
  onDeleteTransaction,
  onSetWalletBalances,
  onTransferWalletFunds,
  onSyncBankTransactions,
  onSaveDebt,
  onToggleDebtSettled,
  onDeleteDebt,
  onSaveSavingsGoal,
  onAdjustSavingsGoal,
  onDeleteSavingsGoal,
  onSaveChore,
  onMarkChoreDone,
  onDeleteChore,
  onSaveBirthday,
  onDeleteBirthday,
  onSaveVaultNote,
  onDeleteVaultNote,
  onCreateSpacedReview,
  onSavePrepList,
  onTogglePrepListItem,
  onResetPrepList,
  onDeletePrepList,
  onUpdateSettings,
}) {
  const calendarTodayKey = formatDateKey(new Date());
  const currentMonthKey = calendarTodayKey.slice(0, 7);
  const [txFilter, setTxFilter] = useState("all"); // "all" | "expense" | "income"
  const [selectedTxMonth, setSelectedTxMonth] = useState("all");
  const [txQuery, setTxQuery] = useState("");
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [chartDays, setChartDays] = useState(7);
  const [txModal, setTxModal] = useState(null);
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [smsImportOpen, setSmsImportOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [debtModal, setDebtModal] = useState(null);
  const [recordDebtTx, setRecordDebtTx] = useState(false);
  const [goalModal, setGoalModal] = useState(null);
  const [adjustGoal, setAdjustGoal] = useState(null); // { goal, mode: "add"|"sub" }

  const [choreModal, setChoreModal] = useState(null);
  const [birthdayModal, setBirthdayModal] = useState(null);
  const [prepModal, setPrepModal] = useState(null);

  const [noteQuery, setNoteQuery] = useState("");
  const [noteTagFilter, setNoteTagFilter] = useState("all");
  const [noteModal, setNoteModal] = useState(null);
  const [copiedNoteId, setCopiedNoteId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");
  const [hasSavedSyncKey, setHasSavedSyncKey] = useState(() => Boolean(readSepaySyncKey()));
  const [editingSyncKey, setEditingSyncKey] = useState(false);
  const [syncKeyDraft, setSyncKeyDraft] = useState("");
  const [preserveFirstBankBalance, setPreserveFirstBankBalance] = useState(true);
  const copyTimerRef = useRef(null);
  const syncInFlightRef = useRef(false);
  const mountedRef = useRef(false);
  const lastAutoAttemptRef = useRef(0);
  const vaultAccessible = !vaultPinHash || vaultUnlocked;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(copyTimerRef.current);
    };
  }, []);

  const walletBalances = state.walletBalances || { cash: 0, bank: 0 };
  const totalWalletBalance =
    (walletBalances.bank || 0) + (walletBalances.cash || 0);
  const canPreserveInitialBalance =
    !state.lastBankSyncAt && walletBalances.bank > 0;
  const preserveBankBalance =
    canPreserveInitialBalance && preserveFirstBankBalance;

  const cancelSyncKeyEdit = () => {
    setSyncKeyDraft("");
    setSyncError("");
    setEditingSyncKey(false);
  };

  const handleSyncSepay = useCallback(async (key, { auto = false } = {}) => {
    if (!vaultAccessible || syncInFlightRef.current || sepayRequestInFlight) return;
    syncInFlightRef.current = true;
    sepayRequestInFlight = true;
    setSyncing(true);
    if (!auto) setSyncError("");
    try {
      const response = await fetch("/api/sepay-sync", {
        method: "POST",
        headers: { "x-lifeos-sync-key": key },
      });
      const data = await response.json().catch(() => null);
      if (response.status === 401) {
        try {
          if (readSepaySyncKey() === key)
            window.localStorage.removeItem(SEPAY_SYNC_KEY_STORAGE);
        } catch {
          // The form lets the user re-enter the key even if storage is unavailable.
        }
        if (mountedRef.current) {
          setHasSavedSyncKey(Boolean(readSepaySyncKey()));
          setEditingSyncKey(true);
          setSyncError(INVALID_SEPAY_SYNC_KEY);
        }
        return;
      }
      const httpOk =
        response.ok ?? (response.status >= 200 && response.status < 300);
      if (!httpOk || !data || data.error) {
        if (!auto && mountedRef.current) setSyncError(
          typeof data?.error === "string" && data.error
            ? data.error
            : `Đồng bộ SePay thất bại (HTTP ${response.status || 500}).`,
        );
        return;
      }
      const options = auto ? { silentIfEmpty: true } : { preserveBankBalance };
      const synced = await onSyncBankTransactions?.(data, options);
      if (!synced && !auto && mountedRef.current) {
        setSyncError("Dữ liệu SePay trả về không hợp lệ.");
      }
    } catch (err) {
      if (!auto && mountedRef.current)
        setSyncError(err?.message || "Không thể kết nối tới máy chủ SePay.");
    } finally {
      syncInFlightRef.current = false;
      sepayRequestInFlight = false;
      if (mountedRef.current) setSyncing(false);
    }
  }, [onSyncBankTransactions, preserveBankBalance, vaultAccessible]);

  const lastBankSyncAt = state.lastBankSyncAt;
  useEffect(() => {
    function tryAutoSync() {
      if (
        document.hidden || !vaultAccessible || !lastBankSyncAt ||
        editingSyncKey || syncInFlightRef.current || sepayRequestInFlight ||
        (typeof navigator !== "undefined" && navigator.onLine === false)
      ) return;
      const key = readSepaySyncKey();
      const now = Date.now();
      const lastSync = Math.max(Date.parse(lastBankSyncAt) || 0, lastAutoAttemptRef.current);
      if (!key || now - lastSync < AUTO_SYNC_COOLDOWN_MS) return;
      lastAutoAttemptRef.current = now;
      void handleSyncSepay(key, { auto: true });
    }

    tryAutoSync();
    document.addEventListener("visibilitychange", tryAutoSync);
    return () => document.removeEventListener("visibilitychange", tryAutoSync);
  }, [editingSyncKey, handleSyncSepay, lastBankSyncAt, vaultAccessible]);

  const startSepaySync = () => {
    const key = readSepaySyncKey();
    setHasSavedSyncKey(Boolean(key));
    if (key) {
      void handleSyncSepay(key);
    } else {
      setSyncError("");
      setEditingSyncKey(true);
    }
  };

  const saveSepaySyncKey = (event) => {
    event.preventDefault();
    const key = syncKeyDraft.trim();
    if (!key || syncInFlightRef.current || sepayRequestInFlight) return;
    event.currentTarget.elements.namedItem("sepaySyncKey")?.blur();
    try {
      window.localStorage.setItem(SEPAY_SYNC_KEY_STORAGE, key);
    } catch {
      // The key can still be used for this request.
    }
    setHasSavedSyncKey(Boolean(readSepaySyncKey()));
    setSyncKeyDraft("");
    setEditingSyncKey(false);
    void handleSyncSepay(key);
  };

  const handleCopyNote = async (note) => {
    const copyText =
      [note.content?.trim(), note.url?.trim()].filter(Boolean).join("\n") ||
      note.title;
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(copyText);
      setCopiedNoteId(note.id);
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedNoteId((prev) => (prev === note.id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard API can fail in restricted contexts.
    }
  };

  const categoryBreakdown = useMemo(
    () =>
      computeCategoryBreakdown(
        state.transactions || [],
        chartDays,
        calendarTodayKey,
      ),
    [state.transactions, chartDays, calendarTodayKey],
  );
  const prepLists = state.prepLists || [];

  const budget = state.settings?.weeklyBudget ?? 500000;
  const periodDays = state.settings?.budgetPeriodDays ?? 7;
  const budgetConfigured = Boolean(state.settings?.budgetConfigured);

  const periodSummary = useMemo(() => {
    const periodKeys = new Set(getLastNDaysKeys(periodDays, calendarTodayKey));
    let expense = 0;
    let income = 0;
    for (const entry of state.transactions || []) {
      if (!periodKeys.has(entry.dateKey)) continue;
      if (entry.type === "expense") expense += entry.amount;
      if (entry.type === "income") income += entry.amount;
    }
    return { expense, income };
  }, [state.transactions, periodDays, calendarTodayKey]);

  const budgetPercent = Math.min(
    100,
    Math.round((100 * periodSummary.expense) / budget),
  );
  const overBudget = periodSummary.expense > budget;
  const nearBudget = !overBudget && budgetPercent >= 80;

  const txMonthOptions = useMemo(() => {
    const keys = new Set([currentMonthKey]);
    if (selectedTxMonth !== "all") keys.add(selectedTxMonth);
    for (const tx of state.transactions || []) {
      if (typeof tx.dateKey === "string" && /^\d{4}-\d{2}/.test(tx.dateKey)) {
        keys.add(tx.dateKey.slice(0, 7));
      }
    }
    return [...keys].sort((a, b) => b.localeCompare(a));
  }, [state.transactions, currentMonthKey, selectedTxMonth]);

  const monthTransactions = useMemo(
    () =>
      (state.transactions || []).filter(
        (tx) =>
          selectedTxMonth === "all" || tx.dateKey?.startsWith(selectedTxMonth),
      ),
    [state.transactions, selectedTxMonth],
  );
  const filteredTransactions = useMemo(() => {
    const query = txQuery.trim().toLowerCase();
    return monthTransactions
      .filter(
        (tx) =>
          (txFilter === "all" || tx.type === txFilter) &&
          (!query || tx.title.toLowerCase().includes(query)),
      )
      .sort((a, b) => {
        if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
        return (b.createdAt || "").localeCompare(a.createdAt || "");
      });
  }, [monthTransactions, txFilter, txQuery]);
  const visibleTransactions = showAllTransactions
    ? filteredTransactions
    : filteredTransactions.slice(0, 5);

  const debts = state.debts || [];
  const unsettledDebtCount = debts.filter((debt) => !debt.settled).length;
  const lentDebts = debts.filter((d) => d.direction === "lent");
  const borrowedDebts = debts.filter((d) => d.direction === "borrowed");

  const savingsGoals = state.savingsGoals || [];

  const choresWithStatus = useMemo(
    () =>
      (state.recurringChores || [])
        .map((chore) => ({
          ...chore,
          status: getChoreStatus(chore, calendarTodayKey),
        }))
        .sort((a, b) => a.status.daysRemaining - b.status.daysRemaining),
    [state.recurringChores, calendarTodayKey],
  );

  const sortedBirthdays = useMemo(
    () =>
      [...(state.birthdays || [])]
        .map((item) => ({
          ...item,
          daysLeft: daysUntilBirthday(item, calendarTodayKey) ?? 999,
        }))
        .sort((a, b) => a.daysLeft - b.daysLeft),
    [state.birthdays, calendarTodayKey],
  );

  const upcomingBirthdayCount = sortedBirthdays.filter(
    (item) => item.daysLeft <= 7,
  ).length;

  const filteredNotes = useMemo(() => {
    const query = noteQuery.trim().toLowerCase();
    return [...(state.vaultNotes || [])]
      .filter((note) => {
        if (noteTagFilter !== "all" && note.tag !== noteTagFilter) return false;
        if (!query) return true;
        return (
          note.title.toLowerCase().includes(query) ||
          (note.content || "").toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.updatedAt || "").localeCompare(a.updatedAt || "");
      });
  }, [state.vaultNotes, noteQuery, noteTagFilter]);

  const walletContent = (
    <div className="space-y-4 u213-section">
      <section
        aria-labelledby="wallet-balances-heading"
        className="u213-row min-w-0 space-y-2.5 rounded-2xl border p-3.5"
      >
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="wallet-balances-heading"
              className="text-xs font-bold u213-muted"
            >
              Số dư thực tế
            </h2>
            <p className="mt-0.5 font-mono text-lg font-extrabold u213-ink">
              {formatMoney(totalWalletBalance)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={syncing || editingSyncKey}
              onClick={startSepaySync}
              className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {syncing ? "Đang đồng bộ..." : "Đồng bộ SePay"}
            </button>
            <button
              type="button"
              onClick={() => setBalanceModalOpen(true)}
              className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              Cập nhật số dư
            </button>
            <button
              type="button"
              onClick={() => setTransferModalOpen(true)}
              className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
            >
              <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
              Chuyển tiền
            </button>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-2 text-xs">
          <div className="min-w-0 rounded-xl border u213-divider p-2.5">
            <p className="flex min-w-0 items-center gap-1 text-[11px] font-semibold u213-muted">
              <Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Tài khoản ngân hàng</span>
            </p>
            <p className="mt-1 min-w-0 truncate font-mono text-sm font-bold u213-ink">
              {formatMoney(walletBalances.bank)}
            </p>
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] u213-muted">
              <p className="min-w-0">{formatBankSyncLabel(state.lastBankSyncAt)}</p>
              {hasSavedSyncKey && (
                <button
                  type="button"
                  disabled={syncing}
                  aria-expanded={editingSyncKey}
                  onClick={() => {
                    if (editingSyncKey) {
                      cancelSyncKeyEdit();
                    } else {
                      setSyncError("");
                      setSyncKeyDraft("");
                      setEditingSyncKey(true);
                    }
                  }}
                  className="font-semibold text-violet-700 underline underline-offset-2 disabled:opacity-60 dark:text-violet-300"
                >
                  {editingSyncKey ? "Hủy đổi khóa" : "Đổi khóa"}
                </button>
              )}
            </div>
          </div>
          <div className="min-w-0 rounded-xl border u213-divider p-2.5">
            <p className="flex min-w-0 items-center gap-1 text-[11px] font-semibold u213-muted">
              <Banknote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Tiền mặt</span>
            </p>
            <p className="mt-1 min-w-0 truncate font-mono text-sm font-bold u213-ink">
              {formatMoney(walletBalances.cash)}
            </p>
          </div>
        </div>

        {canPreserveInitialBalance && (
          <label className="flex min-w-0 cursor-pointer items-center gap-2 text-[11px] u213-muted">
            <NeonCheckbox
              checked={preserveFirstBankBalance}
              onChange={setPreserveFirstBankBalance}
            />
            <span className="min-w-0">
              Giữ mốc số dư hiện tại khi kéo lịch sử lần đầu
            </span>
          </label>
        )}

        {editingSyncKey && (
          <form onSubmit={saveSepaySyncKey} className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              name="sepaySyncKey"
              aria-label="Khóa đồng bộ SePay"
              placeholder="Nhập khóa SEPAY_SYNC_KEY"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={syncKeyDraft}
              onChange={(event) => setSyncKeyDraft(event.target.value)}
              className="u213-control min-h-11 min-w-0 flex-1 rounded-xl px-3 text-base u213-ink"
              required
            />
            <button
              type="submit"
              disabled={!syncKeyDraft.trim()}
              className="u213-control min-h-11 shrink-0 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-60"
            >
              Lưu &amp; Đồng bộ
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={cancelSyncKeyEdit}
              className="u213-control min-h-11 shrink-0 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-60"
            >
              Hủy
            </button>
          </form>
        )}
        {syncError && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
          >
            {syncError}
          </p>
        )}
      </section>

      {!budgetConfigured && (
        <section
          aria-labelledby="budget-onboarding-heading"
          className="u213-row space-y-3 rounded-2xl border border-violet-500/35 p-3.5"
        >
          <div className="space-y-1">
            <h2
              id="budget-onboarding-heading"
              className="text-sm font-bold u213-ink"
            >
              Thiết lập ngân sách ban đầu
            </h2>
            <p className="text-xs u213-muted">
              Cho biết bạn có ngân sách bao nhiêu và dự định dùng trong bao nhiêu ngày.
            </p>
          </div>
          <BudgetSetupForm
            initialBudget={budget}
            initialDays={periodDays}
            cancelLabel="Để sau"
            onSave={(changes) => onUpdateSettings?.(changes)}
            onCancel={() => onUpdateSettings?.({ budgetConfigured: true })}
          />
        </section>
      )}

      <section aria-labelledby="weekly-budget-heading" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="weekly-budget-heading"
              className="text-sm font-bold u213-ink"
            >
              Chi tiêu {periodDays} ngày
            </h2>
            <p className="font-mono text-xs u213-muted">
              {formatMoney(periodSummary.expense)} / {formatMoney(budget)} · ~
              {formatMoney(Math.round(budget / periodDays))}/ngày
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label="Chỉnh ngân sách"
              onClick={() => setBudgetModalOpen(true)}
              className="u213-control inline-flex min-h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              Sửa
            </button>
            <button
              type="button"
              onClick={() => setSmsImportOpen(true)}
              className="u213-control inline-flex min-h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
            >
              <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
              Dán SMS
            </button>
            <button
              type="button"
              onClick={() => setTxModal({ transaction: null })}
              className="u213-add"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Ghi thu/chi
            </button>
          </div>
        </div>

        <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className={`h-full rounded-full transition-all ${
              overBudget
                ? "bg-rose-500"
                : nearBudget
                  ? "bg-amber-500"
                  : "bg-emerald-500"
            }`}
            style={{ width: `${budgetPercent}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span
            className={
              overBudget
                ? "font-semibold text-rose-600 dark:text-rose-300"
                : nearBudget
                  ? "font-semibold text-amber-700 dark:text-amber-300"
                  : "u213-muted"
            }
          >
            {overBudget
              ? `Đã vượt ngân sách ${periodDays} ngày`
              : nearBudget
                ? `Sắp chạm ngân sách ${periodDays} ngày`
                : `Đã dùng ${budgetPercent}% ngân sách`}
          </span>
          {periodSummary.income > 0 && (
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
              Thu: +{formatMoney(periodSummary.income)}
            </span>
          )}
        </div>
      </section>

      <section
        aria-labelledby="transactions-heading"
        className="min-w-0 space-y-2.5 border-t u213-divider pt-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="transactions-heading" className="text-sm font-bold u213-ink">
            Giao dịch gần đây
          </h2>
          <div className="flex gap-1">
            {[
              ["all", "Tất cả"],
              ["expense", "Chi"],
              ["income", "Thu"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={txFilter === key}
                onClick={() => {
                  setTxFilter(key);
                  setShowAllTransactions(false);
                }}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  txFilter === key
                    ? "bg-violet-600 text-white dark:bg-violet-500"
                    : "u213-control"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="relative min-w-[130px] flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 u213-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm giao dịch"
              placeholder="Tìm giao dịch..."
              value={txQuery}
              onChange={(e) => {
                setTxQuery(e.target.value);
                setShowAllTransactions(false);
              }}
              className="u213-control w-full rounded-xl py-1.5 pl-8 pr-2.5 text-xs"
            />
          </label>
          <select
            aria-label="Lọc theo tháng"
            value={selectedTxMonth}
            onChange={(e) => {
              setSelectedTxMonth(e.target.value);
              setShowAllTransactions(false);
            }}
            className="u213-control rounded-xl px-2 py-1.5 font-mono text-xs"
          >
            <option value="all">Tất cả</option>
            {txMonthOptions.map((key) => {
              const [year, month] = key.split("-");
              return (
                <option key={key} value={key}>
                  {month}/{year}
                </option>
              );
            })}
          </select>
          <button
            type="button"
            disabled={monthTransactions.length === 0}
            onClick={() =>
              downloadTransactionsCsv(state.transactions || [], selectedTxMonth)
            }
            className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Xuất CSV
          </button>
        </div>

        {filteredTransactions.length ? (
          <ul id="recent-transactions" className="min-w-0 space-y-1.5">
            {visibleTransactions.map((tx) => (
              <li
                key={tx.id}
                className="u213-row flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="min-w-0 truncate font-semibold u213-ink">{tx.title}</p>
                  <p className="flex min-w-0 flex-wrap items-center gap-1.5 u213-muted">
                    <span>
                      {TX_CATEGORIES[tx.category] || "Khác"} ·{" "}
                      <span className="font-mono">
                        {formatDisplayDate(tx.dateKey, true)}
                      </span>
                    </span>
                    <span className="inline-flex items-center rounded-md border u213-divider px-1.5 py-0.5 text-[10px] font-semibold">
                      {tx.account === "bank" ? "Ngân hàng" : "Tiền mặt"}
                    </span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span
                    className={`mr-1 font-mono font-bold ${
                      tx.type === "income"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-rose-600 dark:text-rose-300"
                    }`}
                  >
                    {tx.type === "income" ? "+" : "-"}
                    {formatMoney(tx.amount)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Sửa ${tx.title}`}
                    onClick={() => setTxModal({ transaction: tx })}
                    className="u213-control inline-flex h-7 w-7 items-center justify-center rounded-lg"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa ${tx.title}`}
                    onClick={() => onDeleteTransaction(tx.id)}
                    className="u213-control u213-delete inline-flex h-7 w-7 items-center justify-center rounded-lg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs u213-muted">Chưa có giao dịch nào.</p>
        )}
        {filteredTransactions.length > 5 && (
          <button
            type="button"
            aria-controls="recent-transactions"
            aria-expanded={showAllTransactions}
            onClick={() => setShowAllTransactions((current) => !current)}
            className="u213-control flex min-h-10 w-full items-center justify-center rounded-xl px-3 text-xs font-semibold"
          >
            {showAllTransactions ? "Thu gọn" : `Xem tất cả (${filteredTransactions.length})`}
          </button>
        )}
      </section>

      <VaultDisclosure
        title="Chi tiêu theo danh mục"
        icon={BarChart3}
        summary={`${formatMoney(categoryBreakdown.totalExpense)} / ${chartDays} ngày`}
      >
        <div className="flex justify-end">
          <div className="flex gap-1">
            {[7, 30].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={chartDays === d}
                onClick={() => setChartDays(d)}
                className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                  chartDays === d
                    ? "bg-violet-600 text-white dark:bg-violet-500"
                    : "u213-control"
                }`}
              >
                {d} ngày
              </button>
            ))}
          </div>
        </div>

        {categoryBreakdown.categories.length ? (
          <ul className="space-y-2">
            {categoryBreakdown.categories.map((cat) => (
              <li key={cat.category} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold u213-ink">{cat.label}</span>
                  <span className="font-mono u213-muted">
                    {formatMoney(cat.amount)} ({cat.percent}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-sky-500 dark:bg-sky-400"
                    style={{ width: `${cat.percent}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs u213-muted">
            Chưa có khoản chi trong {chartDays} ngày qua.
          </p>
        )}
      </VaultDisclosure>

      <VaultDisclosure
        title="Sổ vay mượn"
        icon={HandCoins}
        summary={`${unsettledDebtCount} khoản chưa trả`}
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setDebtModal({ debt: null })}
            className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm khoản
          </button>
        </div>

        {debts.length > 0 && (
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs u213-muted">
            <NeonCheckbox checked={recordDebtTx} onChange={setRecordDebtTx} />
            <span>Tự động ghi Thu/Chi vào Ví khi đánh dấu đã trả</span>
          </label>
        )}

        {debts.length ? (
          <div className="space-y-3">
            {[
              ["Cho mượn", lentDebts, "text-emerald-700 dark:text-emerald-300"],
              ["Đang vay", borrowedDebts, "text-amber-700 dark:text-amber-300"],
            ].map(
              ([heading, list, colorClass]) =>
                list.length > 0 && (
                  <div key={heading} className="space-y-1.5">
                    <p className={`text-[11px] font-bold ${colorClass}`}>
                      {heading}
                    </p>
                    <ul className="space-y-1.5">
                      {list.map((item) => (
                        <li
                          key={item.id}
                          className="u213-row flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p
                              className={`font-semibold ${
                                item.settled
                                  ? "u213-muted line-through"
                                  : "u213-ink"
                              }`}
                            >
                              {item.person} ·{" "}
                              <span className="font-mono">
                                {formatMoney(item.amount)}
                              </span>
                            </p>
                            <p className="u213-muted">
                              {formatDisplayDate(item.dateKey, true)}
                              {item.note ? ` · ${item.note}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-pressed={item.settled}
                              onClick={() =>
                                onToggleDebtSettled(item.id, recordDebtTx)
                              }
                              className={`u213-control inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold ${
                                item.settled
                                  ? "u213-checked"
                                  : "text-emerald-700 dark:text-emerald-300"
                              }`}
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              {item.settled ? "Hoàn tác" : "Đã trả"}
                            </button>
                            <button
                              type="button"
                              aria-label={`Sửa ${item.person}`}
                              onClick={() => setDebtModal({ debt: item })}
                              className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Xóa ${item.person}`}
                              onClick={() => onDeleteDebt(item.id)}
                              className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-lg"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
          </div>
        ) : (
          <p className="text-xs u213-muted">Chưa có khoản vay mượn nào.</p>
        )}
      </VaultDisclosure>

      <VaultDisclosure
        title="Quỹ tiết kiệm"
        icon={PiggyBank}
        summary={`${savingsGoals.length} quỹ`}
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setGoalModal({ goal: null })}
            className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm quỹ
          </button>
        </div>

        {savingsGoals.length ? (
          <ul className="space-y-2">
            {savingsGoals.map((goal) => {
              const pct = Math.min(
                100,
                Math.round((100 * goal.savedAmount) / goal.targetAmount),
              );
              return (
                <li
                  key={goal.id}
                  className="u213-row space-y-2 rounded-2xl border p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold u213-ink">
                        {goal.title}
                      </p>
                      <p className="font-mono u213-muted">
                        {formatMoney(goal.savedAmount)} /{" "}
                        {formatMoney(goal.targetAmount)} ({pct}%)
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Sửa ${goal.title}`}
                        onClick={() => setGoalModal({ goal })}
                        className="u213-control inline-flex h-7 w-7 items-center justify-center rounded-lg"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa ${goal.title}`}
                        onClick={() => onDeleteSavingsGoal(goal.id)}
                        className="u213-control u213-delete inline-flex h-7 w-7 items-center justify-center rounded-lg"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-violet-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAdjustGoal({ goal, mode: "add" })}
                      className="u213-control inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Nạp thêm
                    </button>
                    <button
                      type="button"
                      disabled={goal.savedAmount === 0}
                      onClick={() => setAdjustGoal({ goal, mode: "sub" })}
                      className="u213-control inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-45"
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                      Rút bớt
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs u213-muted">Chưa có mục tiêu tiết kiệm.</p>
        )}
      </VaultDisclosure>

    </div>
  );

  const utilitiesContent = (
    <div className="space-y-4 u213-section">
      <section aria-labelledby="chores-heading" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="chores-heading"
            className="flex items-center gap-1.5 text-sm font-bold u213-ink"
          >
            <Repeat className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
            Việc vặt định kỳ
          </h2>
          <button
            type="button"
            onClick={() => setChoreModal({ chore: null })}
            className="u213-add"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm việc
          </button>
        </div>

        {choresWithStatus.length ? (
          <ul className="space-y-2">
            {choresWithStatus.map((chore) => {
              const { daysRemaining, isDue } = chore.status;
              const statusLabel =
                daysRemaining > 0
                  ? `Còn ${daysRemaining} ngày`
                  : daysRemaining === 0
                    ? "Đến hạn hôm nay"
                    : `Quá hạn ${-daysRemaining} ngày`;
              return (
                <li
                  key={chore.id}
                  className="u213-row space-y-2 rounded-2xl border p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-bold u213-ink">
                        {chore.title}
                      </p>
                      <p
                        className={`font-semibold ${
                          isDue
                            ? "text-amber-700 dark:text-amber-300"
                            : "u213-muted"
                        }`}
                      >
                        Mỗi {chore.intervalDays} ngày · {statusLabel}
                      </p>
                      {chore.note && (
                        <p className="mt-0.5 break-words u213-muted">
                          {chore.note}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Sửa ${chore.title}`}
                        onClick={() => setChoreModal({ chore })}
                        className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa ${chore.title}`}
                        onClick={() => onDeleteChore(chore.id)}
                        className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMarkChoreDone(chore.id)}
                    className="u213-control inline-flex min-h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Đã làm hôm nay
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs u213-muted">Chưa có việc định kỳ nào.</p>
        )}
      </section>

      <section
        aria-labelledby="prep-lists-heading"
        className="space-y-2.5 border-t u213-divider pt-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="prep-lists-heading"
            className="flex items-center gap-1.5 text-sm font-bold u213-ink"
          >
            <ListChecks className="h-4 w-4 text-sky-600 dark:text-sky-300" aria-hidden="true" />
            Checklist chuẩn bị đồ
          </h2>
          <button
            type="button"
            onClick={() => setPrepModal({ list: null })}
            className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm checklist
          </button>
        </div>

        {prepLists.length ? (
          <ul className="space-y-2.5">
            {prepLists.map((list) => {
              const doneCount = list.items.filter((entry) => entry.done).length;
              return (
                <li
                  key={list.id}
                  className="u213-row space-y-2 rounded-2xl border p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold u213-ink">
                        {list.title}
                      </p>
                      <p className="font-mono u213-muted">
                        {doneCount}/{list.items.length} mục
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onResetPrepList?.(list.id)}
                        className="u213-control inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Bỏ chọn hết
                      </button>
                      <button
                        type="button"
                        aria-label={`Sửa checklist ${list.title}`}
                        onClick={() => setPrepModal({ list })}
                        className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa checklist ${list.title}`}
                        onClick={() => onDeletePrepList?.(list.id)}
                        className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-lg"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <ul className="space-y-1.5">
                    {list.items.map((item) => (
                      <li key={item.id}>
                        <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
                          <NeonCheckbox
                            checked={item.done}
                            onChange={() =>
                              onTogglePrepListItem?.(list.id, item.id)
                            }
                          />
                          <span
                            className={
                              item.done
                                ? "u213-muted line-through"
                                : "u213-ink font-medium"
                            }
                          >
                            {item.text}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs u213-muted">
            Chưa có checklist chuẩn bị nào. Tạo bộ checklist để tái sử dụng hằng ngày.
          </p>
        )}
      </section>

      <VaultDisclosure
        title="Sổ sinh nhật"
        icon={Cake}
        summary={
          <>
            {sortedBirthdays.length} sinh nhật
            {upcomingBirthdayCount > 0 && (
              <span className="block font-semibold text-pink-700 dark:text-pink-300">
                {upcomingBirthdayCount} trong 7 ngày tới
              </span>
            )}
          </>
        }
      >
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setBirthdayModal({ birthday: null })}
            className="u213-control inline-flex min-h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm sinh nhật
          </button>
        </div>

        {sortedBirthdays.length ? (
          <ul className="space-y-1.5">
            {sortedBirthdays.map((item) => (
              <li
                key={item.id}
                className="u213-row flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold u213-ink">
                    {item.name}
                  </p>
                  <p className="u213-muted">
                    <span className="font-mono">
                      {String(item.day).padStart(2, "0")}/
                      {String(item.month).padStart(2, "0")}
                    </span>{" "}
                    ·{" "}
                    {item.daysLeft === 0
                      ? "Hôm nay!"
                      : `Còn ${item.daysLeft} ngày`}
                    {item.note ? ` · ${item.note}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Sửa sinh nhật ${item.name}`}
                    onClick={() => setBirthdayModal({ birthday: item })}
                    className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa sinh nhật ${item.name}`}
                    onClick={() => onDeleteBirthday(item.id)}
                    className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-lg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs u213-muted">Chưa lưu sinh nhật nào.</p>
        )}
      </VaultDisclosure>
    </div>
  );

  const notesContent = (
    <div className="space-y-3 u213-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="relative min-w-[160px] flex-1">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 u213-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Tìm kiếm trong kho lưu trữ"
            placeholder="Tìm tiêu đề, nội dung..."
            value={noteQuery}
            onChange={(e) => setNoteQuery(e.target.value)}
            className="u213-control w-full rounded-xl py-1.5 pl-8 pr-3 text-xs"
          />
        </label>
        <button
          type="button"
          onClick={() => setNoteModal({ note: null })}
          className="u213-add"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Thêm ghi chú
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {[["all", "Tất cả"], ...Object.entries(VAULT_TAGS)].map(
          ([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={noteTagFilter === key}
              onClick={() => setNoteTagFilter(key)}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                noteTagFilter === key
                  ? "bg-violet-600 text-white dark:bg-violet-500"
                  : "u213-control"
              }`}
            >
              {label}
            </button>
          ),
        )}
      </div>

      {filteredNotes.length ? (
        <ul className="space-y-2">
          {filteredNotes.map((note) => (
            <li
              key={note.id}
              className="u213-row space-y-1.5 rounded-2xl border p-3 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border u213-divider px-2 py-0.5 text-[10px] font-semibold u213-muted">
                      {VAULT_TAGS[note.tag] || "Khác"}
                    </span>
                    {note.pinned && (
                      <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300">
                        Đã ghim
                      </span>
                    )}
                  </div>
                  <p className="break-words text-sm font-bold u213-ink">
                    {note.title}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Sao chép ${note.title}`}
                    onClick={() => handleCopyNote(note)}
                    className={`u213-control inline-flex h-8 items-center justify-center gap-1 rounded-lg ${
                      copiedNoteId === note.id
                        ? "u213-checked px-2 text-[11px] font-bold"
                        : "w-8"
                    }`}
                  >
                    {copiedNoteId === note.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={`Ghim ${note.title}`}
                    aria-pressed={note.pinned}
                    onClick={() =>
                      onSaveVaultNote(note.id, { pinned: !note.pinned })
                    }
                    className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
                  >
                    <Pin
                      className={`h-3.5 w-3.5 ${
                        note.pinned
                          ? "fill-current text-violet-600 dark:text-violet-300"
                          : ""
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={`Sửa ${note.title}`}
                    onClick={() => setNoteModal({ note })}
                    className="u213-control inline-flex h-8 w-8 items-center justify-center rounded-lg"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa ${note.title}`}
                    onClick={() => onDeleteVaultNote(note.id)}
                    className="u213-control u213-delete inline-flex h-8 w-8 items-center justify-center rounded-lg"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {note.content && (
                <p className="whitespace-pre-wrap break-words u213-muted">
                  {note.content}
                </p>
              )}

              {note.url && (
                <a
                  href={note.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-600 underline underline-offset-2 dark:text-blue-300"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Mở liên kết
                </a>
              )}

              {note.tag === "study" && onCreateSpacedReview && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      onCreateSpacedReview(note.title, calendarTodayKey, "study")
                    }
                    className="u213-control inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-violet-700 dark:text-violet-300"
                  >
                    <Repeat className="h-3 w-3" aria-hidden="true" />
                    Ôn 1-3-7-14
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed u213-divider p-6 text-center">
          <p className="text-xs u213-muted">Không có ghi chú phù hợp.</p>
        </div>
      )}
    </div>
  );

  if (vaultPinHash && !vaultUnlocked) {
    return (
      <VaultPinLock expectedHash={vaultPinHash} onUnlock={onUnlockVault} />
    );
  }

  return (
    <div className="px-4 pb-6 pt-4">
      <ScheduleFeatureTabs
        key={subTabTarget?.request}
        initialTabKey={subTabTarget?.key}
        tabListLabel="Chế độ Ví và Kho"
        heading={
          <div className="flex items-center justify-center gap-2">
            <h1 className="u213-title">Ví &amp; Kho lưu trữ</h1>
            {vaultPinHash && onLockVault && (
              <button
                type="button"
                aria-label="Khóa Ví và Kho"
                onClick={onLockVault}
                className="u213-control inline-flex h-8 items-center gap-1 rounded-xl px-2 text-xs font-semibold"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Khóa
              </button>
            )}
          </div>
        }
        tabs={[
          {
            key: "wallet",
            label: "Ví tiền",
            icon: Wallet,
            content: walletContent,
          },
          {
            key: "chores",
            label: "Tiện ích",
            icon: Repeat,
            content: utilitiesContent,
          },
          {
            key: "notes",
            label: "Kho lưu trữ",
            icon: Archive,
            content: notesContent,
          },
        ]}
      />

      {txModal && (
        <TransactionModal
          initialTransaction={txModal.transaction}
          todayKey={calendarTodayKey}
          onSave={
            onSaveTransaction ?? ((_, draft) => onAddTransaction?.(draft))
          }
          onClose={() => setTxModal(null)}
        />
      )}
      {balanceModalOpen && (
        <BalanceModal
          initialBalances={walletBalances}
          onSave={(draft) => onSetWalletBalances?.(draft)}
          onClose={() => setBalanceModalOpen(false)}
        />
      )}
      {transferModalOpen && (
        <TransferModal
          walletBalances={walletBalances}
          onTransfer={(draft) => onTransferWalletFunds?.(draft)}
          onClose={() => setTransferModalOpen(false)}
        />
      )}
      {smsImportOpen && (
        <ShortcutImportModal
          initialData={null}
          showPasteInput={true}
          todayKey={calendarTodayKey}
          walletBalances={walletBalances}
          vaultLocked={false}
          onSaveTransaction={
            onSaveTransaction ?? ((_, draft) => onAddTransaction?.(draft))
          }
          onSetWalletBalances={onSetWalletBalances}
          onClose={() => setSmsImportOpen(false)}
        />
      )}
      {budgetModalOpen && (
        <BudgetModal
          initialBudget={budget}
          initialDays={periodDays}
          onSave={(changes) => onUpdateSettings?.(changes)}
          onClose={() => setBudgetModalOpen(false)}
        />
      )}
      {debtModal && (
        <DebtModal
          initialDebt={debtModal.debt}
          todayKey={calendarTodayKey}
          onSave={onSaveDebt}
          onClose={() => setDebtModal(null)}
        />
      )}
      {goalModal && (
        <SavingsGoalModal
          initialGoal={goalModal.goal}
          onSave={onSaveSavingsGoal}
          onClose={() => setGoalModal(null)}
        />
      )}
      {adjustGoal && (
        <AdjustGoalModal
          goal={adjustGoal.goal}
          mode={adjustGoal.mode}
          onAdjust={onAdjustSavingsGoal}
          onClose={() => setAdjustGoal(null)}
        />
      )}
      {choreModal && (
        <ChoreModal
          initialChore={choreModal.chore}
          onSave={onSaveChore}
          onClose={() => setChoreModal(null)}
        />
      )}
      {birthdayModal && (
        <BirthdayModal
          initialBirthday={birthdayModal.birthday}
          onSave={onSaveBirthday}
          onClose={() => setBirthdayModal(null)}
        />
      )}
      {noteModal && (
        <VaultNoteModal
          initialNote={noteModal.note}
          onSave={onSaveVaultNote}
          onClose={() => setNoteModal(null)}
        />
      )}
      {prepModal && (
        <PrepListModal
          initialList={prepModal.list}
          onSave={onSavePrepList}
          onClose={() => setPrepModal(null)}
        />
      )}
    </div>
  );
}
