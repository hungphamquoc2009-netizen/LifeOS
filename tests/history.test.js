import { describe, expect, test } from "vitest";
import {
  buildDailySnapshots,
  buildHistoryCsv,
  buildHistoryTimeline,
  computeFilteredMetrics,
  computeHistorySummary,
  filterHistoryTimeline,
  formatHistoryDayHeading,
  groupHistoryByDate,
} from "../src/utils/historyTimeline.js";
import { createEmptyDailyLog } from "../src/utils/seedData.js";

describe("historyTimeline", () => {
  test("collects full domain details, builds daily snapshots, computes metrics, and exports CSV", () => {
    const dayToday = {
      ...createEmptyDailyLog(),
      focusMinutes: 50,
      focusByTag: { "tag-math": 50 },
      focusSessions: [
        {
          id: "fs-1",
          tagId: "tag-math",
          tagName: "Toán",
          color: "#3B82F6",
          minutes: 50,
          isComplete: true,
          xp: 50,
          coins: 15,
          completedAt: "2026-11-29T10:30:00",
          deadlineId: "dl-1",
        },
      ],
      sleepMinutes: 450,
      sleepStartAt: "2026-11-28T23:00:00",
      sleepEndAt: "2026-11-29T06:30:00",
      workouts: [
        {
          id: "wo-1",
          name: "Chống đẩy",
          value: 30,
          unit: "lần",
          loggedAt: "2026-11-29T07:15:00",
        },
      ],
      checkedInAt: "2026-11-29T07:00:00",
      completedHabitIds: ["habit-reading"],
      habitAwards: {
        "habit-reading": {
          title: "Đọc sách 15 phút",
          stat: "INT",
          day: "2026-11-29",
          xp: 10,
          coins: 5,
        },
      },
      supplements: { noon: true, evening: true },
      bedtimeChecklist: { phone: true, bag: false, alarm: true },
      xpEarned: 60,
      coinsEarned: 20,
      reflection: {
        energy: 4,
        highlight: "Hoàn thành bài tập lớn",
        savedAt: "2026-11-29T21:00:00",
      },
      review: {
        mood: 8,
        highlight: "Ôn xong chương 3",
        improvement: "Kiểm tra lại kết quả\nGhi riêng công thức dễ nhầm",
      },
    };

    const state = {
      profile: { currentStreak: 3, longestStreak: 7, totalXp: 150, coins: 40 },
      tags: [{ id: "tag-math", name: "Toán", stat: "INT", color: "#3B82F6" }],
      habits: [{ id: "habit-reading", title: "Đọc sách 15 phút" }],
      dailyLogs: {
        "2026-11-29": dayToday,
        "2026-11-20": { ...createEmptyDailyLog(), focusMinutes: 25 },
      },
      schedulePlans: [
        {
          id: "plan-1",
          title: "Họp nhóm",
          date: "2026-11-28",
          startTime: "14:00",
          endTime: "15:00",
          category: "work",
          repeat: "none",
          location: "Phòng B2",
          note: "Mang laptop",
          completed: true,
        },
        {
          id: "plan-2",
          title: "Đọc sách",
          date: "2026-11-01",
          category: "personal",
          repeat: "daily",
          completed: false,
          completedDates: ["2026-11-28", "2026-11-29"],
        },
      ],
      deadlines: [
        {
          id: "dl-1",
          title: "Báo cáo Giải tích",
          dueDate: "2026-11-30",
          priority: "high",
          subject: "Toán",
          note: "Nộp bản PDF",
          subtasks: [
            { id: "st-1", text: "Viết mở đầu", done: true },
            { id: "st-2", text: "Kiểm tra công thức", done: true },
          ],
          completed: true,
          completedAt: "2026-11-29T11:00:00",
        },
        {
          id: "dl-open",
          title: "Chưa nộp",
          dueDate: "2026-12-05",
          completed: false,
          completedAt: null,
        },
      ],
      examLogs: [
        {
          id: "ex-1",
          subject: "IELTS",
          title: "Reading Test 2",
          score: 8,
          maxScore: 9,
          dateKey: "2026-11-27",
          mistakeNote: "True/False",
        },
      ],
      transactions: [
        {
          id: "tx-1",
          type: "income",
          amount: 500000,
          category: "other",
          title: "Học bổng",
          dateKey: "2026-11-29",
          createdAt: "2026-11-29T09:00:00",
        },
      ],
      debts: [
        {
          id: "d-settled",
          direction: "borrowed",
          person: "An",
          amount: 100000,
          note: "Tiền xe",
          dateKey: "2026-11-25",
          settled: true,
          settledAt: "2026-11-28T16:00:00",
        },
        {
          id: "d-open",
          direction: "lent",
          person: "Bình",
          amount: 50000,
          dateKey: "2026-11-26",
          settled: false,
          settledAt: null,
        },
      ],
      recurringChores: [
        {
          id: "c-1",
          title: "Giặt chăn",
          intervalDays: 14,
          lastDoneDate: "2026-11-26",
          note: "Nước ấm",
        },
      ],
      redemptions: [
        {
          id: "r-1",
          title: "Xem phim",
          cost: 40,
          redeemedAt: "2026-11-24T20:00:00",
          dateKey: "2026-11-24",
        },
      ],
      vaultNotes: [
        {
          id: "vn-1",
          title: "Công thức Toán",
          content: "Đạo hàm và tích phân",
          url: "https://example.com/math",
          tag: "study",
          pinned: true,
          updatedAt: "2026-11-29T08:00:00",
        },
      ],
    };

    const entries = buildHistoryTimeline(state);

    const focusEntry = entries.find((e) => e.id === "focus-2026-11-29-fs-1");
    expect(focusEntry.metricLabel).toBe("50 phút");
    expect(focusEntry.metaItems.some((m) => m.value.includes("Báo cáo Giải tích"))).toBe(true);
    expect(focusEntry.metaItems.map(({ label }) => label)).toEqual([
      "Trạng thái", "Kết thúc lúc", "Deadline", "Môn/Nhóm",
    ]);

    const sleepEntry = entries.find((e) => e.id === "sleep-2026-11-29");
    expect(sleepEntry.metricLabel).toBe("7g 30p");
    expect(sleepEntry.metaItems.some((m) => m.value.includes("Đủ giấc"))).toBe(true);
    expect(sleepEntry.metaItems).toEqual(expect.arrayContaining([
      { label: "Đi ngủ", value: "23:00 · 28/11/2026" },
      { label: "Thức dậy", value: "06:30" },
    ]));

    const deadlineEntry = entries.find((e) => e.id === "deadline-dl-1");
    expect(deadlineEntry.metricLabel).toBe("Sớm 1 ngày");
    expect(deadlineEntry.noteText).toBe("Nộp bản PDF");
    expect(deadlineEntry.subtasks).toHaveLength(2);

    const planEntry = entries.find((e) => e.id === "plan-plan-1");
    expect(planEntry.noteText).toBe("Mang laptop");
    expect(planEntry.metaItems.some((m) => m.value === "Phòng B2")).toBe(true);

    const checkInEntry = entries.find((e) => e.id === "checkin-2026-11-29");
    expect(checkInEntry.detail).toContain("Đọc sách 15 phút");

    expect(entries.some((e) => e.id === "supp-2026-11-29")).toBe(true);
    const bedtime = entries.find((e) => e.id === "bedtime-2026-11-29");
    expect(bedtime.subtasks).toContainEqual({ id: "bag", text: "Soạn đồ cho ngày mai", done: false });
    const review = entries.find((e) => e.id === "review-2026-11-29");
    expect(review.notes).toEqual([
      { label: "Điểm sáng", text: "Ôn xong chương 3" },
      { label: "Cần cải thiện", text: "Kiểm tra lại kết quả\nGhi riêng công thức dễ nhầm" },
    ]);
    const note = entries.find((e) => e.id === "note-vn-1");
    expect(note.noteText).toBe("Đạo hàm và tích phân");
    expect(note.metaItems).toContainEqual({
      label: "Liên kết",
      value: "https://example.com/math",
      href: "https://example.com/math",
    });
    expect(entries.some((e) => e.id === "deadline-dl-open")).toBe(false);
    expect(entries.some((e) => e.id === "debt-d-open")).toBe(false);
    expect(entries.some((e) => e.id === "redeem-r-1")).toBe(false);

    const groups = groupHistoryByDate(entries);
    expect(groups[0].dateKey).toBe("2026-11-29");
    expect(formatHistoryDayHeading("2026-11-29", "2026-11-29")).toBe("Hôm nay · 29/11");
    expect(formatHistoryDayHeading("2026-11-28", "2026-11-29")).toBe("Hôm qua · 28/11");

    const ascEntries = filterHistoryTimeline(entries, { sortOrder: "asc" });
    expect(ascEntries[0].dateKey <= ascEntries[ascEntries.length - 1].dateKey).toBe(true);

    const searchByNote = filterHistoryTimeline(entries, {
      query: "mang laptop",
    });
    expect(searchByNote).toHaveLength(1);
    expect(searchByNote[0].id).toBe("plan-plan-1");

    const metrics = computeFilteredMetrics(entries);
    expect(metrics.focusMinutes).toBe(75);
    expect(metrics.incomeTotal).toBe(500000);
    expect(metrics.examCount).toBe(1);

    const snapshots = buildDailySnapshots(state, entries);
    expect(snapshots[0]).toMatchObject({
      dateKey: "2026-11-29",
      focusMinutes: 50,
      sleepMinutes: 450,
      supplementsCount: 2,
      bedtimeCount: 2,
      checkedIn: true,
      energy: 4,
      highlight: "Hoàn thành bài tập lớn",
    });
    expect(snapshots[0].completedHabits).toContain("Đọc sách 15 phút");

    const summary = computeHistorySummary(entries, state);
    expect(summary.topFocusTags[0]).toMatchObject({ name: "Toán", minutes: 50 });
    expect(summary.examStatsBySubject[0]).toMatchObject({ subject: "IELTS", count: 1 });
    expect(summary.settledDebtsCount).toBe(1);

    const csv = buildHistoryCsv(entries.slice(0, 2));
    expect(csv.startsWith("\uFEFFNgày,Giờ,Nhóm,Loại,Tiêu đề,Giá trị,Chi tiết,Ghi chú")).toBe(true);
  });

  test("shows completed activities while hiding legacy rewards and shield-only days", () => {
    const state = {
      profile: { currentStreak: 2, longestStreak: 4, streakFreezes: 1, totalXp: 120, coins: 35 },
      stats: { INT: 60, STR: 40, DIS: 20 },
      tags: [],
      habits: [{ id: "h-1", title: "Thiền 10 phút" }],
      tasks: [
        {
          id: "t-1",
          title: "Dọn bàn học",
          stat: "DIS",
          completed: true,
          completedAt: "2026-11-28T14:20:00",
          completedDateKey: "2026-11-28",
          difficulty: "easy",
        },
      ],
      transactions: [
        {
          id: "tx-study",
          type: "expense",
          amount: 120000,
          category: "study",
          title: "Mua sách",
          dateKey: "2026-11-28",
          createdAt: "2026-11-28T10:00:00",
        },
      ],
      redemptions: [
        {
          id: "red-shield",
          title: "Khiên Streak Freeze",
          cost: 100,
          redeemedAt: "2026-11-27T18:00:00",
          dateKey: "2026-11-27",
          isStreakFreeze: true,
        },
      ],
      dailyLogs: {
        "2026-11-28": {
          ...createEmptyDailyLog(),
          focusMinutes: 45,
          focusByTag: { "deleted-tag": 30 },
          focusSessions: [
            {
              id: "fs-del",
              tagId: "deleted-tag",
              tagName: "Hóa học",
              color: "#10B981",
              minutes: 30,
              isComplete: true,
              xp: 30,
              coins: 10,
              completedAt: "2026-11-28T09:00:00",
            },
          ],
          workouts: [
            { id: "w-1", name: "Hít đất", value: 25, unit: "lần", loggedAt: "2026-11-28T07:00:00" },
          ],
          completedHabitIds: ["h-1"],
          habitAwards: {
            "h-1": { title: "Thiền 10 phút", stat: "DIS", day: "2026-11-28", xp: 15, coins: 10 },
          },
          completedTaskIds: ["t-1"],
          taskAwards: {
            "t-1": { title: "Dọn bàn học", stat: "DIS", day: "2026-11-28", xp: 15, coins: 10 },
          },
          waterCups: 8,
          waterRewarded: true,
          xpEarned: 60,
          coinsEarned: 30,
          review: {
            mood: 9,
            highlight: "Tập trung tốt",
            improvement: "Ngủ sớm hơn",
            savedAt: "2026-11-28T22:15:00",
          },
        },
        "2026-11-27": {
          ...createEmptyDailyLog(),
          protected: true,
          workouts: [
            { id: "w-2", name: "Hít đất", value: 35, unit: "lần", loggedAt: "2026-11-27T07:30:00" },
          ],
        },
        "2026-11-26": {
          ...createEmptyDailyLog(),
          protected: true,
        },
      },
    };

    const entries = buildHistoryTimeline(state);

    const habitsOnly = entries.find((e) => e.id === "habits-2026-11-28");
    expect(habitsOnly.subtasks).toEqual([
      { id: "h-1", text: "Thiền 10 phút", done: true },
    ]);
    expect(habitsOnly.metaItems).toEqual([]);
    expect(entries.some((e) => e.id.startsWith("shield-"))).toBe(false);

    // Completed task & water intake appear with metadata
    const taskEntry = entries.find((e) => e.id === "task-2026-11-28-t-1");
    expect(taskEntry.metricLabel).toBe("Hoàn thành");
    expect(taskEntry.metaItems).toEqual([
      { label: "Hoàn thành lúc", value: "14:20" },
      { label: "Độ khó", value: "Dễ" },
    ]);
    expect(entries.find((e) => e.id === "water-2026-11-28")?.metricLabel).toBe("8 cốc");

    // Unaccounted legacy focus remainder reconciles total minutes
    expect(entries.find((e) => e.id === "focus-legacy-2026-11-28")?.focusMinutes).toBe(15);

    // Review uses savedAt and search matches multi-section notes
    const review = entries.find((e) => e.id === "review-2026-11-28");
    expect(review.timeLabel).toBe("22:15");
    expect(review.metaItems).toContainEqual({ label: "Lưu lúc", value: "22:15" });
    expect(filterHistoryTimeline(entries, { query: "tap trung tot" }).some((e) => e.id === "review-2026-11-28")).toBe(true);

    // Workout PR detection across multiple sessions
    const prWorkout = entries.find((e) => e.id === "workout-2026-11-27-w-2");
    expect(prWorkout.detail).toContain("Kỷ lục cá nhân");
    expect(prWorkout.metaItems).toContainEqual({ label: "Tổng số buổi", value: "2 buổi" });

    expect(entries.some((e) => e.id === "redeem-red-shield")).toBe(false);

    // Deleted tag resolves cleanly in snapshots & summary
    const snapshots = buildDailySnapshots(state, entries);
    expect(snapshots.map((snapshot) => snapshot.dateKey)).toEqual([
      "2026-11-28", "2026-11-27",
    ]);
    expect(snapshots[0]).toMatchObject({
      dateKey: "2026-11-28",
      mood: 9,
      improvement: "Ngủ sớm hơn",
      waterCups: 8,
    });
    expect(snapshots[0].focusByTag[0].name).toBe("Hóa học");
    expect(snapshots[0].completedTasks).toEqual(["Dọn bàn học"]);

    const summary = computeHistorySummary(entries, state);
    expect(summary.topFocusTags[0]).toMatchObject({ name: "Hóa học", minutes: 30 });
    expect(summary.topExpenseCategories[0]).toMatchObject({ label: "Học tập", amount: 120000, percent: 100 });
    expect(summary.netBalance).toBe(-120000);

    const reviewCsv = buildHistoryCsv([review]);
    expect(reviewCsv).toContain("Điểm sáng: Tập trung tốt | Cần cải thiện: Ngủ sớm hơn");
  });
});
