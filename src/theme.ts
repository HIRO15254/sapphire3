import {
  Badge,
  Button,
  ColorInput,
  createTheme,
  Drawer,
  Modal,
  NativeSelect,
  PasswordInput,
  Select,
  Textarea,
  TextInput,
} from "@mantine/core";

// アプリ全体のテーマ。色・フォント・角丸を変えるだけで印象はかなり変わる。
// Mantine 10 の既定パレットは OKLCH。CSS 変数を hex 前提で読まないこと。
//
// スマホが主なので、入力欄とボタンは md（高さ42px・文字16px）を既定にする。
// 入力欄の文字が16px未満だと、iOS はフォーカス時に画面を拡大してしまう。
export const theme = createTheme({
  primaryColor: "indigo",
  defaultRadius: "md",
  // Noto Sans JP は Web フォント（middleware/01.color-scheme.ts で読み込む）。届くまでは端末の文字で出る。
  fontFamily: '"Noto Sans JP", system-ui, -apple-system, "Segoe UI", "Hiragino Sans", sans-serif',
  components: {
    // バッジは書いたとおりの大文字・小文字で出す（既定はすべて大文字）。
    Badge: Badge.extend({ defaultProps: { tt: "none" } }),
    Button: Button.extend({ defaultProps: { size: "md" } }),
    TextInput: TextInput.extend({ defaultProps: { size: "md" } }),
    PasswordInput: PasswordInput.extend({ defaultProps: { size: "md" } }),
    NativeSelect: NativeSelect.extend({ defaultProps: { size: "md" } }),
    Select: Select.extend({ defaultProps: { size: "md" } }),
    Textarea: Textarea.extend({ defaultProps: { size: "md" } }),
    ColorInput: ColorInput.extend({ defaultProps: { size: "md" } }),
    // 見出しは中の項目名より強くする（既定は通常の太さ）
    Modal: Modal.extend({ styles: { title: { fontWeight: 700 } } }),
    Drawer: Drawer.extend({ styles: { title: { fontWeight: 700 } } }),
  },
});
