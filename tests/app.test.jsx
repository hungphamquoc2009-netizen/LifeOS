// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App.jsx";
import "fake-indexeddb/auto";
import { transition } from "../src/store/actions.js";
import { exclusive, transact, STORAGE_KEY } from "../src/store/storage.js";
import { getLogicalDateKey } from "../src/utils/dateUtils.js";
import { watchForUpdate } from "../src/utils/pwaUpdate.js";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

let root;
let container;
const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const settle = () => exclusive(() => {});
const renderApp = async () => {
  root = createRoot(container);
  await act(async () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  );
  await act(settle);
};
const unmountApp = async () => {
  if (!root) return;
  await act(async () => root.unmount());
  root = null;
};
const checkInButton = () =>
  [...container.querySelectorAll("button")].find((button) =>
    button.textContent.includes("Điểm danh hôm nay"),
  );
const quickNotes = () =>
  [...container.querySelectorAll("summary")].find((element) =>
    element.textContent.includes("Ghi nhanh"),
  ).parentElement;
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
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));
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
  await renderApp();
});
afterEach(async () => {
  await unmountApp();
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
test("a storage event updates Home without losing an unsubmitted quick note", async () => {
  const notes = quickNotes();
  await click(notes.querySelector("summary"));
  const input = notes.querySelector("input");
  await setInput(input, "Đang soạn");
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
  expect(input.value).toBe("Đang soạn");
});
test("the app renders 4 main tabs and Home ends with the timetable", async () => {
  const navButtons = [...container.querySelectorAll("nav button")];
  expect(navButtons.map((button) => button.textContent.trim())).toEqual([
    "Home",
    "Kế hoạch",
    "Rèn luyện",
    "Ví & Kho",
  ]);
  expect(navButtons[0].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("home");
  expect(container.querySelector("main [hidden]")).toBeNull();
  expect(container.querySelector("main").textContent).not.toMatch(
    /Số dư Xu|Khiên|XP|\+5 Xu/,
  );
  const timetable = container.querySelector(
    'section[aria-labelledby="timetable-heading"]',
  );
  expect(timetable).toBe(
    container.querySelector("main > div").lastElementChild,
  );
  expect(container.textContent).not.toContain("Hồ sơ nhân vật");
  expect(container.textContent).not.toContain("1-Minute Review");

  await click(navButtons[1]);
  expect(navButtons[1].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("schedule");
  expect(container.textContent).toContain("Kế hoạch & Lịch trình");

  await click(navButtons[2]);
  expect(navButtons[2].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("train");
  expect(container.textContent).toContain("Rèn luyện & Tập trung");

  await click(navButtons[3]);
  expect(navButtons[3].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("vault");
  expect(container.textContent).toContain("Ví & Kho lưu trữ");
});

test("Schedule tab creates, toggles, edits and deletes a schedule plan", async () => {
  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const button = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );
  const field = (name) =>
    container.querySelector(`dialog input[name="${name}"]`);

  await click(navButton("Kế hoạch"));
  await click(button("Thêm kế hoạch"));
  await setInput(field("title"), "Ôn tập Toán");
  await setInput(field("startTime"), "19:30");
  await setInput(field("endTime"), "21:00");
  await setInput(field("location"), "Bàn học");
  await click(button("Lưu kế hoạch"));

  expect(saved().schedulePlans).toHaveLength(1);
  expect(saved().schedulePlans[0].title).toBe("Ôn tập Toán");
  expect(container.textContent).toContain("Ôn tập Toán");
  expect(container.textContent).toContain("19:30 – 21:00");

  await click(
    container.querySelector('button[aria-label="Đánh dấu Ôn tập Toán"]'),
  );
  expect(saved().schedulePlans[0].completed).toBe(true);

  await click(container.querySelector('button[aria-label="Sửa Ôn tập Toán"]'));
  await setInput(field("title"), "Ôn tập Toán cao cấp");
  await click(button("Cập nhật"));
  expect(saved().schedulePlans[0].title).toBe("Ôn tập Toán cao cấp");

  await click(button("Sắp tới (1)"));
  expect(container.textContent).toContain("Ôn tập Toán cao cấp");

  await click(
    container.querySelector('button[aria-label="Xóa Ôn tập Toán cao cấp"]'),
  );
  expect(saved().schedulePlans).toHaveLength(0);
});
test("Home check-in records the award and shows the confirmed time", async () => {
  await click(checkInButton());
  expect(container.textContent).toMatch(/Đã điểm danh lúc \d{2}:\d{2}/);
  expect(container.textContent).toContain("Điểm danh thành công!");
  expect(container.textContent).not.toMatch(/\bXP\b|\bXu\b/);
  expect(saved().stats.DIS).toBe(10);
  expect(saved().profile.coins).toBe(5);
});
test("the Home timetable editor saves, edits and removes a lesson", async () => {
  const button = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );
  const field = (name) =>
    container.querySelector(`dialog input[name="${name}"]`);
  await click(button("Sửa lịch"));
  const day = container.querySelector("dialog select").value;
  await click(button("Thêm môn"));
  await setInput(field("subject"), "Mỹ thuật");
  await setInput(field("startTime"), "12:30");
  await setInput(field("endTime"), "13:15");
  await click(button("Lưu môn"));
  expect(saved().timetable[day].at(-1).subject).toBe("Mỹ thuật");
  await click(
    container.querySelector('dialog button[aria-label="Sửa Mỹ thuật"]'),
  );
  await setInput(field("note"), "Mang màu");
  await click(button("Lưu môn"));
  expect(saved().timetable[day].at(-1).note).toBe("Mang màu");
  await click(
    container.querySelector('dialog button[aria-label="Xóa Mỹ thuật"]'),
  );
  expect(
    saved().timetable[day].some((lesson) => lesson.subject === "Mỹ thuật"),
  ).toBe(false);
});
test("Home shows recent cached Hanoi weather and retains it when refresh fails offline", async () => {
  await unmountApp();
  localStorage.setItem(
    "lifeos_weather_v1:21.0285,105.8542",
    JSON.stringify({
      savedAt: Date.now(),
      data: {
        timezone: "Asia/Bangkok",
        current: { temperature_2m: 24.5, weather_code: 1 },
        hourly: { time: [], precipitation: [], precipitation_probability: [] },
      },
    }),
  );
  globalThis.fetch.mockClear();
  await renderApp();
  expect(container.textContent).toContain("25°C");
  expect(globalThis.fetch).not.toHaveBeenCalled();
  await click(
    container.querySelector('button[aria-label="Làm mới thời tiết"]'),
  );
  expect(globalThis.fetch).toHaveBeenCalledOnce();
  const query = new URL(globalThis.fetch.mock.calls[0][0]).searchParams;
  expect(query.get("current").split(",")).toEqual(
    expect.arrayContaining([
      "temperature_2m",
      "weather_code",
      "apparent_temperature",
      "relative_humidity_2m",
    ]),
  );
  expect(container.textContent).toContain("25°C");
  expect(container.textContent).toContain(
    "Đang hiển thị dữ liệu lưu gần nhất.",
  );
  const data = {
    timezone: "Asia/Bangkok",
    current: {
      temperature_2m: 28,
      weather_code: 61,
      apparent_temperature: 32,
      relative_humidity_2m: 87,
    },
    hourly: { time: [], precipitation: [], precipitation_probability: [] },
  };
  globalThis.fetch.mockResolvedValueOnce({ ok: true, json: async () => data });
  await click(
    container.querySelector('button[aria-label="Làm mới thời tiết"]'),
  );
  expect(container.textContent).toContain("28°C");
  expect(
    JSON.parse(localStorage.getItem("lifeos_weather_v1:21.0285,105.8542")).data,
  ).toEqual(data);
});
test("the local Home clock advances and changes the upcoming period to in progress", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 7, 29));
  await renderApp();
  expect(container.querySelector("time").textContent).toBe("07:29");
  expect(container.textContent).toContain("Chào buổi sáng");
  expect(container.textContent).toContain("30/11/2026");
  expect(
    container.querySelector("#timetable-heading").closest("section")
      .textContent,
  ).toContain("Sắp tới");
  await act(async () => vi.advanceTimersByTime(60000));
  expect(container.querySelector("time").textContent).toBe("07:30");
  expect(
    container.querySelector("#timetable-heading").closest("section")
      .textContent,
  ).toContain("Đang diễn ra");
});
test("Home can save and delete a quick note", async () => {
  const quick = quickNotes();
  await click(quick.querySelector("summary"));
  const input = quick.querySelector('input[aria-label="Nội dung ghi nhanh"]');
  await setInput(input, "Nộp đề cương");
  await click(quick.querySelector('button[type="submit"]'));
  expect(saved().quickNotes[0].text).toBe("Nộp đề cương");
  await click(
    [...quick.querySelectorAll("button")].find(
      (element) => element.textContent.trim() === "Xóa",
    ),
  );
  expect(saved().quickNotes).toEqual([]);
  expect(quick.textContent).not.toContain("Nộp đề cương");
});
test("Home and Settings hide water tracking while keeping supplement tracking", async () => {
  expect(container.textContent).not.toContain("Nước uống");
  expect(container.textContent).not.toContain("+1 cốc");
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const dialog = container.querySelector('dialog[aria-label="Cài đặt"]');
  expect(dialog.textContent).not.toContain("Mục tiêu nước");
  await click(dialog.querySelector('button[aria-label="Đóng"]'));
  await click(
    [...container.querySelectorAll("summary")].find((el) =>
      el.textContent.includes("Vi chất"),
    ),
  );
  expect(container.textContent).toContain("Trưa");
  expect(container.textContent).toContain("Tối");
});
test("the milestone calendar selects and saves a deadline across months with the keyboard", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 12));
  await renderApp();
  const button = (label) =>
    [...container.querySelectorAll("button")].find(
      (item) => item.textContent.trim() === label,
    );
  await click(button("Quản lý cột mốc"));
  await click(button("Thêm cột mốc"));
  await setInput(
    container.querySelector(
      'dialog input[type="text"], dialog input:not([type])',
    ),
    "Thi Toán",
  );
  const today = container.querySelector('button[aria-label="30/11/2026"]');
  await act(async () => {
    today.focus();
    today.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  expect(document.activeElement.getAttribute("aria-label")).toBe("01/12/2026");
  await click(document.activeElement);
  expect(
    container.querySelector(".milestone-calendar-summary").textContent,
  ).toBe("Còn 1 ngày");
  await click(button("Lưu cột mốc"));
  expect(saved().countdowns[0].targetDate).toBe("2026-12-01");
  expect(saved().countdowns[0].createdAt).toBe("2026-11-30");
  expect(container.querySelector("progress").value).toBe(0);
});

