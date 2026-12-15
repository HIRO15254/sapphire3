import { defineMiddleware } from "void";
import { colorSchemeScript, SSR_COLOR_SCHEME } from "../src/lib/color-scheme";

// Mantine の配色を、ページが描画される前に決める。あわせて、全ページ共通の head（言語、Web フォント）を置く。
// 詳しくは src/lib/color-scheme.ts を参照。
export default defineMiddleware(async (c, next) => {
  c.set("headDefaults", {
    htmlAttrs: { lang: "en", "data-mantine-color-scheme": SSR_COLOR_SCHEME },
    script: [{ innerHTML: colorSchemeScript }],
    // 画面の文字は Noto Sans JP（src/theme.ts）。読み込めるまで・圏外のときは端末の文字で出す（display=swap）。
    link: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;600;700&display=swap",
      },
    ],
  });
  await next();
});
