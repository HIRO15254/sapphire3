import { syntaxTree } from "@codemirror/language";
import { Decoration, ViewPlugin } from "@codemirror/view";
import type { DecorationSet, EditorView, ViewUpdate } from "@codemirror/view";
import type { HighlightRule } from "../../shared/types";
import type { HighlightLine, HighlightRange, TextRange } from "./highlight-ranges";
import type { HighlightRequest, HighlightResponse } from "./highlight-worker";

export function highlightStyle(rule: HighlightRule): string {
  return [
    rule.color ? `color:${rule.color}` : "",
    rule.background ? `background-color:${rule.background}` : "",
    rule.bold ? "font-weight:bold" : "",
    rule.italic ? "font-style:italic" : "",
    rule.underline ? "text-decoration:underline" : "",
  ]
    .filter(Boolean)
    .join(";");
}

function paintTableCells(
  view: EditorView,
  ranges: Array<HighlightRange>,
  rules: Array<HighlightRule>,
) {
  for (const cell of view.dom.querySelectorAll<HTMLElement>(".md-table [data-source-from]")) {
    const from = Number(cell.dataset.sourceFrom);
    const to = Number(cell.dataset.sourceTo);
    const matches = ranges.filter((range) => range.from < to && range.to > from);
    const boundaries = [
      ...new Set([
        from,
        to,
        ...matches.flatMap((range) => [Math.max(from, range.from), Math.min(to, range.to)]),
      ]),
    ].sort((a, b) => a - b);
    cell.replaceChildren();
    for (let index = 0; index < boundaries.length - 1; index += 1) {
      const start = boundaries[index];
      const end = boundaries[index + 1];
      if (start === undefined || end === undefined) {
        continue;
      }
      const span = document.createElement("span");
      span.textContent = view.state.sliceDoc(start, end);
      span.style.cssText = matches
        .filter((range) => range.from <= start && range.to >= end)
        .flatMap((range) => {
          const rule = rules[range.ruleIndex];
          return rule ? [highlightStyle(rule)] : [];
        })
        .join(";");
      cell.insertAdjacentElement("beforeend", span);
    }
  }
}

export function highlightPlugin(rules: Array<HighlightRule>) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet = Decoration.none;
      worker: Worker | null = null;
      timer: number | undefined;
      generation = 0;

      constructor(view: EditorView) {
        this.compute(view);
      }

      compute(view: EditorView) {
        this.stop();
        const generation = ++this.generation;
        this.decorations = Decoration.none;
        const lines: Array<HighlightLine> = [];
        const excluded: Array<TextRange> = [];
        const visible = view.viewport;
        for (let pos = view.state.doc.lineAt(visible.from).from; pos <= visible.to;) {
          const line = view.state.doc.lineAt(pos);
          lines.push({ from: line.from, text: line.text });
          for (const match of line.text.matchAll(/(?:https?:\/\/|mailto:|www\.)[^\s<>]+/giu)) {
            excluded.push({
              from: line.from + match.index,
              to: line.from + match.index + match[0].length,
            });
          }
          if (line.to === view.state.doc.length) {
            break;
          }
          pos = line.to + 1;
        }
        syntaxTree(view.state).iterate({
          from: visible.from,
          to: visible.to,
          enter(node) {
            if (["InlineCode", "FencedCode", "CodeBlock", "URL", "Autolink"].includes(node.name)) {
              excluded.push({ from: node.from, to: node.to });
              return false;
            }
          },
        });
        const ranges: Array<HighlightRange> = [];
        let ruleIndex = -1;
        let remainingMilliseconds = 40;
        let started = 0;
        let attempts = 0;
        const finish = () => {
          if (generation !== this.generation) {
            return;
          }
          this.stop();
          this.decorations = Decoration.set(
            ranges.map((range) => {
              const rule = rules[range.ruleIndex];
              return Decoration.mark({
                attributes: { style: rule ? highlightStyle(rule) : "" },
              }).range(range.from, range.to);
            }),
            true,
          );
          // Worker の返答時にのみ View を更新する。文書変更・onChange は発生しない。
          view.dispatch({});
          paintTableCells(view, ranges, rules);
        };
        const next = () => {
          clearTimeout(this.timer);
          ruleIndex += 1;
          while (ruleIndex < rules.length && !rules[ruleIndex]?.enabled) {
            ruleIndex += 1;
          }
          const rule = rules[ruleIndex];
          if (!rule || remainingMilliseconds <= 0 || attempts >= 2000) {
            finish();
            return;
          }
          if (!this.worker) {
            startWorker();
            return;
          }
          const request: HighlightRequest = {
            lines,
            excluded,
            rules: [rule],
            limits: {
              perUpdate: 2000 - attempts,
              milliseconds: Math.min(6, remainingMilliseconds),
            },
          };
          started = performance.now();
          this.worker.postMessage(request);
          // 停止不能な exec は Worker ごと終了し、次の規則へ進む。
          this.timer = window.setTimeout(
            () => {
              remainingMilliseconds -= performance.now() - started;
              this.stop();
              next();
            },
            Math.min(10, remainingMilliseconds),
          );
        };
        const startWorker = () => {
          const worker = new Worker(new URL("./highlight-worker.ts", import.meta.url), {
            type: "module",
          });
          this.worker = worker;
          worker.addEventListener("message", (event: MessageEvent<HighlightResponse | "ready">) => {
            if (this.worker !== worker || generation !== this.generation) {
              return;
            }
            if (event.data === "ready") {
              // ready までのモジュール読込時間は正規表現の処理時間に含めない。
              ruleIndex -= 1;
              next();
              return;
            }
            remainingMilliseconds -= performance.now() - started;
            attempts += event.data.attempts;
            for (const range of event.data.ranges) {
              ranges.push({ ...range, ruleIndex });
            }
            next();
          });
          worker.addEventListener("error", () => {
            if (this.worker !== worker || generation !== this.generation) {
              return;
            }
            this.stop();
            next();
          });
        };
        // ViewPlugin の初期化中には dispatch できないので、初回も非同期に開始する。
        queueMicrotask(() => {
          if (generation === this.generation) {
            next();
          }
        });
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          update.transactions.some((transaction) => transaction.reconfigured) ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.compute(update.view);
        }
      }
      stop() {
        this.worker?.terminate();
        this.worker = null;
        clearTimeout(this.timer);
        this.timer = undefined;
      }
      destroy() {
        this.generation += 1;
        this.stop();
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}
