export type TimeOfDay = "morning" | "afternoon" | "sunset" | "night";
export type WeatherKind = "clear" | "breeze" | "rain";

export interface AtmosphereVisuals {
  timeOfDay: TimeOfDay;
  weather: WeatherKind;
  timeLabel: string;
  timeEmoji: string;
  weatherLabel: string;
  weatherEmoji: string;
  /** Full-screen overlay tint color (0xRRGGBB) */
  tintColor: number;
  /** Full-screen overlay alpha (0 = transparent) */
  tintAlpha: number;
  /** Warm glow alpha for village lanterns & building windows (0..1) */
  lampAlpha: number;
  /** Ambient weather particles target rate */
  ambientKind: "none" | "petals" | "rain";
}

export const TIME_CYCLE_ORDER: TimeOfDay[] = [
  "morning",
  "afternoon",
  "sunset",
  "night",
];

export const WEATHER_CYCLE_ORDER: WeatherKind[] = ["clear", "breeze", "rain"];

/** Resolve cozy time-of-day from local clock hour (0..23). */
export function resolveRealtimeTimeOfDay(date: Date = new Date()): TimeOfDay {
  const hour = date.getHours();
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "sunset";
  return "night";
}

export function getNextTimeOfDay(current: TimeOfDay): TimeOfDay {
  const idx = TIME_CYCLE_ORDER.indexOf(current);
  return TIME_CYCLE_ORDER[(idx + 1) % TIME_CYCLE_ORDER.length];
}

export function getNextWeather(current: WeatherKind): WeatherKind {
  const idx = WEATHER_CYCLE_ORDER.indexOf(current);
  return WEATHER_CYCLE_ORDER[(idx + 1) % WEATHER_CYCLE_ORDER.length];
}

export function getAtmosphereVisuals(
  timeOfDay: TimeOfDay,
  weather: WeatherKind
): AtmosphereVisuals {
  const timeMeta: Record<
    TimeOfDay,
    {
      label: string;
      emoji: string;
      tintColor: number;
      tintAlpha: number;
      lampAlpha: number;
    }
  > = {
    morning: {
      label: "아침",
      emoji: "🌅",
      tintColor: 0xffe6b3,
      tintAlpha: 0.09,
      lampAlpha: 0.08,
    },
    afternoon: {
      label: "오후",
      emoji: "☀️",
      tintColor: 0xffffff,
      tintAlpha: 0.0,
      lampAlpha: 0.0,
    },
    sunset: {
      label: "노을",
      emoji: "🌇",
      tintColor: 0xf07b42,
      tintAlpha: 0.22,
      lampAlpha: 0.45,
    },
    night: {
      label: "밤",
      emoji: "🌙",
      tintColor: 0x162244,
      tintAlpha: 0.36,
      lampAlpha: 0.85,
    },
  };

  const weatherMeta: Record<
    WeatherKind,
    {
      label: string;
      emoji: string;
      extraTintAlpha: number;
      ambientKind: "none" | "petals" | "rain";
    }
  > = {
    clear: {
      label: "맑음",
      emoji: "✨",
      extraTintAlpha: 0,
      ambientKind: "none",
    },
    breeze: {
      label: "산들바람",
      emoji: "🍃",
      extraTintAlpha: 0,
      ambientKind: "petals",
    },
    rain: {
      label: "보슬비",
      emoji: "🌧️",
      extraTintAlpha: 0.08,
      ambientKind: "rain",
    },
  };

  const t = timeMeta[timeOfDay];
  const w = weatherMeta[weather];

  return {
    timeOfDay,
    weather,
    timeLabel: t.label,
    timeEmoji: t.emoji,
    weatherLabel: w.label,
    weatherEmoji: w.emoji,
    tintColor: weather === "rain" && timeOfDay === "afternoon" ? 0x5c728a : t.tintColor,
    tintAlpha: Math.min(0.46, t.tintAlpha + w.extraTintAlpha),
    lampAlpha: t.lampAlpha,
    ambientKind: w.ambientKind,
  };
}
