import {
  addDaysToKey,
  diffDaysBetweenKeys,
  formatDateKey,
  formatDisplayDate,
  getWeekdayShort,
  parseDateKey,
} from "./dateUtils.js";
import { FINANCE_CATEGORY_LABELS } from "./financeStats.js";
import { TASK_REWARDS } from "./gameMath.js";
import { IELTS_SKILLS } from "./ieltsStats.js";
import { isDateKey, isRecurringFrequency } from "./scheduleUtils.js";
import { BEDTIME_STEPS } from "./seedData.js";
import { computeDailyDiscipline, computeDisciplineOverview } from "./discipline.js";
import { getWorkoutRecords, normalizeWorkoutKey } from "./workoutStats.js";

export const HISTORY_CATEGORIES = [
  { key: "all", label: "Tất cả" },
  { key: "focus", label: "Tập trung" },
  { key: "body", label: "Ngủ & Tập" },
  { key: "plan", label: "Kế hoạch" },
  { key: "exam", label: "Luyện đề" },
  { key: "finance", label: "Tài chính" },
  { key: "daily", label: "Hằng ngày" },
  { key: "notes", label: "Kho ghi chú" },
];

const PLAN_CATEGORY_LABELS = {
  study: "Học tập",
  work: "Công việc",
  personal: "Cá nhân",
  health: "Sức khỏe",
  other: "Khác",
};

const REPEAT_LABELS = {
  daily: "Hằng ngày",
  weekly: "Hằng tuần",
  monthly: "Hằng tháng",
};

const PRIORITY_LABELS = {
  high: "Ưu tiên Cao",
  medium: "Ưu tiên Trung bình",
  low: "Ưu tiên Thấp",
};

const VAULT_TAG_LABELS = {
  study: "Học tập",
  idea: "Ý tưởng",
  watch: "Phim/Sách",
  doc: "Tài liệu",
  other: "Khác",
};

const pad2 = (n) => String(n).padStart(2, "0");

