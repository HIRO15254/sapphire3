// 画面とサーバーの両方から読む。日時はUTCミリ秒で保存し、表示だけ本人のタイムゾーンに変換する。
// タイムゾーンを明示するので、サーバー描画とブラウザで同じ文字列になる。

export const DEFAULT_TIMEZONE = "Asia/Tokyo";

/** 設定画面で選べるタイムゾーン。 */
export const TIMEZONES = [
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Taipei",
  "Asia/Manila",
  "Asia/Ho_Chi_Minh",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Macau",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "Pacific/Honolulu",
  "UTC",
] as const;

type Parts = { year: number; month: number; day: number; hour: number; minute: number };

function partsIn(ms: number, timezone: string): Parts {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(ms);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** 例: 2026/12/15 19:05 */
export function formatDateTime(ms: number, timezone: string): string {
  const p = partsIn(ms, timezone);
  return `${p.year}/${pad(p.month)}/${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

/** 例: 2026/12/15 */
export function formatDate(ms: number, timezone: string): string {
  const p = partsIn(ms, timezone);
  return `${p.year}/${pad(p.month)}/${pad(p.day)}`;
}

/** 例: 19:05 */
export function formatTime(ms: number, timezone: string): string {
  const p = partsIn(ms, timezone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** 時間量の表示。丸めは合計後に行う（分未満は切り捨て）。例: 2h 30m、20m */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

/** 時間量の短い表示（時間単位、小数1桁）。狭い場所でアイコンと並べるとき。例: 2.4h、0.3h */
export function formatHours(ms: number): string {
  return `${(Math.max(0, ms) / 3_600_000).toFixed(1)}h`;
}

/** `<input type="datetime-local">` の値（本人のタイムゾーンでの壁時計）。 */
export function toLocalInput(ms: number, timezone: string): string {
  const p = partsIn(ms, timezone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** `toLocalInput` の逆。空や不正な値は null。夏時間で存在しない時刻は直後の時刻になる。 */
export function fromLocalInput(value: string, timezone: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) {
    return null;
  }
  const wall = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
  );
  // 壁時計をUTCとみなした値から、その時点のオフセットを2回引いて収束させる。
  let ms = wall;
  for (let i = 0; i < 2; i++) {
    const p = partsIn(ms, timezone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    ms += wall - shown;
  }
  return ms;
}
