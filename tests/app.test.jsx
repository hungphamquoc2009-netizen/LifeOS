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
import { createFixedTimetable12A10 } from "../src/utils/timetable12A10.js";
import { watchForUpdate } from "../src/utils/pwaUpdate.js";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as ambientSound from "../src/utils/ambientSound.js";
import * as soundUtils from "../src/utils/sound.js";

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
const waitUntil = async (predicate) => {
  const limit = vi.isFakeTimers() ? 2000 : 500;
  for (let i = 0; i < limit; i += 1) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => {
        if (vi.isFakeTimers()) {
          if (typeof setImmediate === "function") setImmediate(resolve);
          else queueMicrotask(resolve);
        } else {
          setTimeout(resolve, 10);
        }
      });
      await settle();
    });
  }
};
const waitForTabLoaded = () =>
  waitUntil(() => {
    const main = container?.querySelector("main");
    if (!main) return true;
    return ![...main.children].some(
      (node) => node.textContent.trim() === "Đang tải…",
    );
  });
const click = async (el) => {
  await act(async () => {
    el.click();
    await settle();
  });
  await waitForTabLoaded();
};
const setInput = (el, value) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const clearDatabase = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("lifeos-coordination");
    request.onsuccess = resolve;
    request.onerror = () => reject(request.error);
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
  await clearDatabase();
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
test("the app renders 5 main tabs ending with Lịch sử and Home orders cards by priority ending with WeatherCard", async () => {
  const navButtons = [...container.querySelectorAll("nav button")];
  expect(navButtons.map((button) => button.textContent.trim())).toEqual([
    "Home",
    "Kế hoạch",
    "Rèn luyện",
    "Ví & Kho",
    "Lịch sử",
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
  const countdown = container.querySelector('section[aria-labelledby="countdown-heading"]');
  const weather = container.querySelector("#weather-card");

  expect(container.querySelector('section[aria-labelledby="wellness-heading"]')).toBeNull();
  expect(container.querySelector('section[aria-label="Kỷ luật hôm nay"]')).toBeNull();
  expect(weather).toBe(container.querySelector("main > div").lastElementChild);
  expect(indexOf(greeting)).toBeLessThan(indexOf(quickActions));
  expect(indexOf(quickActions)).toBeLessThan(indexOf(todayPlans));
  expect(indexOf(quickActions)).toBeLessThan(indexOf(timetable));
  expect(indexOf(todayPlans)).toBeLessThan(indexOf(checkIn));
  expect(indexOf(timetable)).toBeLessThan(indexOf(checkIn));
  expect(indexOf(checkIn)).toBeLessThan(indexOf(notes));
  expect(indexOf(notes)).toBeLessThan(indexOf(countdown));
  expect(indexOf(countdown)).toBeLessThan(indexOf(weather));
  expect(container.textContent).not.toContain("Hồ sơ nhân vật");
  expect(container.textContent).not.toContain("1-Minute Review");

  await click(navButtons[1]);
  await waitUntil(() =>
    container.textContent.includes("Kế hoạch & Lịch trình"),
  );
  expect(navButtons[1].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("schedule");
  expect(container.textContent).toContain("Kế hoạch & Lịch trình");

  await click(navButtons[2]);
  await waitUntil(() =>
    container.textContent.includes("Rèn luyện & Tập trung"),
  );
  expect(navButtons[2].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("train");
  expect(container.textContent).toContain("Rèn luyện & Tập trung");

  await click(navButtons[3]);
  await waitUntil(() =>
    container.textContent.includes("Ví & Kho lưu trữ"),
  );
  expect(navButtons[3].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("vault");
  expect(container.textContent).toContain("Ví & Kho lưu trữ");

  await click(navButtons[4]);
  await waitUntil(() => container.textContent.includes("bản ghi"));
  expect(navButtons[4].getAttribute("aria-current")).toBe("page");
  expect(container.querySelector("main").id).toBe("history");
  expect(container.textContent).toContain("bản ghi");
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
  await click(button("+ Giờ"));
  await setInput(field("startTime"), "19:30");
  await setInput(field("endTime"), "21:00");
  await click(button("+ Địa điểm & Ghi chú"));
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
test.each(["IndexedDB", "localStorage"])("Home and Schedule use the fixed Class 12A10 timetable after migrating %s", async (storage) => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 8, 0)); // Monday
  const legacy = saved();
  legacy.profile.name = "Hồ sơ đã lưu";
  legacy.timetable = {
    mon: [{
      id: "old-lesson",
      subject: "Môn cũ đã lưu",
      startTime: "06:00",
      endTime: "06:45",
      note: "",
    }],
  };
  const encoded = JSON.stringify(legacy);
  if (storage === "IndexedDB") {
    await exclusive((view) => view.setItem(STORAGE_KEY, encoded));
  } else {
    await clearDatabase();
    localStorage.setItem(STORAGE_KEY, encoded);
  }
  await renderApp();
  const fixed = createFixedTimetable12A10();
  const canonical = await exclusive((view) => JSON.parse(view.getItem(STORAGE_KEY)));
  expect(canonical.timetable).toEqual(fixed);
  expect(saved().timetable).toEqual(fixed);
  expect(saved().profile.name).toBe(legacy.profile.name);

  const timetableSection = container.querySelector(
    'section[aria-labelledby="timetable-heading"]',
  );
  expect(timetableSection.textContent).toContain("Lớp 12A10");
  expect(timetableSection.textContent).toContain("Phòng B2.10");
  expect(timetableSection.textContent).toContain("Trải nghiệm");
  expect(timetableSection.textContent).toContain("Tiếng Anh");
  expect(timetableSection.textContent).not.toContain("Môn cũ đã lưu");
  expect(
    [...timetableSection.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Sửa lịch"),
    ),
  ).toBeUndefined();

  await click(
    [...timetableSection.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Cả tuần",
    ),
  );
  expect(container.querySelector("main").id).toBe("schedule");
  const tkbSection = container.querySelector(
    'section[aria-labelledby="fixed-timetable-heading"]',
  );
  expect(tkbSection.textContent).toContain("Thời khóa biểu · Lớp 12A10");
  expect(tkbSection.textContent).toContain("35");
  expect(tkbSection.textContent).toContain("(Nghỉ)");
  const chart = tkbSection.querySelector('[aria-label="Số tiết học theo ngày"]');
  expect(
    [...chart.querySelectorAll("button")].map((button) =>
      Number(button.getAttribute("aria-label").match(/(\d+) tiết học$/)[1]),
    ),
  ).toEqual([5, 8, 5, 6, 9, 2, 0]);
  await click(chart.querySelectorAll("button")[2]);
  expect(tkbSection.textContent.match(/Tiếng Anh/g)).toHaveLength(2);

  await click(
    [...tkbSection.querySelectorAll('[aria-label="Chế độ xem thời khóa biểu"] button')].find(
      (b) => b.textContent.trim() === "Cả tuần",
    ),
  );
  expect(tkbSection.textContent).toContain("GD địa phương");
  expect(tkbSection.textContent).toContain("GDQP");
  expect(tkbSection.textContent).toContain("Phòng B4.28");
  expect(tkbSection.textContent).toContain("Học IELTS");
  expect(tkbSection.textContent).toContain("Học thêm Vật Lý");
  expect(tkbSection.textContent).toContain("Học thêm Lý");
  expect(tkbSection.textContent).toContain("Học thêm Toán");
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
test("Home and Settings hide water tracking, discipline, and supplement tracking", async () => {
  expect(container.textContent).not.toContain("Nước uống");
  expect(container.textContent).not.toContain("+1 cốc");
  expect(container.querySelector('section[aria-labelledby="wellness-heading"]')).toBeNull();
  expect(container.querySelector('section[aria-label="Kỷ luật hôm nay"]')).toBeNull();
  expect(container.textContent).not.toContain("Vi chất");
  expect(container.textContent).not.toContain("Kỷ luật");
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const dialog = container.querySelector('dialog[aria-label="Cài đặt"]');
  expect(dialog.textContent).not.toContain("Mục tiêu nước");
  expect(dialog.textContent).not.toContain("Chế độ Kỷ luật (Siết)");
  expect(dialog.textContent).not.toContain("Chế độ Siết");
  await click(dialog.querySelector('button[aria-label="Đóng"]'));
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
  expect(hint().textContent).toContain("Có thể mưa vào giờ học Trải nghiệm");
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
  expect(container.querySelector('[role="status"]:not(.u380-status)')).toBe(
    null,
  );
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

  await click(button("Tùy chỉnh"));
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
  expect(
    container.querySelector('dialog[aria-label="Xác nhận phá phiên tập trung"]'),
  ).toBeNull();
  expect(saved().timer.status).toBe("idle");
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
    timetable: { mon: [] },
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
  expect(saved().timetable).toEqual(createFixedTimetable12A10());
});

test("saving a long stopwatch session in Training records 480 minutes", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 30, 8));
  await renderApp();
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) => b.textContent.trim() === label);

  await click(button("Rèn luyện"));
  await click(button("Bấm giờ"));
  await click(button("Bắt đầu"));
  vi.setSystemTime(new Date(2026, 10, 30, 17));
  await click(button("Tạm dừng"));
  await click(button("Lưu phiên"));

  expect(saved().timer.status).toBe("idle");
  expect(saved().dailyLogs["2026-11-30"].focusSessions).toMatchObject([{ minutes: 480 }]);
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
    await waitUntil(() =>
      Boolean(container.querySelector('.u213[data-auto-advance="false"]')),
    );
    expect(container.querySelector(".u213").dataset.autoAdvance).toBe("false");
    const tabs = getTabs();
    await advance(9000);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    await click(tabs[1]);
    await advance(9000);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
  }

  await click(navigation[0]);
  await waitUntil(() =>
    Boolean(container.querySelector('.u213[data-auto-advance="false"]')),
  );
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
  vi.setSystemTime(new Date(2026, 10, 30, 6, 30)); // Monday: Trải nghiệm 07:30-08:15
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
  await click(button("+ Giờ"));
  await setInput(field("startTime"), "07:45");
  await setInput(field("endTime"), "08:30");

  const conflictStatus = container.querySelector('dialog [role="status"]');
  expect(conflictStatus.textContent).toContain("Trải nghiệm");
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
  await click(button("+ Lặp lại"));
  await click(button("Hằng tuần"));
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
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Cao",
    ),
  );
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
  expect(activeLayer()).toBe("cc");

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
  expect(activeLayer()).toBe("tc");

  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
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
  expect(activeLayer()).toBe("oe");

  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
    );
  });
  expect(activeLayer()).toBe("tc");
  await act(async () => {
    tap().dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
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

  const summary = (label) =>
    [...container.querySelectorAll("summary")].find((el) =>
      el.textContent.includes(label),
    );
  await click(summary("Sổ vay mượn"));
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

  await click(button("Tiện ích"));
  await click(button("Thêm việc"));
  await setInput(container.querySelector('dialog input[name="title"]'), "Thay ga");
  await click(
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === "Lưu",
    ),
  );
  expect(saved().recurringChores).toHaveLength(1);

  await click(summary("Sổ sinh nhật"));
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

  await click(button("Quản lý cột mốc"));
  await click(button("Thêm cột mốc"));
  const pinInput = container.querySelector("dialog .u056-cb .u056-input");
  expect(pinInput).not.toBeNull();
  const wrapper = pinInput.closest(".u056-cb");
  expect(wrapper.querySelectorAll(".u056-particles span")).toHaveLength(12);
  expect(wrapper.querySelectorAll(".u056-ring")).toHaveLength(3);
  expect(wrapper.querySelectorAll(".u056-sparks span")).toHaveLength(4);
  expect(wrapper.querySelectorAll(".u056-borders span")).toHaveLength(4);
  expect(pinInput.checked).toBe(true);
  expect(wrapper.classList.contains("is-burst")).toBe(false);
  await click(pinInput);
  expect(pinInput.checked).toBe(false);
  expect(wrapper.classList.contains("is-burst")).toBe(false);
  await click(pinInput);
  expect(pinInput.checked).toBe(true);
  expect(wrapper.classList.contains("is-burst")).toBe(true);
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
  await click(button("Âm thanh"));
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
  await click(button("Âm thanh"));
  await click(button("Mưa"));
  await click(button("Tắt"));

  await click(button("Luyện đề"));
  await click(button("Ghi đề mới"));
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

  await click(button("Tiện ích"));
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

    await click(dialog.querySelector('button[role="switch"]'));
    await flushAsync();
    expect(saved().settings.notificationsEnabled).toBe(false);

    await click(dialog.querySelector('button[aria-label="Đóng thông báo nhắc nhở"]'));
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
  await click(exactButton("+ Giờ"));
  await setInput(
    container.querySelector('dialog input[name="startTime"]'),
    "21:00",
  );
  await click(exactButton("+ Lặp lại"));
  await click(exactButton("Hằng ngày"));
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
  await click(exactButton("+ Các bước con"));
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

test("PlanModal uses progressive disclosure, 1-tap date/category pills, preserves collapsed data, and auto-opens populated sections on edit", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 29, 10, 0)); // 2026-11-29
  await renderApp();

  const navSchedule = [...container.querySelectorAll("nav button")].find(
    (b) => b.textContent.trim() === "Kế hoạch",
  );
  const dialogBtn = (label) =>
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === label,
    );
  const field = (name) =>
    container.querySelector(`dialog input[name="${name}"]`);

  await click(navSchedule);
  await click(
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Thêm kế hoạch",
    ),
  );

  // Only core 3 fields + 3 chips visible initially
  expect(field("title")).not.toBeNull();
  expect(field("date").value).toBe("2026-11-29");
  expect(dialogBtn("Hôm nay").getAttribute("aria-pressed")).toBe("true");
  expect(dialogBtn("Ngày mai").getAttribute("aria-pressed")).toBe("false");
  expect(dialogBtn("Cá nhân").getAttribute("aria-pressed")).toBe("true");
  expect(field("startTime")).toBeNull();
  expect(field("location")).toBeNull();
  expect(container.querySelector('dialog [aria-label="Lặp lại"]')).toBeNull();

  // Quick 1-tap Ngày mai + Category pill
  await setInput(field("title"), "Khám sức khỏe");
  await click(dialogBtn("Ngày mai"));
  expect(field("date").value).toBe("2026-11-30");
  expect(dialogBtn("Ngày mai").getAttribute("aria-pressed")).toBe("true");
  expect(dialogBtn("Hôm nay").getAttribute("aria-pressed")).toBe("false");

  await click(dialogBtn("Sức khỏe"));
  expect(dialogBtn("Sức khỏe").getAttribute("aria-pressed")).toBe("true");

  // Open + Giờ, enter times, collapse without losing, then clear with Xóa giờ & re-enter
  await click(dialogBtn("+ Giờ"));
  await setInput(field("startTime"), "09:00");
  await setInput(field("endTime"), "10:30");
  const timeChip = () =>
    [...container.querySelectorAll("dialog button")].find((b) =>
      b.textContent.includes("09:00–10:30"),
    );
  expect(timeChip()).toBeDefined();
  await click(timeChip()); // collapse
  expect(field("startTime")).toBeNull();
  expect(timeChip()).toBeDefined(); // value preserved in badge

  await click(timeChip()); // reopen
  expect(field("startTime").value).toBe("09:00");
  await click(dialogBtn("Xóa giờ"));
  expect(field("startTime").value).toBe("");
  expect(field("endTime").value).toBe("");

  // Set repeat via 1-tap pill and save
  await click(dialogBtn("+ Lặp lại"));
  await click(dialogBtn("Hằng tháng"));
  await click(dialogBtn("Lưu kế hoạch"));

  expect(saved().schedulePlans[0]).toMatchObject({
    title: "Khám sức khỏe",
    date: "2026-11-30",
    category: "health",
    repeat: "monthly",
    startTime: "",
    location: "",
  });

  // Switch to 2026-11-30 and edit -> repeat section auto-opens, time & details stay collapsed
  await click(
    [...container.querySelectorAll("button")].find((b) =>
      b.getAttribute("aria-label")?.includes("30/11/2026"),
    ),
  );
  await click(
    container.querySelector('button[aria-label="Sửa Khám sức khỏe"]'),
  );
  expect(container.querySelector('dialog [aria-label="Lặp lại"]')).not.toBeNull();
  expect(field("startTime")).toBeNull();
  expect(field("location")).toBeNull();
});

