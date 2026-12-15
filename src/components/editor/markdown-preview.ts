import { syntaxTree } from "@codemirror/language";
import { StateEffect, StateField } from "@codemirror/state";
import type { EditorState, Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";

const focusChanged = StateEffect.define<boolean>();

class TableWidget extends WidgetType {
  constructor(
    readonly rows: Array<Array<{ text: string; from: number }>>,
    readonly readOnly: boolean,
  ) {
    super();
  }
  toDOM(view: EditorView) {
    const table = document.createElement("table");
    table.className = "md-table";
    for (const [index, row] of this.rows.entries()) {
      const tr = table.insertRow();
      for (const cell of row) {
        const td = document.createElement(index === 0 ? "th" : "td");
        td.textContent = cell.text;
        td.dataset.sourceFrom = String(cell.from);
        td.dataset.sourceTo = String(cell.from + cell.text.length);
        tr.insertAdjacentElement("beforeend", td);
        if (!this.readOnly) {
          td.addEventListener("click", () => {
            view.dispatch({ selection: { anchor: cell.from }, scrollIntoView: true });
            view.focus();
          });
        }
      }
    }
    return table;
  }
  ignoreEvent() {
    return true;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly from: number,
    readonly readOnly: boolean,
  ) {
    super();
  }
  toDOM(view: EditorView) {
    const image = document.createElement("img");
    image.src = this.src;
    image.alt = this.alt;
    image.className = "md-image";
    if (!this.readOnly) {
      image.addEventListener("click", () => {
        view.dispatch({ selection: { anchor: this.from }, scrollIntoView: true });
        view.focus();
      });
    }
    return image;
  }
  ignoreEvent() {
    return true;
  }
}

class BulletWidget extends WidgetType {
  constructor(readonly label: string) {
    super();
  }
  toDOM() {
    const bullet = document.createElement("span");
    bullet.textContent = this.label;
    bullet.className = "md-list-mark";
    return bullet;
  }
}

function preview(state: EditorState, focused: boolean) {
  const ranges: Array<Range<Decoration>> = [];
  const readOnly = state.readOnly;
  syntaxTree(state).iterate({
    enter(node) {
      const { name, from, to } = node;
      const editing =
        !readOnly &&
        focused &&
        state.selection.ranges.some(
          (selection) =>
            from <= state.doc.lineAt(selection.to).to &&
            to >= state.doc.lineAt(selection.from).from,
        );
      const mark = (className: string) => {
        if (from < to) {
          ranges.push(Decoration.mark({ class: className }).range(from, to));
        }
      };
      if (name === "Table" && !editing) {
        const header = node.node.getChild("TableHeader");
        const rows = (header ? [header, ...node.node.getChildren("TableRow")] : []).map((row) =>
          row
            .getChildren("TableCell")
            .map((cell) => ({ text: state.sliceDoc(cell.from, cell.to), from: cell.from })),
        );
        if (rows.length > 0) {
          ranges.push(
            Decoration.replace({ widget: new TableWidget(rows, readOnly), block: true }).range(
              from,
              to,
            ),
          );
          return false;
        }
      }
      if (name === "Image" && !editing) {
        const url = node.node.getChild("URL");
        const src = url ? state.sliceDoc(url.from, url.to) : "";
        if (/^(https?:\/\/|\/(?!\/))/.test(src)) {
          const label = state.sliceDoc(from, to).match(/^!\[([^\]]*)\]/)?.[1] ?? "";
          ranges.push(
            Decoration.replace({ widget: new ImageWidget(src, label, from, readOnly) }).range(
              from,
              to,
            ),
          );
          return false;
        }
      }
      if (/^(ATX|Setext)Heading/.test(name)) {
        ranges.push(
          Decoration.line({ class: `md-heading md-h${name.at(-1)}` }).range(
            state.doc.lineAt(from).from,
          ),
        );
      } else if (name === "StrongEmphasis") {
        mark("md-strong");
      } else if (name === "Emphasis") {
        mark("md-emphasis");
      } else if (name === "Strikethrough") {
        mark("md-strike");
      } else if (name === "InlineCode") {
        mark("md-code");
      } else if (name === "FencedCode" || name === "CodeBlock") {
        for (let pos = state.doc.lineAt(from).from; pos <= to;) {
          ranges.push(Decoration.line({ class: "md-code-block" }).range(pos));
          const line = state.doc.lineAt(pos);
          if (line.to >= to) {
            break;
          }
          pos = line.to + 1;
        }
      } else if (name === "Blockquote") {
        for (let pos = state.doc.lineAt(from).from; pos < to;) {
          ranges.push(Decoration.line({ class: "md-blockquote" }).range(pos));
          pos = state.doc.lineAt(pos).to + 1;
        }
      } else if (name === "Link" || name === "Autolink") {
        const url = node.node.getChild("URL");
        const href = url ? state.sliceDoc(url.from, url.to) : "";
        const safe = /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href);
        ranges.push(
          Decoration.mark({
            class: "md-link",
            tagName: readOnly && safe ? "a" : "span",
            attributes:
              readOnly && safe ? { href, target: "_blank", rel: "noopener noreferrer" } : {},
          }).range(from, to),
        );
      } else if (name === "HorizontalRule" && !editing) {
        mark("md-rule");
      }
      // 編集中の行だけ記法を見せ、ほかの行は整形した見た目にする。原文は変えない。
      if (
        !editing &&
        ([
          "HeaderMark",
          "EmphasisMark",
          "StrikethroughMark",
          "CodeMark",
          "CodeInfo",
          "LinkMark",
          "QuoteMark",
        ].includes(name) ||
          (name === "URL" && node.node.parent?.name === "Link"))
      ) {
        // 見出し・引用の記号は、後ろの空白ごと隠して本文を行頭にそろえる。
        const space =
          (name === "HeaderMark" || name === "QuoteMark") && state.sliceDoc(to, to + 1) === " "
            ? 1
            : 0;
        if (from < to) {
          ranges.push(Decoration.replace({}).range(from, to + space));
        }
      }
      if (!editing && name === "ListMark") {
        const source = state.sliceDoc(from, to);
        const label = /^\d/.test(source) ? source : "•";
        ranges.push(Decoration.replace({ widget: new BulletWidget(label) }).range(from, to));
      }
    },
  });
  return Decoration.set(ranges, true);
}

export function markdownPreview() {
  const field = StateField.define({
    create(state) {
      return { focused: false, decorations: preview(state, false) };
    },
    update(previous, transaction) {
      let focused = previous.focused;
      for (const effect of transaction.effects) {
        if (effect.is(focusChanged)) {
          focused = effect.value;
        }
      }
      if (
        !transaction.docChanged &&
        !transaction.selection &&
        focused === previous.focused &&
        !transaction.reconfigured &&
        syntaxTree(transaction.startState) === syntaxTree(transaction.state)
      ) {
        return previous;
      }
      return { focused, decorations: preview(transaction.state, focused) };
    },
    provide: (value) => EditorView.decorations.from(value, (state) => state.decorations),
  });
  return [
    field,
    EditorView.domEventHandlers({
      focus(_event, view) {
        view.dispatch({ effects: focusChanged.of(true) });
      },
      blur(_event, view) {
        view.dispatch({ effects: focusChanged.of(false) });
      },
    }),
  ];
}