export function normalizeHistoryQuery(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

export function formatMoney(amount) {
  return `${Number(amount || 0).toLocaleString("vi-VN")}₫`;
}

export function formatHistoryDuration(minutes) {
  const safe = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h}g ${m}p`;
}

function parseTimeInfo(isoValue, fallbackDateKey) {
  const parsed = isoValue ? Date.parse(isoValue) : NaN;
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    return {
      sortMs: parsed,
      timeLabel: `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`,
      localDateKey: formatDateKey(dt),
    };
  }
  const fallbackMs = isDateKey(fallbackDateKey)
    ? parseDateKey(fallbackDateKey).getTime()
    : 0;
  return {
    sortMs: fallbackMs,
    timeLabel: "",
    localDateKey: fallbackDateKey || "",
  };
}

function formatClockOnly(isoValue) {
  return parseTimeInfo(isoValue).timeLabel;
}

function timeItem(label, info, dateKey) {
  const { timeLabel, localDateKey } = info;
  const value =
    timeLabel &&
    (localDateKey === dateKey
      ? timeLabel
      : `${timeLabel} · ${formatDisplayDate(localDateKey)}`);
  return { label, value };
}

export function formatHistoryDayHeading(dateKey, todayKey) {
  if (!isDateKey(dateKey)) return dateKey || "";
  if (todayKey && dateKey === todayKey) {
    return `Hôm nay · ${formatDisplayDate(dateKey, true)}`;
  }
  if (todayKey && diffDaysBetweenKeys(dateKey, todayKey) === 1) {
    return `Hôm qua · ${formatDisplayDate(dateKey, true)}`;
  }
  return `${getWeekdayShort(dateKey)}, ${formatDisplayDate(dateKey)}`;
}

function buildTagMap(state = {}) {
  const tagMap = new Map((state.tags || []).map((tag) => [tag.id, tag]));
  for (const log of Object.values(state.dailyLogs || {})) {
    for (const session of log?.focusSessions || []) {
      if (!session?.tagId) continue;
      const existing = tagMap.get(session.tagId);
      if (!existing) {
        tagMap.set(session.tagId, {
          id: session.tagId,
          name: session.tagName || session.tagId,
          color: session.color || "#7c3aed",
        });
      } else if (!existing.name && session.tagName) {
        tagMap.set(session.tagId, { ...existing, name: session.tagName });
      }
    }
  }
  return tagMap;
}

function makeEntry({
  id,
  category,
  typeLabel,
  dateKey,
  timeLabel = "",
  sortMs = 0,
  timestamp,
  title,
  detailTitle = title,
  metricLabel = "",
  metricTitle,
  detail = "",
  noteText = "",
  notes = noteText ? [{ label: "Ghi chú", text: noteText }] : [],
  metaItems = [],
  subtasks = [],
  checklistTitle = "Các bước thực hiện",
  accentColor = "",
  tone = "zinc",
  focusMinutes = 0,
  sleepMinutes = 0,
  hasSleep = false,
  workoutCount = 0,
  expenseAmount = 0,
  incomeAmount = 0,
  examScore10 = null,
  navTab = "home",
  navSubTab = null,
}) {
  return {
    id,
    category,
    typeLabel,
    dateKey,
    timeLabel,
    sortMs,
    ...(timestamp === undefined ? {} : { timestamp }),
    title,
    detailTitle,
    metricLabel,
    metricTitle,
    detail,
    noteText,
    notes,
    metaItems: metaItems.filter(({ value }) => value != null && value !== ""),
    subtasks,
    checklistTitle,
    accentColor,
    tone,
    focusMinutes,
    sleepMinutes,
    hasSleep,
    workoutCount,
    expenseAmount,
    incomeAmount,
    examScore10,
    navTab,
    navSubTab,
  };
}

/**
 * Collect and normalize all historical records from LifeOS state into a single
 * detailed, reverse-chronological timeline without modifying store data.
 */
export function buildHistoryTimeline(state = {}, { hideVault = false } = {}) {
  const entries = [];
  const tagMap = buildTagMap(state);
  const habitMap = new Map((state.habits || []).map((h) => [h.id, h]));
  const taskMap = new Map((state.tasks || []).map((t) => [t.id, t]));
  const deadlineMap = new Map(
    (state.deadlines || []).map((dl) => [dl.id, dl]),
  );
  const workoutRecords = new Map(
    getWorkoutRecords(state.dailyLogs).map((rec) => [rec.key, rec]),
  );
  const emittedTaskIds = new Set();

  for (const [dateKey, log] of Object.entries(state.dailyLogs || {})) {
    if (!log || !isDateKey(dateKey)) continue;

    if (log.ielts) {
      const { skills, note, source, loggedAt } = log.ielts;
      const labels = skills
        .map((id) => IELTS_SKILLS.find((skill) => skill.id === id)?.label)
        .filter(Boolean);
      const info = parseTimeInfo(loggedAt, dateKey);
      const { timeLabel, sortMs } = info;
      entries.push(makeEntry({
        id: `ielts-${dateKey}`,
        category: "daily",
        typeLabel: "Học IELTS",
        tone: "sky",
        dateKey,
        timestamp: loggedAt,
        timeLabel,
        sortMs,
        title: labels.length ? `IELTS · ${labels.join(", ")}` : "Đã học IELTS",
        detail: note || (source === "auto"
          ? "Tự động ghi nhận từ phiên học/luyện đề" : "Đánh dấu hoàn thành"),
        noteText: note,
        notes: note ? [{ label: "Ghi chú buổi học", text: note }] : [],
        metaItems: [
          {
            label: "Kỹ năng đã ôn",
            value: labels.length ? labels.join(", ") : "Chưa chọn cụ thể",
          },
          {
            label: "Nguồn ghi nhận",
            value: source === "auto" ? "Tự động" : "Thủ công",
          },
          timeItem("Ghi nhận lúc", info, dateKey),
        ],
        metricTitle: "Kỹ năng",
        metricLabel: labels.length ? `${labels.length} kỹ năng` : "Đã học",
        navTab: "train",
        navSubTab: "ielts",
      }));
    }

    for (const item of log.abortedFocusSessions || []) {
      const { timeLabel, sortMs } = parseTimeInfo(item.abortedAt, dateKey);
      entries.push(makeEntry({
        id: `abort-${dateKey}-${item.id}`,
        category: "focus", typeLabel: "Phá phiên", tone: "rose",
        dateKey, timeLabel, sortMs, title: item.tagName || "Tập trung",
        metricLabel: item.mode === "stopwatch"
          ? `${item.minutesElapsed}p` : `${item.minutesElapsed}/${item.plannedMinutes}p`,
        detail: `Lý do: ${item.reason}`, navTab: "train", navSubTab: "focus",
      }));
    }
    for (const item of log.droppedTasks || []) {
      const { timeLabel, sortMs } = parseTimeInfo(item.droppedAt, dateKey);
      entries.push(makeEntry({
        id: `drop-${dateKey}-${item.id}`,
        category: "plan", typeLabel: "Bỏ việc", tone: "rose",
        dateKey, timeLabel, sortMs, title: item.title, metricLabel: "Hủy bỏ",
        detail: `Lý do: ${item.reason}`, navTab: "home",
      }));
    }
    const sessions = log.focusSessions || [];
    const sessionMinutesSum = sessions.reduce(
      (sum, item) => sum + (item.minutes || 0),
      0,
    );
    if (sessions.length > 0) {
      for (const session of sessions) {
        const info = parseTimeInfo(session.completedAt, dateKey);
        const tag = tagMap.get(session.tagId);
        const tagName = session.tagName || tag?.name || "Tập trung";
        const linkedDl = session.deadlineId
          ? deadlineMap.get(session.deadlineId)
          : null;
        const statusText = session.isComplete ? "Hoàn thành" : "Dừng sớm";
        const metaItems = [
          { label: "Trạng thái", value: statusText },
          timeItem("Kết thúc lúc", info, dateKey),
        ];
        if (linkedDl) {
          metaItems.push({ label: "Deadline", value: linkedDl.title });
          if (linkedDl.subject) {
            metaItems.push({ label: "Môn/Nhóm", value: linkedDl.subject });
          }
        }
        entries.push(
          makeEntry({
            id: `focus-${dateKey}-${session.id}`,
            category: "focus",
            typeLabel: "Tập trung",
            dateKey,
            timeLabel: info.timeLabel,
            sortMs: info.sortMs,
            title: tagName,
            metricLabel: formatHistoryDuration(session.minutes),
            metricTitle: "Thời lượng",
            detail: `${statusText}${linkedDl ? ` · ${linkedDl.title}` : ""}`,
            metaItems,
            accentColor: session.color || tag?.color || "",
            tone: "violet",
            focusMinutes: session.minutes || 0,
            navTab: "train",
            navSubTab: "focus",
          }),
        );
      }
    }
    const unaccountedFocus =
      sessions.length === 0
        ? log.focusMinutes || 0
        : Math.max(0, (log.focusMinutes || 0) - sessionMinutesSum);
    if (unaccountedFocus > 0) {
      const info = parseTimeInfo(null, dateKey);
      entries.push(
        makeEntry({
          id: sessions.length === 0 ? `focus-sum-${dateKey}` : `focus-legacy-${dateKey}`,
          category: "focus",
          typeLabel: "Tập trung",
          dateKey,
          sortMs: info.sortMs,
          title:
            sessions.length === 0
              ? "Tổng thời gian tập trung"
              : "Thời gian tập trung bổ sung",
          metricLabel: formatHistoryDuration(unaccountedFocus),
          metricTitle: "Thời lượng trong ngày",
          detail: "Tổng hợp trong ngày",
          metaItems:
            sessions.length === 0
              ? Object.entries(log.focusByTag || {})
                  .filter(([, minutes]) => minutes > 0)
                  .map(([tagId, minutes]) => ({
                    label: tagMap.get(tagId)?.name || tagId,
                    value: formatHistoryDuration(minutes),
                  }))
              : [],
          tone: "violet",
          focusMinutes: unaccountedFocus,
          navTab: "train",
          navSubTab: "focus",
        }),
      );
    }

    for (const workout of log.workouts || []) {
      const info = parseTimeInfo(workout.loggedAt, dateKey);
      const record = workoutRecords.get(
        normalizeWorkoutKey(workout.name, workout.unit),
      );
      const hasMultipleSessions = record && record.count > 1;
      const isPersonalBest = hasMultipleSessions && workout.value === record.maxValue;
      const metaItems = [timeItem("Giờ ghi nhận", info, dateKey)];
      if (hasMultipleSessions) {
        metaItems.push({ label: "Tổng số buổi", value: `${record.count} buổi` });
        metaItems.push({
          label: "Mức cao nhất",
          value: `${record.maxValue} ${workout.unit}`,
        });
      }
      entries.push(
        makeEntry({
          id: `workout-${dateKey}-${workout.id}`,
          category: "body",
          typeLabel: "Vận động",
          dateKey,
          timeLabel: info.timeLabel,
          sortMs: info.sortMs,
          title: workout.name,
          metricLabel: `${workout.value} ${workout.unit}`,
          metricTitle: "Khối lượng tập",
          detail: isPersonalBest ? "Ghi nhận buổi tập · Kỷ lục cá nhân" : "Ghi nhận buổi tập",
          metaItems,
          tone: "emerald",
          workoutCount: 1,
          navTab: "train",
          navSubTab: "body",
        }),
      );
    }

    if ((log.sleepMinutes || 0) > 0 || log.sleepEndAt) {
      const info = parseTimeInfo(log.sleepEndAt, dateKey);
      const startInfo = parseTimeInfo(log.sleepStartAt);
      const windowText =
        startInfo.timeLabel && info.timeLabel
          ? `${startInfo.timeLabel} → ${info.timeLabel}`
          : "";
      const quality =
        log.sleepMinutes >= 420 && log.sleepMinutes <= 540
          ? "Đủ giấc (7–9g)"
          : log.sleepMinutes > 540
            ? "Ngủ nhiều (>9g)"
            : log.sleepMinutes > 0
              ? "Ngủ ngắn (<7g)"
              : "";
      entries.push(
        makeEntry({
          id: `sleep-${dateKey}`,
          category: "body",
          typeLabel: "Giấc ngủ",
          dateKey,
          timeLabel: info.timeLabel,
          sortMs: info.sortMs,
          title: "Giấc ngủ ngày",
          metricLabel:
            log.sleepMinutes > 0
              ? formatHistoryDuration(log.sleepMinutes)
              : "Đã ghi",
          metricTitle: log.sleepMinutes > 0 ? "Thời lượng ngủ" : "Trạng thái",
          detail: windowText || quality || "Theo dõi giấc ngủ",
          metaItems: [
            timeItem("Đi ngủ", startInfo, dateKey),
            timeItem("Thức dậy", info, dateKey),
            { label: "Đánh giá", value: quality },
          ],
          tone: "sky",
          sleepMinutes: log.sleepMinutes || 0,
          hasSleep: true,
          navTab: "train",
          navSubTab: "body",
        }),
      );
    }

    const completedHabits = (log.completedHabitIds || []).map((id) => ({
      id,
      text: log.habitAwards?.[id]?.title || habitMap.get(id)?.title || id,
      done: true,
    }));

    if (log.checkedInAt) {
      const info = parseTimeInfo(log.checkedInAt, dateKey);
      entries.push(
        makeEntry({
          id: `checkin-${dateKey}`,
          category: "daily",
          typeLabel: "Điểm danh",
          dateKey,
          timeLabel: info.timeLabel,
          sortMs: info.sortMs,
          title: "Điểm danh ngày",
          metricLabel: completedHabits.length
            ? `${completedHabits.length} thói quen`
            : "Đã điểm danh",
          metricTitle: completedHabits.length ? "Đã hoàn thành" : "Trạng thái",
          detail: completedHabits.length
            ? `Hoàn thành: ${completedHabits.map(({ text }) => text).join(", ")}`
            : "Hoàn tất điểm danh hằng ngày",
          metaItems: [timeItem("Giờ điểm danh", info, dateKey)],
          subtasks: completedHabits,
          checklistTitle: "Thói quen đã hoàn thành",
          tone: "amber",
          navTab: "home",
          navSubTab: null,
        }),
      );
    } else if (completedHabits.length > 0) {
      const info = parseTimeInfo(null, dateKey);
      entries.push(
        makeEntry({
          id: `habits-${dateKey}`,
          category: "daily",
          typeLabel: "Thói quen",
          dateKey,
          sortMs: info.sortMs,
          title: "Thói quen trong ngày",
          metricLabel: `${completedHabits.length} thói quen`,
          metricTitle: "Đã hoàn thành",
          detail: `Hoàn thành: ${completedHabits.map(({ text }) => text).join(", ")}`,
          subtasks: completedHabits,
          checklistTitle: "Thói quen đã hoàn thành",
          tone: "amber",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }

    for (const taskId of log.completedTaskIds || []) {
      emittedTaskIds.add(taskId);
      const task = taskMap.get(taskId);
      const award = log.taskAwards?.[taskId];
      const info = parseTimeInfo(task?.completedAt, dateKey);
      const title = award?.title || task?.title || taskId;
      const metaItems = [timeItem("Hoàn thành lúc", info, dateKey)];
      if (task?.difficulty && TASK_REWARDS[task.difficulty]?.label) {
        metaItems.push({
          label: "Độ khó",
          value: TASK_REWARDS[task.difficulty].label,
        });
      }

      entries.push(
        makeEntry({
          id: `task-${dateKey}-${taskId}`,
          category: "daily",
          typeLabel: "Nhiệm vụ",
          dateKey,
          timeLabel: info.timeLabel,
          sortMs: info.sortMs,
          title,
          metricLabel: "Hoàn thành",
          metricTitle: "Trạng thái",
          detail: "Đã hoàn thành nhiệm vụ",
          metaItems,
          tone: "emerald",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }

    if ((log.waterCups || 0) > 0) {
      const info = parseTimeInfo(null, dateKey);
      entries.push(
        makeEntry({
          id: `water-${dateKey}`,
          category: "daily",
          typeLabel: "Uống nước",
          dateKey,
          sortMs: info.sortMs,
          title: "Theo dõi uống nước",
          metricLabel: `${log.waterCups} cốc`,
          metricTitle: "Lượng nước",
          detail: log.waterRewarded
            ? "Đã đạt mục tiêu uống nước trong ngày"
            : "Ghi nhận lượng nước trong ngày",
          metaItems: log.waterRewarded
            ? [{ label: "Mục tiêu", value: "Đã đạt" }]
            : [],
          tone: "sky",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }

    const tookNoon = Boolean(log.supplements?.noon);
    const tookEvening = Boolean(log.supplements?.evening);
    if (tookNoon || tookEvening) {
      const info = parseTimeInfo(null, dateKey);
      const slots = [tookNoon ? "Trưa" : null, tookEvening ? "Tối" : null].filter(
        Boolean,
      );
      entries.push(
        makeEntry({
          id: `supp-${dateKey}`,
          category: "daily",
          typeLabel: "Vi chất",
          dateKey,
          sortMs: info.sortMs,
          title: "Uống vi chất",
          metricLabel: `${slots.length}/2 cữ`,
          metricTitle: "Đã uống",
          detail: `Đã uống buổi: ${slots.join(" & ")}`,
          subtasks: [
            { id: "noon", text: "Buổi trưa", done: tookNoon },
            { id: "evening", text: "Buổi tối", done: tookEvening },
          ],
          checklistTitle: "Các cữ trong ngày",
          tone: "emerald",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }

    const bedtimeSteps = Object.entries(BEDTIME_STEPS).map(([id, text]) => ({
      id,
      text,
      done: Boolean(log.bedtimeChecklist?.[id]),
    }));
    const doneBedtime = bedtimeSteps.filter(({ done }) => done);
    if (doneBedtime.length > 0) {
      const info = parseTimeInfo(null, dateKey);
      entries.push(
        makeEntry({
          id: `bedtime-${dateKey}`,
          category: "daily",
          typeLabel: "Trước ngủ",
          dateKey,
          sortMs: info.sortMs,
          title: "Chuẩn bị đi ngủ",
          metricLabel: `${doneBedtime.length}/${bedtimeSteps.length} bước`,
          metricTitle: "Đã hoàn thành",
          detail: doneBedtime.map(({ text }) => text).join(" · "),
          subtasks: bedtimeSteps,
          checklistTitle: "Các bước trước khi ngủ",
          tone: "sky",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }

    if (log.reflection) {
      const info = parseTimeInfo(log.reflection.savedAt, dateKey);
      const highlight = (log.reflection.highlight || "").trim();
      entries.push(
        makeEntry({
          id: `reflection-${dateKey}`,
          category: "daily",
          typeLabel: "Điểm sáng",
          dateKey,
          timeLabel: info.timeLabel,
          sortMs: info.sortMs,
          title: highlight || "Tổng kết cuối ngày",
          detailTitle: "Điểm sáng trong ngày",
          metricLabel: `${log.reflection.energy}/5 năng lượng`,
          metricTitle: "Mức tự đánh giá",
          detail: `Ghi nhận năng lượng mức ${log.reflection.energy}/5`,
          noteText: highlight || "",
          notes: highlight ? [{ label: "Điểm sáng", text: highlight }] : [],
          metaItems: [timeItem("Lưu lúc", info, dateKey)],
          tone: "amber",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }

    if (log.review) {
      const info = parseTimeInfo(log.review.savedAt, dateKey);
      const highlight = (log.review.highlight || "").trim();
      const improve = (log.review.improvement || "").trim();
      entries.push(
        makeEntry({
          id: `review-${dateKey}`,
          category: "daily",
          typeLabel: "Tổng kết",
          dateKey,
          timeLabel: info.timeLabel,
          sortMs: info.sortMs,
          title: highlight || "Tổng kết ngày",
          detailTitle: "Tổng kết ngày",
          metricLabel: `Tâm trạng ${log.review.mood}/10`,
          metricTitle: "Mức tự đánh giá",
          detail: highlight || "Ghi chú cuối ngày",
          noteText: improve ? `Cần cải thiện: ${improve}` : "",
          notes: [
            { label: "Điểm sáng", text: highlight },
            { label: "Cần cải thiện", text: improve },
          ].filter(({ text }) => text),
          metaItems: [timeItem("Lưu lúc", info, dateKey)],
          tone: "amber",
          navTab: "home",
          navSubTab: null,
        }),
      );
    }
  }

  for (const task of state.tasks || []) {
    if (!task.completed || emittedTaskIds.has(task.id)) continue;
    const info = parseTimeInfo(task.completedAt, task.completedDateKey);
    const dateKey = isDateKey(task.completedDateKey)
      ? task.completedDateKey
      : info.localDateKey;
    if (!isDateKey(dateKey)) continue;
    const metaItems = [timeItem("Hoàn thành lúc", info, dateKey)];
    if (task.difficulty && TASK_REWARDS[task.difficulty]?.label) {
      metaItems.push({
        label: "Độ khó",
        value: TASK_REWARDS[task.difficulty].label,
      });
    }
    entries.push(
      makeEntry({
        id: `task-${dateKey}-${task.id}`,
        category: "daily",
        typeLabel: "Nhiệm vụ",
        dateKey,
        timeLabel: info.timeLabel,
        sortMs: info.sortMs,
        title: task.title,
        metricLabel: "Hoàn thành",
        metricTitle: "Trạng thái",
        detail: "Đã hoàn thành nhiệm vụ",
        metaItems,
        tone: "emerald",
        navTab: "home",
        navSubTab: null,
      }),
    );
  }

  for (const plan of state.schedulePlans || []) {
    const recurring = isRecurringFrequency(plan.repeat);
    const catLabel = PLAN_CATEGORY_LABELS[plan.category] || "Kế hoạch";
    const timeRange = plan.startTime
      ? plan.endTime
        ? `${plan.startTime}–${plan.endTime}`
        : plan.startTime
      : "Cả ngày";
    const metaItems = [
      { label: "Trạng thái", value: "Đã hoàn thành" },
      { label: "Phân loại", value: catLabel },
      { label: "Địa điểm", value: plan.location || "" },
    ];
    if (recurring) {
      metaItems.push({ label: "Lặp lại", value: REPEAT_LABELS[plan.repeat] });
    }

    if (recurring) {
      for (const completedDate of plan.completedDates || []) {
        if (!isDateKey(completedDate)) continue;
        const info = parseTimeInfo(null, completedDate);
        entries.push(
          makeEntry({
            id: `plan-${plan.id}-${completedDate}`,
            category: "plan",
            typeLabel: "Kế hoạch",
            dateKey: completedDate,
            timeLabel: plan.startTime || "",
            sortMs: info.sortMs,
            title: plan.title,
            metricLabel: timeRange,
            metricTitle: "Giờ dự kiến",
            detail: `${catLabel} · ${REPEAT_LABELS[plan.repeat] || "Lặp lại"}${plan.location ? ` · ${plan.location}` : ""}`,
            noteText: plan.note || "",
            metaItems,
            tone: "violet",
            navTab: "schedule",
            navSubTab: "day",
          }),
        );
      }
    } else if (plan.completed && isDateKey(plan.date)) {
      const info = parseTimeInfo(null, plan.date);
      entries.push(
        makeEntry({
          id: `plan-${plan.id}`,
          category: "plan",
          typeLabel: "Kế hoạch",
          dateKey: plan.date,
          timeLabel: plan.startTime || "",
          sortMs: info.sortMs,
          title: plan.title,
          metricLabel: timeRange,
          metricTitle: "Giờ dự kiến",
          detail: `${catLabel}${plan.location ? ` · ${plan.location}` : ""}`,
          noteText: plan.note || "",
          metaItems,
          tone: "violet",
          navTab: "schedule",
          navSubTab: "day",
        }),
      );
    }
  }

  for (const dl of state.deadlines || []) {
    if (!dl.completed) continue;
    const info = parseTimeInfo(dl.completedAt, dl.dueDate);
    const dateKey = isDateKey(info.localDateKey)
      ? info.localDateKey
      : dl.dueDate;
    if (!isDateKey(dateKey)) continue;

    const delta = info.timeLabel && isDateKey(dl.dueDate)
      ? diffDaysBetweenKeys(dateKey, dl.dueDate)
      : null;
    const timeliness =
      delta === null
        ? "Đã hoàn thành"
        : delta > 0
          ? `Sớm ${delta} ngày`
          : delta === 0
            ? "Đúng hạn"
            : `Trễ ${Math.abs(delta)} ngày`;
    const subtasks = (dl.subtasks || []).map((step) => ({
      id: step.id,
      text: step.text,
      done: Boolean(step.done),
    }));
    const doneSteps = subtasks.filter((s) => s.done).length;
    const metaItems = [
      { label: "Độ ưu tiên", value: PRIORITY_LABELS[dl.priority] || "Trung bình" },
      timeItem("Hoàn thành lúc", info, dateKey),
    ];
    if (dl.subject) metaItems.push({ label: "Môn/Nhóm", value: dl.subject });
    if (dl.dueDate) {
      metaItems.push({
        label: "Hạn nộp",
        value: formatDisplayDate(dl.dueDate),
      });
    }
    if (subtasks.length > 0) {
      metaItems.push({
        label: "Các bước",
        value: `${doneSteps}/${subtasks.length} bước`,
      });
    }

    entries.push(
      makeEntry({
        id: `deadline-${dl.id}`,
        category: "plan",
        typeLabel: "Deadline",
        dateKey,
        timeLabel: info.timeLabel,
        sortMs: info.sortMs,
        title: dl.title,
        metricLabel: timeliness,
        metricTitle: "Trạng thái",
        detail: `${dl.subject ? `${dl.subject} · ` : ""}Hạn ${formatDisplayDate(dl.dueDate, true)}${subtasks.length ? ` · ${doneSteps}/${subtasks.length} bước` : ""}`,
        noteText: dl.note || "",
        metaItems,
        subtasks,
        tone: "emerald",
        navTab: "schedule",
        navSubTab: "deadlines",
      }),
    );
  }

  for (const exam of state.examLogs || []) {
    if (!isDateKey(exam.dateKey)) continue;
    const info = parseTimeInfo(null, exam.dateKey);
    const pct =
      exam.maxScore > 0 ? Math.round((exam.score / exam.maxScore) * 100) : 0;
    const score10 =
      exam.maxScore > 0
        ? Math.round((exam.score / exam.maxScore) * 100) / 10
        : null;
    const metaItems = [
      { label: "Môn học", value: exam.subject },
      { label: "Tỷ lệ điểm", value: `${pct}%` },
    ];
    if (exam.maxScore !== 10 && score10 !== null) {
      metaItems.push({ label: "Quy đổi", value: `${score10}/10` });
    }
    entries.push(
      makeEntry({
        id: `exam-${exam.id}`,
        category: "exam",
        typeLabel: "Luyện đề",
        dateKey: exam.dateKey,
        sortMs: info.sortMs,
        title: `${exam.subject}: ${exam.title}`,
        metricLabel: `${exam.score}/${exam.maxScore}`,
        metricTitle: "Điểm bài làm",
        detail: `Đạt ${pct}%${exam.maxScore !== 10 && score10 !== null ? ` (~${score10}/10)` : ""}`,
        noteText: exam.mistakeNote
          ? `Lỗi sai cần tránh: ${exam.mistakeNote}`
          : "",
        notes: exam.mistakeNote
          ? [{ label: "Lỗi sai cần tránh", text: exam.mistakeNote }]
          : [],
        metaItems,
        tone: "sky",
        examScore10: score10,
        navTab: "train",
        navSubTab: "exams",
      }),
    );
  }

  for (const tx of (hideVault ? [] : state.transactions || [])) {
    if (!isDateKey(tx.dateKey)) continue;
    const info = parseTimeInfo(tx.createdAt, tx.dateKey);
    const isIncome = tx.type === "income";
    const catLabel =
      FINANCE_CATEGORY_LABELS[tx.category] || FINANCE_CATEGORY_LABELS.other;
    entries.push(
      makeEntry({
        id: `tx-${tx.id}`,
        category: "finance",
        typeLabel: isIncome ? "Thu" : "Chi",
        dateKey: tx.dateKey,
        timeLabel: info.localDateKey === tx.dateKey ? info.timeLabel : "",
        sortMs: info.sortMs,
        title: tx.title,
        metricLabel: `${isIncome ? "+" : "-"}${formatMoney(tx.amount)}`,
        metricTitle: isIncome ? "Số tiền thu" : "Số tiền chi",
        detail: `${catLabel} · ${isIncome ? "Khoản thu" : "Khoản chi"}`,
        metaItems: [
          { label: "Danh mục", value: catLabel },
          timeItem("Tạo giao dịch lúc", info, tx.dateKey),
        ],
        tone: isIncome ? "emerald" : "rose",
        expenseAmount: isIncome ? 0 : tx.amount || 0,
        incomeAmount: isIncome ? tx.amount || 0 : 0,
        navTab: "vault",
        navSubTab: "wallet",
      }),
    );
  }

  for (const debt of (hideVault ? [] : state.debts || [])) {
    if (!debt.settled) continue;
    const info = parseTimeInfo(debt.settledAt, debt.dateKey);
    const dateKey = isDateKey(info.localDateKey)
      ? info.localDateKey
      : debt.dateKey;
    if (!isDateKey(dateKey)) continue;
    const metaItems = [
      {
        label: "Loại",
        value: debt.direction === "lent" ? "Cho mượn · Đã thu" : "Vay · Đã trả",
      },
      { label: "Đối tượng", value: debt.person },
    ];
    if (isDateKey(debt.dateKey)) {
      metaItems.push({
        label: "Ghi sổ",
        value: formatDisplayDate(debt.dateKey),
      });
    }
    metaItems.push(timeItem("Tất toán lúc", info, dateKey));
    entries.push(
      makeEntry({
        id: `debt-${debt.id}`,
        category: "finance",
        typeLabel: "Vay mượn",
        dateKey,
        timeLabel: info.timeLabel,
        sortMs: info.sortMs,
        title: `${debt.direction === "lent" ? "Đã thu" : "Đã trả"}: ${debt.person}`,
        metricLabel: formatMoney(debt.amount),
        metricTitle: "Số tiền tất toán",
        detail: debt.direction === "lent" ? "Tất toán cho mượn" : "Tất toán khoản vay",
        noteText: debt.note || "",
        metaItems,
        tone: "emerald",
        navTab: "vault",
        navSubTab: "wallet",
      }),
    );
  }

  for (const chore of state.recurringChores || []) {
    if (!isDateKey(chore.lastDoneDate)) continue;
    const info = parseTimeInfo(null, chore.lastDoneDate);
    const nextDueDate = addDaysToKey(chore.lastDoneDate, chore.intervalDays);
    entries.push(
      makeEntry({
        id: `chore-${chore.id}-${chore.lastDoneDate}`,
        category: "daily",
        typeLabel: "Định kỳ",
        dateKey: chore.lastDoneDate,
        sortMs: info.sortMs,
        title: chore.title,
        metricLabel: `Mỗi ${chore.intervalDays} ngày`,
        metricTitle: "Chu kỳ",
        detail: "Hoàn thành việc định kỳ",
        noteText: chore.note || "",
        metaItems: [
          { label: "Trạng thái", value: "Đã hoàn thành" },
          { label: "Kỳ tiếp theo", value: formatDisplayDate(nextDueDate) },
        ],
        tone: "zinc",
        navTab: "vault",
        navSubTab: "chores",
      }),
    );
  }

  for (const note of (hideVault ? [] : state.vaultNotes || [])) {
    const info = parseTimeInfo(note.updatedAt, "");
    const dateKey = info.localDateKey;
    if (!isDateKey(dateKey)) continue;
    const tagLabel = VAULT_TAG_LABELS[note.tag] || "Khác";
    const metaItems = [timeItem("Cập nhật lúc", info, dateKey)];
    if (note.pinned) metaItems.push({ label: "Trạng thái", value: "Đã ghim" });
    if (note.url) {
      metaItems.push({
        label: "Liên kết",
        value: note.url,
        href: /^https?:\/\/[^\s]+$/i.test(note.url) && URL.canParse(note.url)
          ? note.url
          : undefined,
      });
    }

    entries.push(
      makeEntry({
        id: `note-${note.id}`,
        category: "notes",
        typeLabel: "Kho ghi chú",
        dateKey,
        timeLabel: info.timeLabel,
        sortMs: info.sortMs,
        title: note.title,
        metricLabel: tagLabel,
        metricTitle: "Nhóm ghi chú",
        detail: note.url ? note.url : `Nhóm ${tagLabel}`,
        noteText: note.content || "",
        notes: note.content
          ? [{ label: "Nội dung ghi chú", text: note.content }]
          : [],
        metaItems,
        tone: "violet",
        navTab: "vault",
        navSubTab: "notes",
      }),
    );
  }

  return entries.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
    if (a.sortMs !== b.sortMs) return b.sortMs - a.sortMs;
    return String(b.id).localeCompare(String(a.id));
  });
}

export function filterHistoryTimeline(
  entries = [],
  {
    category = "all",
    query = "",
    rangeDays = "all",
    todayKey = "",
    specificDate = "",
    sortOrder = "desc",
  } = {},
) {
  const q = normalizeHistoryQuery(query);
  const minDateKey =
    !specificDate && Number.isFinite(rangeDays) && rangeDays > 0 && isDateKey(todayKey)
      ? addDaysToKey(todayKey, -(rangeDays - 1))
      : "";

  const matched = entries.filter((entry) => {
    if (category !== "all" && entry.category !== category) return false;
    if (specificDate && entry.dateKey !== specificDate) return false;
    if (minDateKey && entry.dateKey < minDateKey) return false;
    if (q) {
      const metaText = (entry.metaItems || [])
        .map((m) => `${m.label} ${m.value}`)
        .join(" ");
      const notesText = (entry.notes || [])
        .map((n) => `${n.label} ${n.text}`)
        .join(" ");
      const subtaskText = (entry.subtasks || [])
        .map((s) => `${s.text} ${s.meta || ""}`)
        .join(" ");
      const haystack = normalizeHistoryQuery(
        `${entry.title} ${entry.detailTitle} ${entry.detail} ${entry.noteText} ${notesText} ${entry.typeLabel} ${entry.metricLabel} ${entry.dateKey} ${formatDisplayDate(entry.dateKey)} ${metaText} ${subtaskText}`,
      );
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  if (sortOrder === "asc") {
    return [...matched].reverse();
  }
  return matched;
}

export function groupHistoryByDate(entries = []) {
  const groups = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.dateKey === entry.dateKey) {
      last.items.push(entry);
    } else {
      groups.push({ dateKey: entry.dateKey, items: [entry] });
    }
  }
  return groups;
}

export function computeFilteredMetrics(entries = []) {
  let focusMinutes = 0;
  let sleepMinutes = 0;
  let sleepDays = 0;
  let workoutCount = 0;
  let plansDoneCount = 0;
  let expenseTotal = 0;
  let incomeTotal = 0;
  let examSum10 = 0;
  let examCount = 0;
  const activeDates = new Set();

  for (const entry of entries) {
    activeDates.add(entry.dateKey);
    focusMinutes += entry.focusMinutes || 0;
    if (entry.hasSleep) {
      sleepMinutes += entry.sleepMinutes || 0;
      sleepDays += 1;
    }
    workoutCount += entry.workoutCount || 0;
    if (entry.category === "plan" && entry.typeLabel !== "Bỏ việc") plansDoneCount += 1;
    expenseTotal += entry.expenseAmount || 0;
    incomeTotal += entry.incomeAmount || 0;
    if (entry.examScore10 !== null && entry.examScore10 !== undefined) {
      examSum10 += entry.examScore10;
      examCount += 1;
    }
  }

  return {
    count: entries.length,
    daysCount: activeDates.size,
    focusMinutes,
    sleepMinutes,
    sleepDays,
    avgSleepMinutes: sleepDays ? Math.round(sleepMinutes / sleepDays) : 0,
    workoutCount,
    plansDoneCount,
    expenseTotal,
    incomeTotal,
    examCount,
    avgExam10: examCount ? Math.round((examSum10 / examCount) * 10) / 10 : 0,
  };
}

function isVaultEntry(entry) {
  return entry.category === "finance" || entry.category === "notes";
}

/**
 * Build detailed per-day snapshots combining dailyLog metrics and domain items.
 */
export function buildDailySnapshots(
  state = {},
  entries = [],
  { hideVault = false, todayKey = "" } = {},
) {
  const disciplineState = hideVault ? { ...state, transactions: [] } : state;
  const tagMap = buildTagMap(state);
  const habitMap = new Map((state.habits || []).map((h) => [h.id, h]));
  const taskMap = new Map((state.tasks || []).map((t) => [t.id, t]));
  const entriesByDate = new Map();

  for (const entry of entries) {
    if (hideVault && isVaultEntry(entry)) continue;
    if (!entriesByDate.has(entry.dateKey)) entriesByDate.set(entry.dateKey, []);
    entriesByDate.get(entry.dateKey).push(entry);
  }

  const allDates = new Set(entriesByDate.keys());
  for (const [dayKey, log] of Object.entries(state.dailyLogs || {})) {
    if (!log || !isDateKey(dayKey)) continue;
    const hasActivity =
      Boolean(log.ielts) ||
      log.commitmentsLocked || log.commitments?.length > 0 ||
      log.abortedFocusSessions?.length > 0 || log.droppedTasks?.length > 0 ||
      (log.focusMinutes || 0) > 0 ||
      (log.focusSessions?.length || 0) > 0 ||
      (log.workouts?.length || 0) > 0 ||
      (log.sleepMinutes || 0) > 0 ||
      Boolean(log.sleepEndAt) ||
      typeof log.sleepCurfewMet === "boolean" ||
      Boolean(log.checkedInAt) ||
      (log.completedHabitIds?.length || 0) > 0 ||
      (log.completedTaskIds?.length || 0) > 0 ||
      (log.waterCups || 0) > 0 ||
      Boolean(log.reflection) ||
      Boolean(log.review) ||
      Boolean(log.supplements?.noon || log.supplements?.evening) ||
      Object.values(log.bedtimeChecklist || {}).some(Boolean);
    if (hasActivity) allDates.add(dayKey);
  }

  return [...allDates]
    .sort((a, b) => b.localeCompare(a))
    .map((dateKey) => {
      const log = state.dailyLogs?.[dateKey];
      const dayEntries = entriesByDate.get(dateKey) || [];
      const metrics = computeFilteredMetrics(dayEntries);

      const focusByTag = Object.entries(log?.focusByTag || {})
        .filter(([, mins]) => mins > 0)
        .map(([tagId, minutes]) => {
          const tag = tagMap.get(tagId);
          return {
            id: tagId,
            name: tag?.name || tagId,
            color: tag?.color || "#7c3aed",
            minutes,
          };
        })
        .sort((a, b) => b.minutes - a.minutes);

      const completedHabits = (log?.completedHabitIds || []).map(
        (hid) =>
          log?.habitAwards?.[hid]?.title || habitMap.get(hid)?.title || hid,
      );
      const completedTasks = (log?.completedTaskIds || []).map(
        (tid) =>
          log?.taskAwards?.[tid]?.title || taskMap.get(tid)?.title || tid,
      );

      const supplementsCount =
        (log?.supplements?.noon ? 1 : 0) + (log?.supplements?.evening ? 1 : 0);
      const bedtimeCount = Object.values(log?.bedtimeChecklist || {}).filter(
        Boolean,
      ).length;

      const startClock = formatClockOnly(log?.sleepStartAt);
      const endClock = formatClockOnly(log?.sleepEndAt);
      const exams = dayEntries.filter((e) => e.category === "exam");

      return {
        dateKey,
        totalRecords: dayEntries.length,
        ielts: log?.ielts ?? null,
        discipline: computeDailyDiscipline(disciplineState, dateKey, todayKey),
        abortCount: log?.abortedFocusSessions?.length || 0,
        focusMinutes: log?.focusMinutes || metrics.focusMinutes,
        focusSessionsCount: log?.focusSessions?.length || 0,
        focusByTag,
        sleepMinutes: log?.sleepMinutes || 0,
        sleepWindow: startClock && endClock ? `${startClock} → ${endClock}` : "",
        workouts: log?.workouts || [],
        checkedIn: Boolean(log?.checkedInAt),
        checkInTime: formatClockOnly(log?.checkedInAt),
        completedHabits,
        completedTasks,
        waterCups: log?.waterCups || 0,
        supplementsCount,
        bedtimeCount,
        energy: log?.reflection?.energy ?? null,
        mood: log?.review?.mood ?? null,
        highlight: (log?.reflection?.highlight || log?.review?.highlight || "").trim(),
        improvement: (log?.review?.improvement || "").trim(),
        expenseTotal: hideVault ? 0 : metrics.expenseTotal,
        incomeTotal: hideVault ? 0 : metrics.incomeTotal,
        plansDoneCount: metrics.plansDoneCount,
        examsCount: metrics.examCount,
        exams,
        entries: dayEntries,
      };
    });
}

export function computeHistorySummary(
  entries = [],
  state = {},
  { hideVault = false } = {},
) {
  const visibleEntries = hideVault ? entries.filter((entry) => !isVaultEntry(entry)) : entries;
  const disciplineState = hideVault ? { ...state, transactions: [] } : state;
  const countsByCategory = {
    focus: 0,
    body: 0,
    plan: 0,
    exam: 0,
    finance: 0,
    daily: 0,
    notes: 0,
  };
  const activeDates = new Set();
  for (const entry of visibleEntries) {
    activeDates.add(entry.dateKey);
    // The overview displays the plan category count as completed plans/deadlines.
    if (entry.category === "plan" && entry.typeLabel === "Bỏ việc") continue;
    if (Object.hasOwn(countsByCategory, entry.category)) {
      countsByCategory[entry.category] += 1;
    }
  }

  const tagMap = buildTagMap(state);
  const tagTotals = new Map();
  let focusMinutes = 0;
  let focusSessions = 0;
  let sleepMinutes = 0;
  let sleepDays = 0;
  let workoutCount = 0;
  let checkInDays = 0;
  let reflectionCount = 0;

  for (const [dayKey, log] of Object.entries(state.dailyLogs || {})) {
    if (!log || !isDateKey(dayKey)) continue;
    if (log.commitmentsLocked || log.commitments?.length || log.abortedFocusSessions?.length ||
        log.droppedTasks?.length || typeof log.sleepCurfewMet === "boolean")
      activeDates.add(dayKey);
    focusMinutes += log.focusMinutes || 0;
    focusSessions += log.focusSessions?.length || 0;
    for (const [tagId, mins] of Object.entries(log.focusByTag || {})) {
      if (mins > 0) {
        tagTotals.set(tagId, (tagTotals.get(tagId) || 0) + mins);
      }
    }
    if ((log.sleepMinutes || 0) > 0 || log.sleepEndAt) {
      sleepMinutes += log.sleepMinutes || 0;
      sleepDays += 1;
    }
    workoutCount += log.workouts?.length || 0;
    if (log.checkedInAt) checkInDays += 1;
    if (log.reflection) reflectionCount += 1;
  }

  const topFocusTags = [...tagTotals.entries()]
    .map(([tagId, minutes]) => {
      const tag = tagMap.get(tagId);
      return {
        id: tagId,
        name: tag?.name || tagId,
        color: tag?.color || "#7c3aed",
        minutes,
      };
    })
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 6);

  let expenseTotal = 0;
  let incomeTotal = 0;
  const expenseByCategory = new Map();
  for (const tx of disciplineState.transactions || []) {
    if (!isDateKey(tx.dateKey)) continue;
    if (tx.type === "expense") {
      const amount = tx.amount || 0;
      expenseTotal += amount;
      const catKey = FINANCE_CATEGORY_LABELS[tx.category] ? tx.category : "other";
      expenseByCategory.set(catKey, (expenseByCategory.get(catKey) || 0) + amount);
    }
    if (tx.type === "income") incomeTotal += tx.amount || 0;
  }
  const topExpenseCategories = [...expenseByCategory.entries()]
    .map(([category, amount]) => ({
      category,
      label: FINANCE_CATEGORY_LABELS[category],
      amount,
      percent: expenseTotal > 0 ? Math.round((amount / expenseTotal) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const exams = (state.examLogs || []).filter((ex) => isDateKey(ex.dateKey));
  const bySubject = new Map();
  let examSum10 = 0;
  for (const ex of exams) {
    const score10 = ex.maxScore > 0 ? (ex.score / ex.maxScore) * 10 : 0;
    examSum10 += score10;
    const prev = bySubject.get(ex.subject) || { subject: ex.subject, count: 0, sum10: 0 };
    prev.count += 1;
    prev.sum10 += score10;
    bySubject.set(ex.subject, prev);
  }
  const examStatsBySubject = [...bySubject.values()]
    .map((item) => ({
      subject: item.subject,
      count: item.count,
      avg10: Math.round((item.sum10 / item.count) * 10) / 10,
    }))
    .sort((a, b) => b.count - a.count || b.avg10 - a.avg10);

  const settledDebtsCount = (hideVault ? [] : state.debts || []).filter((d) => {
    if (!d.settled) return false;
    const info = parseTimeInfo(d.settledAt, d.dateKey);
    const dk = isDateKey(info.localDateKey) ? info.localDateKey : d.dateKey;
    return isDateKey(dk);
  }).length;

  return {
    totalEntries: visibleEntries.length,
    activeDays: activeDates.size,
    discipline: computeDisciplineOverview(disciplineState, [...activeDates]),
    countsByCategory,
    focusMinutes,
    focusSessions,
    topFocusTags,
    avgSleepMinutes: sleepDays ? Math.round(sleepMinutes / sleepDays) : 0,
    sleepDays,
    workoutCount,
    checkInDays,
    reflectionCount,
    streakCurrent: state.profile?.currentStreak || 0,
    streakLongest: state.profile?.longestStreak || 0,
    expenseTotal,
    incomeTotal,
    netBalance: incomeTotal - expenseTotal,
    topExpenseCategories,
    settledDebtsCount,
    examCount: exams.length,
    avgExam10: exams.length
      ? Math.round((examSum10 / exams.length) * 10) / 10
      : 0,
    examStatsBySubject,
  };
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildHistoryCsv(entries = [], { hideVault = false } = {}) {
  const lines = ["Ngày,Giờ,Nhóm,Loại,Tiêu đề,Giá trị,Chi tiết,Ghi chú"];
  const catMap = new Map(HISTORY_CATEGORIES.map((c) => [c.key, c.label]));
  for (const entry of entries) {
    if (hideVault && isVaultEntry(entry)) continue;
    const csvNote =
      entry.notes?.length > 1
        ? entry.notes.map((n) => `${n.label}: ${n.text}`).join(" | ")
        : entry.noteText || entry.notes?.[0]?.text || "";
    lines.push(
      [
        entry.dateKey,
        entry.timeLabel,
        catMap.get(entry.category) || entry.category,
        entry.typeLabel,
        entry.title,
        entry.metricLabel,
        entry.detail,
        csvNote,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function downloadHistoryCsv(entries = [], filename = "lifeos-lich-su.csv", options) {
  const blob = new Blob([buildHistoryCsv(entries, options)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
