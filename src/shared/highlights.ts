// 独自ハイライトのルール。画面（エディター・設定）とサーバー（保存時の検証）の両方から読む。
import type { HighlightRule } from "./types";

/** ルールを正規表現にする。literal は記号をそのままの文字として扱う。不正なら null。 */
export function compileHighlightRule(
  rule: Pick<HighlightRule, "pattern" | "mode" | "caseSensitive">,
): RegExp | null {
  const source =
    rule.mode === "literal"
      ? rule.pattern.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
      : rule.pattern;
  try {
    return new RegExp(source, rule.caseSensitive ? "gu" : "giu");
  } catch {
    return null;
  }
}

/** 保存できないルールなら理由を返す。問題なければ null。 */
export function highlightRuleError(
  rule: Pick<HighlightRule, "pattern" | "mode" | "caseSensitive">,
): string | null {
  if (rule.pattern.length === 0) {
    return "Enter a pattern";
  }
  const regex = compileHighlightRule(rule);
  if (!regex) {
    return "Not a valid regular expression";
  }
  // 空文字に一致するパターンは、どこにも色が付かないうえ探索が終わらない原因になる。
  if (regex.test("")) {
    return "Patterns that match an empty string can't be used";
  }
  return null;
}
