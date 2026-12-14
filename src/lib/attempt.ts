/** 通信できなかったとき（圏外・タイムアウト・サーバーエラー）に画面へ出す文。 */
export const NETWORK_ERROR =
  "通信できませんでした。記録されていない可能性があります。電波の良いところで確認してからやり直してください";

type Failure = { ok: false; error: { message: string; body?: unknown } };

/**
 * サーバーとの通信（`action()`、`router.refresh()` など）を包み、例外を失敗として返す。
 *
 * `action()` は 4xx を `{ ok: false }` で返すが、通信断・401・5xx は例外にする。
 * Transition の中で例外をそのまま投げると画面全体が消えるので、電波の弱い卓でも入力を残せるようにここで受ける。
 *
 *     const result = await attempt(() => action("/venues?create", { data }));
 *     return result.ok ? null : actionErrorMessage(result.error);
 */
export async function attempt<T>(call: () => Promise<T>): Promise<T | Failure> {
  try {
    return await call();
  } catch {
    return { ok: false, error: { message: NETWORK_ERROR } };
  }
}
