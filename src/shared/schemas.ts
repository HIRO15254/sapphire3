// Action の入力（docs/api.md）。画面とサーバーの両方から読むので、DB を import しないこと。
// 画面は action() / useForm() に JSON で渡す。日時はUTCミリ秒。
import { z } from "zod";
import { highlightRuleError } from "./highlights";
import { TIMEZONES } from "./time";

const id = z.string().min(1).max(64);
const version = z.number().int().positive();
const ms = z.number().int().nonnegative();
const name = z.string().trim().min(1, "Enter a name").max(100, "Use 100 characters or fewer");
/** 空文字は未設定（null）として扱う */
const clue = z
  .string()
  .trim()
  .max(200, "Use 200 characters or fewer")
  .nullish()
  .transform((value) => value || null);
/** 1卓の席数の上限・下限。席数はセッションごとに決め、途中でも変えられる。 */
export const SEAT_COUNT_MIN = 2;
export const SEAT_COUNT_MAX = 10;
const seat = z.number().int().min(1).max(SEAT_COUNT_MAX);

/** 入卓・追加の相手。新規人物の name: null は Anonymous。 */
export const playerRefSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("existing"), id }),
  z.object({ kind: z.literal("new"), id, name: name.nullable() }),
]);
export type PlayerRef = z.infer<typeof playerRefSchema>;

// 現在の卓 -------------------------------------------------------------------

export const startSchema = z.object({ sessionId: id, venueId: id });
export const joinSchema = z.object({
  sessionId: id,
  sessionVersion: version,
  encounterId: id,
  player: playerRefSchema,
  clue,
  /** 座る席。null は未設定 */
  seat: seat.nullish(),
});
export const leaveSchema = z.object({ sessionId: id, encounterId: id, expectedVersion: version });
/** 席を移る。今の区間を閉じ、同じ時刻から新しい席の区間（newEncounterId）を始める。席が未設定だった区間は、そのまま席を決める。 */
export const moveSeatSchema = z.object({
  sessionId: id,
  encounterId: id,
  expectedVersion: version,
  newEncounterId: id,
  seat,
});
/** 卓の席数と自分の席。変えない側は今の値を送る。 */
export const setSeatsSchema = z.object({
  sessionId: id,
  expectedVersion: version,
  seatCount: z.number().int().min(SEAT_COUNT_MIN).max(SEAT_COUNT_MAX),
  selfSeat: seat.nullable(),
});
export const finishSchema = z.object({
  sessionId: id,
  expectedVersion: version,
  /** 終了忘れのとき確認した時刻。通常は省略（サーバー時刻） */
  endedAt: ms.nullish(),
});

// 事後訂正 -------------------------------------------------------------------

export const addEncounterSchema = z.object({
  sessionVersion: version,
  encounterId: id,
  player: playerRefSchema,
  joinedAt: ms,
  leftAt: ms.nullable(),
  clue,
  seat: seat.nullish(),
});
export const correctSessionSchema = z.object({
  expectedVersion: version,
  venueId: id,
  startedAt: ms,
  /** null で終了の取り消し */
  endedAt: ms.nullable(),
});
export const correctEncounterSchema = z.object({
  encounterId: id,
  expectedVersion: version,
  sessionVersion: version,
  playerId: id,
  joinedAt: ms,
  leftAt: ms.nullable(),
  clue,
  /** 省略すると席を消してしまうので、変えないときも今の値を送る */
  seat: seat.nullable(),
  /** 別のセッションへ移すときだけ指定 */
  destination: z.object({ sessionId: id, version }).nullish(),
});

// 店舗・人物・タグ -----------------------------------------------------------

export const createVenueSchema = z.object({ id, name });
export const renameVenueSchema = z.object({ expectedVersion: version, name });
export const createPlayerSchema = z.object({ id, name: name.nullable() });
export const renamePlayerSchema = z.object({ expectedVersion: version, name: name.nullable() });

/** 人物タグに使える色（Mantine の色名）。 */
export const TAG_COLORS = [
  "gray",
  "red",
  "pink",
  "grape",
  "violet",
  "indigo",
  "blue",
  "cyan",
  "teal",
  "green",
  "lime",
  "yellow",
  "orange",
] as const;

