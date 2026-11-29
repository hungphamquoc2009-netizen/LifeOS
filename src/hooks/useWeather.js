import { useEffect, useState } from "react";

const HANOI = { latitude: 21.0285, longitude: 105.8542 };
const CACHE_AGE = 30 * 60 * 1000;

export function isForecast(data) {
  const hourly = data?.hourly;
  const current = data?.current;
  return (
    Number.isFinite(current?.temperature_2m) &&
    (current.apparent_temperature == null ||
      Number.isFinite(current.apparent_temperature)) &&
    (current.relative_humidity_2m == null ||
      (Number.isFinite(current.relative_humidity_2m) &&
        current.relative_humidity_2m >= 0 &&
        current.relative_humidity_2m <= 100)) &&
    typeof data.timezone === "string" &&
    Array.isArray(hourly?.time) &&
    Array.isArray(hourly.precipitation) &&
    Array.isArray(hourly.precipitation_probability)
  );
}

const rainCodes = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99,
]);

export function getWeatherContext(weatherCode, now = new Date(), timeZone) {
  if (rainCodes.has(weatherCode)) return "rain";
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
  if (hour < 6 || hour >= 19) return "night";
  return hour >= 17 ? "sunset" : "day";
}

function readCache(key) {
  try {
    const entry = JSON.parse(localStorage.getItem(key));
    return Number.isFinite(entry?.savedAt) && isForecast(entry.data)
      ? entry
      : null;
  } catch {
    return null;
  }
}

function dateFormatter(timeZone) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function rainPeriods(data, now) {
  const {
    time,
    precipitation,
    precipitation_probability: probabilities,
  } = data.hourly;
  const date = dateFormatter(data.timezone);
  const day = date.format(now);
  const windows = [];
  for (const [index, seconds] of time.entries()) {
    // Open-Meteo timestamps precipitation at the end of the preceding hour.
    const end = seconds * 1000;
    const start = end - 3600000;
    const probability = probabilities[index];
    if (end <= now || date.format(start) !== day) continue;
    if (!(precipitation[index] > 0 || probability >= 40)) continue;
    const previous = windows.at(-1);
    if (previous?.end === start) {
      previous.end = end;
      previous.probability = Math.max(previous.probability, probability ?? 0);
    } else {
      windows.push({ start, end, probability: probability ?? 0 });
    }
  }
  return windows;
}

export function formatRainPeriods(periods, timeZone) {
  const clock = new Intl.DateTimeFormat("vi-VN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return periods.map(({ start, end, probability }) => ({
    start: clock.format(start),
    end: clock.format(end),
    probability,
  }));
}

export function rainWindows(data, now) {
  return formatRainPeriods(rainPeriods(data, now), data.timezone);
}

export function useWeather(now) {
  const [location, setLocation] = useState(HANOI);
  const [gpsStatus, setGpsStatus] = useState("");
  const [locating, setLocating] = useState(false);
  const { latitude, longitude } = location;
  const key = `lifeos_weather_v1:${latitude},${longitude}`;
  const [result, setResult] = useState(() => ({ key, entry: readCache(key) }));
  const [revision, setRevision] = useState(0);
  const entry = result.key === key ? result.entry : null;
  const data = entry?.data;
  const timeZone =
    data?.timezone ?? (location === HANOI ? "Asia/Ho_Chi_Minh" : undefined);
  const date = dateFormatter(timeZone);
  const day = date.format(now);

  useEffect(() => {
    const cached = readCache(key);
    const now = Date.now();
    const date = dateFormatter(cached?.data.timezone);
    const cacheIsFresh =
      cached &&
      now - cached.savedAt < CACHE_AGE &&
      date.format(cached.savedAt) === date.format(now);
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      const request = { key, revision, day };
      if (!revision && cacheIsFresh) {
        setResult({ ...request, entry: cached });
        return;
      }
      const query = new URLSearchParams({
        latitude,
        longitude,
        timezone: "auto",
        timeformat: "unixtime",
        current:
          "temperature_2m,weather_code,apparent_temperature,relative_humidity_2m",
        hourly: "precipitation_probability,precipitation",
        forecast_days: 2, // The first timestamp tomorrow closes today's final hour.
      });
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(
          `https://api.open-meteo.com/v1/forecast?${query}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!isForecast(data)) throw new Error();
        if (controller.signal.aborted) return;
        const entry = { savedAt: Date.now(), data };
        try {
          localStorage.setItem(key, JSON.stringify(entry));
        } catch {
          // The live forecast is still available when storage is blocked.
        }
        setResult({ ...request, entry });
      } catch {
        if (active)
          setResult((previous) => ({
            ...request,
            entry: previous.key === key ? (previous.entry ?? cached) : cached,
            error: true,
          }));
      } finally {
        clearTimeout(timeout);
      }
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [latitude, longitude, key, revision, day]);

  const refresh = () => setRevision((previous) => previous + 1);
  const useLocation = () => {
    setGpsStatus("");
    if (!navigator.geolocation) {
      setGpsStatus("Trình duyệt không hỗ trợ định vị.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({
          latitude: +coords.latitude.toFixed(4),
          longitude: +coords.longitude.toFixed(4),
        });
        refresh();
        setLocating(false);
      },
      () => {
        setGpsStatus(
          "Không lấy được vị trí. Bạn có thể kiểm tra quyền định vị.",
        );
        setLocating(false);
      },
      { timeout: 10000, maximumAge: 300000 },
    );
  };

  const loading =
    result.key !== key || result.revision !== revision || result.day !== day;
  return {
    data,
    timeZone,
    loading,
    error: !loading && result.error,
    gpsStatus,
    locating,
    refresh,
    useLocation,
    locationName: location === HANOI ? "Hà Nội" : "Vị trí của bạn",
    stale: entry && now - entry.savedAt >= CACHE_AGE,
    hasTodayForecast: entry && date.format(entry.savedAt) === day,
  };
}