test("TrainTab streamlines Focus chips, tag edit mode, break chime, and Luyện đề form drawer", async () => {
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
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0));

  const playDone = vi
    .spyOn(soundUtils, "playTimerDone")
    .mockImplementation(() => {});
  vi.spyOn(ambientSound, "startAmbientSound").mockReturnValue(true);
  vi.spyOn(ambientSound, "stopAmbientSound").mockImplementation(() => {});

  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "dl-focus",
      type: "saveDeadline",
      args: [
        null,
        {
          title: "Ôn thi Giải tích",
          dueDate: "2026-12-02",
          priority: "high",
          subject: "Toán",
          note: "",
        },
      ],
    },
  });

  await renderApp();

  const navTrain = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.trim() === "Rèn luyện",
  );
  const exactBtn = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );

  await click(navTrain);

  // 1. Custom minutes collapsed by default
  expect(
    container.querySelector('input[aria-label="Số phút tùy chỉnh"]'),
  ).toBeNull();
  await click(exactBtn("Tùy chỉnh"));
  await setInput(
    container.querySelector('input[aria-label="Số phút tùy chỉnh"]'),
    "2",
  );
  await click(exactBtn("Đặt"));
  expect(
    container.querySelector('input[aria-label="Số phút tùy chỉnh"]'),
  ).toBeNull();
  expect(container.querySelector('[role="timer"] .sr-only').textContent).toBe(
    "02:00",
  );

  // 2. Deadline & Ambient chips collapsed initially, expand and reflect selection
  expect(
    container.querySelector('select[aria-label="Gắn với Deadline"]'),
  ).toBeNull();
  expect(
    container.querySelector('input[aria-label="Âm lượng âm thanh nền"]'),
  ).toBeNull();

  await click(exactBtn("Gắn Deadline"));
  const deadlineSelect = container.querySelector(
    'select[aria-label="Gắn với Deadline"]',
  );
  expect(deadlineSelect).not.toBeNull();
  const dlId = saved().deadlines[0].id;
  await act(async () => {
    deadlineSelect.value = dlId;
    deadlineSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
  });
  expect(exactBtn("Ôn thi Giải tích")).toBeDefined();

  await click(exactBtn("Âm thanh"));
  await click(exactBtn("Mưa"));
  expect(exactBtn("Âm thanh: Mưa")).toBeDefined();
  await click(exactBtn("Tắt"));

  // 3. Tag delete X buttons hidden until Sửa -> Xong
  expect(container.querySelector('button[aria-label^="Xóa nhãn "]')).toBeNull();
  await click(exactBtn("Sửa"));
  expect(
    container.querySelector('button[aria-label^="Xóa nhãn "]'),
  ).not.toBeNull();
  await click(exactBtn("Xong"));
  expect(container.querySelector('button[aria-label^="Xóa nhãn "]')).toBeNull();

  // 4. Break timer plays chime once when finishing naturally (running -> done)
  await click(exactBtn("5p"));
  expect(playDone).not.toHaveBeenCalled();
  await act(async () => {
    vi.advanceTimersByTime(300 * 1000);
    await settle();
  });
  expect(
    container.querySelector('section[aria-label="Đồng hồ nghỉ ngắn"]').textContent,
  ).toContain("Đã hết giờ nghỉ");
  expect(playDone).toHaveBeenCalledExactlyOnceWith(true);

  // 5. Luyện đề hides form until + Ghi đề mới / Sửa and closes on Hủy
  await click(
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Luyện đề"),
    ),
  );
  expect(
    container.querySelector('input[aria-label="Môn học luyện đề"]'),
  ).toBeNull();
  await click(exactBtn("Ghi đề mới"));
  expect(
    container.querySelector('input[aria-label="Môn học luyện đề"]'),
  ).not.toBeNull();
  await click(exactBtn("Hủy"));
  expect(
    container.querySelector('input[aria-label="Môn học luyện đề"]'),
  ).toBeNull();

  await click(exactBtn("Ghi đề mới"));
  await setInput(
    container.querySelector('input[aria-label="Môn học luyện đề"]'),
    "Toán",
  );
  await setInput(
    container.querySelector('input[aria-label="Tên đề thi"]'),
    "Đề A",
  );
  await setInput(
    container.querySelector('input[aria-label="Điểm đạt được"]'),
    "9",
  );
  await click(exactBtn("Lưu đề"));
  expect(saved().examLogs).toHaveLength(1);
  expect(
    container.querySelector('input[aria-label="Môn học luyện đề"]'),
  ).toBeNull();

  await click(container.querySelector('button[aria-label="Sửa Đề A"]'));
  expect(
    container.querySelector('input[aria-label="Tên đề thi"]').value,
  ).toBe("Đề A");
});

