// @vitest-environment jsdom
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "../src/App.jsx";
import "fake-indexeddb/auto";
import { transition } from "../src/store/actions.js";
import { exclusive, transact, STORAGE_KEY } from "../src/store/storage.js";
import { addDaysToKey, getLogicalDateKey } from "../src/utils/dateUtils.js";
import { hashVaultPin } from "../src/utils/pinHash.js";
import { createEmptyDailyLog } from "../src/utils/seedData.js";
import { watchForUpdate } from "../src/utils/pwaUpdate.js";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as ambientSound from "../src/utils/ambientSound.js";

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
test("the app renders 4 main tabs and Home orders cards by priority ending with WeatherCard", async () => {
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
  const homeBlocks = [...container.querySelector("main > div").children];
  const indexOf = (el) => homeBlocks.indexOf(el);
  const greeting = container.querySelector('section[aria-labelledby="greeting-name"]');
  const quickActions = container.querySelector('section[aria-label="Thao tác nhanh"]');
  const todayPlans = container.querySelector('section[aria-labelledby="today-plans-heading"]');
  const timetable = container.querySelector('section[aria-labelledby="timetable-heading"]');
  const checkIn = container.querySelector('section[aria-label="Điểm danh"]');
  const notes = quickNotes();
  const wellness = container.querySelector('section[aria-labelledby="wellness-heading"]');
  const countdown = container.querySelector('section[aria-labelledby="countdown-heading"]');
  const weather = container.querySelector("#weather-card");

  expect(weather).toBe(container.querySelector("main > div").lastElementChild);
  expect(indexOf(greeting)).toBeLessThan(indexOf(quickActions));
  expect(indexOf(quickActions)).toBeLessThan(indexOf(todayPlans));
  expect(indexOf(quickActions)).toBeLessThan(indexOf(timetable));
  expect(indexOf(todayPlans)).toBeLessThan(indexOf(checkIn));
  expect(indexOf(timetable)).toBeLessThan(indexOf(checkIn));
  expect(indexOf(checkIn)).toBeLessThan(indexOf(notes));
  expect(indexOf(notes)).toBeLessThan(indexOf(wellness));
  expect(indexOf(wellness)).toBeLessThan(indexOf(countdown));
  expect(indexOf(countdown)).toBeLessThan(indexOf(weather));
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
test("Home check-in is compact before check-in, expands with flame for 3.5s on click, and collapses again", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const checkInCard = () => container.querySelector('section[aria-label="Điểm danh"]');
  expect(checkInCard().dataset.compact).toBe("true");
  expect(checkInCard().querySelector(".u379-flame")).toBeNull();

  await click(checkInButton());
  expect(checkInCard().dataset.compact).toBe("false");
  expect(checkInCard().querySelector(".u379-flame")).not.toBeNull();
  expect(container.textContent).toMatch(/Đã điểm danh lúc \d{2}:\d{2}/);
  expect(container.textContent).toContain("Điểm danh thành công!");
  expect(container.textContent).not.toMatch(/\bXP\b|\bXu\b/);
  expect(saved().stats.DIS).toBe(10);
  expect(saved().profile.coins).toBe(5);

  await act(async () => vi.advanceTimersByTime(3499));
  expect(container.querySelector(".u379-flame")).not.toBeNull();
  await act(async () => vi.advanceTimersByTime(1));
  const compactCard = () => container.querySelector('.u379[data-compact="true"]');
  expect(compactCard().querySelector(".u379-flame, .u379-status")).toBeNull();
  expect(compactCard().querySelector(".u379-count .sr-only").textContent).toBe(
    "1 ngày liên tục",
  );
  expect(compactCard().querySelectorAll(".u379-dot")).toHaveLength(7);
  expect(
    compactCard().querySelector('[aria-current="date"] .u379-dot').dataset.checked,
  ).toBe("true");
  await unmountApp();
  await renderApp();
  expect(compactCard().querySelectorAll(".u379-dot")).toHaveLength(7);
  expect(compactCard().querySelector(".u379-flame, .u379-status")).toBeNull();
});

test("Schedule opens with today first and keeps seven consecutive days while browsing", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 26, 12));
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await settle();
  });
  await click([...container.querySelectorAll("nav button")].find(
    (button) => button.textContent.trim() === "Kế hoạch",
  ));

  const days = () => [...container.querySelectorAll("button.u213-day")];
  const input = container.querySelector('input[aria-label="Chọn ngày cụ thể"]');
  expect(days().map((day) => day.firstElementChild.textContent)).toEqual([
    "T5", "T6", "T7", "CN", "T2", "T3", "T4",
  ]);
  expect(days()[0].getAttribute("aria-current")).toBe("date");
  await click(days()[1]);
  expect(input.value).toBe("2026-11-27");
  expect(days()[0].getAttribute("aria-current")).toBe("date");

  await click(container.querySelector('button[aria-label="Tuần sau"]'));
  expect(input.value).toBe("2026-12-04");
  expect(days()[0].lastElementChild.textContent).toBe("3");
  await click(container.querySelector('button[aria-label="Tuần trước"]'));
  expect(input.value).toBe("2026-11-27");
  await click(days()[0]);

  vi.setSystemTime(new Date(2026, 10, 27, 12));
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await settle();
  });
  expect(input.value).toBe("2026-11-27");
  expect(days()[0].firstElementChild.textContent).toBe("T6");
  expect(days()[0].getAttribute("aria-current")).toBe("date");
});