test("Home shows at most the two nearest pinned countdowns", async () => {
  const save = (id, title, targetDate) =>
    transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command: {
        type: "saveCountdown",
        id,
        args: [null, { title, targetDate, pinned: true }],
      },
    });
  await Promise.all([
    save("third", "Mốc xa", "2099-12-30"),
    save("first", "Mốc gần", "2099-12-01"),
    save("second", "Mốc giữa", "2099-12-15"),
  ]);
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
  });
  const countdown = container.querySelector(
    'section[aria-labelledby="countdown-heading"]',
  );
  expect(
    [...countdown.querySelectorAll("li p:first-child")].map(
      (item) => item.textContent,
    ),
  ).toEqual(["Mốc gần", "Mốc giữa"]);
  await click(countdown.querySelector("button"));
  const dialog = countdown.querySelector(
    'dialog[aria-label="Quản lý cột mốc"]',
  );
  await click(dialog.querySelector('button[aria-label="Ghim Mốc gần"]'));
  expect(saved().countdowns.find((item) => item.id === "first").pinned).toBe(
    false,
  );
  expect(
    [...countdown.querySelectorAll(":scope > ul li p:first-child")].map(
      (item) => item.textContent,
    ),
  ).toEqual(["Mốc giữa", "Mốc xa"]);
});
test("milestone progress uses calendar days since creation, including long and same-day milestones", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 11, 1, 2));
  for (const [id, createdAt, targetDate] of [
    ["long", "2026-11-01", "2026-12-31"],
    ["today", "2026-12-01", "2026-12-01"],
  ]) {
    await transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command: {
        type: "saveCountdown",
        id,
        args: [null, { createdAt, targetDate, title: id, pinned: true }],
      },
    });
  }
  await renderApp();
  expect(
    container.querySelector('progress[aria-label="Tiến độ của long"]').position,
  ).toBe(0.5);
  expect(
    container.querySelector('progress[aria-label="Tiến độ của today"]')
      .position,
  ).toBe(1);
});
test("Home compares rain to lessons and shows the bedtime checklist after 22:00", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 7));
  const time = (hour) => +new Date(2026, 10, 30, hour) / 1000;
  localStorage.setItem(
    "lifeos_weather_v1:21.0285,105.8542",
    JSON.stringify({
      savedAt: Date.now(),
      data: {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        current: { temperature_2m: 25, weather_code: 3 },
        hourly: {
          time: [time(8), time(9)],
          precipitation: [0, 0],
          precipitation_probability: [70, 10],
        },
      },
    }),
  );
  await renderApp();
  const hint = () => container.querySelector('aside[aria-label="Nhắc việc"]');
  expect(hint().textContent).toContain("Có thể mưa vào giờ học Toán");
  await act(async () => {
    vi.setSystemTime(new Date(2026, 10, 30, 22));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(hint().textContent).not.toContain("Có thể mưa");
  const summary = hint().querySelector("summary");
  expect(summary.textContent).toContain("Chuẩn bị đi ngủ");
  await click(summary);
  await click(hint().querySelector('input[type="checkbox"]'));
  expect(saved().dailyLogs["2026-11-30"].bedtimeChecklist.phone).toBe(true);
});
test("quota error is visible and a success toast is never published", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  await click(checkInButton());
  expect(container.querySelector('[role="alert"]').textContent).toContain(
    "Không lưu được",
  );
  expect(container.querySelector('[role="status"]')).toBe(null);
  expect(saved().profile.totalXp).toBe(0);
});
test("the Home check-in becomes available again after crossing reset time", async () => {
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
  await click(checkInButton());
  expect(saved().dailyLogs[getLogicalDateKey(before)].checkedInAt).toBeTruthy();
  expect(checkInButton()).toBeUndefined();
  await act(async () => {
    vi.advanceTimersByTime(61000);
    await settle();
  });
  expect(saved().profile.lastEvaluatedDate).toBe("2026-11-28");
  expect(checkInButton()).toBeDefined();
});