test("ScheduleTab streamlines DeadlineModal progressive disclosure and lists far-future recurring plans", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0));

  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "plan-far-future",
      type: "saveSchedulePlan",
      args: [
        null,
        {
          title: "Lớp nâng cao",
          date: "2027-03-01",
          startTime: "18:00",
          endTime: "19:30",
          category: "study",
          repeat: "weekly",
          location: "",
          note: "",
        },
      ],
    },
  });

  await renderApp();

  const navSchedule = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.trim() === "Kế hoạch",
  );
  const exactBtn = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );
  const dialogBtn = (label) =>
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === label,
    );
  const field = (name) =>
    container.querySelector(`dialog input[name="${name}"]`);

  await click(navSchedule);

  // Far-future recurring plan (>62 days away) shows in Sắp tới
  await click(
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Sắp tới"),
    ),
  );
  expect(container.textContent).toContain("Lớp nâng cao");

  // DeadlineModal progressive disclosure
  await click(exactBtn("Deadline"));
  await click(exactBtn("Thêm deadline"));

  expect(document.activeElement).toBe(field("title"));
  expect(field("dueDate")).not.toBeNull();
  expect(dialogBtn("Trung bình").getAttribute("aria-pressed")).toBe("true");
  expect(dialogBtn("Thấp").getAttribute("aria-pressed")).toBe("false");
  expect(dialogBtn("Cao").getAttribute("aria-pressed")).toBe("false");
  expect(field("subject")).toBeNull();
  expect(field("note")).toBeNull();
  expect(container.querySelector('dialog input[aria-label="Bước 1"]')).toBeNull();

  await setInput(field("title"), "Bài tập lớn");
  await click(dialogBtn("Cao"));
  expect(dialogBtn("Cao").getAttribute("aria-pressed")).toBe("true");

  // Toggle + Môn & Ghi chú, type, collapse (keeps data), reopen
  await click(dialogBtn("+ Môn & Ghi chú"));
  await setInput(field("subject"), "Vật lý");
  await setInput(field("note"), "Nộp PDF");
  await click(dialogBtn("+ Môn & Ghi chú"));
  expect(field("subject")).toBeNull();
  await click(dialogBtn("+ Môn & Ghi chú"));
  expect(field("subject").value).toBe("Vật lý");
  expect(field("note").value).toBe("Nộp PDF");

  // Toggle + Các bước con and add a step
  await click(dialogBtn("+ Các bước con"));
  await click(dialogBtn("Thêm bước"));
  await setInput(
    container.querySelector('dialog input[aria-label="Bước 1"]'),
    "Làm bài tập",
  );
  await click(dialogBtn("Lưu deadline"));

  expect(saved().deadlines[0]).toMatchObject({
    title: "Bài tập lớn",
    priority: "high",
    subject: "Vật lý",
    note: "Nộp PDF",
  });
  expect(saved().deadlines[0].subtasks).toHaveLength(1);

  // Edit mode auto-opens populated sections
  await click(container.querySelector('button[aria-label="Sửa Bài tập lớn"]'));
  expect(field("subject").value).toBe("Vật lý");
  expect(
    container.querySelector('dialog input[aria-label="Bước 1"]').value,
  ).toBe("Làm bài tập");
});

test("Lịch sử filters records and opens individual details from Nhật ký and Theo ngày", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12, 0)); // 2026-11-29

  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-tx",
      type: "saveTransaction",
      args: [
        null,
        {
          type: "expense",
          amount: 45000,
          category: "other",
          title: "Cà phê sáng",
          dateKey: "2026-11-29",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-plan",
      type: "saveSchedulePlan",
      args: [
        null,
        {
          title: "Ôn tập chương 3",
          date: "2026-11-28",
          startTime: "19:00",
          endTime: "20:00",
          category: "study",
          repeat: "none",
          location: "Thư viện A1",
          note: "Mang đề cương",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-plan-toggle",
      type: "toggleSchedulePlan",
      args: [saved().schedulePlans[0].id, "2026-11-28"],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-dl",
      type: "saveDeadline",
      args: [
        null,
        {
          title: "Tiểu luận Kinh tế",
          dueDate: "2026-12-01",
          priority: "high",
          subject: "Kinh tế",
          note: "In 2 bản",
          subtasks: [
            { text: "Chốt số liệu", done: true },
            { text: "Kiểm tra trích dẫn", done: false },
          ],
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-dl-done",
      type: "toggleDeadline",
      args: [saved().deadlines[0].id],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-exam",
      type: "saveExamLog",
      args: [
        null,
        {
          subject: "Vật lý",
          title: "Đề thử số 4",
          score: 8.5,
          maxScore: 10,
          dateKey: "2026-10-15",
          mistakeNote: "Nhầm đơn vị",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-workout",
      type: "addWorkout",
      args: [{ name: "Chạy bộ", value: 5, unit: "km" }],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "hist-checkin",
      type: "checkInToday",
      args: [],
    },
  });
  const legacy = saved();
  legacy.profile.streakFreezes = 1;
  legacy.dailyLogs["2026-11-29"].protected = true;
  legacy.redemptions = [
    {
      id: "old-reward",
      title: "Phần thưởng cũ",
      cost: 30,
      redeemedAt: new Date().toISOString(),
      dateKey: "2026-11-29",
    },
  ];
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: { id: "hist-legacy-rpg", type: "importData", args: [legacy] },
  });

  await renderApp();

  const navHistory = [...container.querySelectorAll("nav button")].find(
    (b) => b.textContent.trim() === "Lịch sử",
  );
  expect(navHistory).toBeDefined();
  await click(navHistory);

  expect(container.querySelector("main").id).toBe("history");
  const listSection = () =>
    container.querySelector('section[aria-label="Danh sách lịch sử hoạt động"]');
  await waitUntil(() => Boolean(listSection()));

  const entryButton = (section, title) =>
    [...section.querySelectorAll('button[aria-haspopup="dialog"]')].find((button) =>
      button.textContent.includes(title),
    );
  const detail = () => container.querySelector('dialog[open][aria-label^="Chi tiết"]');
  const closeDetail = () =>
    click(detail().querySelector('button[aria-label="Đóng chi tiết lịch sử"]'));
  const legacyRpgLabels = /\b(XP|Xu|INT|STR|DIS)\b|Khiên|Đổi thưởng|Phần thưởng cũ/;

  expect(listSection().textContent).toContain("Cà phê sáng");
  expect(listSection().textContent).toContain("Ôn tập chương 3");
  expect(listSection().textContent).not.toContain("Mang đề cương");
  expect(listSection().textContent).toContain("Tiểu luận Kinh tế");
  expect(listSection().textContent).not.toContain("Chốt số liệu");
  expect(listSection().textContent).toContain("Đề thử số 4");
  expect(listSection().textContent).toContain("Chạy bộ");
  expect(listSection().textContent).toContain("Điểm danh ngày");
  expect(listSection().textContent).toContain("Hôm nay · 29/11");
  expect(listSection().textContent).toContain("Hôm qua · 28/11");
  expect(listSection().textContent).not.toMatch(legacyRpgLabels);
  await click(entryButton(listSection(), "Điểm danh ngày"));
  expect(detail().textContent).toContain("Giờ điểm danh");
  expect(detail().textContent).not.toMatch(legacyRpgLabels);
  await closeDetail();

  await click(entryButton(listSection(), "Tiểu luận Kinh tế"));
  expect(detail().querySelector("h2").textContent).toBe("Tiểu luận Kinh tế");
  expect(detail().textContent).toContain("Ưu tiên Cao");
  expect(detail().textContent).toContain("In 2 bản");
  expect([...detail().querySelectorAll("li")].map((row) => row.textContent)).toEqual([
    "Chốt số liệuĐã xong",
    "Kiểm tra trích dẫnChưa xong",
  ]);
  await closeDetail();

  await click(entryButton(listSection(), "Đề thử số 4"));
  expect(detail().textContent).toContain("Lỗi sai cần tránh");
  expect(detail().textContent).toContain("Nhầm đơn vị");
  expect(detail().textContent).toContain("8.5/10");
  expect(detail().textContent).not.toContain("In 2 bản");
  await closeDetail();

  // Filtered metrics summary bar
  expect(
    container.querySelector('[aria-label="Tóm tắt kết quả lọc"]').textContent,
  ).toContain("Chi -45.000₫");

  // Toggle sort Mới nhất -> Cũ nhất
  const sortBtn = container.querySelector(
    'button[aria-label="Đổi thứ tự sắp xếp"]',
  );
  await click(sortBtn);
  expect(sortBtn.textContent).toContain("Cũ nhất");
  expect(
    listSection().querySelector("h2").textContent,
  ).toContain("15/10/2026");
  await click(sortBtn);

  // 1. Range filter "7 ngày" excludes October exam
  await click(
    [...container.querySelectorAll('[aria-label="Khoảng thời gian lịch sử"] button')].find(
      (b) => b.textContent.trim() === "7 ngày",
    ),
  );
  expect(listSection().textContent).not.toContain("Đề thử số 4");
  expect(listSection().textContent).toContain("Cà phê sáng");

  await click(
    [...container.querySelectorAll('[aria-label="Khoảng thời gian lịch sử"] button')].find(
      (b) => b.textContent.trim() === "Tất cả",
    ),
  );

  // 2. Specific date filter + clear
  await setInput(
    container.querySelector('input[aria-label="Lọc theo ngày"]'),
    "2026-11-28",
  );
  expect(listSection().textContent).toContain("Ôn tập chương 3");
  expect(listSection().textContent).not.toContain("Cà phê sáng");
  await click(container.querySelector('button[aria-label="Bỏ lọc ngày"]'));

  // 3. Accent-insensitive search also matches notes
  await setInput(
    container.querySelector('input[aria-label="Tìm trong lịch sử"]'),
    "mang de cuong",
  );
  expect(listSection().textContent).toContain("Ôn tập chương 3");
  expect(listSection().textContent).not.toContain("Cà phê sáng");
  const planButton = entryButton(listSection(), "Ôn tập chương 3");
  planButton.focus();
  await click(planButton);
  expect(detail().textContent).toContain("Thư viện A1");
  expect(detail().textContent).toContain("Mang đề cương");
  detail().querySelector("button").focus();
  await act(async () => detail().dispatchEvent(new Event("cancel", { cancelable: true })));
  expect(detail()).toBeNull();
  expect(document.activeElement).toBe(planButton);
  expect(container.querySelector('input[aria-label="Tìm trong lịch sử"]').value).toBe("mang de cuong");
  await click(
    container.querySelector('button[aria-label="Xóa từ khóa tìm lịch sử"]'),
  );

  // 4. Category chip filter
  await click(
    [...container.querySelectorAll('[aria-label="Nhóm lịch sử"] button')].find(
      (b) => b.textContent.includes("Luyện đề"),
    ),
  );
  expect(listSection().textContent).toContain("Đề thử số 4");
  expect(listSection().textContent).not.toContain("Cà phê sáng");

  // 5. Theo ngày sub-tab shows full per-day snapshots & jumps cleanly back to Nhật ký
  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Theo ngày"),
    ),
  );
  const dailySection = container.querySelector(
    'section[aria-label="Nhật ký chi tiết theo ngày"]',
  );
  expect(dailySection.textContent).toContain("Hôm nay · 29/11");
  expect(dailySection.textContent).toContain("Chạy bộ (5 km)");
  expect(dailySection.textContent).toContain("Chi -45.000₫");
  expect(dailySection.textContent).not.toMatch(legacyRpgLabels);
  const dayToggle = dailySection.querySelector('button[aria-controls="history-day-entries-2026-11-29"]');
  await click(dayToggle);
  expect(dayToggle.getAttribute("aria-expanded")).toBe("true");
  await click(entryButton(dailySection, "Cà phê sáng"));
  expect(detail().querySelector("h2").textContent).toBe("Cà phê sáng");
  expect(detail().textContent).toContain("Số tiền chi");
  expect(detail().textContent).toContain("-45.000₫");
  await closeDetail();
  expect(dayToggle.getAttribute("aria-expanded")).toBe("true");

  // Jumping from Theo ngày resets stale category filter ("Luyện đề") to show all entries of that date
  await click(
    [...dailySection.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Xem dòng thời gian ngày này"),
    ),
  );
  expect(listSection().textContent).toContain("Cà phê sáng");
  expect(listSection().textContent).toContain("Chạy bộ");
  expect(listSection().textContent).not.toContain("Ôn tập chương 3");

  // Activate 7-day range filter before switching to Tổng hợp to verify Overview resets rangeDays
  await click(
    [...container.querySelectorAll('[aria-label="Khoảng thời gian lịch sử"] button')].find(
      (b) => b.textContent.trim() === "7 ngày",
    ),
  );

  // 6. Tổng hợp tab shows subject/finance breakdowns & clicks jump to Nhật ký filtered
  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Tổng hợp"),
    ),
  );
  const overview = container.querySelector(
    'section[aria-label="Tổng hợp tất cả lịch sử"]',
  );
  expect(overview.textContent).toContain("1 buổi tập");
  expect(overview.textContent).toContain("45.000₫");
  expect(overview.textContent).toContain("Phân bổ chi tiêu theo danh mục");
  expect(overview.textContent).toContain("Thống kê luyện đề theo môn");
  expect(overview.textContent).not.toMatch(legacyRpgLabels);
  expect(saved().profile).toMatchObject({
    totalXp: legacy.profile.totalXp,
    coins: legacy.profile.coins,
    streakFreezes: 1,
  });
  expect(saved().dailyLogs["2026-11-29"].protected).toBe(true);
  expect(saved().redemptions).toEqual(legacy.redemptions);

  // Clicking Luyện đề from Tổng hợp clears both specificDate and 7-day filter
  await click(
    [...overview.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Luyện đề"),
    ),
  );
  expect(listSection().textContent).toContain("Đề thử số 4");

  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Tổng hợp"),
    ),
  );
  const overviewAgain = container.querySelector(
    'section[aria-label="Tổng hợp tất cả lịch sử"]',
  );
  await click(
    [...overviewAgain.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Ngủ & Tập"),
    ),
  );
  expect(listSection().textContent).toContain("Chạy bộ");
  expect(listSection().textContent).not.toContain("Cà phê sáng");

  await click(entryButton(listSection(), "Chạy bộ"));
  await click(detail().querySelector('button[aria-label="Đi tới Chạy bộ"]'));
  expect(container.querySelector("main").id).toBe("train");
  expect(
    [...container.querySelectorAll('[role="tab"]')].find(
      (b) => b.getAttribute("aria-selected") === "true",
    )?.textContent,
  ).toContain("Ngủ & Tập");
});

