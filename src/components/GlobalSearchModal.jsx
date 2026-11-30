import { useMemo, useState } from "react";
import {
  Archive,
  Cake,
  CalendarRange,
  Flag,
  HandCoins,
  Lock,
  Repeat,
  Search,
  X,
} from "lucide-react";
import { formatDisplayDate } from "../utils/dateUtils.js";
import Modal from "./Modal.jsx";

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export default function GlobalSearchModal({
  isOpen,
  state,
  vaultLocked = false,
  onNavigate,
  onClose,
}) {
  const [query, setQuery] = useState("");

  const results = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return [];
    const items = [];

    for (const plan of state.schedulePlans || []) {
      const hay = normalizeText(
        `${plan.title} ${plan.location || ""} ${plan.note || ""} ${plan.date}`,
      );
      if (hay.includes(q)) {
        items.push({
          key: `plan-${plan.id}`,
          tab: "schedule",
          subTab: "day",
          badge: "Kế hoạch",
          title: plan.title,
          meta: `${formatDisplayDate(plan.date, true)}${plan.startTime ? ` · ${plan.startTime}` : ""}`,
          Icon: CalendarRange,
        });
      }
    }

    for (const dl of state.deadlines || []) {
      const hay = normalizeText(
        `${dl.title} ${dl.subject || ""} ${dl.note || ""} ${dl.dueDate}`,
      );
      if (hay.includes(q)) {
        items.push({
          key: `deadline-${dl.id}`,
          tab: "schedule",
          subTab: "deadlines",
          badge: "Deadline",
          title: dl.title,
          meta: `Hạn ${formatDisplayDate(dl.dueDate, true)}${dl.completed ? " · Đã xong" : ""}`,
          Icon: Flag,
        });
      }
    }

    if (!vaultLocked) {
      for (const note of state.vaultNotes || []) {
        const hay = normalizeText(
          `${note.title} ${note.content || ""} ${note.url || ""}`,
        );
        if (hay.includes(q)) {
          items.push({
            key: `note-${note.id}`,
            tab: "vault",
            subTab: "notes",
            badge: "Kho lưu trữ",
            title: note.title,
            meta: note.content ? note.content.slice(0, 60) : "Ghi chú kho",
            Icon: Archive,
          });
        }
      }

      for (const debt of state.debts || []) {
        const hay = normalizeText(`${debt.person} ${debt.note || ""} ${debt.amount}`);
        if (hay.includes(q)) {
          items.push({
            key: `debt-${debt.id}`,
            tab: "vault",
            subTab: "wallet",
            badge: "Vay mượn",
            title: `${debt.direction === "lent" ? "Cho mượn" : "Đang vay"}: ${debt.person}`,
            meta: `${Number(debt.amount || 0).toLocaleString("vi-VN")}₫${debt.note ? ` · ${debt.note}` : ""}`,
            Icon: HandCoins,
          });
        }
      }
    }

    for (const chore of state.recurringChores || []) {
      const hay = normalizeText(`${chore.title} ${chore.note || ""}`);
      if (hay.includes(q)) {
        items.push({
          key: `chore-${chore.id}`,
          tab: "vault",
          subTab: "chores",
          badge: "Định kỳ",
          title: chore.title,
          meta: `Mỗi ${chore.intervalDays} ngày`,
          Icon: Repeat,
        });
      }
    }

    for (const bd of state.birthdays || []) {
      const hay = normalizeText(`${bd.name} ${bd.note || ""} ${bd.day}/${bd.month}`);
      if (hay.includes(q)) {
        items.push({
          key: `bd-${bd.id}`,
          tab: "vault",
          subTab: "chores",
          badge: "Sinh nhật",
          title: bd.name,
          meta: `${String(bd.day).padStart(2, "0")}/${String(bd.month).padStart(2, "0")}`,
          Icon: Cake,
        });
      }
    }

    return items.slice(0, 30);
  }, [query, state, vaultLocked]);

  if (!isOpen) return null;

  return (
    <Modal label="Tìm kiếm nhanh" onClose={onClose}>
      <div className="w-full max-w-md space-y-3 rounded-t-3xl border border-zinc-200 bg-white p-4 pb-6 text-zinc-900 shadow-2xl sm:rounded-3xl dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-100">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Search className="h-4 w-4 text-violet-600 dark:text-violet-300" aria-hidden="true" />
            Tìm kiếm toàn app
          </h2>
          <button
            type="button"
            aria-label="Đóng tìm kiếm"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="search"
            autoFocus
            aria-label="Từ khóa tìm kiếm"
            placeholder="Tìm kế hoạch, deadline, ghi chú, vay mượn, sinh nhật..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="w-full rounded-2xl border border-zinc-300 bg-zinc-50 py-2.5 pl-9 pr-3 text-sm text-zinc-900 focus:border-violet-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
        </label>

        {vaultLocked && (
          <p className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-200">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Kết quả Ví &amp; Kho đang ẩn do khóa PIN.</span>
          </p>
        )}

        {query.trim() ? (
          results.length ? (
            <ul className="max-h-72 space-y-1.5 overflow-y-auto">
              {results.map((item) => {
                const Icon = item.Icon;
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(item.tab, item.subTab);
                        onClose();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-2xl border border-zinc-200 bg-zinc-50 p-2.5 text-left transition-colors hover:border-violet-500/60 dark:border-zinc-800 dark:bg-zinc-900/70"
                    >
                      <Icon
                        className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                            {item.badge}
                          </span>
                          <p className="truncate text-sm font-semibold">
                            {item.title}
                          </p>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {item.meta}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-zinc-300 p-4 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              Không tìm thấy kết quả phù hợp.
            </p>
          )
        ) : (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Nhập từ khóa (có dấu hoặc không dấu) · Mẹo: nhấn{" "}
            <kbd className="rounded border border-zinc-300 px-1 py-0.5 font-mono text-[10px] dark:border-zinc-700">
              Ctrl + K
            </kbd>{" "}
            để mở nhanh.
          </p>
        )}
      </div>
    </Modal>
  );
}