const tagFields = {
  name: z.string().trim().min(1, "Enter a tag name").max(30, "Use 30 characters or fewer"),
  category: z
    .string()
    .trim()
    .max(30, "Use 30 characters or fewer")
    .nullish()
    .transform((value) => value || null),
  color: z.enum(TAG_COLORS),
};
export const createTagSchema = z.object({ id, ...tagFields });
export const updateTagSchema = z.object({ tagId: id, expectedVersion: version, ...tagFields });
export const setTagSchema = z.object({ tagId: id, attached: z.boolean() });
/** ホームから同卓中の人物の名前を変える（人物詳細の rename と同じ処理）。 */
export const renameTablePlayerSchema = renamePlayerSchema.extend({ playerId: id });
/** ホームから同卓中の人物のタグを付け外しする（人物詳細の setTag と同じ処理）。 */
export const setTableTagSchema = setTagSchema.extend({ playerId: id });
/** ホームのタグ入力欄から、新しいタグを作ってそのまま同卓中の人物に付ける。 */
export const createTableTagSchema = createTagSchema.extend({ playerId: id });

// メモ -----------------------------------------------------------------------

export const NOTE_MAX_LENGTH = 100_000;

export const noteTargetSchema = z.object({
  kind: z.enum(["summary", "observation", "venue", "session"]),
  targetId: id,
});
const observedAtRule = {
  message: "Only observations have an observation time",
  path: ["observedAt"],
};

const markdown = z.string().max(NOTE_MAX_LENGTH, "The note is too long");

export const createNoteSchema = z
  .object({
    id,
    /** 端末の下書きの本人と認証結果の照合専用 */
    expectedUserId: id,
    target: noteTargetSchema,
    /** 下書きを書き始めた時刻 */
    createdAt: ms,
    observedAt: ms.nullable(),
    markdown,
  })
  .refine((note) => note.target.kind === "observation" || note.observedAt === null, observedAtRule);
export const saveNoteSchema = z
  .object({
    expectedUserId: id,
    expectedVersion: version,
    target: noteTargetSchema,
    observedAt: ms.nullable(),
    markdown,
  })
  .refine((note) => note.target.kind === "observation" || note.observedAt === null, observedAtRule);
/** メモ作成・保存の結果。 */
export type NoteSaved = { id: string; version: number; updatedAt: number };

// 設定 -----------------------------------------------------------------------

export const setTimezoneSchema = z.object({ timezone: z.enum(TIMEZONES) });

const cssColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use the #rrggbb format for colors")
  .nullable();

export const highlightRuleSchema = z
  .object({
    id,
    pattern: z.string().min(1, "Enter a pattern").max(200, "Use 200 characters or fewer"),
    mode: z.enum(["literal", "regex"]),
    caseSensitive: z.boolean(),
    enabled: z.boolean(),
    color: cssColor,
    background: cssColor,
    bold: z.boolean(),
    italic: z.boolean(),
    underline: z.boolean(),
  })
  .superRefine((rule, ctx) => {
    const error = highlightRuleError(rule);
    if (error) {
      ctx.addIssue({ code: "custom", path: ["pattern"], message: error });
    }
  });

export const HIGHLIGHT_RULES_MAX = 50;

export const saveHighlightsSchema = z.object({
  scope: z.enum(["player", "venue", "session"]),
  /** 初回は null */
  expectedVersion: version.nullable(),
  highlights: z.array(highlightRuleSchema).max(HIGHLIGHT_RULES_MAX),
});

// 論理削除と取り消し ---------------------------------------------------------

export const trashKindSchema = z.enum([
  "venue",
  "session",
  "player",
  "encounter",
  "playerNote",
  "venueNote",
  "sessionNote",
  "tag",
]);

export const deleteSchema = z.object({ kind: trashKindSchema, id, expectedVersion: version });

export const restoreSchema = z.object({
  kind: trashKindSchema,
  id,
  expectedVersion: version,
  /**
   * セッションと区間だけ。省略すると記録済みの終了・退卓を維持する。
   * - セッション: start / end（end: null は再開。進行中に戻すので画面で確認を取る）
   * - 区間: start / end（end: null はセッション終了に従う）。resume: true は進行中の卓へ同卓中として戻す明示の指定
   */
  correction: z.object({ start: ms, end: ms.nullable(), resume: z.boolean().optional() }).nullish(),
});
