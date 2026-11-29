// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App.jsx";
import "fake-indexeddb/auto";
import { transition } from "../src/store/actions.js";
import { exclusive, transact, STORAGE_KEY } from "../src/store/storage.js";
import { getLogicalDateKey } from "../src/utils/dateUtils.js";

let root;
let container;
const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const nav = (label) =>
  [...document.querySelectorAll("nav button")].find((b) =>
    b.textContent.includes(label),
  );
const settle = () => exclusive(() => {});
const click = (el) =>
  act(async () => {
    el.click();
    await settle();
  });
const setInput = (el, value) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom exposes dialog elements but does not implement the browser top layer.
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
  localStorage.clear();
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("lifeos-coordination");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  );
  await act(settle);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
test("a storage event updates the rendered profile without losing an unsubmitted Focus tag", async () => {
  await click(nav("Focus"));
  const add = [...container.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === "Nhãn",
  );
  await click(add);
  const input = container.querySelector('input[aria-label="Tên nhãn mới"]');
  await setInput(input, "Đang soạn");
  await click(nav("Home"));
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      type: "updateProfileName",
      args: ["Tên từ tab khác"],
      id: "from-another-tab",
    },
  });
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
  });
  expect(container.querySelector("h1").textContent).toBe("Tên từ tab khác");
  await click(nav("Focus"));
  expect(input.value).toBe("Đang soạn");
});
test("invalid minutes disable Start and a short early finish can keep or discard the session", async () => {
  await click(nav("Focus"));
  const input = container.querySelector('input[type="number"]');
  const button = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );
  await setInput(input, "181");
  expect(button("Bắt đầu").disabled).toBe(true);
  await setInput(input, "");
  expect(input.getAttribute("aria-invalid")).toBe("true");
  await setInput(input, "15");
  await click(button("Bắt đầu"));
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await click(button("Hoàn thành sớm"));
  expect(saved().timer.status).toBe("running");
  confirm.mockReturnValue(true);
  await click(button("Hoàn thành sớm"));
  expect(saved().timer.status).toBe("idle");
});
test("Home shop shortcut and minimum day counters agree with the visible quests", async () => {
  await click(container.querySelector('button[title="Số dư Xu"]'));
  const add = [...container.querySelectorAll("button")].find((b) =>
    b.textContent.includes("Thêm phần thưởng"),
  );
  expect(add.closest("[hidden]")).toBe(null);
  await click(nav("Home"));
  await click(
    container.querySelector(
      'button[aria-label="Bật tắt chế độ Ngày tối thiểu"]',
    ),
  );
  expect(container.textContent).toContain("0/2");
  expect(nav("Quests").textContent).toContain("2");
});
test("quota error is visible and a success toast is never published", async () => {
  await click(nav("Quests"));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  await click(container.querySelector('button[aria-label^="Hoàn thành"]'));
  expect(container.querySelector('[role="alert"]').textContent).toContain(
    "Không lưu được",
  );
  expect(container.querySelector('[role="status"]')).toBe(null);
  expect(saved().profile.totalXp).toBe(0);
});
test("focus and visibility events update today's counters and review after crossing reset time", async () => {
  vi.useFakeTimers({
    toFake: [
      "Date",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
    ],
  });
  const before = new Date(2026, 10, 28, 3, 59);
  vi.setSystemTime(before);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await settle();
  });
  await click(nav("Quests"));
  await click(container.querySelector('button[aria-label^="Hoàn thành"]'));
  expect(
    saved().dailyLogs[getLogicalDateKey(before)].completedHabitIds,
  ).toHaveLength(1);
  await act(async () => {
    vi.advanceTimersByTime(61000);
    await settle();
  });
  expect(saved().profile.lastEvaluatedDate).toBe("2026-11-28");
  const completedButton = container.querySelector(
    'button[aria-label^="Bỏ hoàn thành"]',
  );
  expect(completedButton).toBe(null);
});

test("serialized IndexedDB writers preserve both awards when a tab sees an outdated localStorage mirror", async () => {
  const oldMirror = localStorage.getItem(STORAGE_KEY);
  const submit = (id, habit) =>
    transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command: { id, type: "toggleHabit", args: [habit, true] },
    });
  vi.spyOn(Storage.prototype, "getItem").mockReturnValue(oldMirror);
  const [, second] = await Promise.all([
    submit("a", "habit-walk"),
    submit("b", "habit-workout"),
  ]);
  expect(second.state.profile.totalXp).toBe(60);
  expect(second.state.dailyLogs[second.day].completedHabitIds).toHaveLength(2);
});

test("restoring a valid file requires confirmation and a malformed file keeps current progress", async () => {
  const original = saved();
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const input = container.querySelector("input[type=file]");
  const choose = async (data) => {
    const file = {
      name: "backup.json",
      text: async () => JSON.stringify(data),
    };
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [file],
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await Promise.resolve();
      await settle();
    });
  };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await choose({ ...original, tasks: {} });
  expect(confirm).not.toHaveBeenCalled();
  expect(
    container.querySelector('dialog [role="alert"]').textContent,
  ).toContain("tasks");
  const restored = {
    ...original,
    profile: { ...original.profile, name: "Khôi phục" },
  };
  await choose(restored);
  expect(confirm).toHaveBeenCalledOnce();
  expect(saved().profile.name).toBe(original.profile.name);
  confirm.mockReturnValue(true);
  await choose(restored);
  expect(saved().profile.name).toBe("Khôi phục");
});

test("a dismissed quest draft survives switching tabs and is cleared after submission", async () => {
  await click(nav("Quests"));
  const open = () =>
    click(
      container.querySelector(
        'button[aria-label="Tạo thói quen hoặc nhiệm vụ mới"]',
      ),
    );
  await open();
  await setInput(container.querySelector("#quest-title"), "Đi bộ sau bữa tối");
  await click(container.querySelector('dialog button[aria-label="Đóng"]'));
  await click(nav("Home"));
  await click(nav("Quests"));
  await open();
  expect(container.querySelector("#quest-title").value).toBe(
    "Đi bộ sau bữa tối",
  );
  await click(container.querySelector('dialog button[type="submit"]'));
  expect(saved().habits.at(-1).title).toBe("Đi bộ sau bữa tối");
  await open();
  expect(container.querySelector("#quest-title").value).toBe("");
});

test("shop history expands and opens the recorded day's details, including the saved Review", async () => {
  const today = getLogicalDateKey();
  const data = saved();
  data.redemptions = Array.from({ length: 10 }, (_, i) => ({
    id: "tx-" + i,
    title: "Thưởng " + i,
    cost: 5,
    redeemedAt: new Date().toISOString(),
    dateKey: today,
  }));
  data.dailyLogs[today].review = {
    mood: 8,
    highlight: "Đã tập trung",
    improvement: "Đi ngủ sớm",
  };
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: { id: "seed-history", type: "importData", args: [data] },
  });
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
  });
  await click(container.querySelector('button[title="Khiên Streak Freeze"]'));
  const button = (text) =>
    [...container.querySelectorAll("button")].find((el) =>
      el.textContent.includes(text),
    );
  expect(button("Thưởng 9")).toBeUndefined();
  await click(button("Xem thêm giao dịch"));
  await click(button("Thưởng 9"));
  expect(container.querySelector("dialog").textContent).toContain(
    "Đã tập trung",
  );
});