test("Lịch sử tab paginates large history lists with Xem thêm", async () => {
  await unmountApp();
  for (let i = 1; i <= 28; i++) {
    await transact({
      lock: exclusive,
      clock: Date.now,
      reduce: transition,
      command: {
        id: `page-tx-${i}`,
        type: "saveTransaction",
        args: [
          null,
          {
            type: "expense",
            amount: 1000 * i,
            category: "other",
            title: `Khoản chi #${i}`,
            dateKey: "2026-11-29",
          },
        ],
      },
    });
  }

  await renderApp();
  await click(
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === "Lịch sử",
    ),
  );

  const listItems = () =>
    container.querySelectorAll(
      'section[aria-label="Danh sách lịch sử hoạt động"] li',
    );
  expect(listItems()).toHaveLength(25);
  const loadMoreBtn = [...container.querySelectorAll("button")].find((b) =>
    b.textContent.includes("Xem thêm (còn 3 mục)"),
  );
  expect(loadMoreBtn).toBeDefined();
  await click(loadMoreBtn);
  expect(listItems()).toHaveLength(28);
});

test("Discipline and Supplement UI are removed across Home, Train, Settings, and History even with legacy data", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 23, 15));

  const seed = saved();
  seed.settings.strictMode = true;
  seed.dailyLogs["2026-11-29"] = {
    ...createEmptyDailyLog(),
    commitmentsLocked: true,
    commitments: [
      { id: "y-1", title: "Việc cũ", status: "pending", failReason: "", carriedDays: 1 },
    ],
    supplements: { noon: true, evening: true },
  };
  seed.dailyLogs["2026-11-30"] = {
    ...createEmptyDailyLog(),
    focusMinutes: 25,
    focusSessions: [
      {
        id: "fs-legacy",
        tagId: "tag-math",
        tagName: "Toán",
        color: "#3B82F6",
        minutes: 25,
        isComplete: true,
        xp: 25,
        coins: 5,
        completedAt: new Date(2026, 10, 30, 9, 0).toISOString(),
      },
    ],
    abortedFocusSessions: [
      {
        id: "ab-1",
        tagId: "tag-math",
        tagName: "Toán",
        minutesElapsed: 5,
        plannedMinutes: 25,
        mode: "countdown",
        reason: "Mất tập trung",
        abortedAt: new Date(2026, 10, 30, 10, 0).toISOString(),
      },
    ],
    droppedTasks: [
      {
        id: "dr-1",
        title: "Dọn bàn",
        reason: "Bận",
        sourceDate: "2026-11-29",
        droppedAt: new Date(2026, 10, 30, 8, 0).toISOString(),
      },
    ],
    supplements: { noon: true, evening: false },
    checkedInAt: new Date(2026, 10, 30, 7, 0).toISOString(),
  };
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: { id: "seed-legacy-removed", type: "importData", args: [seed] },
  });

  await renderApp();

  // 1. Home hides curfew banner, discipline section, carryover box, and wellness card
  expect(container.querySelector('[aria-label="Cảnh báo giới nghiêm ngủ"]')).toBeNull();
  expect(container.querySelector('section[aria-label="Kỷ luật hôm nay"]')).toBeNull();
  expect(container.querySelector('section[aria-label="Nợ việc hôm qua"]')).toBeNull();
  expect(container.querySelector('section[aria-labelledby="wellness-heading"]')).toBeNull();
  expect(container.textContent).not.toContain("Cam kết Top 3");
  expect(container.textContent).not.toContain("Vi chất");

  // 2. SettingsModal hides Discipline / Strict Mode controls
  await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
  const settingsDialog = container.querySelector('dialog[aria-label="Cài đặt"]');
  expect(settingsDialog.textContent).not.toContain("Chế độ Kỷ luật (Siết)");
  expect(settingsDialog.textContent).not.toContain("Chế độ Siết");
  expect(settingsDialog.textContent).not.toContain("Mục tiêu tập trung/ngày");
  expect(settingsDialog.textContent).not.toContain("Giờ giới nghiêm ngủ");
  await click(settingsDialog.querySelector('button[aria-label="Đóng"]'));

  // 3. TrainTab hides Chế độ Siết & Kỷ luật tag stat, and cancels immediately without StrictAbortModal
  const navBtn = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const exactBtn = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );

  await click(navBtn("Rèn luyện"));
  await waitUntil(() => Boolean(exactBtn("Bắt đầu")));
  expect(container.textContent).not.toContain("Chế độ Siết");
  await click(exactBtn("Thêm nhãn"));
  expect(container.textContent).not.toContain("Kỷ luật");
  await click(exactBtn("Bắt đầu"));
  await click(exactBtn("Hủy"));
  expect(
    container.querySelector('dialog[aria-label="Xác nhận phá phiên tập trung"]'),
  ).toBeNull();
  expect(saved().timer.status).toBe("idle");
  expect(saved().dailyLogs["2026-11-30"].abortedFocusSessions).toHaveLength(1);

  // 4. HistoryTab hides Phá phiên, Bỏ việc, Vi chất, Kỷ luật badges, and legacy ghost days
  await click(navBtn("Lịch sử"));
  await waitUntil(() =>
    Boolean(container.querySelector('section[aria-label="Danh sách lịch sử hoạt động"]')),
  );
  expect(container.textContent).toContain("Toán");
  expect(container.textContent).not.toContain("Phá phiên");
  expect(container.textContent).not.toContain("Bỏ việc");
  expect(container.textContent).not.toContain("Uống vi chất");
  expect(container.textContent).not.toContain("Vi chất");

  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Theo ngày"),
    ),
  );
  const dailySection = container.querySelector(
    'section[aria-label="Nhật ký chi tiết theo ngày"]',
  );
  expect(dailySection.textContent).toContain("Hôm nay");
  expect(dailySection.textContent).not.toContain("29/11");
  expect(dailySection.textContent).not.toMatch(/Kỷ luật \d+\/100/);
  expect(dailySection.textContent).not.toContain("phá phiên");
  expect(dailySection.textContent).not.toContain("Vi chất");

  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Tổng hợp"),
    ),
  );
  const overviewSection = container.querySelector(
    'section[aria-label="Tổng hợp tất cả lịch sử"]',
  );
  expect(overviewSection.textContent).not.toContain("Kỷ luật & Chấp hành");
});

