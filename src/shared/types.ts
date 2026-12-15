// Loader が画面に返すデータの形（docs/api.md）。画面とサーバーの両方から読む。
// 日時はUTCミリ秒、時間量はミリ秒。編集できるレコードは id と version を持つ。

// メモとハイライト ---------------------------------------------------------

export type NoteKind = "summary" | "observation" | "venue" | "session";

/** メモの保存先。summary / observation の targetId は人物ID。encounterId は observation だけで使う。 */
export type NoteTarget = { kind: NoteKind; targetId: string; encounterId?: string | null };

export type HighlightScope = "player" | "venue" | "session";

export type HighlightRule = {
  id: string;
  pattern: string;
  mode: "literal" | "regex";
  caseSensitive: boolean;
  enabled: boolean;
  /** CSSの色（#rrggbb）。未指定は null */
  color: string | null;
  background: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
};

/** 対象種別ごとのハイライト設定。未保存なら version は null、highlights は空。 */
export type HighlightSettings = {
  scope: HighlightScope;
  version: number | null;
  highlights: Array<HighlightRule>;
};

export type NoteListItem = {
  id: string;
  version: number;
  target: NoteTarget;
  /** 人物名（Anonymous は短い識別表示つき）・店舗名・「店舗名 開始日時」。関連先が削除されていても入る。 */
  targetLabel: string;
  /** 本文の先頭の抜粋 */
  excerpt: string;
  observedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type NoteDetail = NoteListItem & { markdown: string };

/** 観測に紐づけられる同卓の候補。 */
export type EncounterChoice = { id: string; label: string };

// 店舗・タグ・人物 -----------------------------------------------------------

export type Venue = { id: string; name: string; version: number };

export type Tag = {
  id: string;
  name: string;
  category: string | null;
  color: string;
  version: number;
};

export type SummaryRef = { id: string; version: number; markdown: string };

export type PlayerListItem = {
  id: string;
  version: number;
  /** null は Anonymous */
  name: string | null;
  tagIds: Array<string>;
  /** 直近の同卓。同卓歴がなければ null */
  last: { venueName: string; joinedAt: number; clue: string | null } | null;
};

// セッションと同卓 -----------------------------------------------------------

export type SessionSummary = {
  id: string;
  version: number;
  venueId: string;
  venueName: string;
  startedAt: number;
  /** null は進行中 */
  endedAt: number | null;
};

/** 同卓中の1人（docs/api.md「現在の卓」）。 */
export type TablePlayer = {
  playerId: string;
  playerVersion: number;
  name: string | null;
  encounterId: string;
  encounterVersion: number;
  clue: string | null;
  /** 席番号。null は未設定 */
  seat: number | null;
  joinedAt: number;
  summary: SummaryRef | null;
  tagIds: Array<string>;
  /** asOf までの進行分を含む総同卓時間。画面ではそこからの経過分だけを加算する。 */
  totalMs: number;
  sessionCount: number;
  asOf: number;
};

export type HomeData = {
  /** 未開始は null。同卓者0人でもセッションは続く。 */
  current: {
    session: {
      id: string;
      version: number;
      venueId: string;
      venueName: string;
      startedAt: number;
      /** 卓の席数 */
      seatCount: number;
      /** 自分の席。null は未設定 */
      selfSeat: number | null;
    };
    players: Array<TablePlayer>;
  } | null;
  /** 未開始のときの店舗候補（進行中は空） */
  venues: Array<Venue>;
  /** 以下は進行中だけ。未開始は空 */
  tags: Array<Tag>;
  highlights: HighlightSettings;
  /** 入卓相手の候補（直近に同卓した順、最大200人。同卓中の人も含む） */
  candidates: Array<PlayerListItem>;
};

export type EncounterRow = {
  id: string;
  version: number;
  sessionId: string;
  venueName: string;
  playerId: string;
  playerName: string | null;
  joinedAt: number;
  /** 個別退卓。null はセッション終了に従う（訂正フォームにはこちらを使う） */
  leftAt: number | null;
  /** 実効退卓時刻。null は同卓中 */
  effectiveLeftAt: number | null;
  /** 同卓時間。同卓中は asOf まで */
  durationMs: number;
  clue: string | null;
  /** この区間に座っていた席。null は未設定 */
  seat: number | null;
  /** この区間に紐づく観測 */
  notes: Array<NoteListItem>;
};

export type SessionDetail = {
  session: SessionSummary;
  encounters: Array<EncounterRow>;
  /** セッションメモ */
  notes: Array<NoteListItem>;
  asOf: number;
  /** 訂正・追加フォーム用の候補 */
  venues: Array<Venue>;
  candidates: Array<PlayerListItem>;
  /** 区間の移動先候補（開始の新しい順、最大50件。このセッションを除く） */
  otherSessions: Array<SessionSummary>;
};

export type PlayerDetail = {
  player: { id: string; version: number; name: string | null };
  /** タグの候補（全定義）と付与済みのID */
  tags: Array<Tag>;
  tagIds: Array<string>;
  summary: SummaryRef | null;
  /** 同卓歴がなければ null（0ミリ秒とは区別する） */
  totalMs: number | null;
  sessionCount: number | null;
  asOf: number;
  tab: "observations" | "encounters";
  /** 選択したタブの一覧。もう一方は空 */
  observations: Array<NoteListItem>;
  encounters: Array<EncounterRow>;
  nextCursor: string | null;
  highlights: HighlightSettings;
};

// 設定・ごみ箱 ---------------------------------------------------------------

export type SettingsData = {
  timezone: string;
  tags: Array<Tag>;
  highlights: HighlightSettings;
};

export type TrashKind = "venue" | "session" | "player" | "encounter" | "note" | "tag";

export type TrashItem = {
  kind: TrashKind;
  id: string;
  version: number;
  /** 識別用の表示 */
  label: string;
  deletedAt: number;
  /** セッションの復元前に確認・訂正する値 */
  session?: { startedAt: number; endedAt: number | null };
  /** 区間の復元前に確認・訂正する値 */
  encounter?: {
    sessionId: string;
    joinedAt: number;
    leftAt: number | null;
    /** 親セッションの終了。null は進行中 */
    sessionEndedAt: number | null;
    /** 親セッションが削除中（先に親を復元する） */
    sessionDeleted: boolean;
  };
};

/** 一覧のページ。cursor は前回の nextCursor、末尾は null。 */
export type Page<T> = { items: Array<T>; nextCursor: string | null };
