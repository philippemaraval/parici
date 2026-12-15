import { DAILY_GUESSES_STORAGE_PREFIX, DAILY_META_STORAGE_PREFIX } from "./config.js";

export const DAILY_STORAGE_TIMEZONE = "Europe/Paris";
export const DAILY_STORAGE_ROLLOVER_HOUR = 3;

const parisClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: DAILY_STORAGE_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23",
});

// Only used before the API supplies a date. Match the 03:00 Paris rollover,
// including nights when daylight saving time changes.
export function getTodayDailyStorageDate(now = new Date()) {
  const local = Object.fromEntries(parisClock.formatToParts(now).map(({ type, value }) => [type, value]));
  const day = Number(local.day) - (Number(local.hour) < DAILY_STORAGE_ROLLOVER_HOUR ? 1 : 0);
  return new Date(Date.UTC(local.year, Number(local.month) - 1, day)).toISOString().slice(0, 10);
}

export function dailyStorageKeys(userId) {
  const key = (prefix) => (date) => `${prefix}user_${userId ?? "guest"}_${date}`;
  return {
    getDailyGuessesStorageKey: key(DAILY_GUESSES_STORAGE_PREFIX),
    getDailyMetaStorageKey: key(DAILY_META_STORAGE_PREFIX),
  };
}

// A legacy browser session can contain unsent attempts. Only migrate on
// startup with an existing session, never after another player logs in.
export function migrateDailyStorage(userId) {
  if (userId == null) return;
  try {
    for (const prefix of [DAILY_GUESSES_STORAGE_PREFIX, DAILY_META_STORAGE_PREFIX]) {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const oldKey = localStorage.key(i);
        if (!oldKey?.startsWith(prefix)) continue;
        const date = oldKey.slice(prefix.length);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const nextKey = `${prefix}user_${userId}_${date}`;
        if (localStorage.getItem(nextKey) === null) {
          localStorage.setItem(nextKey, localStorage.getItem(oldKey));
          localStorage.removeItem(oldKey);
        }
      }
    }
  } catch {
    // Storage may be unavailable in private browsing.
  }
}

export function formatDailyDistanceForShare(distanceMeters) {
  return distanceMeters >= 1000
    ? `${(distanceMeters / 1000).toFixed(1)} km`
    : `${Math.round(distanceMeters)} m`;
}

export function getDailyShareDateLabelFromDate(dailyDate) {
  let date = null;
  if (typeof dailyDate === "string") {
    const parsed = new Date(`${dailyDate}T12:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      date = parsed;
    }
  }

  if (!date) {
    date = new Date();
  }

  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function getDirectionArrow(fromCoords, targetCoords) {
  const dLon = targetCoords[0] - fromCoords[0];
  const dLat = targetCoords[1] - fromCoords[1];
  const angle = ((((180 * Math.atan2(dLon, dLat)) / Math.PI) % 360) + 360) % 360;
  return ["⬆️", "↗️", "➡️", "↘️", "⬇️", "↙️", "⬅️", "↖️"][Math.round(angle / 45) % 8];
}

export const getDailyStorageDate = getTodayDailyStorageDate;
