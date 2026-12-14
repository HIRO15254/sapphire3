import { createTheme } from "@mantine/core";

// アプリ全体のテーマ。色・フォント・角丸を変えるだけで印象はかなり変わる。
// Mantine 10 の既定パレットは OKLCH。CSS 変数を hex 前提で読まないこと。
export const theme = createTheme({
  primaryColor: "indigo",
  defaultRadius: "md",
  fontFamily: 'system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif',
});