test("Vault PIN lock hides private data in GlobalSearch, HistoryTab, TrainTab summary, and gates Export JSON and Reset in Settings", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 12, 0));

  const pinHash = await hashVaultPin("2468");
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-tx",
      type: "saveTransaction",
      args: [
        null,
        {
          type: "expense",
          amount: 125000,
          category: "other",
          title: "Ăn tối bí mật",
          dateKey: "2026-11-30",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-debt",
      type: "saveDebt",
      args: [
        null,
        {
          direction: "lent",
          person: "Tuấn bí mật",
          amount: 300000,
          note: "Cho mượn",
          dateKey: "2026-11-30",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-debt-settle",
      type: "toggleDebtSettled",
      args: [saved().debts[0].id],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-note",
      type: "saveVaultNote",
      args: [
        null,
        {
          title: "Mật khẩu riêng",
          content: "Nội dung mật",
          tag: "other",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-plan",
      type: "saveSchedulePlan",
      args: [
        null,
        {
          title: "Học thuật toán",
          date: "2026-11-30",
          category: "study",
        },
      ],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-checkin",
      type: "checkInToday",
      args: [],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "pin-scope-set-pin",
      type: "updateSettings",
      args: [{ vaultPinHash: pinHash }],
    },
  });

  await renderApp();

  const navBtn = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const exactBtn = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );

  // 1. GlobalSearchModal skips vaultNotes & debts and displays lock notice
  await click(container.querySelector('button[aria-label="Tìm kiếm nhanh"]'));
  const searchDialog = container.querySelector('dialog[aria-label="Tìm kiếm nhanh"]');
  expect(searchDialog.textContent).toContain(
    "Kết quả Ví & Kho đang ẩn do khóa PIN.",
  );
  await setInput(
    searchDialog.querySelector('input[aria-label="Từ khóa tìm kiếm"]'),
    "bi mat",
  );
  expect(searchDialog.textContent).not.toContain("Tuấn bí mật");
  expect(searchDialog.textContent).not.toContain("Ăn tối bí mật");
  expect(searchDialog.textContent).toContain("Không tìm thấy kết quả phù hợp.");

  await setInput(
    searchDialog.querySelector('input[aria-label="Từ khóa tìm kiếm"]'),
    "mat khau rieng",
  );
  expect(searchDialog.textContent).not.toContain("Mật khẩu riêng");

  await setInput(
    searchDialog.querySelector('input[aria-label="Từ khóa tìm kiếm"]'),
    "thuat toan",
  );
  expect(searchDialog.textContent).toContain("Học thuật toán");
  await click(searchDialog.querySelector('button[aria-label="Đóng tìm kiếm"]'));

  // 2. TrainTab Tổng kết (7 ngày & Tháng) hides spending/income when locked
  await click(navBtn("Rèn luyện"));
  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Tổng kết"),
    ),
  );
  expect(container.textContent).toContain(
    "Số liệu chi tiêu đang khóa PIN · Mở khóa tại Ví & Kho để xem.",
  );
  expect(container.textContent).not.toContain("125.000₫");
  expect(container.textContent).not.toContain("Chi tiêu tuần");

  await click(exactBtn("Tháng"));
  expect(container.textContent).toContain(
    "Số liệu chi tiêu đang khóa PIN · Mở khóa tại Ví & Kho để xem.",
  );
  expect(container.textContent).not.toContain("125.000₫");
  expect(container.textContent).not.toContain("Chi tiêu tháng");

  // 3. HistoryTab hides finance/notes entries, filters, daily card, overview charts & shows banner
  await click(navBtn("Lịch sử"));
  expect(container.textContent).toContain(
    "Ví & Kho đang khóa PIN — giao dịch, vay mượn và ghi chú riêng đang được ẩn.",
  );
  const categoryLabels = [
    ...container.querySelectorAll('[aria-label="Nhóm lịch sử"] button'),
  ].map((b) => b.textContent);
  expect(categoryLabels.some((t) => t.includes("Tài chính"))).toBe(false);
  expect(categoryLabels.some((t) => t.includes("Kho ghi chú"))).toBe(false);
  expect(container.textContent).not.toContain("Ăn tối bí mật");
  expect(container.textContent).not.toContain("Mật khẩu riêng");
  expect(container.textContent).not.toContain("Tuấn bí mật");

  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Theo ngày"),
    ),
  );
  const dailySection = container.querySelector(
    'section[aria-label="Nhật ký chi tiết theo ngày"]',
  );
  expect(dailySection.textContent).not.toContain("Tài chính");
  expect(dailySection.textContent).not.toContain("125.000₫");
  expect(dailySection.textContent).not.toContain("Kỷ luật");
  expect(dailySection.textContent).not.toContain("Chưa đạt");

  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Tổng hợp"),
    ),
  );
  const overview = container.querySelector(
    'section[aria-label="Tổng hợp tất cả lịch sử"]',
  );
  expect(overview.textContent).not.toContain("Phân bổ chi tiêu theo danh mục");
  expect(overview.textContent).not.toContain("125.000₫");
  expect(overview.textContent).not.toContain("Tổng thu");
  expect(overview.textContent).not.toContain("Kho ghi chú");

  await click(exactBtn("Mở Ví & Kho"));
  expect(container.querySelector("main").id).toBe("vault");
  expect(container.textContent).toContain("Ví & Kho đang khóa");

  // 4. SettingsModal requires verifying current 4-digit PIN before Export JSON or Reset
  const createObjectURL = vi.fn(() => "blob:lifeos-pin-export");
  const revokeObjectURL = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const anchorClick = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});

  try {
    await click(navBtn("Home"));
    await click(container.querySelector('button[aria-label="Mở cài đặt"]'));
    const dialog = () => container.querySelector('dialog[aria-label="Cài đặt"]');

    await click(exactBtn("Export JSON"));
    expect(createObjectURL).not.toHaveBeenCalled();
    const exportPinInput = () =>
      dialog().querySelector(
        'input[aria-label="Nhập PIN 4 số hiện tại để Export JSON"]',
      );
    expect(exportPinInput()).not.toBeNull();

    await setInput(exportPinInput(), "0000");
    await click(exactBtn("Xác nhận xuất"));
    await waitUntil(() => Boolean(dialog()?.querySelector('[role="alert"]')));
    expect(dialog().querySelector('[role="alert"]').textContent).toContain(
      "Mã PIN hiện tại không đúng.",
    );
    expect(createObjectURL).not.toHaveBeenCalled();

    await setInput(exportPinInput(), "2468");
    await click(exactBtn("Xác nhận xuất"));
    await waitUntil(
      () => createObjectURL.mock.calls.length > 0 && !exportPinInput(),
    );
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(anchorClick).toHaveBeenCalledOnce();
    expect(exportPinInput()).toBeNull();

    await click(exactBtn("Reset toàn bộ dữ liệu"));
    await click(exactBtn("Xác nhận reset"));
    const resetPinInput = () =>
      dialog().querySelector(
        'input[aria-label="Nhập PIN 4 số hiện tại để xác nhận reset"]',
      );
    expect(resetPinInput()).not.toBeNull();

    await setInput(resetPinInput(), "9999");
    await click(exactBtn("Xác nhận xóa"));
    await waitUntil(() => Boolean(dialog()?.querySelector('[role="alert"]')));
    expect(dialog().querySelector('[role="alert"]').textContent).toContain(
      "Mã PIN hiện tại không đúng.",
    );
    expect(saved().schedulePlans).toHaveLength(1);

    await setInput(resetPinInput(), "2468");
    await click(exactBtn("Xác nhận xóa"));
    await waitUntil(() => !dialog());
    expect(saved().schedulePlans).toHaveLength(0);
    expect(saved().settings.vaultPinHash).toBeNull();
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    anchorClick.mockRestore();
  }
});

test("Home prioritizes Quick Actions and TodayPlans, expands energy pill, hides Discipline and Supplements, and shows PWA notification caveat", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 30, 10, 0));
  await renderApp();

  // 1. Energy slider is hidden behind compact pill until tapped
  expect(container.querySelector("form.u380")).toBeNull();
  const energyPill = [
    ...container.querySelectorAll(
      'section[aria-labelledby="greeting-name"] button',
    ),
  ].find((b) => b.textContent.includes("Ghi năng lượng"));
  expect(energyPill).toBeDefined();
  expect(energyPill.getAttribute("aria-expanded")).toBe("false");

  await click(energyPill);
  expect(energyPill.getAttribute("aria-expanded")).toBe("true");
  const energyForm = container.querySelector("form.u380");
  expect(energyForm).not.toBeNull();
  await click(energyForm.querySelector('button[type="submit"]'));
  expect(energyPill.textContent).toContain("Năng lượng: 3/5");

  // 2. Quick Actions and TodayPlans/Timetable appear at the top; Discipline & Supplements are hidden
  const homeBlocks = [...container.querySelector("main > div").children];
  const indexOf = (el) => homeBlocks.indexOf(el);
  const greeting = container.querySelector('section[aria-labelledby="greeting-name"]');
  const quickActions = container.querySelector('section[aria-label="Thao tác nhanh"]');
  const todayPlans = container.querySelector('section[aria-labelledby="today-plans-heading"]');
  const timetable = container.querySelector('section[aria-labelledby="timetable-heading"]');
  const countdown = container.querySelector('section[aria-labelledby="countdown-heading"]');

  expect(container.querySelector('section[aria-label="Kỷ luật hôm nay"]')).toBeNull();
  expect(container.querySelector('section[aria-labelledby="wellness-heading"]')).toBeNull();
  expect(indexOf(greeting)).toBeLessThan(indexOf(quickActions));
  expect(indexOf(quickActions)).toBeLessThan(indexOf(todayPlans));
  expect(indexOf(quickActions)).toBeLessThan(indexOf(timetable));
  expect(indexOf(todayPlans)).toBeLessThan(indexOf(countdown));
  expect(indexOf(timetable)).toBeLessThan(indexOf(countdown));

  // 3. NotificationModal displays honest PWA background limitation note
  await click(container.querySelector('button[aria-label="Thông báo nhắc nhở"]'));
  const notifDialog = container.querySelector('dialog[aria-label="Thông báo nhắc nhở"]');
  expect(notifDialog.textContent).toContain(
    "Lưu ý: Nhắc nhở web chỉ tự kiểm tra khi ứng dụng đang mở hoặc khi bạn mở lại ứng dụng; trình duyệt không thể tự reo báo thức khi đã đóng hẳn app.",
  );
});

