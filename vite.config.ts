import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { voidReact } from "@void/react/plugin";
import { voidPlugin } from "void";
import { defineConfig } from "vite-plus";

// このテンプレートでは使わない Mantine の hooks・パッケージ。
// 使うと `vp check` / `vp lint` がエラーにし、代わりに何を使うかを表示する。
// 理由は AGENTS.md の「Mantine の使い方」を参照。
const restrictedMantineHooks = [
  { name: "useFetch", message: "データ取得は Void の loader（必要なら defer() + use()）を使う。" },
  { name: "useId", message: "React の useId を使う。" },
  {
    name: "useDidUpdate",
    message: "effect 前提の書き方は避ける。描画中に計算するか、イベントハンドラで処理する。",
  },
  {
    name: "useShallowEffect",
    message: "effect 前提の書き方は避ける。React Compiler がメモ化を担当する。",
  },
  { name: "usePrevious", message: "effect 前提の書き方は避ける。必要な値は state に持つ。" },
  { name: "useIsFirstRender", message: "effect 前提の書き方は避ける。" },
  { name: "useForceUpdate", message: "強制再描画は使わない。状態を正しく持つ。" },
  { name: "useMounted", message: "マウント判定に頼らない。SSR と同じ結果になる描画にする。" },
];

export default defineConfig({
  server: {
    // スマホからの確認用。Tailscale Serve（https://<端末名>.<tailnet>.ts.net）経由の Host を通す。
    allowedHosts: [".ts.net"],
  },
  fmt: {
    // 設計資料・比較デモ・生成物は整形の対象外。
    ignorePatterns: ["docs/**", "playground/**", "db/migrations/**"],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "**/dist/**",
      "**/.void/**",
      "**/.wrangler/**",
      "**/.cloudflare/**",
      "playground/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@mantine/hooks",
              importNames: restrictedMantineHooks.map((hook) => hook.name),
              message:
                "このテンプレートで使わない hook です（AGENTS.md の「Mantine の使い方」を参照）。" +
                restrictedMantineHooks.map((hook) => ` ${hook.name}: ${hook.message}`).join(""),
            },
            {
              name: "@mantine/form",
              message:
                "フォームは Void の useForm / <Form>、または React のフォームアクションを使う。",
            },
            {
              name: "@mantine/core",
              importNames: ["ColorSchemeScript"],
              message:
                "Void では <head> に置けない。配色は middleware/01.color-scheme.ts が設定している。",
            },
          ],
        },
      ],
    },
  },
  plugins: [voidPlugin(), voidReact({ react: { compiler: true } })],
  test: {
    // void/db をテスト用の D1 に差し替える（tests/helpers/db.ts を参照）。
    setupFiles: ["tests/setup.ts"],
  },
});