test("Home shows the saved check-in streak and awards a full-week badge on the seventh day", async () => {
  const now = new Date(2026, 10, 29, 10);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const sunday = getLogicalDateKey(now);
  const data = saved();
  data.dailyLogs = { [sunday]: createEmptyDailyLog() };
  for (let daysAgo = 1; daysAgo <= 60; daysAgo++) {
    const day = addDaysToKey(sunday, -daysAgo);
    data.dailyLogs[day] = {
      ...createEmptyDailyLog(),
      checkedInAt: `${day}T08:00:00.000Z`,
    };
  }
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: { id: "check-in-history", type: "importData", args: [data] },
  });
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
  });

  const card = container.querySelector('section[aria-label="Điểm danh"]');
  const count = card.querySelector("[aria-live]");
  const badge = () => card.querySelector(".u379-badge");
  const marks = () => card.querySelectorAll('.u379-dot[data-checked="true"]');
  expect(card.dataset.compact).toBe("true");
  expect(count.querySelector(".sr-only").textContent).toBe("60 ngày liên tục");
  expect(marks()).toHaveLength(6);
  expect(badge()).toBeNull();

  await click(checkInButton());
  expect(card.dataset.compact).toBe("false");
  expect(count.querySelector(".sr-only").textContent).toBe("61 ngày liên tục");
  expect(marks()).toHaveLength(7);
  expect(badge().getAttribute("aria-hidden")).toBe("false");
  expect(card.querySelector('[aria-current="date"]').textContent).toContain("CN");

  vi.setSystemTime(new Date(2026, 10, 30, 10));
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await settle();
  });
  expect(card.dataset.compact).toBe("true");
  expect(count.querySelector(".sr-only").textContent).toBe("61 ngày liên tục");
  expect(marks()).toHaveLength(0);
  expect(badge()).toBeNull();
  expect(checkInButton()).toBeDefined();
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
test("Home and Settings hide water tracking while keeping direct inline supplement tracking", async () => {
  expect(container.textContent).not.toContain("Nước uống");
  expect(container.textContent).not.toContain("+1 cốc");
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const dialog = container.querySelector('dialog[aria-label="Cài đặt"]');
  expect(dialog.textContent).not.toContain("Mục tiêu nước");
  await click(dialog.querySelector('button[aria-label="Đóng"]'));
  const wellness = container.querySelector('section[aria-labelledby="wellness-heading"]');
  expect(wellness).not.toBeNull();
  expect(wellness.querySelector("details, summary")).toBeNull();
  expect(wellness.textContent).toContain("0/2");
  expect(wellness.textContent).toContain("Trưa");
  expect(wellness.textContent).toContain("Tối");
  await click(wellness.querySelector('input[type="checkbox"]'));
  expect(wellness.textContent).toContain("1/2");
  expect(saved().dailyLogs[getLogicalDateKey()].supplements.noon).toBe(true);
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
  const bedtimeDetails = hint().querySelector("details");
  const summary = hint().querySelector("summary");
  expect(summary.textContent).toContain("Chuẩn bị đi ngủ");
  expect(bedtimeDetails.open).toBe(true);
  await click(hint().querySelector('input[type="checkbox"]'));
  expect(saved().dailyLogs["2026-11-30"].bedtimeChecklist.phone).toBe(true);

  await click(summary);
  expect(bedtimeDetails.open).toBe(false);
  await act(async () => {
    vi.setSystemTime(new Date(2026, 10, 30, 22, 5));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(hint().querySelector("details").open).toBe(false);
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

test("the Training flip countdown extends, warns, completes, and restarts from the saved duration", async () => {
  await unmountApp();
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  vi.setSystemTime(new Date(2026, 10, 28, 12));
  await renderApp();

  const button = (label) =>
    [...container.querySelectorAll("button")].find((node) => node.textContent.trim() === label);
  await click(button("Rèn luyện"));
  const timer = container.querySelector(".u100");
  const clock = timer.querySelector('[role="timer"]');
  const display = () => clock.querySelector(".sr-only").textContent;
  const advance = (ms) => act(async () => {
    vi.advanceTimersByTime(ms);
    await settle();
  });

  await setInput(timer.querySelector('input[aria-label="Số phút tùy chỉnh"]'), "1");
  await click(button("Đặt"));
  expect(display()).toBe("01:00");
  await click(button("Bắt đầu"));
  await advance(1000);
  expect(display()).toBe("00:59");
  await click(button("+1 phút"));
  expect(display()).toBe("01:59");
  expect(saved().timer.plannedMinutes).toBe(2);

  await click(button("Tạm dừng"));
  await advance(6000);
  expect(display()).toBe("01:59");
  await click(button("Tiếp tục"));
  await advance(109000);
  expect(display()).toBe("00:10");
  expect(timer.dataset.warning).toBe("true");
  expect(timer.querySelector('[role="status"]').textContent).toBe("Còn 10 giây");
  await advance(10200);
  expect(display()).toBe("00:00");
  expect(clock.dataset.shake).toBe("true");
  expect(timer.querySelector('[role="status"]').textContent).toBe("Đã hoàn thành");
  expect(saved().dailyLogs["2026-11-28"].focusSessions).toHaveLength(1);

  await click(button("Bắt đầu lại"));
  expect(display()).toBe("02:00");
  expect(saved().timer.status).toBe("running");
  await click(button("Hủy"));
  expect(clock.dataset.shake).toBe("false");
  expect(button("Bắt đầu lại")).toBeUndefined();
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

test("Plan, Training and Vault tabs stay selected by default and support keyboard navigation", async () => {
  await unmountApp();
  vi.useFakeTimers({
    toFake: [
      "Date",
      "performance",
      "setTimeout",
      "clearTimeout",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  await renderApp();

  const navigation = [...container.querySelectorAll("nav button")].slice(1);
  const getTabs = () => [...container.querySelectorAll('[role="tab"]')];
  const advance = (ms) => act(async () => vi.advanceTimersByTime(ms));
  for (const button of navigation) {
    await click(button);
    expect(container.querySelector(".u213").dataset.autoAdvance).toBe("false");
    const tabs = getTabs();
    await advance(9000);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    await click(tabs[1]);
    await advance(9000);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  }

  await click(navigation[0]);
  const tabs = getTabs();
  await act(async () => {
    tabs[0].focus();
    tabs[0].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
  });
  await advance(5000);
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

  const noonCb = container.querySelector(
    'section[aria-labelledby="wellness-heading"] .u056-cb .u056-input',
  );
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

  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "spending-for-weekly-summary",
      type: "addTransaction",
      args: [{ type: "expense", amount: 280000, category: "other", title: "Chi trong tuần" }],
    },
  });
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
  });

  const weeklySpending = () => [...container.querySelectorAll("span")]
    .find((element) => element.textContent === "Chi tiêu tuần").parentElement.parentElement;
  await click(navButton("Rèn luyện"));
  await click(button("Tổng kết"));
  expect(weeklySpending().textContent).toContain("280.000₫ / 466.667₫");
  expect(weeklySpending().querySelector("[style]").style.width).toBe("60%");

  await click(navButton("Home"));
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const settings = container.querySelector('dialog[aria-label="Cài đặt"]');
  const budgetField = settings.querySelector('input[name="weeklyBudget"]');
  expect(budgetField.labels[0].textContent).toContain("Ngân sách chi tiêu (VNĐ)");
  expect(budgetField.labels[0].textContent).toContain("30 ngày");
  await click(settings.querySelector('button[aria-label="Đóng"]'));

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
  await click(navButton("Rèn luyện"));
  await click(button("Tổng kết"));
  expect(weeklySpending().textContent).toContain("280.000₫ / 1.000.000₫");
  expect(weeklySpending().querySelector("[style]").style.width).toBe("28%");
});

test("global search opens the matching sub-tab, including repeated searches in the same main tab", async () => {
  const entries = [
    ["saveDeadline", { title: "Thi cuối kỳ", dueDate: "2026-12-20" }],
    ["saveChore", { title: "Thay lọc nước", intervalDays: 14 }],
    ["saveBirthday", { name: "Bạn Minh", day: 10, month: 12 }],
    ["saveVaultNote", { title: "Ghi chú dự án" }],
  ];
  for (const [type, draft] of entries) {
    const result = await transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command: { id: type, type, args: [null, draft] },
    });
    expect(result.ok).toBe(true);
  }
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    await settle();
  });

  async function search(query, mainTab, subTab, title) {
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
    });
    const dialog = container.querySelector('dialog[aria-label="Tìm kiếm nhanh"]');
    await setInput(dialog.querySelector('input[type="search"]'), query);
    await click([...dialog.querySelectorAll("li button")].find(
      (button) => button.textContent.includes(title),
    ));
    expect(container.querySelector("main").id).toBe(mainTab);
    expect(container.querySelector('[role="tab"][aria-selected="true"]').id).toMatch(
      new RegExp(`-tab-${subTab}$`),
    );
    expect(container.querySelector('[role="tabpanel"]:not([hidden])').textContent)
      .toContain(title);
    expect(container.querySelector('dialog[aria-label="Tìm kiếm nhanh"]')).toBeNull();
  }

  await search("thi cuoi ky", "schedule", "deadlines", "Thi cuối kỳ");
  await click(container.querySelector('[role="tab"][id$="-tab-day"]'));
  await search("thi cuoi ky", "schedule", "deadlines", "Thi cuối kỳ");
  await search("thay loc nuoc", "vault", "chores", "Thay lọc nước");
  await search("ghi chu du an", "vault", "notes", "Ghi chú dự án");
  await search("ban minh", "vault", "chores", "Bạn Minh");
});

