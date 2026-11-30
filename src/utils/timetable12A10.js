export const TIMETABLE_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const FIXED_TIMETABLE_CLASS = "Lớp 12A10";

export const FIXED_TIMETABLE_ROOMS = {
  morning: "Phòng B2.10",
  afternoon: "Phòng B4.28",
};

export const FIXED_MORNING_SLOTS = [
  { period: 1, startTime: "07:30", endTime: "08:15" },
  { period: 2, startTime: "08:30", endTime: "09:15" },
  { period: 3, startTime: "09:25", endTime: "10:10" },
  { period: 4, startTime: "10:20", endTime: "11:05" },
  { period: 5, startTime: "11:15", endTime: "12:00" },
];

export const FIXED_AFTERNOON_SLOTS = [
  { period: 1, startTime: "13:30", endTime: "14:15" },
  { period: 2, startTime: "14:25", endTime: "15:10" },
  { period: 3, startTime: "15:25", endTime: "16:10" },
  { period: 4, startTime: "16:20", endTime: "17:05" },
];

export const FIXED_TIMETABLE_WEEK = {
  mon: {
    label: "Thứ Hai",
    morning: ["Trải nghiệm", "Trải nghiệm", "Tiếng Anh", "Văn", null],
    afternoon: [null, null, null, null],
    extra: [
      {
        id: "12a10-mon-extra-1",
        subject: "Học IELTS",
        startTime: "20:00",
        endTime: "22:00",
        note: "Tối · Học thêm",
      },
    ],
  },
  tue: {
    label: "Thứ Ba",
    morning: ["Văn", "Văn", "Hóa", "Sinh", null],
    afternoon: ["Toán", "Tin", "Hóa", "GD địa phương"],
    extra: [],
  },
  wed: {
    label: "Thứ Tư",
    morning: ["Hóa", "Tiếng Anh", "Tiếng Anh", "Lịch sử", "Trải nghiệm"],
    afternoon: [null, null, null, null],
    extra: [],
  },
  thu: {
    label: "Thứ Năm",
    morning: ["Toán", "Toán", "Lý", "Lý", null],
    afternoon: [null, null, null, null],
    extra: [
      {
        id: "12a10-thu-extra-1",
        subject: "Học thêm Toán",
        startTime: "14:15",
        endTime: "16:15",
        note: "Chiều · Học thêm",
      },
      {
        id: "12a10-thu-extra-2",
        subject: "Học thêm Vật Lý",
        startTime: "20:00",
        endTime: "22:00",
        note: "Tối · Học thêm",
      },
    ],
  },
  fri: {
    label: "Thứ Sáu",
    morning: ["Sinh", "Tin", "Toán", "Lý", null],
    afternoon: ["GDQP", "Lịch sử", "Thể dục", "Thể dục"],
    extra: [
      {
        id: "12a10-fri-extra-1",
        subject: "Học IELTS",
        startTime: "18:00",
        endTime: "20:00",
        note: "Tối · Học thêm",
      },
    ],
  },
  sat: {
    label: "Thứ Bảy",
    morning: [],
    afternoon: [],
    extra: [
      {
        id: "12a10-sat-extra-1",
        subject: "Học thêm Lý",
        startTime: "15:00",
        endTime: "17:00",
        note: "Chiều · Học thêm",
      },
      {
        id: "12a10-sat-extra-2",
        subject: "Học thêm Toán",
        startTime: "18:00",
        endTime: "20:00",
        note: "Tối · Học thêm",
      },
    ],
  },
  sun: {
    label: "Chủ Nhật",
    morning: [],
    afternoon: [],
    extra: [],
  },
};

export function isExtraLesson(lesson) {
  return (
    String(lesson?.id || "").includes("-extra-") ||
    String(lesson?.note || "").includes("Học thêm")
  );
}

function buildSessionLessons(dayKey, sessionKey, subjects, slots, sessionLabel, room) {
  return subjects
    .map((subject, index) => {
      if (!subject) return null;
      const slot = slots[index];
      return {
        id: `12a10-${dayKey}-${sessionKey}-t${slot.period}`,
        subject,
        startTime: slot.startTime,
        endTime: slot.endTime,
        note: `${sessionLabel} · Tiết ${slot.period} · ${room}`,
      };
    })
    .filter(Boolean);
}

/**
 * Return the fixed Class 12A10 timetable keyed by TIMETABLE_DAYS.
 */
export function createFixedTimetable12A10() {
  return Object.fromEntries(
    TIMETABLE_DAYS.map((dayKey) => {
      const config = FIXED_TIMETABLE_WEEK[dayKey];
      const morning = buildSessionLessons(
        dayKey,
        "sang",
        config.morning,
        FIXED_MORNING_SLOTS,
        "Sáng",
        FIXED_TIMETABLE_ROOMS.morning,
      );
      const afternoon = buildSessionLessons(
        dayKey,
        "chieu",
        config.afternoon,
        FIXED_AFTERNOON_SLOTS,
        "Chiều",
        FIXED_TIMETABLE_ROOMS.afternoon,
      );
      const extra = (config.extra || []).map((item) => ({
        id: item.id,
        subject: item.subject,
        startTime: item.startTime,
        endTime: item.endTime,
        note: item.note || "Học thêm",
      }));
      return [dayKey, [...morning, ...afternoon, ...extra]];
    }),
  );
}