test.each(["reset", "focus"])(
  "%s reschedules after a browser timeout fires before its deadline",
  async (kind) => {
    await unmountApp();
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    const start =
      kind === "reset"
        ? new Date(2026, 10, 28, 3, 59, 30)
        : new Date(2026, 10, 28, 12);
    vi.setSystemTime(start);
    await transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command:
        kind === "reset"
          ? { type: "sync", id: "reset" }
          : { type: "startTimer", id: "focus", args: [1] },
    });
    const delay = kind === "reset" ? 30000 : 60000;
    const fakeTimeout = globalThis.setTimeout;
    const timeout = vi
      .spyOn(globalThis, "setTimeout")
      .mockImplementation((fn, ms, ...args) =>
        fakeTimeout(fn, ms === delay + 100 ? delay - 5 : ms, ...args),
      );
    await renderApp();
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), delay + 100);
    await act(async () => {
      vi.advanceTimersByTime(delay - 5);
      await settle();
    });
    expect(timeout).toHaveBeenCalledWith(expect.any(Function), 105);
    if (kind === "reset")
      expect(saved().profile.lastEvaluatedDate).toBe("2026-11-27");
    else expect(saved().timer.status).toBe("running");
    await act(async () => {
      vi.advanceTimersByTime(105);
      await settle();
    });
    expect(saved().profile.lastEvaluatedDate).toBe("2026-11-28");
    if (kind === "focus") {
      expect(saved().timer.status).toBe("idle");
      expect(saved().dailyLogs["2026-11-28"].focusSessions).toHaveLength(1);
    }
  },
);

test("PWA announces already-waiting and newly installed updates once, and skips first install", async () => {
  await unmountApp();
  const updates = vi.fn();
  window.addEventListener("lifeos:sw-update", updates);
  try {
    const registration = new EventTarget();
    const first = new EventTarget();
    registration.installing = first;
    watchForUpdate(registration);
    registration.waiting = first;
    first.state = "installed";
    first.dispatchEvent(new Event("statechange"));
    expect(updates).not.toHaveBeenCalled();

    registration.active = first;
    registration.waiting = null;
    const worker = new EventTarget();
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    expect(updates).not.toHaveBeenCalled();
    registration.waiting = worker;
    registration.installing = null;
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    registration.dispatchEvent(new Event("updatefound"));
    expect(updates).toHaveBeenCalledTimes(1);
    expect(updates.mock.calls[0][0].detail).toEqual({ registration, worker });

    const existing = Object.assign(new EventTarget(), {
      active: first,
      waiting: worker,
    });
    watchForUpdate(existing);
    expect(updates).toHaveBeenCalledTimes(2);
    expect(updates.mock.calls[1][0].detail.worker).toBe(worker);
  } finally {
    window.removeEventListener("lifeos:sw-update", updates);
  }
});

