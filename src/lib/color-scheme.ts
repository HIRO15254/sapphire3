/**
 * Mantine の `<ColorSchemeScript />` と同じ処理を、Void の middleware から
 * `<head>` に差し込むためのスクリプト。
 *
 * Void には HTML 全体を自分で書く仕組みがないため、Mantine 公式の
 * ColorSchemeScript コンポーネントは使えない。代わりに `headDefaults` の
 * `script` で描画前に `data-mantine-color-scheme` を設定し、ちらつきを防ぐ。
 *
 * localStorage のキーは MantineProvider の既定（`mantine-color-scheme-value`）に合わせる。
 */
export const COLOR_SCHEME_STORAGE_KEY = "mantine-color-scheme-value";

/** サーバー描画時の初期値。スクリプトが動く前の一瞬だけ使われる。 */
export const SSR_COLOR_SCHEME = "light";

type ColorSchemeEnv = {
  storage: { getItem(key: string): string | null };
  prefersDark: () => boolean;
  root: { setAttribute(name: string, value: string): void };
  storageKey: string;
};

/**
 * 保存された配色（なければ OS の設定）を root に設定する。
 * ブラウザで文字列として実行されるので、外の変数や import を参照しないこと。
 */
export function applyColorScheme({ storage, prefersDark, root, storageKey }: ColorSchemeEnv) {
  try {
    const stored = storage.getItem(storageKey) ?? "auto";
    let scheme = stored;
    if (stored === "auto") {
      scheme = prefersDark() ? "dark" : "light";
    }
    root.setAttribute("data-mantine-color-scheme", scheme);
  } catch {
    // localStorage が使えない環境ではサーバーの初期値のままにする
  }
}

/** `<head>` に差し込むスクリプト本体。 */
export const colorSchemeScript = `(${applyColorScheme.toString()})({storage:localStorage,prefersDark:function(){return window.matchMedia("(prefers-color-scheme: dark)").matches},root:document.documentElement,storageKey:${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)}})`;
