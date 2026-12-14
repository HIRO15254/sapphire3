import { defineMiddleware } from "void";
import { colorSchemeScript, SSR_COLOR_SCHEME } from "../src/lib/color-scheme";

// Mantine の配色を、ページが描画される前に決める。
// 詳しくは src/lib/color-scheme.ts を参照。
export default defineMiddleware(async (c, next) => {
  c.set("headDefaults", {
    htmlAttrs: { lang: "ja", "data-mantine-color-scheme": SSR_COLOR_SCHEME },
    script: [{ innerHTML: colorSchemeScript }],
  });
  await next();
});
