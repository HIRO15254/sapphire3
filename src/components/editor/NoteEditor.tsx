import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as editorPlaceholder } from "@codemirror/view";
import { Box, Divider } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { HighlightRule } from "../../shared/types";
import { EditorToolbar } from "./EditorToolbar";
import { formatCommands } from "./format-commands";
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
  /**
   * true なら枠なしで親の幅と高さいっぱいに広げ、装飾ボタンの列を下端に置く（卓の人物のシートのまとめ）。
   * 長い本文はエディターの中でスクロールする。
   */
  fill?: boolean;
  /** 入力欄にフォーカスが入った・外れたとき */
  onFocusChange?: (focused: boolean) => void;
  /** 本文の領域の右下に固定して重ねる表示（保存の状態）。本文が隠れないよう、下に余白を取る。 */
  corner?: ReactNode;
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
  placeholder = "Write a note in Markdown",
  minHeight = "160px",
  fill = false,
  onFocusChange,
  corner,
}: NoteEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<EditorInstance | null>(null);
  const changeHandler = useRef(onChange);
  const focusHandler = useRef(onFocusChange);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    changeHandler.current = onChange;
    focusHandler.current = onFocusChange;
  }, [onChange, onFocusChange]);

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
          keymap.of([
            {
              key: "Mod-b",
              run(target) {
                formatCommands.bold(target);
                return true;
              },
            },
            {
              key: "Mod-i",
              run(target) {
                formatCommands.italic(target);
                return true;
              },
            },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.lineWrapping,
          markdownPreview(),
          highlightConfig.of(highlightPlugin(highlights)),
          readOnlyConfig.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
          appearanceConfig.of(editorTheme(minHeight, fill)),
          placeholderConfig.of(editorPlaceholder(placeholder)),
          EditorView.contentAttributes.of({ "aria-label": "Markdown note" }),
          EditorView.updateListener.of((update) => {
            if (update.focusChanged) {
              focusHandler.current?.(update.view.hasFocus);
            }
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
      // フォーカスを持ったまま外されると blur が届かないので、ここで知らせる。
      if (view.hasFocus) {
        focusHandler.current?.(false);
      }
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
          editor.appearance.reconfigure(editorTheme(minHeight, fill)),
          editor.placeholder.reconfigure(editorPlaceholder(placeholder)),
        ],
      });
    }
  }, [minHeight, fill, placeholder]);

  const hasCorner = corner !== undefined && corner !== null;
  // 編集用のエディター（onChange あり）は、読み込み中で一時的に読み取り専用でもボタンの列を出しておく（後から出すと本文がずれる）。
  const toolbar = onChange && (
    <EditorToolbar
      disabled={readOnly}
      onCommand={(command) => {
        const view = instance.current?.view;
        if (view) {
          command(view);
          view.focus();
        }
      }}
    />
  );
  // 通常は装飾ボタンの列と本文を1つの枠に入れ、枠全体を入力欄として見せる（枠線とフォーカスの輪は .note-editor）。
  // fill は枠なしで親いっぱいに広げ、ボタンの列を下端に置く。
  // 右下の表示（corner）はどちらでも本文の領域の右下に重ね、ボタンの列にはかけない。
  return (
    <Box
      className="note-editor"
      mod={{ "with-corner": hasCorner, fill }}
      h={fill ? "100%" : undefined}
      mih={fill ? 0 : undefined}
    >
      {toolbar && !fill && (
        <>
          {toolbar}
          <Divider />
        </>
      )}
      <Box className="note-editor-body" flex={fill ? 1 : undefined}>
        {!mounted && (
          <Box
            component="pre"
            className="note-editor-fallback"
            mih={minHeight}
            flex={fill ? 1 : undefined}
          >
            {readOnly ? value : ""}
          </Box>
        )}
        <Box
          ref={host}
          display={mounted ? undefined : "none"}
          mih={minHeight}
          flex={fill ? 1 : undefined}
        />
        {hasCorner && <Box className="note-editor-corner">{corner}</Box>}
      </Box>
      {toolbar && fill && (
        <>
          <Divider />
          {toolbar}
        </>
      )}
    </Box>
  );
}