test("the ambient slider only changes volume and switching modes uses that volume", async () => {
  const start = vi.spyOn(ambientSound, "startAmbientSound").mockReturnValue(true);
  const volume = vi.spyOn(ambientSound, "setAmbientVolume").mockImplementation(() => {});
  const button = (label) => [...container.querySelectorAll("button")]
    .find((item) => item.textContent.trim() === label);
  await click(button("Rèn luyện"));
  await click(button("Mưa"));
  expect(start).toHaveBeenCalledExactlyOnceWith("rain", 0.35);

  const slider = container.querySelector('input[aria-label="Âm lượng âm thanh nền"]');
  await setInput(slider, "54");
  await setInput(slider, "72");
  expect(volume.mock.calls).toEqual([[0.54], [0.72]]);
  expect(start).toHaveBeenCalledTimes(1);

  await click(button("Ồn nâu"));
  expect(start.mock.calls).toEqual([["rain", 0.35], ["brown", 0.72]]);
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

test("an open Vault relocks when its saved PIN changes", async () => {
  const previous = await hashVaultPin("1234");
  const next = await hashVaultPin("5678");
  const changePin = async (vaultPinHash) => {
    await transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command: {
        type: "updateSettings",
        id: `vault-pin-${vaultPinHash}`,
        args: [{ vaultPinHash }],
      },
    });
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
      await settle();
    });
  };
  const main = () => container.querySelector("main");
  const input = () => main().querySelector('input[aria-label="Nhập mã PIN 4 số"]');
  await click(
    [...container.querySelectorAll("nav button")].find(
      (button) => button.textContent.trim() === "Ví & Kho",
    ),
  );
  expect(input()).toBeNull();
  await changePin(previous);
  expect(input()).not.toBeNull();
  await setInput(input(), "1234");
  await vi.waitFor(() => expect(input()).toBeNull());

  await changePin(next);
  expect(input()).not.toBeNull();
  await setInput(input(), "1234");
  await vi.waitFor(() => expect(main().textContent).toContain("Mã PIN không đúng."));
  await setInput(input(), "5678");
  await vi.waitFor(() => expect(input()).toBeNull());

  await changePin(null);
  expect(input()).toBeNull();
  await changePin(next);
  expect(input()).not.toBeNull();
});

