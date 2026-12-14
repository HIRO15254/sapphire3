import type { NoteSaved } from "../../shared/schemas";
import type { EncounterChoice, HighlightRule, NoteTarget } from "../../shared/types";

export type NoteComposerProps = {
  /** ログイン中の本人ID。端末の下書きはこの本人のものだけを扱う。 */
  ownerId: string;
  /** メモID。新規も入力開始前に呼び出し側が newId() で決めて、同じ値を渡し続ける。 */
  noteId: string;
  /** サーバーにある最新版。まだ作成していない新規メモは null。 */
  note: { version: number; markdown: string; observedAt: number | null; createdAt: number } | null;
  /** 保存先（新規の初期値、または既存メモの現在の対象） */
  target: NoteTarget;
  targetLabel: string;
  /** 観測の同卓を付け替えるときの候補。省略すると付け替えUIを出さない。 */
  encounterChoices?: Array<EncounterChoice>;
  /** 観測を書いているセッション（下書きに確認用として残す） */
  sessionId?: string | null;
  highlights: Array<HighlightRule>;
  /** 表示用のタイムゾーン */
  timezone: string;
  /**
   * 保存先がまだ確定していない（仮登録者の入卓が送信中）。true の間は端末にだけ保存し、サーバーへ送らない。
   * "failed" は入卓が拒否された状態。原稿を残し、「保存先を再選択」と表示する。
   */
  targetState?: "ready" | "pending" | "failed";
  onSaved?: (saved: NoteSaved) => void;
  autoFocus?: boolean;
};

/**
 * エディター + 自動保存 + 端末内の下書き保護（docs/api.md「楽観的更新と原稿保護」）。
 * 保存状態（端末にのみ保存 / 送信中 / 保存済み / 要確認）を表示する。
 * 未実装（担当エージェントが置き換える）。
 */
export function NoteComposer(_props: NoteComposerProps) {
  return null;
}