test("Home TimetableCard switches to the next day once today's last lesson has ended and SmartHints reminds 30 minutes before class", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });

  // Monday 11:05: school ended, but Học IELTS (20:00-22:00) remains -> stays on Monday
  vi.setSystemTime(new Date(2026, 10, 30, 11, 5));
  await renderApp();

  const timetableCard = () =>
    container.querySelector('section[aria-labelledby="timetable-heading"]');
  expect(timetableCard().textContent).toContain("Thời khóa biểu hôm nay");
  expect(timetableCard().textContent).toContain("Học IELTS");
  expect(timetableCard().textContent).toContain("20:00 – 22:00");
  expect(timetableCard().textContent).toContain("Sắp tới");

  // Monday 19:30: 30 minutes before Học IELTS (20:00-22:00) -> SmartHints shows class reminder
  await act(async () => {
    vi.setSystemTime(new Date(2026, 10, 30, 19, 30));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  const hint = container.querySelector('aside[aria-label="Nhắc việc"]');
  expect(hint).not.toBeNull();
  expect(hint.textContent).toContain("Sắp tới giờ đi học: Học IELTS");
  expect(hint.textContent).toContain("20:00–22:00");
  expect(hint.textContent).toContain("còn 30 phút");

  // Monday 22:00: Học IELTS (2h) ended -> switches to Tuesday
  await act(async () => {
    vi.setSystemTime(new Date(2026, 10, 30, 22, 0));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(timetableCard().textContent).toContain("Thời khóa biểu ngày mai · Thứ Ba");
  expect(timetableCard().textContent).toContain("Đã học xong hôm nay (hết tiết lúc 22:00)");
  expect(timetableCard().textContent).toContain("GD địa phương");
  expect(timetableCard().textContent).not.toContain("Đang diễn ra");
  expect(timetableCard().textContent).not.toContain("Sắp tới");

  // Tuesday 12:00: morning done, but afternoon (13:30-17:05) remains -> stays on Tuesday
  await act(async () => {
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(timetableCard().textContent).toContain("Thời khóa biểu hôm nay");
  expect(timetableCard().textContent).not.toContain("Thời khóa biểu ngày mai");
  expect(timetableCard().textContent).toContain("Sắp tới");

  // Tuesday 17:05: last lesson (GD địa phương) ended -> switches to Wednesday
  await act(async () => {
    vi.setSystemTime(new Date(2026, 11, 1, 17, 5));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(timetableCard().textContent).toContain("Thời khóa biểu ngày mai · Thứ Tư");
  expect(timetableCard().textContent).toContain("Đã học xong hôm nay (hết tiết lúc 17:05)");

  // Saturday 20:00: last 2h extra class (Học thêm Toán 18:00-20:00) ended -> switches to Sunday (Nghỉ)
  await act(async () => {
    vi.setSystemTime(new Date(2026, 11, 5, 20, 0));
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(timetableCard().textContent).toContain(
    "Thời khóa biểu ngày mai · Chủ Nhật (Nghỉ)",
  );
  expect(timetableCard().textContent).toContain("Đã học xong hôm nay (hết tiết lúc 20:00)");
});

test("VaultTab manages cash and bank balances, transfers funds, and imports parsed bank SMS", async () => {
  const navVault = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.includes("Ví & Kho"),
  );
  const button = (label) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes(label),
    );
  const exactDialogButton = (label) =>
    [...container.querySelectorAll("dialog button")].find(
      (b) => b.textContent.trim() === label,
    );

  await click(navVault);

  // 1. Update Bank & Cash balances
  const balanceSection = () =>
    container.querySelector('section[aria-labelledby="wallet-balances-heading"]');
  expect(balanceSection()).not.toBeNull();
  expect(balanceSection().textContent).toContain("Tài khoản ngân hàng");
  expect(balanceSection().textContent).toContain("Tiền mặt");

  await click(button("Cập nhật số dư"));
  await setInput(container.querySelector('dialog input[name="bank"]'), "1500000");
  await setInput(container.querySelector('dialog input[name="cash"]'), "200000");
  await click(exactDialogButton("Lưu số dư"));
  expect(saved().walletBalances).toEqual({ bank: 1500000, cash: 200000 });
  expect(balanceSection().textContent).toContain("1.700.000₫");
  expect(balanceSection().textContent).toContain("1.500.000₫");
  expect(balanceSection().textContent).toContain("200.000₫");

  // 2. Internal transfer Bank -> Cash
  await click(button("Chuyển tiền"));
  await setInput(container.querySelector('dialog input[name="amount"]'), "500000");
  await click(exactDialogButton("Xác nhận chuyển"));
  expect(saved().walletBalances).toEqual({ bank: 1000000, cash: 700000 });
  expect(balanceSection().textContent).toContain("1.000.000₫");
  expect(balanceSection().textContent).toContain("700.000₫");

  // 3. Paste bank SMS & auto-sync bank balance (uses distinct SD to prove balance sync)
  await click(button("Dán SMS"));
  const smsInput = container.querySelector('dialog textarea[name="rawMessage"]');
  expect(smsInput).not.toBeNull();
  await setInput(smsInput, "VCB -55.000đ Mua sách Fahasa SD 940.000đ");
  expect(container.querySelector('dialog input[name="amount"]').value).toBe("55000");
  expect(container.querySelector('dialog input[name="title"]').value).toBe(
    "Mua sách Fahasa",
  );
  expect(container.querySelector('dialog select[name="category"]').value).toBe(
    "study",
  );
  expect(container.querySelector("dialog").textContent).toContain(
    "Đồng bộ số dư ngân hàng thành 940.000₫",
  );
  await click(exactDialogButton("Lưu giao dịch"));
  await waitUntil(
    () =>
      saved().transactions.length === 1 &&
      saved().walletBalances.bank === 940000,
  );
  expect(saved().transactions[0]).toMatchObject({
    type: "expense",
    amount: 55000,
    title: "Mua sách Fahasa",
    category: "study",
    account: "bank",
  });
  expect(saved().walletBalances).toEqual({ bank: 940000, cash: 700000 });

  // 4. Regular Ghi thu/chi defaults to cash & transaction list shows account badges
  await click(button("Ghi thu/chi"));
  const cashAccountBtn = exactDialogButton("Tiền mặt");
  expect(cashAccountBtn.getAttribute("aria-pressed")).toBe("true");
  await setInput(container.querySelector('dialog input[name="amount"]'), "25000");
  await setInput(container.querySelector('dialog input[name="title"]'), "Gửi xe");
  await click(exactDialogButton("Lưu"));
  await waitUntil(() => saved().transactions.length === 2);
  const parkingTx = saved().transactions.find((t) => t.title === "Gửi xe");
  expect(parkingTx?.account).toBe("cash");
  const txList = container.querySelector("#recent-transactions");
  expect(txList.textContent).toContain("Ngân hàng");
  expect(txList.textContent).toContain("Tiền mặt");

});

test("App imports ?import_tx URL on launch and popstate, strips query, and enforces PIN when Vault is locked", async () => {
  await unmountApp();

  const pinHash = await hashVaultPin("2468");
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "shortcut-pin-setup",
      type: "updateSettings",
      args: [{ vaultPinHash: pinHash }],
    },
  });
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: {
      id: "shortcut-wallet-setup",
      type: "setWalletBalances",
      args: [{ cash: 100000, bank: 500000 }],
    },
  });

  const sampleSms = "TCB -120.000đ GrabBike SD 375.000đ";
  try {
    window.history.replaceState(
      {},
      "",
      `/?import_tx=${encodeURIComponent(sampleSms)}`,
    );
    await renderApp();

    // URL query is stripped immediately and ShortcutImportModal opens prefilled
    expect(window.location.search).toBe("");
    const modal = () =>
      container.querySelector('dialog[aria-label="Nhập giao dịch từ Shortcut"]');
    expect(modal()).not.toBeNull();
    expect(modal().querySelector('input[name="amount"]').value).toBe("120000");
    expect(modal().querySelector('input[name="title"]').value).toBe("GrabBike");
    expect(modal().querySelector('select[name="category"]').value).toBe(
      "transport",
    );
    expect(modal().textContent).toContain(
      "Đồng bộ số dư ngân hàng thành 375.000₫",
    );

    const saveBtn = () =>
      [...modal().querySelectorAll("button")].find(
        (b) => b.textContent.trim() === "Lưu giao dịch",
      );

    // Wrong PIN blocks saving
    await setInput(modal().querySelector('input[aria-label="Mã PIN 4 số"]'), "0000");
    await click(saveBtn());
    await waitUntil(() => Boolean(modal()?.querySelector('[role="alert"]')));
    expect(modal().querySelector('[role="alert"]').textContent).toContain(
      "Mã PIN không đúng",
    );
    expect(saved().transactions).toHaveLength(0);

    // Correct PIN unlocks, saves bank transaction, syncs reported bank balance, and closes
    await setInput(modal().querySelector('input[aria-label="Mã PIN 4 số"]'), "2468");
    await click(saveBtn());
    await waitUntil(
      () =>
        saved().transactions.length === 1 &&
        saved().walletBalances.bank === 375000 &&
        !modal(),
    );
    expect(saved().transactions[0]).toMatchObject({
      type: "expense",
      amount: 120000,
      category: "transport",
      title: "GrabBike",
      account: "bank",
    });
    expect(saved().walletBalances).toEqual({ cash: 100000, bank: 375000 });

    // popstate with ?tx_amount=... also opens modal & strips query
    await act(async () => {
      window.history.pushState(
        {},
        "",
        "/?tx_amount=200000&tx_type=income&tx_title=Hoan%20tien&tx_balance=575000",
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
      await settle();
    });
    expect(window.location.search).toBe("");
    expect(modal()).not.toBeNull();
    expect(modal().querySelector('input[name="amount"]').value).toBe("200000");
    expect(modal().querySelector('input[name="title"]').value).toBe("Hoan tien");
    expect(modal().querySelector('input[aria-label="Mã PIN 4 số"]')).toBeNull();
  } finally {
    window.history.replaceState({}, "", "/");
  }
});

async function openVaultWithSavedSepayKey({ ageMs = 61_000, pinHash = null } = {}) {
  const state = saved();
  await unmountApp();
  state.settings.vaultPinHash = pinHash;
  state.lastBankSyncAt = ageMs === null
    ? null : new Date(Date.now() - ageMs).toISOString();
  await transact({
    lock: exclusive,
    clock: Date.now,
    reduce: transition,
    command: { id: "sepay-auto-setup", type: "importData", args: [state] },
  });
  localStorage.setItem("lifeos_sepay_sync_key", "saved-sync-key");
  await renderApp();
  await click([...container.querySelectorAll("nav button")].find((button) =>
    button.textContent.includes("Ví & Kho"),
  ));
}

test("VaultTab auto-syncs stale SePay data once in StrictMode", async () => {
  const requests = [];
  let finishSync;
  vi.mocked(fetch).mockImplementation((url, options) => {
    if (url !== "/api/sepay-sync") return Promise.reject(new Error("Offline"));
    requests.push(options);
    return new Promise((resolve) => { finishSync = resolve; });
  });
  await openVaultWithSavedSepayKey();
  await act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(requests).toEqual([{
    method: "POST",
    headers: { "x-lifeos-sync-key": "saved-sync-key" },
  }]);
  expect(container.querySelector('section[aria-labelledby="wallet-balances-heading"]').textContent)
    .toContain("Đang đồng bộ...");
  await act(() => finishSync({
    ok: true,
    json: async () => ({ transactions: [
      { id: "auto-income", amount_in: "25000", accumulated: "75000" },
    ] }),
  }));
  await waitUntil(() => saved().walletBalances.bank === 75000);
  expect(saved().walletBalances.bank).toBe(75000);
  expect(saved().transactions).toEqual([expect.objectContaining({ amount: 25000, account: "bank" })]);
  expect(requests).toHaveLength(1);
});

test("VaultTab cooldown allows manual SePay sync and auto-syncs on a later visibility return", async () => {
  const requests = [];
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (url !== "/api/sepay-sync") throw new Error("Offline");
    requests.push(url);
    return { ok: true, json: async () => ({ transactions: [] }) };
  });
  await openVaultWithSavedSepayKey({ ageMs: 10_000 });
  expect(requests).toHaveLength(0);
  const syncButton = [...container.querySelectorAll("button")].find((button) =>
    button.textContent.trim() === "Đồng bộ SePay",
  );
  await click(syncButton);
  expect(requests).toHaveLength(1);
  await waitUntil(() => container.textContent.includes("Đã đồng bộ SePay: 0 giao dịch mới."));
  expect(container.textContent).toContain("Đã đồng bộ SePay: 0 giao dịch mới.");

  vi.spyOn(Date, "now").mockReturnValue(Date.parse(saved().lastBankSyncAt) + 60_000);
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  });
  expect(requests).toHaveLength(2);
});