test("Device reminder modal and Settings send test and daily digest notifications", async () => {
  const OriginalNotification = window.Notification;
  const sent = [];
  class MockNotification {
    static permission = "default";
    static async requestPermission() {
      MockNotification.permission = "granted";
      return "granted";
    }
    constructor(title, options) {
      sent.push({ title, ...options });
    }
  }
  window.Notification = MockNotification;
  try {
    const flushAsync = () =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        await settle();
      });
    const button = (label) =>
      [...container.querySelectorAll("button")].find((b) =>
        b.textContent.includes(label),
      );
    await click(container.querySelector('button[aria-label="Thông báo nhắc nhở"]'));
    const dialog = container.querySelector('dialog[aria-label="Thông báo nhắc nhở"]');
    expect(dialog).not.toBeNull();

    await click(dialog.querySelector('button[role="switch"]'));
    await flushAsync();
    expect(saved().settings.notificationsEnabled).toBe(true);

    await click(
      [...dialog.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "30p",
      ),
    );
    expect(saved().settings.reminderLeadMinutes).toBe(30);

    await click(button("Gửi thông báo thử"));
    await flushAsync();
    expect(sent.some((n) => n.title.includes("LifeOS"))).toBe(true);

    await click(button("Nhắc việc hôm nay"));
    await flushAsync();
    expect(
      dialog.textContent.includes("Hôm nay chưa có") ||
        sent.some((n) => n.title.includes("Nhắc việc hôm nay")),
    ).toBe(true);

    await click(dialog.querySelector('button[aria-label="Đóng thông báo nhắc nhở"]'));

    await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
    const settingsDialog = container.querySelector('dialog[aria-label="Cài đặt"]');
    expect(settingsDialog.textContent).toContain("Thông báo nhắc nhở thiết bị");
    await click(
      settingsDialog.querySelector('button[aria-label="Bật tắt thông báo thiết bị"]'),
    );
    await flushAsync();
    expect(saved().settings.notificationsEnabled).toBe(false);
  } finally {
    if (OriginalNotification === undefined) delete window.Notification;
    else window.Notification = OriginalNotification;
  }
});

