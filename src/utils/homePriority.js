function timeOnDate(date, time) {
  if (typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return NaN;
  }
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(date).setHours(hours, minutes, 0, 0);
}

export function isLessonImminentOrActive(lessons = [], now = new Date(), leadMinutes = 30) {
  if (!Array.isArray(lessons)) return false;
  const nowMs = +now;
  return lessons.some((lesson) => {
    const start = timeOnDate(nowMs, lesson?.startTime);
    const end = timeOnDate(nowMs, lesson?.endTime);
    if (!(start < end)) return false;
    const untilStart = start - nowMs;
    return (start <= nowMs && nowMs < end) ||
      (untilStart > 0 && untilStart <= leadMinutes * 60000);
  });
}

export function getWeatherMiniSummary(weatherData, rainWindows = []) {
  const temperature = weatherData?.current?.temperature_2m;
  if (!Number.isFinite(temperature)) return null;
  const firstRain = rainWindows[0];
  const outlook = firstRain
    ? `Mưa lúc ${firstRain.start}–${firstRain.end}`
    : "Khô ráo";
  return `${Math.round(temperature)}°C · ${outlook}`;
}