test.each(["PIN locked", "never synced"])("VaultTab skips automatic SePay sync when %s", async (condition) => {
  const fetchSpy = vi.mocked(fetch);
  await openVaultWithSavedSepayKey(condition === "PIN locked"
    ? { pinHash: await hashVaultPin("2468") }
    : { ageMs: null });
  await act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(fetchSpy.mock.calls.filter(([url]) => url === "/api/sepay-sync")).toHaveLength(0);
});

test("VaultTab prompts for a SePay key, retries authorization and syncs through the store", async () => {
  const navVault = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.includes("Ví & Kho"),
  );
  const balanceSection = () =>
    container.querySelector('section[aria-labelledby="wallet-balances-heading"]');
  const syncButton = () =>
    [...balanceSection().querySelectorAll("button")].find(
      (b) =>
        b.textContent.includes("Đồng bộ SePay") ||
        b.textContent.includes("Đang đồng bộ..."),
    );
  const keyInput = () =>
    balanceSection().querySelector('input[placeholder="Nhập khóa SEPAY_SYNC_KEY"]');
  const saveKeyButton = () => balanceSection().querySelector('form button[type="submit"]');
  const changeKeyButton = () =>
    [...balanceSection().querySelectorAll("button")].find((b) => b.textContent === "Đổi khóa");
  const sepayRequests = (spy) =>
    spy.mock.calls.filter(([url]) => url === "/api/sepay-sync");
  const requestOptions = (key) => ({
    method: "POST",
    headers: { "x-lifeos-sync-key": key },
  });
  const keyStorage = "lifeos_sepay_sync_key";
  const apiKey = "test-lifeos-sync-key";

  await click(navVault);
  expect(balanceSection().textContent).toContain("Chưa đồng bộ SePay");

  // Without a stored key, opening the input sends no request.
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/sepay-sync") {
      return {
        ok: false,
        status: 401,
        json: async () => ({ error: "Khóa đồng bộ SePay không đúng hoặc chưa nhập." }),
      };
    }
    throw new Error("Offline");
  });

  await click(syncButton());
  expect(sepayRequests(fetchSpy)).toHaveLength(0);
  expect(keyInput().type).toBe("password");
  expect(keyInput().autofocus).toBe(false);
  expect(saveKeyButton().disabled).toBe(true);
  const cancelKeyButton = () =>
    [...balanceSection().querySelectorAll("form button[type='button']")].find(
      (b) => b.textContent.trim() === "Hủy",
    );
  expect(cancelKeyButton()).toBeDefined();
  await click(cancelKeyButton());
  expect(keyInput()).toBeNull();
  expect(sepayRequests(fetchSpy)).toHaveLength(0);

  await click(syncButton());
  const blurInput = vi.spyOn(keyInput(), "blur");
  await setInput(keyInput(), "wrong-key");
  await click(saveKeyButton());
  expect(blurInput).toHaveBeenCalled();
  expect(sepayRequests(fetchSpy).at(-1)).toEqual(["/api/sepay-sync", requestOptions("wrong-key")]);
  expect(keyInput()).not.toBeNull();
  expect(localStorage.getItem(keyStorage)).toBeNull();
  expect(balanceSection().querySelector('[role="alert"]').textContent).toContain(
    "Khóa đồng bộ SePay không đúng hoặc chưa nhập.",
  );
  expect(saved().lastBankSyncAt).toBeNull();

  fetchSpy.mockImplementation(async (url) => {
    if (url !== "/api/sepay-sync") throw new Error("Offline");
    return {
      ok: false,
      status: 500,
      json: async () => ({ error: "Chưa cấu hình SEPAY_API_TOKEN trên Vercel." }),
    };
  });
  await setInput(keyInput(), apiKey);
  await click(saveKeyButton());
  expect(sepayRequests(fetchSpy).at(-1)).toEqual(["/api/sepay-sync", requestOptions(apiKey)]);
  await waitUntil(() => Boolean(balanceSection().querySelector('[role="alert"]')));
  expect(balanceSection().querySelector('[role="alert"]').textContent).toContain(
    "Chưa cấu hình SEPAY_API_TOKEN trên Vercel.",
  );
  expect(balanceSection().textContent).toContain("Chưa đồng bộ SePay");
  expect(localStorage.getItem(keyStorage)).toBe(apiKey);
  expect(changeKeyButton()).toBeDefined();

  // A saved key is reused for the next sync.
  let resolveFetch;
  const sepayPayload = {
    status: 200,
    error: null,
    transactions: [
      {
        id: "92704",
        bank_brand_name: "MBBank",
        transaction_date: "2026-11-30 09:15:00",
        amount_out: "45000.00",
        amount_in: "0.00",
        accumulated: "1955000.00",
        transaction_content: "GrabBike di hoc",
      },
      {
        id: "92705",
        bank_brand_name: "MBBank",
        transaction_date: "2026-11-30 14:25:00",
        amount_out: "0.00",
        amount_in: "250000.00",
        accumulated: "2205000.00",
        transaction_content: "Hoan tien sach",
      },
    ],
  };
  fetchSpy.mockImplementation((url) => {
    if (url === "/api/sepay-sync") {
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    }
    return Promise.reject(new Error("Offline"));
  });

  await act(async () => {
    syncButton().click();
  });
  expect(syncButton().textContent).toContain("Đang đồng bộ...");
  expect(syncButton().disabled).toBe(true);
  expect(sepayRequests(fetchSpy).at(-1)).toEqual(["/api/sepay-sync", requestOptions(apiKey)]);

  await act(async () => {
    resolveFetch({
      ok: true,
      status: 200,
      json: async () => sepayPayload,
    });
    await settle();
  });

  await waitUntil(
    () =>
      saved().transactions.length === 2 &&
      Boolean(saved().lastBankSyncAt) &&
      Boolean(
        container
          .querySelector("#recent-transactions")
          ?.textContent.includes("GrabBike di hoc"),
      ),
  );

  expect(balanceSection().querySelector('[role="alert"]')).toBeNull();
  expect(saved().walletBalances.bank).toBe(2205000);
  expect(balanceSection().textContent).toContain("2.205.000₫");
  expect(balanceSection().textContent).toMatch(
    /Đồng bộ SePay: \d{2}:\d{2} \d{2}\/\d{2}/,
  );
  const txList = container.querySelector("#recent-transactions");
  expect(txList.textContent).toContain("GrabBike di hoc");
  expect(txList.textContent).toContain("Hoan tien sach");
  expect(txList.textContent).toContain("Ngân hàng");
  expect(saved().transactions.every((tx) => tx.account === "bank")).toBe(true);
  expect(container.textContent).toContain("Đã đồng bộ SePay: 2 giao dịch mới.");

  await click(changeKeyButton());
  expect(keyInput().value).toBe("");
  fetchSpy.mockImplementation(async (url) => {
    if (url !== "/api/sepay-sync") throw new Error("Offline");
    return { ok: true, status: 200, json: async () => sepayPayload };
  });
  const replacementKey = "test-lifeos-new-key";
  await setInput(keyInput(), replacementKey);
  await click(saveKeyButton());
  expect(sepayRequests(fetchSpy).at(-1)).toEqual(["/api/sepay-sync", requestOptions(replacementKey)]);
  expect(localStorage.getItem(keyStorage)).toBe(replacementKey);
  expect(keyInput()).toBeNull();
  expect(saved().transactions).toHaveLength(2);
  const snapshot = await exclusive((view) => view.getItem(STORAGE_KEY));
  expect(snapshot).not.toContain(apiKey);
  expect(snapshot).not.toContain(replacementKey);
});