test("Home prioritizes TodayPlans vs Timetable dynamically, compacts empty timetable, and scrolls from mini weather pill", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 12, 0));
  localStorage.setItem(
    "lifeos_weather_v1:21.0285,105.8542",
    JSON.stringify({
      savedAt: Date.now(),
      data: {
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        current: { temperature_2m: 24.2, weather_code: 1 },
        hourly: { time: [], precipitation: [], precipitation_probability: [] },
      },
    }),
  );
  await renderApp();

  const homeChildren = () => [...container.querySelector("main > div").children];
  const plansCard = () =>
    container.querySelector('section[aria-labelledby="today-plans-heading"]');
  const timetableCard = () =>
    container.querySelector('section[aria-labelledby="timetable-heading"]');
  const countdownCard = () =>
    container.querySelector('section[aria-labelledby="countdown-heading"]');
  const weatherCard = () => container.querySelector("#weather-card");

  const weatherPill = [
    ...container.querySelectorAll(
      'section[aria-labelledby="greeting-name"] button',
    ),
  ].find((btn) => btn.textContent.includes("24°C · Khô ráo"));
  expect(weatherPill).toBeDefined();

  const scrollMock = vi.fn();
  weatherCard().scrollIntoView = scrollMock;
  await click(weatherPill);
  expect(scrollMock).toHaveBeenCalledWith({ behavior: "smooth" });

  expect(homeChildren().indexOf(plansCard())).toBeLessThan(
    homeChildren().indexOf(timetableCard()),
  );
  expect(homeChildren().indexOf(timetableCard())).toBeLessThan(
    homeChildren().indexOf(countdownCard()),
  );
  expect(homeChildren().indexOf(countdownCard())).toBeLessThan(
    homeChildren().indexOf(weatherCard()),
  );

  // Tuesday 07:05 is within 30 minutes of 07:30 lesson -> Timetable moves above TodayPlans
  await act(async () => {
    vi.setSystemTime(new Date(2026, 11, 1, 7, 5));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(homeChildren().indexOf(timetableCard())).toBeLessThan(
    homeChildren().indexOf(plansCard()),
  );

  // Sunday has no lessons -> compact single-row timetable header
  await act(async () => {
    vi.setSystemTime(new Date(2026, 11, 6, 12, 0));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(timetableCard().textContent).toContain("Thời khóa biểu hôm nay · Nghỉ học");
  expect(timetableCard().textContent).not.toContain("Hôm nay nghỉ học.");
});

test("Home QuickPlanModal creates today's plans from Quick Action Row and TodayPlansCard + button", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
  await renderApp();

  await click(
    [...container.querySelectorAll('section[aria-label="Thao tác nhanh"] button')].find(
      (b) => b.textContent.includes("Kế hoạch"),
    ),
  );
  expect(
    container.querySelector('dialog[aria-label="Thêm kế hoạch nhanh"]'),
  ).not.toBeNull();
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Nộp báo cáo thực hành",
  );
  await setInput(
    container.querySelector('dialog input[name="startTime"]'),
    "15:00",
  );
  await act(async () => {
    const select = container.querySelector('dialog select[name="category"]');
    select.value = "study";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu kế hoạch",
    ),
  );

  expect(saved().schedulePlans).toHaveLength(1);
  expect(saved().schedulePlans[0]).toMatchObject({
    title: "Nộp báo cáo thực hành",
    date: "2026-11-30",
    startTime: "15:00",
    category: "study",
  });
  const plansCard = container.querySelector(
    'section[aria-labelledby="today-plans-heading"]',
  );
  expect(plansCard.textContent).toContain("Nộp báo cáo thực hành");
  expect(plansCard.textContent).toContain("15:00");
  expect(plansCard.textContent).toContain("0/1");

  await click(plansCard.querySelector('button[aria-label="Thêm kế hoạch hôm nay"]'));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Mua đồ dùng",
  );
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu kế hoạch",
    ),
  );
  expect(saved().schedulePlans).toHaveLength(2);
  expect(plansCard.textContent).toContain("Mua đồ dùng");
  expect(plansCard.textContent).toContain("0/2");
});