test("the update banner asks the waiting worker to activate only after a click", async () => {
  const worker = { state: "installed", postMessage: vi.fn() };
  const serviceWorker = new EventTarget();
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: serviceWorker,
  });
  try {
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent("lifeos:sw-update", { detail: { worker } }),
      );
    });
    const update = container.querySelector(
      '[aria-label="Cập nhật ứng dụng"] button',
    );
    expect(update.textContent.trim()).toBe("Tải lại");
    expect(worker.postMessage).not.toHaveBeenCalled();
    await click(update);
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  } finally {
    delete navigator.serviceWorker;
  }
});

test("the service worker only skips waiting after the explicit update message", () => {
  const self = new EventTarget();
  self.skipWaiting = vi.fn(() => Promise.resolve());
  runInNewContext(readFileSync("build/service-worker.template.js", "utf8"), {
    self,
  });
  const send = (data) => {
    const event = Object.assign(new Event("message"), {
      data,
      waitUntil: vi.fn(),
    });
    self.dispatchEvent(event);
    return event;
  };
  send(null);
  send({ type: "OTHER" });
  expect(self.skipWaiting).not.toHaveBeenCalled();
  const event = send({ type: "SKIP_WAITING" });
  expect(self.skipWaiting).toHaveBeenCalledOnce();
  expect(event.waitUntil).toHaveBeenCalledWith(
    self.skipWaiting.mock.results[0].value,
  );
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
    countdowns: [
      { id: "legacy", title: "Thi", targetDate: "2099-01-01", pinned: true },
    ],
  };
  delete restored.settings.theme;
  await choose(restored);
  expect(confirm).toHaveBeenCalledOnce();
  expect(saved().profile.name).toBe(original.profile.name);
  confirm.mockReturnValue(true);
  await choose(restored);
  expect(saved().profile.name).toBe("Khôi phục");
  expect(saved().settings.theme).toBe("light");
  expect(saved().countdowns[0].createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test("Home retains saved reviews and redemption history in storage", async () => {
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
  expect(saved().dailyLogs[today].review).toEqual(data.dailyLogs[today].review);
  expect(saved().redemptions).toEqual(data.redemptions);
});

test("ScheduleFeatureTabs never auto-advances after 5 seconds and supports keyboard navigation", async () => {
  await unmountApp();
  vi.useFakeTimers({
    toFake: [
      "Date",
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  await renderApp();

  const scheduleNav = [...container.querySelectorAll("nav button")].find(
    (b) => b.textContent.trim() === "Kế hoạch",
  );
  await click(scheduleNav);

  const tabs = [...container.querySelectorAll('[role="tab"]')];
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");

  await act(async () => {
    vi.advanceTimersByTime(5000);
    await settle();
  });
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");

  await act(async () => {
    tabs[0].focus();
    tabs[0].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(tabs[1]);

  await act(async () => {
    tabs[1].dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true }),
    );
  });
  const lastTab = tabs.at(-1);
  expect(lastTab.getAttribute("aria-selected")).toBe("true");

  await act(async () => {
    lastTab.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true }),
    );
  });
  expect(tabs[0].getAttribute("aria-selected")).toBe("true");
});

test("SmartHints warns about rain during unfinished schedule plans and Home converts quick notes to plans", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
  const time = (hour) => +new Date(2026, 10, 30, hour) / 1000;
  localStorage.setItem(
    "lifeos_weather_v1:21.0285,105.8542",
    JSON.stringify({
      savedAt: Date.now(),
      data: {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        current: {
          temperature_2m: 26,
          apparent_temperature: 29.4,
          relative_humidity_2m: 82,
          weather_code: 61,
        },
        hourly: {
          time: [time(15), time(16)],
          precipitation: [1.5, 0],
          precipitation_probability: [85, 15],
        },
      },
    }),
  );
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "rainy-plan-1",
      type: "saveSchedulePlan",
      args: [
        null,
        {
          title: "Gặp nhóm đồ án",
          date: "2026-11-30",
          startTime: "14:30",
          endTime: "15:30",
          location: "Thư viện",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: { id: "rainy-plan-export", type: "markBackupExported", args: [] },
  });
  await renderApp();

  expect(container.textContent).toContain("Cảm giác như 29°C");
  expect(container.textContent).toContain("Độ ẩm 82%");
  expect(
    container.querySelector(".weather-landscape").getAttribute("data-scene"),
  ).toBe("rain");

  const hint = () => container.querySelector('aside[aria-label="Nhắc việc"]');
  expect(hint().textContent).toContain("Có thể mưa vào kế hoạch Gặp nhóm đồ án");
  expect(hint().textContent).toContain("Thư viện");

  const todayPlansSection = container.querySelector(
    'section[aria-labelledby="today-plans-heading"]',
  );
  expect(todayPlansSection.textContent).toContain("Gặp nhóm đồ án");
  await click(
    todayPlansSection.querySelector('button[aria-label="Đánh dấu Gặp nhóm đồ án"]'),
  );
  expect(saved().schedulePlans[0].completed).toBe(true);
  expect(hint()).toBeNull();

  const quick = quickNotes();
  await click(quick.querySelector("summary"));
  await setInput(
    quick.querySelector('input[aria-label="Nội dung ghi nhanh"]'),
    "Mua vở mới",
  );
  await click(quick.querySelector('button[type="submit"]'));
  await click(
    [...quick.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Lên lịch",
    ),
  );
  expect(saved().quickNotes).toEqual([]);
  expect(
    saved().schedulePlans.some((p) => p.title === "Mua vở mới"),
  ).toBe(true);
  expect(todayPlansSection.textContent).toContain("Mua vở mới");
});

