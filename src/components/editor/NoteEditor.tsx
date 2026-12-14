import type { HighlightRule } from "../../shared/types";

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

/** 人物・店舗・セッション共通の Markdown エディター（CodeMirror 6）。未実装（担当エージェントが置き換える）。 */
export function NoteEditor(_props: NoteEditorProps) {
  return null;
}