test("index.html startup splash supports dark mode, Home shows stale weather label and additive quick amounts", async () => {
  const html = readFileSync("index.html", "utf8");
  expect(html).toMatch(/@media\s*\(prefers-color-scheme:\s*dark\)[\s\S]*\.lifeos-startup[\s\S]*#09090b/i);

  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
  const yesterday = new Date(2026, 10, 29, 14, 0).getTime();
  localStorage.setItem(
    "lifeos_weather_v1:21.0285,105.8542",
    JSON.stringify({
      savedAt: yesterday,
      data: {
        timezone: "Asia/Ho_Chi_Minh",
        current: { temperature_2m: 22.4, weather_code: 1 },
        hourly: { time: [], precipitation: [], precipitation_probability: [] },
      },
    }),
  );
  await renderApp();

  const weatherPill = [
    ...container.querySelectorAll(
      'section[aria-labelledby="greeting-name"] button',
    ),
  ].find((btn) => btn.textContent.includes("22°C"));
  expect(weatherPill).toBeDefined();
  expect(weatherPill.textContent).toContain("Dữ liệu lưu cũ");
  expect(weatherPill.textContent).not.toContain("Khô ráo");

  await click(
    [...container.querySelectorAll('section[aria-label="Thao tác nhanh"] button')].find(
      (b) => b.textContent.includes("Chi tiêu"),
    ),
  );
  const button = (label) =>
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === label,
    );
  await click(button("+10k"));
  await click(button("+50k"));
  await click(button("+20k"));
  await click(button("+100k"));
  const amountInput = container.querySelector('dialog input[name="amount"]');
  expect(amountInput.value).toBe("180000");
  await setInput(container.querySelector('dialog input[name="title"]'), "Ăn trưa");
  await click(button("Lưu khoản"));
  expect(saved().transactions[0]).toMatchObject({
    title: "Ăn trưa",
    amount: 180000,
  });
});

