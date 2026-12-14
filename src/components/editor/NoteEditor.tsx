import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as editorPlaceholder } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import type { HighlightRule } from "../../shared/types";
import { highlightPlugin } from "./highlight-plugin";
import { markdownPreview } from "./markdown-preview";
import { editorTheme } from "./theme";

export type NoteEditorProps = {
  /**
   * Markdown 原文。エディター内部の文書が正で、外から違う値が来たときだけ置き換える
   * （入力のたびに親が同じ値を返しても、カーソルや日本語変換を乱さない）。
   */
  value: string;
  onChange?: (markdown: string) => void;
  /** 表示だけに適用する独自ハイライト（適用順）。原文は変えない。 */
  highlights: Array<HighlightRule>;
  /** true なら読み取り専用の整形表示（まとめの表示、過去の版の閲覧） */
  readOnly?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  /** 最小の高さ（CSSの値）。内容に合わせて伸びる */
  minHeight?: string;
};

const externalValue = Annotation.define<boolean>();

type EditorInstance = {
  view: EditorView;
  highlights: Compartment;
  readOnly: Compartment;
  appearance: Compartment;
  placeholder: Compartment;
};

/** 人物・店舗・セッション共通。文書を再生成せず、設定だけを差し替える。 */
export function NoteEditor({
  value,
  onChange,
  highlights,
  readOnly = false,
  autoFocus = false,
  placeholder = "Markdown でメモを書く",
  minHeight = "160px",
}: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<EditorInstance | null>(null);
  const changeHandler = useRef(onChange);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    changeHandler.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!host.current) {
      return;
    }
    const highlightConfig = new Compartment();
    const readOnlyConfig = new Compartment();
    const appearanceConfig = new Compartment();
    const placeholderConfig = new Compartment();
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          markdown({ base: markdownLanguage }),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          markdownPreview(),
          highlightConfig.of(highlightPlugin(highlights)),
          readOnlyConfig.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
          appearanceConfig.of(editorTheme(minHeight)),
          placeholderConfig.of(editorPlaceholder(placeholder)),
          EditorView.contentAttributes.of({ "aria-label": "Markdown メモ" }),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              update.transactions.some(
                (transaction) => transaction.docChanged && !transaction.annotation(externalValue),
              )
            ) {
              changeHandler.current?.(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    instance.current = {
      view,
      highlights: highlightConfig,
      readOnly: readOnlyConfig,
      appearance: appearanceConfig,
      placeholder: placeholderConfig,
    };
    setMounted(true);
    return () => {
      instance.current = null;
      view.destroy();
    };
    // 初期値だけで作成する。以後の変更は下の Effect が同じ View に反映する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mounted && autoFocus && !readOnly) {
      instance.current?.view.focus();
    }
  }, [mounted, autoFocus, readOnly]);

  useEffect(() => {
    const editor = instance.current;
    if (!editor || editor.view.state.doc.toString() === value) {
      return;
    }
    let active = true;
    const apply = () => {
      if (!active) {
        return;
      }
      if (editor.view.state.doc.toString() !== value) {
        editor.view.dispatch({
          changes: { from: 0, to: editor.view.state.doc.length, insert: value },
          annotations: externalValue.of(true),
        });
      }
    };
    if (!editor.view.composing) {
      apply();
      return;
    }
    // 外部からの置換も変換確定を待つ。同じ値のエコーは常に何もしない。
    const settled = () => queueMicrotask(apply);
    editor.view.contentDOM.addEventListener("compositionend", settled);
    return () => {
      active = false;
      editor.view.contentDOM.removeEventListener("compositionend", settled);
    };
  }, [value]);

  useEffect(() => {
    const editor = instance.current;
    if (editor) {
      editor.view.dispatch({ effects: editor.highlights.reconfigure(highlightPlugin(highlights)) });
    }
  }, [highlights]);

  useEffect(() => {
    const editor = instance.current;
    if (editor) {
      editor.view.dispatch({
        effects: editor.readOnly.reconfigure([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
      });
    }
  }, [readOnly]);

  useEffect(() => {
    const editor = instance.current;
    if (editor) {
      editor.view.dispatch({
        effects: [
          editor.appearance.reconfigure(editorTheme(minHeight)),
          editor.placeholder.reconfigure(editorPlaceholder(placeholder)),
        ],
      });
    }
  }, [minHeight, placeholder]);

  return (
    <div style={{ minHeight, position: "relative" }}>
      {!mounted && (
        <pre
          style={{
            minHeight,
            margin: 0,
            padding: "10px 12px",
            boxSizing: "border-box",
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
            fontFamily: "var(--mantine-font-family)",
            fontSize: "16px",
            border: "1px solid var(--mantine-color-default-border)",
            borderRadius: "var(--mantine-radius-sm)",
          }}
        >
          {readOnly ? value : ""}
        </pre>
      )}
      <div ref={host} style={{ display: mounted ? undefined : "none", minHeight }} />
    </div>
  );
}