test("PlanModal warns on timetable conflicts and Sắp tới exports .ics", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 6, 30)); // Monday: Toán 07:30-08:15
  await renderApp();

  const navSchedule = [...container.querySelectorAll("nav button")].find(
    (b) => b.textContent.trim() === "Kế hoạch",
  );
  await click(navSchedule);
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );
  const field = (name) =>
    container.querySelector(`dialog input[name="${name}"]`);

  await click(button("Thêm kế hoạch"));
  await setInput(field("title"), "Hẹn tư vấn");
  await setInput(field("startTime"), "07:45");
  await setInput(field("endTime"), "08:30");

  const conflictStatus = container.querySelector('dialog [role="status"]');
  expect(conflictStatus.textContent).toContain("Toán");
  await click(button("Lưu kế hoạch"));
  expect(saved().schedulePlans).toHaveLength(1);

  const createObjectURL = vi.fn(() => "blob:lifeos-ics");
  const revokeObjectURL = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const anchorClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});

  try {
    await click(button("Sắp tới (1)"));
    expect(button("Xuất lịch (.ics)").disabled).toBe(false);
    await click(button("Xuất lịch (.ics)"));
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(anchorClick).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:lifeos-ics");

    await click(
      container.querySelector('button[aria-label="Đánh dấu Hẹn tư vấn"]'),
    );
    expect(button("Xuất lịch (.ics)").disabled).toBe(true);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});

test("Settings theme switcher updates html class and data-theme, including system mode", async () => {
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const dialog = container.querySelector('dialog[aria-label="Cài đặt"]');
  const radio = (label) =>
    [...dialog.querySelectorAll('[role="radio"]')].find((el) =>
      el.textContent.includes(label),
    );

  await click(radio("Sáng"));
  expect(saved().settings.theme).toBe("light");
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");

  const originalMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  try {
    await click(radio("Theo máy"));
    expect(saved().settings.theme).toBe("system");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  } finally {
    window.matchMedia = originalMatchMedia;
  }

  await click(radio("Tối"));
  expect(saved().settings.theme).toBe("dark");
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

  await setInput(
    dialog.querySelector('input[name="weeklyBudget"]'),
    "750000",
  );
  await click(
    [...dialog.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Lưu ngân sách",
    ),
  );
  expect(saved().settings.weeklyBudget).toBe(750000);
  await click(dialog.querySelector('button[aria-label="Đóng"]'));
});

test("Schedule tab supports recurring plans and Deadline management", async () => {
  const navSchedule = [...container.querySelectorAll("nav button")].find(
    (b) => b.textContent.trim() === "Kế hoạch",
  );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );
  const field = (selector) => container.querySelector(`dialog ${selector}`);

  await click(navSchedule);
  await click(button("Thêm kế hoạch"));
  await setInput(field('input[name="title"]'), "Họp tuần");
  await act(async () => {
    const select = field('select[name="repeat"]');
    select.value = "weekly";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click(button("Lưu kế hoạch"));

  expect(saved().schedulePlans[0].repeat).toBe("weekly");
  expect(container.textContent).toContain("Hằng tuần");
  await click(
    container.querySelector('button[aria-label="Đánh dấu Họp tuần"]'),
  );
  expect(saved().schedulePlans[0].completedDates).toHaveLength(1);
  expect(saved().schedulePlans[0].completed).toBe(false);

  await click(button("Deadline"));
  await click(button("Thêm deadline"));
  await setInput(field('input[name="title"]'), "Nộp đồ án");
  await act(async () => {
    const select = field('select[name="priority"]');
    select.value = "high";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click(button("Lưu deadline"));

  expect(saved().deadlines).toHaveLength(1);
  expect(saved().deadlines[0].priority).toBe("high");
  expect(container.textContent).toContain("Nộp đồ án");
  await click(
    container.querySelector('button[aria-label="Đánh dấu Nộp đồ án"]'),
  );
  expect(saved().deadlines[0].completed).toBe(true);
});

test("Train tab controls focus timer, sleep, workouts and weekly summary", async () => {
  const navTrain = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.includes("Rèn luyện"),
  );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );

  await click(navTrain);
  await click(button("Bắt đầu"));
  expect(saved().timer.status).toBe("running");
  expect(navTrain.querySelector(".life-bottom-nav-dot")).not.toBeNull();

  await click(button("Tạm dừng"));
  expect(saved().timer.status).toBe("paused");

  await click(button("Hoàn thành sớm"));
  expect(container.querySelector("dialog").textContent).toContain(
    "Chưa đủ 5 phút",
  );
  await click(button("Hủy phiên"));
  expect(saved().timer.status).toBe("idle");

  await click(button("Ngủ & Tập"));
  await click(button("Bắt đầu đi ngủ"));
  expect(saved().profile.sleepingSince).toBeTruthy();
  await click(button("Thức dậy"));
  expect(saved().profile.sleepingSince).toBeNull();

  await setInput(
    container.querySelector('input[aria-label="Tên bài tập"]'),
    "Kéo xà",
  );
  await setInput(container.querySelector('input[aria-label="Số lượng"]'), "12");
  await click(
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Ghi",
    ),
  );
  expect(saved().dailyLogs[getLogicalDateKey()].workouts).toHaveLength(1);
  expect(container.textContent).toContain("Kéo xà");

  await click(button("Tổng kết"));
  expect(container.textContent).toContain("Tổng kết 7 ngày gần nhất");
  expect(container.textContent).toContain("1 buổi");
});