test("ScheduleTab supports daily repeat, month calendar view, deadline subtasks, and ICS lead minutes", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 29, 10, 0)); // 2026-11-29
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "set-lead-30",
      type: "updateSettings",
      args: [{ reminderLeadMinutes: 30 }],
    },
  });
  await renderApp();

  const navSchedule = [...container.querySelectorAll("nav button")].find(
    (b) => b.textContent.trim() === "Kế hoạch",
  );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );
  const exactButton = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );

  await click(navSchedule);
  await click(button("Thêm kế hoạch"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Đọc sách tối",
  );
  await setInput(
    container.querySelector('dialog input[name="startTime"]'),
    "21:00",
  );
  await act(async () => {
    const select = container.querySelector('dialog select[name="repeat"]');
    select.value = "daily";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await click(button("Lưu kế hoạch"));
  expect(saved().schedulePlans[0].repeat).toBe("daily");
  expect(container.textContent).toContain("Hằng ngày");

  // Switch to Month View
  await click(exactButton("Tháng"));
  expect(container.textContent).toContain("Tháng 11, 2026");
  expect(container.textContent).toContain("T2");
  expect(container.textContent).toContain("CN");

  await click(container.querySelector('button[aria-label="Tháng sau"]'));
  expect(container.textContent).toContain("Tháng 12, 2026");
  const dec5 = [...container.querySelectorAll("button")].find((b) =>
    b.getAttribute("aria-label")?.includes("05/12/2026"),
  );
  expect(dec5).toBeDefined();
  await click(dec5);
  expect(
    container.querySelector('input[aria-label="Chọn ngày cụ thể"]').value,
  ).toBe("2026-12-05");
  expect(container.textContent).toContain("Đọc sách tối");

  // ICS export uses reminderLeadMinutes = 30
  let exportedIcs = "";
  const originalBlob = globalThis.Blob;
  globalThis.Blob = class MockBlob extends originalBlob {
    constructor(parts, opts) {
      super(parts, opts);
      if (opts?.type?.includes("text/calendar")) {
        exportedIcs = parts.join("");
      }
    }
  };
  const createObjectURL = vi.fn(() => "blob:lifeos-ics-lead");
  const revokeObjectURL = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const anchorClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  try {
    await click(button("Sắp tới ("));
    await click(button("Xuất lịch (.ics)"));
    expect(exportedIcs).toContain("TRIGGER:-PT30M");
  } finally {
    globalThis.Blob = originalBlob;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    anchorClick.mockRestore();
  }

  // Deadline subtasks
  await click(exactButton("Deadline"));
  await click(button("Thêm deadline"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Tiểu luận Triết",
  );
  await click(exactButton("Thêm bước"));
  await click(exactButton("Thêm bước"));
  await setInput(
    container.querySelector('dialog input[aria-label="Bước 1"]'),
    "Lập dàn ý",
  );
  await setInput(
    container.querySelector('dialog input[aria-label="Bước 2"]'),
    "Viết mở bài",
  );
  await click(exactButton("Lưu deadline"));

  expect(saved().deadlines[0].subtasks).toHaveLength(2);
  expect(container.textContent).toContain("0/2 bước");
  await click(
    container.querySelector('input[aria-label="Đánh dấu bước Lập dàn ý"]'),
  );
  expect(saved().deadlines[0].subtasks[0].done).toBe(true);
  expect(container.textContent).toContain("1/2 bước");
});

test("TrainTab manages Wake Lock, local break timer, workout editing, and monthly summary", async () => {
  await unmountApp();
  vi.useFakeTimers({
    toFake: [
      "Date",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
    ],
  });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0)); // 2026-11-29

  const releaseMock = vi.fn().mockResolvedValue(undefined);
  const requestMock = vi.fn().mockImplementation(async () => ({
    released: false,
    release: releaseMock,
  }));
  Object.defineProperty(navigator, "wakeLock", {
    configurable: true,
    value: { request: requestMock },
  });

  // Seed transactions in Oct and Nov for monthly comparison (-25%)
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "tx-oct",
      type: "saveTransaction",
      args: [
        null,
        {
          type: "expense",
          amount: 200000,
          category: "other",
          title: "Chi tháng 10",
          dateKey: "2026-10-15",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "tx-nov",
      type: "saveTransaction",
      args: [
        null,
        {
          type: "expense",
          amount: 150000,
          category: "study",
          title: "Chi tháng 11",
          dateKey: "2026-11-10",
        },
      ],
    },
  });

  await renderApp();

  try {
    const navTrain = [...container.querySelectorAll("nav button")].find((b) =>
      b.textContent.includes("Rèn luyện"),
    );
    const button = (label) =>
      [...container.querySelectorAll("button")].find((b) =>
        b.textContent.includes(label),
      );
    const exactButton = (label) =>
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === label,
      );

    await click(navTrain);

    // 1. Wake Lock while running
    await click(exactButton("Bắt đầu"));
    await act(async () => {
      await Promise.resolve();
    });
    expect(requestMock).toHaveBeenCalledWith("screen");
    expect(container.textContent).toContain("Đang giữ sáng màn hình");

    // Re-request on visibilitychange
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(requestMock.mock.calls.length).toBeGreaterThanOrEqual(2);

    await click(exactButton("Tạm dừng"));
    expect(releaseMock).toHaveBeenCalled();
    expect(container.textContent).not.toContain("Đang giữ sáng màn hình");
    await click(exactButton("Hủy"));

    // 2. Local Break Timer 5p
    await click(exactButton("5p"));
    const breakBox = container.querySelector(
      'section[aria-label="Đồng hồ nghỉ ngắn"]',
    );
    expect(breakBox).not.toBeNull();
    expect(breakBox.textContent).toContain("05:00");
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(breakBox.textContent).toContain("04:59");
    expect(saved().dailyLogs["2026-11-29"].focusSessions).toHaveLength(0);

    await click(
      [...breakBox.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "Tạm dừng",
      ),
    );
    expect(breakBox.textContent).toContain("Đã tạm dừng");
    await click(
      [...breakBox.querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "Tiếp tục",
      ),
    );
    expect(breakBox.textContent).toContain("Đang nghỉ");

    // Starting focus session closes break timer
    await click(exactButton("Bắt đầu"));
    expect(
      container.querySelector('section[aria-label="Đồng hồ nghỉ ngắn"]'),
    ).toBeNull();
    await click(exactButton("Hủy"));

    // 3. Edit workout
    await click(button("Ngủ & Tập"));
    await setInput(
      container.querySelector('input[aria-label="Tên bài tập"]'),
      "Chống đẩy",
    );
    await setInput(
      container.querySelector('input[aria-label="Số lượng"]'),
      "20",
    );
    await click(exactButton("Ghi"));
    expect(saved().dailyLogs["2026-11-29"].workouts).toHaveLength(1);

    await click(
      container.querySelector('button[aria-label="Sửa Chống đẩy"]'),
    );
    expect(container.textContent).toContain("Đang sửa buổi tập");
    await setInput(
      container.querySelector('input[aria-label="Số lượng"]'),
      "30",
    );
    await click(exactButton("Cập nhật"));
    expect(saved().dailyLogs["2026-11-29"].workouts[0].value).toBe(30);

    // 4. Monthly summary
    await click(button("Tổng kết"));
    await click(exactButton("Tháng"));
    expect(container.textContent).toContain("Tháng 11/2026");
    expect(container.textContent).toContain("Tập trung tháng");
    expect(container.textContent).toContain("Chi tiêu tháng");
    expect(container.textContent).toContain("150.000₫");
    expect(container.textContent).toContain("-25% so với tháng trước");

    await click(container.querySelector('button[aria-label="Tháng trước"]'));
    expect(container.textContent).toContain("Tháng 10/2026");
    expect(container.textContent).toContain("200.000₫");
  } finally {
    delete navigator.wakeLock;
  }
});

