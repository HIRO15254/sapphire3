import { EditorSelection } from "@codemirror/state";
import type { EditorState, Line } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

/** 装飾ボタンが実行する編集。Markdown の記法を原文に書き足すだけで、独自の書式は持たない。 */
export type FormatCommand = (view: EditorView) => void;

const applied = { scrollIntoView: true, userEvent: "input.format" };

/** 選択範囲を記号で囲む。すでに囲まれていれば外す。選択がなければ記号の間にカーソルを置く。 */
function toggleInline(mark: string): FormatCommand {
  const size = mark.length;
  const stars = mark === "*" || mark === "**";
  // open は開く記号で終わる文字列、close は閉じる記号で始まる文字列。
  // `*` は太字（**）と斜体（*）で共有するので、連続する数で見分ける。
  const has = (open: string, close: string) => {
    if (!stars) {
      return open.endsWith(mark) && close.startsWith(mark);
    }
    const run = Math.min(open.length - open.replace(/\*+$/, "").length, close.search(/[^*]|$/));
    return mark === "**" ? run >= 2 : run === 1 || run === 3;
  };
  return (view) => {
    const { state } = view;
    view.dispatch(
      state.changeByRange((range) => {
        const { from, to } = range;
        const before = state.sliceDoc(Math.max(0, from - 3), from);
        const after = state.sliceDoc(to, Math.min(state.doc.length, to + 3));
        if (has(before, after)) {
          return {
            changes: [
              { from: from - size, to: from },
              { from: to, to: to + size },
            ],
            range: EditorSelection.range(from - size, to - size),
          };
        }
        // 記号ごと選択している場合
        const text = state.sliceDoc(from, to);
        const lead = stars ? text.slice(0, text.search(/[^*]|$/)) : text.slice(0, size);
        const trail = stars ? text.slice(text.replace(/\*+$/, "").length) : text.slice(-size);
        if (lead.length + trail.length < text.length && has(lead, trail)) {
          return {
            changes: { from, to, insert: text.slice(size, -size) },
            range: EditorSelection.range(from, to - size * 2),
          };
        }
        return {
          changes: [
            { from, insert: mark },
            { from: to, insert: mark },
          ],
          range: EditorSelection.range(from + size, to + size),
        };
      }),
      applied,
    );
  };
}

/** 選択範囲にかかる行。複数行を選んだときは、空行に記号を付けない。 */
function selectedLines(state: EditorState) {
  const lines: Array<Line> = [];
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let number = state.doc.lineAt(range.from).number; number <= last; number += 1) {
      if (!lines.some((line) => line.number === number)) {
        lines.push(state.doc.line(number));
      }
    }
  }
  const filled = lines.filter((line) => line.text.trim() !== "");
  return filled.length > 0 ? filled : lines;
}

/** 各行の先頭 length 文字を insert に置き換える。カーソルは書き足した記号の後ろに残す。 */
function replacePrefixes(
  view: EditorView,
  lines: Array<Line>,
  edit: (line: Line, index: number) => { length: number; insert: string },
) {
  const changes = view.state.changes(
    lines.map((line, index) => {
      const { length, insert } = edit(line, index);
      return { from: line.from, to: line.from + length, insert };
    }),
  );
  view.dispatch({ changes, selection: view.state.selection.map(changes, 1), ...applied });
}

const BULLET = /^\s*[-*+]\s+/;
const ORDERED = /^\s*\d+[.)]\s+/;
const QUOTE = /^>\s?/;
const HEADING = /^#{1,6}\s+/;

function matched(pattern: RegExp, text: string) {
  return pattern.exec(text)?.[0] ?? "";
}

