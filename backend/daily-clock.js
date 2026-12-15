"use strict";

function dailyDateKey(
  date = new Date(),
  { timeZone = "Europe/Paris", rolloverHour = 3 } = {},
) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const local = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  const day = `${local.year}-${local.month}-${local.day}`;
  if (Number(local.hour) >= rolloverHour) return day;
  // Subtract a calendar day after converting to local time, including DST nights.
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10);
}

module.exports = { dailyDateKey };