test("FocusDynamicIsland stays hidden on TrainTab and appears at top when switching tabs with active timer or sleep", async () => {
  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find((b) =>
      b.textContent.includes(label),
    );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );

  expect(container.querySelector(".u459")).toBeNull();

  await click(navButton("Rèn luyện"));
  expect(container.querySelector(".u459")).toBeNull();
  await click(button("Bắt đầu"));
  expect(saved().timer.status).toBe("running");
  expect(container.querySelector(".u459")).toBeNull();

  await click(navButton("Home"));
  const tap = () => container.querySelector(".u459-tap");
  const island = () => container.querySelector(".u459-i");
  const activeLayer = () =>
    container.querySelector(".u459-v.is-on").dataset.v;

  expect(container.querySelector(".u459")).not.toBeNull();
  expect(tap().getAttribute("aria-expanded")).toBe("false");
  expect(activeLayer()).toBe("tc");

  await act(async () => {
    window.dispatchEvent(
      new CustomEvent("lifeos:sw-update", { detail: { worker: {} } }),
    );
  });
  const updateBanner = container.querySelector('[aria-label="Cập nhật ứng dụng"]');
  const contentWrapper = container.querySelector("main").parentElement;
  expect(contentWrapper.contains(updateBanner)).toBe(true);
  expect(contentWrapper.className).toContain(
    "pt-[calc(3.25rem+env(safe-area-inset-top,0px))]",
  );

  await click(tap());
  expect(tap().getAttribute("aria-expanded")).toBe("true");
  expect(activeLayer()).toBe("te");

  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(tap().getAttribute("aria-expanded")).toBe("false");
  expect(activeLayer()).toBe("tc");

  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  expect(activeLayer()).toBe("mc");

  await act(async () => {
    island().dispatchEvent(
      Object.assign(new Event("pointerdown", { bubbles: true }), {
        button: 0,
        clientX: 220,
        pointerId: 1,
      }),
    );
    island().dispatchEvent(
      Object.assign(new Event("pointermove", { bubbles: true }), {
        clientX: 120,
        pointerId: 1,
      }),
    );
    island().dispatchEvent(
      Object.assign(new Event("pointerup", { bubbles: true }), {
        pointerId: 1,
      }),
    );
    await settle();
  });
  expect(activeLayer()).toBe("cc");

  await click(tap());
  expect(activeLayer()).toBe("ce");
  await click(
    container.querySelector(
      '.u459-v[data-v="ce"] button[aria-label="Đi ngủ ngay"]',
    ),
  );
  expect(saved().profile.sleepingSince).toBeTruthy();
  expect(activeLayer()).toBe("oe");

  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  expect(activeLayer()).toBe("tc");
  await click(tap());
  expect(activeLayer()).toBe("te");

  await click(
    container.querySelector('.u459-v[data-v="te"] button[aria-label="Tạm dừng"]'),
  );
  expect(saved().timer.status).toBe("paused");

  await click(
    container.querySelector(
      '.u459-v[data-v="te"] button[aria-label="Hoàn thành sớm"]',
    ),
  );
  expect(container.querySelector("dialog").textContent).toContain(
    "Chưa đủ 5 phút",
  );
  await click(button("Hủy phiên"));
  expect(saved().timer.status).toBe("idle");

  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
  });
  expect(activeLayer()).toBe("oc");
  await click(tap());
  await click(
    container.querySelector(
      '.u459-v[data-v="oe"] button[aria-label="Thức dậy ngay"]',
    ),
  );
  expect(saved().profile.sleepingSince).toBeNull();
  expect(container.querySelector(".u459")).toBeNull();
});

