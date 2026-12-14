import { matchHighlightLines } from "./highlight-ranges";
import type {
  HighlightLine,
  HighlightLimits,
  HighlightMatches,
  TextRange,
} from "./highlight-ranges";
import type { HighlightRule } from "../../shared/types";

export type HighlightRequest = {
  lines: Array<HighlightLine>;
  excluded: Array<TextRange>;
  rules: Array<HighlightRule>;
  limits: HighlightLimits;
};
export type HighlightResponse = HighlightMatches;

self.addEventListener("message", (event: MessageEvent<HighlightRequest>) => {
  const { lines, rules, excluded, limits } = event.data;
  const response: HighlightResponse = matchHighlightLines(lines, rules, excluded, limits);
  self.postMessage(response);
});
self.postMessage("ready");