/** 箇条書き・番号付きの切り替え。全行がすでにその形なら外す。もう一方の形の行は置き換える。 */
function toggleList(ordered: boolean): FormatCommand {
  const own = ordered ? ORDERED : BULLET;
  const other = ordered ? BULLET : ORDERED;
  return (view) => {
    const lines = selectedLines(view.state);
    const remove = lines.every((line) => own.test(line.text));
    replacePrefixes(view, lines, (line, index) => {
      const indent = matched(/^\s*/, line.text);
      if (remove) {
        return { length: matched(own, line.text).length, insert: indent };
      }
      if (own.test(line.text)) {
        return { length: 0, insert: "" };
      }
      return {
        length: matched(other, line.text).length || indent.length,
        insert: `${indent}${ordered ? `${index + 1}.` : "-"} `,
      };
    });
  };
}

const toggleQuote: FormatCommand = (view) => {
  const lines = selectedLines(view.state);
  const remove = lines.every((line) => QUOTE.test(line.text));
  replacePrefixes(view, lines, (line) => {
    const mark = matched(QUOTE, line.text);
    return remove
      ? { length: mark.length, insert: "" }
      : { length: 0, insert: mark === "" ? "> " : "" };
  });
};

/** 見出しなし → ## → ### → なし の順に切り替える。ほかの段の見出しは ## にそろえる。 */
const cycleHeading: FormatCommand = (view) => {
  const lines = selectedLines(view.state);
  const level = matched(HEADING, lines[0]?.text ?? "").trim().length;
  const next = level === 2 ? "### " : level === 3 ? "" : "## ";
  replacePrefixes(view, lines, (line) => ({
    length: matched(HEADING, line.text).length,
    insert: next,
  }));
};

/** 1行の中ならインラインコード、複数行ならコードブロックにする。 */
const toggleCode: FormatCommand = (view) => {
  const { state } = view;
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(to);
  if (first.number === last.number) {
    toggleInline("`")(view);
    return;
  }
  const open = "```\n";
  view.dispatch({
    changes: [
      { from: first.from, insert: open },
      { from: last.to, insert: "\n```" },
    ],
    selection: EditorSelection.range(from + open.length, to + open.length),
    ...applied,
  });
};

/** 文字を選んでいればURLの位置、なければリンクの文字の位置にカーソルを置く。 */
const insertLink: FormatCommand = (view) => {
  const { state } = view;
  view.dispatch(
    state.changeByRange((range) => {
      const text = state.sliceDoc(range.from, range.to);
      const insert = `[${text}]()`;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.cursor(range.from + (text === "" ? 1 : insert.length - 1)),
      };
    }),
    applied,
  );
};

/**
 * カーソルのある行の下に、独立した段落として挿入する（空行ならその行に入れる）。
 * 前の行が文章のままだと「---」は見出しに、表は段落の続きになるので、空行を挟む。
 */
function insertBlock(block: string, select?: { from: number; to: number }): FormatCommand {
  return (view) => {
    const { state } = view;
    const line = state.doc.lineAt(state.selection.main.head);
    const empty = line.text.trim() === "";
    const previous = line.number > 1 ? state.doc.line(line.number - 1).text.trim() : "";
    const lead = empty ? (previous === "" ? "" : "\n") : "\n\n";
    const from = empty ? line.from : line.to;
    const start = from + lead.length;
    view.dispatch({
      changes: { from, to: line.to, insert: `${lead}${block}\n` },
      selection: select
        ? EditorSelection.range(start + select.from, start + select.to)
        : EditorSelection.cursor(start + block.length + 1),
      ...applied,
    });
  };
}

export const formatCommands = {
  bold: toggleInline("**"),
  italic: toggleInline("*"),
  strike: toggleInline("~~"),
  heading: cycleHeading,
  bullet: toggleList(false),
  ordered: toggleList(true),
  quote: toggleQuote,
  code: toggleCode,
  link: insertLink,
  rule: insertBlock("---"),
  // 最初の見出しを選択した状態にして、そのまま書き換えられるようにする。
  table: insertBlock("| Item | Content |\n| --- | --- |\n|  |  |", { from: 2, to: 6 }),
};