test("Vault tab and Home quick actions manage finance, chores, birthdays, notes and SmartHints", async () => {
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );
  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find((b) =>
      b.textContent.includes(label),
    );

  await click(
    [...container.querySelectorAll('section[aria-label="Thao tác nhanh"] button')].find(
      (b) => b.textContent.includes("Chi tiêu"),
    ),
  );
  expect(
    container.querySelector('dialog input[name="title"]').getAttribute("placeholder"),
  ).toBe("Gửi xe, tài liệu, đi chơi...");
  await setInput(container.querySelector('dialog input[name="amount"]'), "45000");
  await setInput(container.querySelector('dialog input[name="title"]'), "Cà phê");
  await click(button("Lưu khoản"));
  expect(saved().transactions).toHaveLength(1);

  await click(navButton("Ví & Kho"));
  expect(container.textContent).toContain("Cà phê");
  await click(button("Ghi thu/chi"));
  expect(
    container.querySelector('dialog input[name="title"]').getAttribute("placeholder"),
  ).toBe("Gửi xe, tài liệu, đi chơi...");
  await click(container.querySelector('dialog button[aria-label="Đóng biểu mẫu thu chi"]'));

  await click(button("Thêm khoản"));
  expect(
    container.querySelector('dialog input[name="note"]').getAttribute("placeholder"),
  ).toBe("Vé xe, mua đồ, ứng hộ...");
  await setInput(container.querySelector('dialog input[name="person"]'), "Minh");
  await setInput(container.querySelector('dialog input[name="amount"]'), "100000");
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().debts).toHaveLength(1);
  const settleBtn = button("Đã trả");
  expect(settleBtn.getAttribute("aria-pressed")).toBe("false");
  await click(settleBtn);
  expect(saved().debts[0].settled).toBe(true);
  const undoDebtBtn = button("Hoàn tác");
  expect(undoDebtBtn.getAttribute("aria-pressed")).toBe("true");
  await click(undoDebtBtn);
  expect(saved().debts[0].settled).toBe(false);
  expect(button("Đã trả").getAttribute("aria-pressed")).toBe("false");
  await click(button("Đã trả"));
  expect(saved().debts[0].settled).toBe(true);

  await click(button("Định kỳ"));
  await click(button("Thêm việc"));
  await setInput(container.querySelector('dialog input[name="title"]'), "Thay ga");
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().recurringChores).toHaveLength(1);

  await click(button("Thêm sinh nhật"));
  const today = new Date();
  await setInput(container.querySelector('dialog input[name="name"]'), "Lan");
  await setInput(
    container.querySelector('dialog input[name="day"]'),
    String(today.getDate()),
  );
  await setInput(
    container.querySelector('dialog input[name="month"]'),
    String(today.getMonth() + 1),
  );
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().birthdays).toHaveLength(1);

  await click(button("Kho lưu trữ"));
  await click(button("Thêm ghi chú"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Sách Clean Code",
  );
  await setInput(
    container.querySelector('dialog textarea[name="content"]'),
    "Đọc chương 3",
  );
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().vaultNotes).toHaveLength(1);
  await setInput(
    container.querySelector('input[aria-label="Tìm kiếm trong kho lưu trữ"]'),
    "Clean",
  );
  expect(container.textContent).toContain("Sách Clean Code");

  await click(navButton("Home"));
  const hint = container.querySelector('aside[aria-label="Nhắc việc"]');
  expect(hint.textContent).toContain("Hôm nay là sinh nhật Lan!");
  expect(hint.textContent).toContain("Thay ga");
  await click(
    hint.querySelector('button[aria-label="Đánh dấu xong Thay ga"]'),
  );
  expect(saved().recurringChores[0].lastDoneDate).toBeTruthy();
});

test("NeonCheckbox animates and toggles across button and form checkboxes", async () => {
  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );

  await click(
    [...container.querySelectorAll("summary")].find((el) =>
      el.textContent.includes("Vi chất"),
    ),
  );
  const noonCb = container.querySelector(".u056-cb .u056-input");
  expect(noonCb).not.toBeNull();
  const wrapper = noonCb.closest(".u056-cb");
  expect(wrapper.querySelectorAll(".u056-particles span")).toHaveLength(12);
  expect(wrapper.querySelectorAll(".u056-ring")).toHaveLength(3);
  expect(wrapper.querySelectorAll(".u056-sparks span")).toHaveLength(4);
  expect(wrapper.querySelectorAll(".u056-borders span")).toHaveLength(4);
  expect(wrapper.classList.contains("is-burst")).toBe(false);
  await click(noonCb);
  expect(noonCb.checked).toBe(true);
  expect(wrapper.classList.contains("is-burst")).toBe(true);

  await click(button("Quản lý cột mốc"));
  await click(button("Thêm cột mốc"));
  const pinInput = container.querySelector("dialog .u056-cb .u056-input");
  expect(pinInput).not.toBeNull();
  expect(pinInput.checked).toBe(true);
  expect(pinInput.closest(".u056-cb").classList.contains("is-burst")).toBe(false);
  await click(pinInput);
  expect(pinInput.checked).toBe(false);
  await click(container.querySelector('dialog button[aria-label="Đóng cột mốc"]'));

  await click(navButton("Kế hoạch"));
  await click(button("Thêm kế hoạch"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Chạy bộ chiều",
  );
  await click(button("Lưu kế hoạch"));

  const planTick = container.querySelector(
    'button.u056-cb[aria-label="Đánh dấu Chạy bộ chiều"]',
  );
  expect(planTick).not.toBeNull();
  expect(planTick.getAttribute("aria-checked")).toBe("false");
  expect(planTick.classList.contains("is-burst")).toBe(false);
  await click(planTick);
  expect(planTick.getAttribute("aria-checked")).toBe("true");
  expect(planTick.classList.contains("is-burst")).toBe(true);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 700));
  });
  expect(planTick.classList.contains("is-burst")).toBe(false);
});

test("Home header defaults to light theme and toggles dark/light via compact ThemeSwitch", async () => {
  expect(saved().settings.theme).toBe("light");
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  expect(document.documentElement.classList.contains("dark")).toBe(false);

  const header = container.querySelector("main header");
  const toggle = header.querySelector(".u082-switch .u082-checkbox");
  const settingsBtn = header.querySelector('button[aria-label="Mở cài đặt"]');
  expect(toggle).not.toBeNull();
  expect(settingsBtn).not.toBeNull();
  expect(toggle.checked).toBe(false);

  await click(toggle);
  expect(toggle.checked).toBe(true);
  expect(saved().settings.theme).toBe("dark");
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  expect(document.documentElement.classList.contains("dark")).toBe(true);

  await click(toggle);
  expect(toggle.checked).toBe(false);
  expect(saved().settings.theme).toBe("light");
  expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  expect(document.documentElement.classList.contains("dark")).toBe(false);
});

