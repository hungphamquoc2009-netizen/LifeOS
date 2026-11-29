import { test, expect } from "vitest";
import {
  getWeatherContext,
  isForecast,
  rainWindows,
} from "../src/hooks/useWeather.js";

const hours = ["13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "23:00"];
const weather = {
  timezone: "Asia/Ho_Chi_Minh",
  hourly: {
    time: [
      ...hours.map((time) => `2026-11-28T${time}:00+07:00`),
      "2026-11-29T00:00:00+07:00",
      "2026-11-29T01:00:00+07:00",
    ].map((value) => Date.parse(value) / 1000),
    precipitation: [1, 1, 0, 0, 0, 0.2, 0, 1, 1],
    precipitation_probability: [90, 90, 40, 70, 39, null, 0, 60, 90],
  },
};

test("accepts cached forecasts and validates optional current measurements when available", () => {
  const valid = (extra) =>
    isForecast({
      ...weather,
      current: { temperature_2m: 24, weather_code: 3, ...extra },
    });
  expect(valid({})).toBe(true);
  expect(valid({ apparent_temperature: -1.5, relative_humidity_2m: 0 })).toBe(
    true,
  );
  expect(
    valid({ apparent_temperature: null, relative_humidity_2m: null }),
  ).toBe(true);
  expect(valid({ apparent_temperature: "25" })).toBe(false);
  expect(valid({ relative_humidity_2m: 101 })).toBe(false);
});

test("weather context follows the forecast clock and rain takes precedence at any hour", () => {
  const zone = "Asia/Ho_Chi_Minh";
  const context = (clock, code = 0) =>
    getWeatherContext(code, Date.parse(`2026-11-28T${clock}:00+07:00`), zone);
  expect(context("05:59")).toBe("night");
  expect(context("06:00")).toBe("day");
  expect(context("16:59", 45)).toBe("day");
  expect(context("17:00")).toBe("sunset");
  expect(context("18:59")).toBe("sunset");
  expect(context("19:00")).toBe("night");
  for (const code of [51, 57, 63, 66, 82, 95, 99])
    expect(context("23:00", code)).toBe("rain");
});

test("combines remaining rain hours in the forecast timezone, including the last hour of today", () => {
  expect(rainWindows(weather, Date.parse("2026-11-28T14:30:00+07:00"))).toEqual(
    [
      { start: "14:00", end: "16:00", probability: 70 },
      { start: "17:00", end: "18:00", probability: 0 },
      { start: "23:00", end: "00:00", probability: 60 },
    ],
  );
  expect(rainWindows(weather, Date.parse("2026-11-29T01:01:00+07:00"))).toEqual(
    [],
  );
});