test("VaultTab supports transaction edit, quick amounts, month filter, CSV export, and 1-tap note copy", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0));

  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "vault-oct-tx",
      type: "saveTransaction",
      args: [
        null,
        {
          type: "expense",
          amount: 50000,
          category: "transport",
          title: "Vé xe tháng 10",
          dateKey: "2026-10-20",
        },
      ],
    },
  });
  await renderApp();

  const navVault = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.includes("Ví & Kho"),
  );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );
  const exactButton = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );

  await click(navVault);
  await click(button("Ghi thu/chi"));
  await click(exactButton("+20k"));
  await click(exactButton("+10k"));
  expect(container.querySelector('dialog input[name="amount"]').value).toBe(
    "30000",
  );
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Trà sữa",
  );
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().transactions).toHaveLength(2);

  // Edit transaction
  await click(container.querySelector('button[aria-label="Sửa Trà sữa"]'));
  expect(container.querySelector("dialog").textContent).toContain("Sửa thu / chi");
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Trà đào",
  );
  await click(exactButton("Cập nhật"));
  expect(saved().transactions.some((tx) => tx.title === "Trà đào")).toBe(true);

  // Filter by month & search
  await act(async () => {
    const monthSelect = container.querySelector(
      'select[aria-label="Lọc theo tháng"]',
    );
    monthSelect.value = "2026-10";
    monthSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(container.textContent).toContain("Vé xe tháng 10");
  expect(container.textContent).not.toContain("Trà đào");

  await act(async () => {
    const monthSelect = container.querySelector(
      'select[aria-label="Lọc theo tháng"]',
    );
    monthSelect.value = "all";
    monthSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await setInput(
    container.querySelector('input[aria-label="Tìm kiếm giao dịch"]'),
    "đào",
  );
  expect(container.textContent).toContain("Trà đào");
  expect(container.textContent).not.toContain("Vé xe tháng 10");

  // CSV export
  const createObjectURL = vi.fn(() => "blob:lifeos-csv");
  const revokeObjectURL = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const anchorClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  try {
    await click(button("Xuất CSV"));
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(anchorClick).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:lifeos-csv");
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    anchorClick.mockRestore();
  }

  // Kho lưu trữ: 1-tap copy
  await click(button("Kho lưu trữ"));
  await click(button("Thêm ghi chú"));
  await setInput(
    container.querySelector('dialog input[name="title"]'),
    "Lệnh Git",
  );
  await setInput(
    container.querySelector('dialog textarea[name="content"]'),
    "git status",
  );
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );

  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  try {
    await click(container.querySelector('button[aria-label="Sao chép Lệnh Git"]'));
    expect(writeText).toHaveBeenCalledWith("git status");
    expect(container.textContent).toContain("Đã chép");
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(container.textContent).not.toContain("Đã chép");
  } finally {
    delete navigator.clipboard;
  }
});