test("Vault tab asks for budget amount and period on first visit and allows editing later", async () => {
  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );

  await click(navButton("Ví & Kho"));
  const onboarding = () =>
    container.querySelector('section[aria-labelledby="budget-onboarding-heading"]');
  expect(onboarding()).not.toBeNull();
  expect(onboarding().textContent).toContain("Bạn có ngân sách bao nhiêu?");
  expect(onboarding().textContent).toContain("Dùng trong bao nhiêu ngày?");

  await setInput(
    onboarding().querySelector('input[name="budgetAmount"]'),
    "2000000",
  );
  await setInput(
    onboarding().querySelector('input[name="budgetPeriodDays"]'),
    "30",
  );
  await click(
    [...onboarding().querySelectorAll("button")].find((b) =>
      b.textContent.includes("Lưu ngân sách"),
    ),
  );

  expect(saved().settings.weeklyBudget).toBe(2000000);
  expect(saved().settings.budgetPeriodDays).toBe(30);
  expect(saved().settings.budgetConfigured).toBe(true);
  expect(onboarding()).toBeNull();
  expect(container.textContent).toContain("Chi tiêu 30 ngày");
  expect(container.textContent).toContain("2.000.000₫");

  await click(navButton("Home"));
  await click(navButton("Ví & Kho"));
  expect(onboarding()).toBeNull();

  await click(container.querySelector('button[aria-label="Chỉnh ngân sách"]'));
  const dialog = container.querySelector('dialog[aria-label="Thiết lập ngân sách"]');
  expect(dialog).not.toBeNull();
  await click(button("14 ngày"));
  await click(
    [...dialog.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Lưu ngân sách"),
    ),
  );
  expect(saved().settings.budgetPeriodDays).toBe(14);
  expect(container.textContent).toContain("Chi tiêu 14 ngày");
});

test("Undo Toast, Global Search (Ctrl+K), Vault PIN lock, Stopwatch/ExamLogs/SpacedReview & PrepLists work end-to-end", async () => {
  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );

  // 1. Create a plan and a deadline, test Spaced Review 1-3-7-14 + Undo Toast
  await click(navButton("Kế hoạch"));
  await click(button("Thêm kế hoạch"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Học React nâng cao",
  );
  await click(button("Lưu kế hoạch"));
  await click(
    container.querySelector('button[aria-label="Xóa Học React nâng cao"]'),
  );
  expect(saved().schedulePlans).toHaveLength(0);
  await click(button("Hoàn tác"));
  expect(saved().schedulePlans).toHaveLength(1);

  await click(button("Deadline"));
  await click(button("Thêm deadline"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Thi giữa kỳ",
  );
  await click(button("Lưu deadline"));
  await click(button("Ôn 1-3-7-14"));
  expect(saved().schedulePlans.length).toBe(5);

  // 2. Global Search via Ctrl+K jumps directly to matching tab
  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
    );
  });
  const searchDialog = container.querySelector('dialog[aria-label="Tìm kiếm nhanh"]');
  expect(searchDialog).not.toBeNull();
  await setInput(
    searchDialog.querySelector('input[aria-label="Từ khóa tìm kiếm"]'),
    "thI giua ky",
  );
  expect(searchDialog.textContent).toContain("Thi giữa kỳ");
  await click(
    [...searchDialog.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Thi giữa kỳ"),
    ),
  );
  expect(container.querySelector("main").id).toBe("schedule");

  // 3. TrainTab: stopwatch + examLogs
  await click(navButton("Rèn luyện"));
  await click(button("Bấm giờ"));
  expect(saved().timer.mode).toBe("stopwatch");
  await click(button("Mưa"));
  await click(button("Tắt"));

  await click(button("Luyện đề"));
  await setInput(
    container.querySelector('input[aria-label="Môn học luyện đề"]'),
    "Toán",
  );
  await setInput(
    container.querySelector('input[aria-label="Tên đề thi"]'),
    "Đề số 1",
  );
  await setInput(
    container.querySelector('input[aria-label="Điểm đạt được"]'),
    "8.5",
  );
  await setInput(
    container.querySelector('input[aria-label="Lỗi sai cần tránh"]'),
    "Sai dấu tích phân",
  );
  await click(button("Lưu đề"));
  expect(saved().examLogs).toHaveLength(1);
  expect(container.textContent).toContain("Sai dấu tích phân");

  // 4. Vault PIN lock from Settings, unlock Vault, test PrepList
  await click(navButton("Home"));
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  await click(button("Đặt mã PIN"));
  await setInput(
    container.querySelector('dialog input[name="newPin"]'),
    "2468",
  );
  await setInput(
    container.querySelector('dialog input[name="confirmPin"]'),
    "2468",
  );
  await click(button("Lưu PIN"));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
  });
  expect(saved().settings.vaultPinHash).toBeTruthy();
  await click(container.querySelector('dialog button[aria-label="Đóng"]'));

  await click(navButton("Ví & Kho"));
  expect(container.textContent).toContain("Ví & Kho đang khóa");
  await setInput(
    container.querySelector('input[aria-label="Nhập mã PIN 4 số"]'),
    "2468",
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
  });
  expect(container.textContent).toContain("Ví & Kho lưu trữ");

  await click(button("Định kỳ"));
  await click(button("Thêm checklist"));
  await setInput(
    container.querySelector('dialog input[name="prepTitle"]'),
    "Đi học sáng",
  );
  await setInput(
    container.querySelector('dialog input[aria-label="Mục chuẩn bị 1"]'),
    "Thẻ sinh viên",
  );
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().prepLists).toHaveLength(1);
  expect(container.textContent).toContain("Thẻ sinh viên");

  const lockBtn = container.querySelector('button[aria-label="Khóa Ví và Kho"]');
  expect(lockBtn).not.toBeNull();
  await click(lockBtn);
  expect(container.textContent).toContain("Ví & Kho đang khóa");

  // 5. Backup reminder appears when personal data exists & lastExportedAt is missing, clears on Export
  await click(navButton("Home"));
  const hint = container.querySelector('aside[aria-label="Nhắc việc"]');
  expect(hint.textContent).toContain("sao lưu JSON");
});