test("Home quick IELTS tick, Rèn luyện -> IELTS calendar/goal, and Lịch sử integration work end-to-end", async () => {
  await unmountApp();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 11, 2, 10, 0));
  await renderApp();

  const navButton = (label) =>
    [...container.querySelectorAll("nav button")].find(
      (b) => b.textContent.trim() === label,
    );
  const energyPill = () =>
    [
      ...container.querySelectorAll(
        'section[aria-labelledby="greeting-name"] button',
      ),
    ].find((b) => b.getAttribute("aria-controls") === "home-energy-panel");
  const ieltsPill = () =>
    [
      ...container.querySelectorAll(
        'section[aria-labelledby="greeting-name"] button',
      ),
    ].find((b) => b.getAttribute("aria-controls") === "home-ielts-panel");
  const homePanel = () => container.querySelector("#home-ielts-panel");

  // Opening Energy then Tick IELTS automatically closes Energy (and vice versa)
  await click(energyPill());
  expect(energyPill().getAttribute("aria-expanded")).toBe("true");
  expect(container.querySelector("#home-energy-panel")).not.toBeNull();

  expect(ieltsPill().textContent).toContain("Tick IELTS");
  await click(ieltsPill());
  expect(energyPill().getAttribute("aria-expanded")).toBe("false");
  expect(container.querySelector("#home-energy-panel")).toBeNull();
  expect(ieltsPill().getAttribute("aria-expanded")).toBe("true");
  expect(homePanel()).not.toBeNull();

  await click(energyPill());
  expect(energyPill().getAttribute("aria-expanded")).toBe("true");
  expect(ieltsPill().getAttribute("aria-expanded")).toBe("false");
  expect(homePanel()).toBeNull();

  await click(ieltsPill());
  expect(container.querySelector("#home-energy-panel")).toBeNull();
  expect(homePanel()).not.toBeNull();

  const homeSkill = (label) =>
    [...homePanel().querySelectorAll('[aria-label="Kỹ năng IELTS"] button')].find(
      (b) => b.textContent.trim() === label,
    );
  await click(homeSkill("Reading"));
  await click(homeSkill("Writing"));
  expect(homeSkill("Reading").getAttribute("aria-pressed")).toBe("true");
  expect(homeSkill("Writing").getAttribute("aria-pressed")).toBe("true");
  await setInput(
    homePanel().querySelector('input[aria-label="Ghi chú IELTS hôm nay"]'),
    "Cam 18 Test 2",
  );
  await click(homePanel().querySelector('button[type="submit"]'));

  await waitUntil(
    () =>
      Boolean(saved().dailyLogs["2026-12-02"]?.ielts) &&
      ieltsPill().textContent.includes("IELTS ✓"),
  );
  expect(saved().dailyLogs["2026-12-02"].ielts).toMatchObject({
    skills: ["reading", "writing"],
    note: "Cam 18 Test 2",
    source: "manual",
  });
  expect(ieltsPill().textContent).toContain("IELTS ✓ (2)");
  expect(homePanel()).toBeNull();

  // Re-open pill and jump via "Lịch IELTS" to Rèn luyện -> IELTS
  await click(ieltsPill());
  expect(homePanel().textContent).toContain("Bỏ tick");
  const openIeltsBtn = [...homePanel().querySelectorAll("button")].find(
    (b) => b.textContent.trim() === "Lịch IELTS",
  );
  await click(openIeltsBtn);
  await waitUntil(() =>
    Boolean(container.querySelector('section[aria-label="Lịch học IELTS theo tháng"]')),
  );

  expect(container.querySelector("main").id).toBe("train");
  expect(
    container.querySelector('[role="tab"][aria-selected="true"]').textContent,
  ).toContain("IELTS");

  const overview = () =>
    container.querySelector('section[aria-label="Tổng quan mục tiêu IELTS"]');
  const calendar = () =>
    container.querySelector('section[aria-label="Lịch học IELTS theo tháng"]');

  expect(overview().textContent).toContain("1 ngày");
  expect(overview().textContent).toContain("1/5 ngày");
  expect(calendar().textContent).toContain("Tháng 12, 2026");
  expect(calendar().textContent).toContain("1 ngày đã học");
  expect(
    calendar().querySelector('button[aria-current="date"]').getAttribute("aria-label"),
  ).toContain("đã học IELTS");
  expect(
    calendar().querySelector('button[aria-label^="03/12/2026"]').disabled,
  ).toBe(true);

  // Backfill yesterday from monthly calendar
  const yesterdayBtn = calendar().querySelector('button[aria-label^="01/12/2026"]');
  expect(yesterdayBtn.disabled).toBe(false);
  await click(yesterdayBtn);
  expect(container.querySelector("#ielts-checkin-heading").textContent).toContain("01/12");

  const activePanel = () =>
    container.querySelector('[role="tabpanel"]:not([hidden])');
  const panelSkill = (label) =>
    [...activePanel().querySelectorAll('[aria-label="Kỹ năng IELTS"] button')].find(
      (b) => b.textContent.trim() === label,
    );
  await click(panelSkill("Listening"));
  await setInput(
    activePanel().querySelector('input[aria-label="Ghi chú buổi học IELTS"]'),
    "Nghe Part 1-4",
  );
  await click(
    activePanel().querySelector(
      'section[aria-labelledby="ielts-checkin-heading"] button[type="submit"]',
    ),
  );
  await waitUntil(() => Boolean(saved().dailyLogs["2026-12-01"]?.ielts));
  expect(saved().dailyLogs["2026-12-01"].ielts).toMatchObject({
    skills: ["listening"],
    note: "Nghe Part 1-4",
    source: "manual",
  });
  expect(overview().textContent).toContain("2 ngày");
  expect(calendar().textContent).toContain("2 ngày đã học");

  // Edit weekly goal, target band, and exam date
  const editGoalBtn = [...activePanel().querySelectorAll("button")].find(
    (b) => b.textContent.trim() === "Sửa mục tiêu",
  );
  await click(editGoalBtn);
  const goalDialog = () =>
    container.querySelector('dialog[open][aria-label="Sửa mục tiêu IELTS"]');
  expect(goalDialog()).not.toBeNull();
  await act(async () => {
    const weeklySelect = goalDialog().querySelector(
      'select[aria-label="Mục tiêu tuần IELTS"]',
    );
    weeklySelect.value = "6";
    weeklySelect.dispatchEvent(new Event("change", { bubbles: true }));
    const bandSelect = goalDialog().querySelector(
      'select[aria-label="Band mục tiêu IELTS"]',
    );
    bandSelect.value = "7.5";
    bandSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await setInput(
    goalDialog().querySelector('input[aria-label="Ngày thi IELTS"]'),
    "2026-12-12",
  );
  await click(goalDialog().querySelector('button[type="submit"]'));
  await waitUntil(() => !goalDialog());

  expect(saved().settings.ieltsWeeklyGoal).toBe(6);
  expect(saved().settings.ieltsTargetBand).toBe(7.5);
  expect(saved().settings.ieltsExamDate).toBe("2026-12-12");
  expect(overview().textContent).toContain("2/6 ngày");
  expect(overview().textContent).toContain("Band 7.5");
  expect(overview().textContent).toContain("Còn 10 ngày");

  // Verify Lịch sử (Nhật ký and Theo ngày)
  await click(navButton("Lịch sử"));
  const listSection = () =>
    container.querySelector('section[aria-label="Danh sách lịch sử hoạt động"]');
  await waitUntil(() => Boolean(listSection()));
  expect(listSection().textContent).toContain("Học IELTS");
  expect(listSection().textContent).toContain("IELTS · Reading, Writing");
  expect(listSection().textContent).toContain("IELTS · Listening");

  await click(
    [...container.querySelectorAll('[role="tab"]')].find((b) =>
      b.textContent.includes("Theo ngày"),
    ),
  );
  const dailySection = container.querySelector(
    'section[aria-label="Nhật ký chi tiết theo ngày"]',
  );
  expect(dailySection.textContent).toContain("Hôm nay · 02/12");
  expect(dailySection.textContent).toContain("IELTS (2)");
  expect(dailySection.textContent).toContain("Hôm qua · 01/12");
  expect(dailySection.textContent).toContain("IELTS (1)");
});

test("BalanceModal parses shorthand amounts like 43k and preserves initial bank balance on first SePay sync", async () => {
  const navVault = [...container.querySelectorAll("nav button")].find((b) =>
    b.textContent.includes("Ví & Kho"),
  );
  const balanceSection = () =>
    container.querySelector('section[aria-labelledby="wallet-balances-heading"]');
  const button = (label) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === label,
    );

  await click(navVault);
  await click(button("Cập nhật số dư"));
  const dialog = container.querySelector('dialog[open][aria-label="Cập nhật số dư ví"]');
  expect(dialog.textContent).toContain(
    "Hỗ trợ nhập nhanh như 43k, 1.5tr hoặc số VNĐ đầy đủ.",
  );
  const bankInput = dialog.querySelector('input[name="bank"]');
  const cashInput = dialog.querySelector('input[name="cash"]');
  expect(bankInput.type).toBe("text");
  expect(cashInput.type).toBe("text");

  await setInput(bankInput, "43k");
  await setInput(cashInput, "1.5tr");
  await click(
    [...dialog.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === "Lưu số dư",
    ),
  );
  await waitUntil(() => saved().walletBalances.bank === 43000);
  expect(saved().walletBalances).toEqual({ bank: 43000, cash: 1500000 });
  expect(balanceSection().textContent).toContain("43.000₫");

  const preserveCheckbox = balanceSection().querySelector('input[type="checkbox"]');
  expect(preserveCheckbox).not.toBeNull();
  expect(preserveCheckbox.checked).toBe(true);
  expect(balanceSection().textContent).toContain(
    "Giữ mốc số dư hiện tại khi kéo lịch sử lần đầu",
  );

  const syncRequests = [];
  let syncCall = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (url !== "/api/sepay-sync") throw new Error("Offline");
    syncRequests.push(options);
    syncCall += 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        transactions:
          syncCall === 1
            ? [
                {
                  id: "old-1",
                  amount_out: "20000.00",
                  accumulated: "0.00",
                  transaction_date: "2026-11-30 09:00:00",
                  transaction_content: "An sang",
                },
              ]
            : [
                {
                  id: "old-1",
                  amount_out: "20000.00",
                  accumulated: "0.00",
                  transaction_date: "2026-11-30 09:00:00",
                  transaction_content: "An sang",
                },
                {
                  id: "new-2",
                  amount_out: "15000.00",
                  accumulated: "0.00",
                  transaction_date: "2026-11-30 12:00:00",
                  transaction_content: "Tra da",
                },
              ],
      }),
    };
  });

  await click(
    [...balanceSection().querySelectorAll("button")].find((b) =>
      b.textContent.includes("Đồng bộ SePay"),
    ),
  );
  await setInput(
    balanceSection().querySelector('input[placeholder="Nhập khóa SEPAY_SYNC_KEY"]'),
    "test-key-1",
  );
  await click(balanceSection().querySelector('form button[type="submit"]'));
  await waitUntil(() => Boolean(saved().lastBankSyncAt));

  expect(syncRequests).toHaveLength(1);
  expect(saved().walletBalances.bank).toBe(43000);
  expect(saved().transactions).toHaveLength(1);
  expect(balanceSection().querySelector('input[type="checkbox"]')).toBeNull();

  // Second sync disables balance preservation automatically and deducts new expense
  await click(
    [...balanceSection().querySelectorAll("button")].find((b) =>
      b.textContent.includes("Đồng bộ SePay"),
    ),
  );
  await waitUntil(() => saved().transactions.length === 2);
  expect(saved().walletBalances.bank).toBe(28000);
});
