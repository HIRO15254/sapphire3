import { describe, expect, it } from "vite-plus/test";
import { calculateHighlightRanges } from "../src/components/editor/highlight-ranges";
import type { HighlightRule } from "../src/shared/types";

function rule(pattern: string, options: Partial<HighlightRule> = {}): HighlightRule {
  return {
    id: pattern,
    pattern,
    mode: "literal",
    caseSensitive: true,
    enabled: true,
    color: null,
    background: null,
    bold: false,
    italic: false,
    underline: false,
    ...options,
  };
}

const limits = { milliseconds: 1000 };

describe("エディターの独自ハイライト", () => {
  it("リテラルの記号と正規表現を区別する", () => {
    expect(
      calculateHighlightRanges("A.o AAo", [rule("A.o"), rule("A.o", { mode: "regex" })], limits),
    ).toEqual([
      { from: 0, to: 3, ruleIndex: 0 },
      { from: 0, to: 3, ruleIndex: 1 },
      { from: 4, to: 7, ruleIndex: 1 },
    ]);
  });
  it("大文字小文字の指定を尊重する", () => {
    expect(
      calculateHighlightRanges(
        "BTN btn",
        [rule("BTN"), rule("BTN", { caseSensitive: false })],
        limits,
      ),
    ).toEqual([
      { from: 0, to: 3, ruleIndex: 0 },
      { from: 0, to: 3, ruleIndex: 1 },
      { from: 4, to: 7, ruleIndex: 1 },
    ]);
  });
  it("重なった規則を適用順のまま返す", () => {
    expect(calculateHighlightRanges("BTN", [rule("TN"), rule("BTN")], limits)).toEqual([
      { from: 1, to: 3, ruleIndex: 0 },
      { from: 0, to: 3, ruleIndex: 1 },
    ]);
  });
  it("コードと URL を除外し、リンクの表示文字は残す", () => {
    const source =
      "`BTN`\n```text\nBTN\n```\n    BTN\n[BTN](https://example.com/BTN)\nhttps://example.com/BTN\nwww.example.com/BTN\nBTN";
    const result = calculateHighlightRanges(source, [rule("BTN")], limits);
    expect(result).toEqual([
      { from: source.indexOf("[BTN]") + 1, to: source.indexOf("[BTN]") + 4, ruleIndex: 0 },
      { from: source.lastIndexOf("BTN"), to: source.length, ruleIndex: 0 },
    ]);
  });
  it("複数のバッククォートとチルダのコードも除外する", () => {
    const source = "`` `BTN` ``\n\n~~~\nBTN\n~~~\nBTN";
    expect(calculateHighlightRanges(source, [rule("BTN")], limits)).toEqual([
      { from: source.lastIndexOf("BTN"), to: source.length, ruleIndex: 0 },
    ]);
  });
  it("空一致で打ち切り、後続の規則は処理する", () => {
    expect(
      calculateHighlightRanges("BTN", [rule("(?=B)", { mode: "regex" }), rule("BTN")], limits),
    ).toEqual([{ from: 0, to: 3, ruleIndex: 1 }]);
  });
  it("行の上限に達した規則をその更新で打ち切る", () => {
    expect(calculateHighlightRanges("AAAA\nAAAA", [rule("A")], { ...limits, perLine: 2 })).toEqual([
      { from: 0, to: 1, ruleIndex: 0 },
      { from: 1, to: 2, ruleIndex: 0 },
    ]);
  });
  it("更新全体の一致数に上限を設ける", () => {
    expect(
      calculateHighlightRanges("AA\nAA", [rule("A"), rule("A")], { ...limits, perUpdate: 3 }),
    ).toEqual([
      { from: 0, to: 1, ruleIndex: 0 },
      { from: 1, to: 2, ruleIndex: 0 },
      { from: 3, to: 4, ruleIndex: 0 },
    ]);
  });
  it("無効な正規表現と無効化された規則を無視する", () => {
    expect(
      calculateHighlightRanges(
        "BTN",
        [rule("[", { mode: "regex" }), rule("BTN", { enabled: false })],
        limits,
      ),
    ).toEqual([]);
  });
  it("処理時間の上限に達した更新を終了する", () => {
    expect(calculateHighlightRanges("BTN", [rule("BTN")], { milliseconds: 0 })).toEqual([]);
  });
});
