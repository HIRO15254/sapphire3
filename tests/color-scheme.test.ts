import { describe, expect, it } from "vite-plus/test";
import {
  applyColorScheme,
  COLOR_SCHEME_STORAGE_KEY,
  colorSchemeScript,
} from "../src/lib/color-scheme";

function run(stored: string | null, osDark: boolean) {
  const attributes = new Map<string, string>();
  applyColorScheme({
    storage: { getItem: (key) => (key === COLOR_SCHEME_STORAGE_KEY ? stored : null) },
    prefersDark: () => osDark,
    root: {
      setAttribute: (name, value) => {
        attributes.set(name, value);
      },
    },
    storageKey: COLOR_SCHEME_STORAGE_KEY,
  });
  return attributes.get("data-mantine-color-scheme");
}

describe("applyColorScheme", () => {
  it("保存された配色をそのまま使う", () => {
    expect(run("dark", false)).toBe("dark");
    expect(run("light", true)).toBe("light");
  });

  it("保存がない、または auto のときは OS の設定に従う", () => {
    expect(run(null, true)).toBe("dark");
    expect(run(null, false)).toBe("light");
    expect(run("auto", true)).toBe("dark");
  });

  it("localStorage が使えなくても例外を出さない", () => {
    expect(() =>
      applyColorScheme({
        storage: {
          getItem: () => {
            throw new Error("denied");
          },
        },
        prefersDark: () => false,
        root: { setAttribute: () => {} },
        storageKey: COLOR_SCHEME_STORAGE_KEY,
      }),
    ).not.toThrow();
  });
});

describe("colorSchemeScript", () => {
  it("関数を即時実行する1つの式になっている", () => {
    expect(colorSchemeScript.startsWith("(")).toBe(true);
    expect(colorSchemeScript).toContain(JSON.stringify(COLOR_SCHEME_STORAGE_KEY));
  });
});
