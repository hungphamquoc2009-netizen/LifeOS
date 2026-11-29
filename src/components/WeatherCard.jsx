import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  LocateFixed,
  MapPin,
  RefreshCw,
  Sun,
} from "lucide-react";
import { formatRainPeriods, getWeatherContext } from "../hooks/useWeather.js";
import "./WeatherCard.css";

const conditions = [
  [[0], Sun, "Trời quang"],
  [[1, 2], CloudSun, "Có mây rải rác"],
  [[3], Cloud, "Nhiều mây"],
  [[45, 48], CloudFog, "Sương mù"],
  [[51, 53, 55, 56, 57], CloudRain, "Mưa phùn"],
  [[61, 63, 65, 66, 67], CloudRain, "Có mưa"],
  [[71, 73, 75, 77, 85, 86], CloudSnow, "Có tuyết"],
  [[80, 81, 82], CloudRain, "Mưa rào"],
  [[95, 96, 99], CloudLightning, "Có dông"],
];
const control =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-zinc-300 bg-zinc-50 text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-[#3f3f46] dark:bg-[#09090B]/60 dark:text-zinc-200 dark:hover:bg-zinc-800";

function WeatherLandscape({ scene }) {
  return (
    <div
      className="weather-landscape"
      data-scene={scene}
      aria-hidden="true"
    >
      {scene === "night" && <div className="weather-landscape__stars" />}
      {scene === "rain" && (
        <>
          <div className="weather-landscape__clouds">
            <div className="weather-landscape__cloud weather-landscape__cloud--1" />
            <div className="weather-landscape__cloud weather-landscape__cloud--2" />
          </div>
          <div className="weather-landscape__rain" />
        </>
      )}
      <div className="weather-landscape__sun" />
      <div className="weather-landscape__hill weather-landscape__hill--back" />
      <div className="weather-landscape__hill weather-landscape__hill--middle" />
      <div className="weather-landscape__ocean">
        <div className="weather-landscape__reflection" />
        <div className="weather-landscape__reflection" />
        <div className="weather-landscape__reflection" />
        <div className="weather-landscape__reflection" />
        <div className="weather-landscape__reflection" />
        <div className="weather-landscape__shadow weather-landscape__shadow--back" />
        <div className="weather-landscape__shadow weather-landscape__shadow--middle" />
      </div>
      <div className="weather-landscape__hill weather-landscape__hill--left" />
      <div className="weather-landscape__hill weather-landscape__hill--right" />
      {["left", "middle", "right"].map((position) => (
        <svg
          key={position}
          className={`weather-landscape__tree weather-landscape__tree--${position}`}
          viewBox="0 0 64 64"
          fill="currentColor"
        >
          <path d="M32 0C18.148 0 12 23.188 12 32c0 9.656 6.883 17.734 16 19.594V60a4 4 0 0 0 8 0v-8.406C45.117 49.734 52 41.656 52 32 52 22.891 46.051 0 32 0Z" />
        </svg>
      ))}
    </div>
  );
}

export default function WeatherCard({ now, weather, periods }) {
  const { data } = weather;
  const currentCode = data?.current?.weather_code;
  const [, Icon, description] = conditions.find(([codes]) =>
    codes.includes(currentCode),
  ) ?? [[], Cloud, "Chưa rõ điều kiện thời tiết"];
  const scene = getWeatherContext(currentCode, now, weather.timeZone);
  const windows = formatRainPeriods(periods, weather.timeZone);
  const date = new Intl.DateTimeFormat("vi-VN", {
    timeZone: weather.timeZone,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
  }).format(now);
  const feelsLike = Number.isFinite(data?.current?.apparent_temperature)
    ? Math.round(data.current.apparent_temperature)
    : null;
  const humidity = Number.isFinite(data?.current?.relative_humidity_2m)
    ? Math.round(data.current.relative_humidity_2m)
    : null;

  return (
    <section
      id="weather-card"
      className="scroll-mt-16 overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-lg dark:border-[#27272A] dark:bg-[#18181B]"
      aria-labelledby="weather-heading"
    >
      <h2 id="weather-heading" className="sr-only">
        Thời tiết
      </h2>
      <div className="relative isolate min-h-[15rem] text-white">
        <WeatherLandscape scene={scene} />
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5">
          <div className="min-w-0 max-w-[42%]">
            <Icon className="h-9 w-9" strokeWidth={1.5} aria-hidden="true" />
            {data && (
              <p className="mt-1 text-xs font-semibold sm:text-sm">
                {description}
              </p>
            )}
          </div>
          <div className="min-w-0 text-right">
            <p className="flex items-center justify-end gap-1.5 text-sm font-bold uppercase tracking-wide">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />{" "}
              {weather.locationName}
            </p>
            <p className="mt-0.5 text-xs first-letter:uppercase">{date}</p>
            {data && (
              <div className="mt-1 flex flex-col items-end gap-1">
                <p className="font-mono text-3xl font-bold leading-none">
                  {Math.round(data.current.temperature_2m)}°C
                </p>
                {(feelsLike !== null || humidity !== null) && (
                  <p className="inline-flex flex-wrap justify-end gap-x-2 gap-y-0.5 rounded-xl bg-black/25 px-2 py-0.5 text-[11px] font-medium text-white/95 backdrop-blur-sm">
                    {feelsLike !== null && (
                      <span>Cảm giác như {feelsLike}°C</span>
                    )}
                    {humidity !== null && <span>Độ ẩm {humidity}%</span>}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="px-4 pb-3 pt-1 text-zinc-800 dark:text-zinc-200 sm:px-5">
        {weather.hasTodayForecast &&
          (windows.length ? (
            <ul className="divide-y divide-zinc-200 text-sm dark:divide-[#27272A]">
              {windows.map(({ start, end, probability }, index) => (
                <li
                  key={`${start}-${index}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5"
                >
                  <span>Có mưa lúc</span>
                  <span className="font-mono text-xs font-semibold">
                    {start} – {end}
                    {probability > 0 ? ` (${probability}%)` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2.5 text-sm">Hôm nay khô ráo, không mưa</p>
          ))}
        <div
          aria-live="polite"
          className="space-y-1 text-xs text-zinc-600 dark:text-zinc-400"
        >
          {weather.locating && <p className="py-1">Đang lấy vị trí…</p>}
          {weather.gpsStatus && <p className="py-1">{weather.gpsStatus}</p>}
          {weather.loading && !data && (
            <p className="py-2.5">Đang tải thời tiết…</p>
          )}
          {weather.error && !data && (
            <p className="py-2.5">
              Chưa tải được thời tiết. Bạn có thể thử làm mới.
            </p>
          )}
          {data &&
            (weather.error || weather.stale || !weather.hasTodayForecast) && (
              <p className="py-1">Đang hiển thị dữ liệu lưu gần nhất.</p>
            )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-200 pt-2 dark:border-[#27272A]">
          {data && (
            <a
              className="mr-auto text-xs text-zinc-600 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              href="https://open-meteo.com/en/license"
              target="_blank"
              rel="noreferrer"
            >
              Open-Meteo · CC BY 4.0
            </a>
          )}
          <button
            type="button"
            aria-label="Dùng vị trí GPS"
            title="Dùng vị trí GPS"
            className={control}
            onClick={weather.useLocation}
            disabled={weather.locating}
          >
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Làm mới thời tiết"
            title="Làm mới thời tiết"
            className={control}
            onClick={weather.refresh}
            disabled={weather.loading}
          >
            <RefreshCw
              className={`h-4 w-4 ${weather.loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </section>
  );
}
