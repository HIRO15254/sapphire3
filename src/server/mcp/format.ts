// サーバー専用。MCP のツールの結果を、外部の Claude が読みやすいJSONの文字列にする。

/** 日時（UTCミリ秒）を持つキー。結果では本人のタイムゾーンの時差つき ISO 8601 にする。 */
const TIME_KEYS = new Set([
  "startedAt",
  "endedAt",
  "joinedAt",
  "leftAt",
  "effectiveLeftAt",
  "observedAt",
  "createdAt",
  "updatedAt",
  "asOf",
]);

/** 例: 2026-12-15T19:05:00+09:00 */
export function toZonedIso(ms: number, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "longOffset",
  }).formatToParts(ms);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  // "GMT+09:00"。UTC は "GMT" だけになる。
  const offset = get("timeZoneName").replace("GMT", "") || "+00:00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}${offset}`;
}

/** 結果のJSON。日時のキーだけを ISO 8601 に変える。 */
export function toResultJson(value: unknown, timezone: string): string {
  return JSON.stringify(
    value,
    (key, item: unknown) =>
      TIME_KEYS.has(key) && typeof item === "number" ? toZonedIso(item, timezone) : item,
    2,
  );
}
