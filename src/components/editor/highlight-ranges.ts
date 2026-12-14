import { markdownLanguage } from "@codemirror/lang-markdown";
import { compileHighlightRule } from "../../shared/highlights";
import type { HighlightRule } from "../../shared/types";

export type TextRange = { from: number; to: number };
export type HighlightRange = TextRange & { ruleIndex: number };
export type HighlightLine = { from: number; text: string };
export type HighlightMatches = { ranges: Array<HighlightRange>; attempts: number };
export type HighlightLimits = {
  perLine?: number;
  perUpdate?: number;
  milliseconds?: number;
};

export function excludedRanges(source: string): Array<TextRange> {
  const excluded: Array<TextRange> = [];
  markdownLanguage.parser.parse(source).iterate({
    enter(node) {
      if (["InlineCode", "FencedCode", "CodeBlock", "URL", "Autolink"].includes(node.name)) {
        excluded.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  // 裸の URL も、Markdown パーサーの認識に依存せず除外する。
  for (const match of source.matchAll(/(?:https?:\/\/|mailto:|www\.)[^\s<>]+/giu)) {
    excluded.push({ from: match.index, to: match.index + match[0].length });
  }
  return excluded;
}

/** 同期の時間上限は exec の間で確認する。ブラウザでは Worker 側で実行し、停止不能な exec 自体も中断する。 */
export function matchHighlightLines(
  lines: Array<HighlightLine>,
  rules: Array<HighlightRule>,
  excluded: Array<TextRange>,
  limits: HighlightLimits = {},
): HighlightMatches {
  const result: Array<HighlightRange> = [];
  const perLine = limits.perLine ?? 100;
  const perUpdate = limits.perUpdate ?? 2000;
  const milliseconds = limits.milliseconds ?? 12;
  const started = performance.now();
  let count = 0;
  for (const [ruleIndex, rule] of rules.entries()) {
    if (!rule.enabled) {
      continue;
    }
    const regex = compileHighlightRule(rule);
    if (!regex) {
      continue;
    }
    let exhausted = false;
    for (const line of lines) {
      regex.lastIndex = 0;
      let lineCount = 0;
      while (true) {
        if (count >= perUpdate || performance.now() - started >= milliseconds) {
          return { ranges: result, attempts: count };
        }
        if (lineCount >= perLine) {
          exhausted = true;
          break;
        }
        const match = regex.exec(line.text);
        if (!match) {
          break;
        }
        // 空一致は、その規則の探索を終了する。Unicode の途中へ lastIndex を進めない。
        if (match[0].length === 0) {
          exhausted = true;
          break;
        }
        lineCount += 1;
        count += 1;
        const from = line.from + match.index;
        const to = from + match[0].length;
        if (!excluded.some((range) => range.from < to && range.to > from)) {
          result.push({ from, to, ruleIndex });
        }
      }
      if (exhausted) {
        break;
      }
    }
  }
  return { ranges: result, attempts: count };
}

/** View に依存しない原文→範囲の計算。テストと静的なプレビュー用。 */
export function calculateHighlightRanges(
  source: string,
  rules: Array<HighlightRule>,
  limits: HighlightLimits = {},
): Array<HighlightRange> {
  let from = 0;
  const lines = source.split("\n").map((text) => {
    const line = { from, text };
    from += text.length + 1;
    return line;
  });
  return matchHighlightLines(lines, rules, excludedRanges(source), limits).ranges;
}
