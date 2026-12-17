// サーバー専用。MCP のツール（docs/specs/mcp.md「ツール」）。
// 画面の Loader・Action と同じ src/server/ の関数を呼び、本人・版・0件更新の規則をそのまま通す。
import type {
  CallToolResult,
  McpServer,
  StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { newId } from "../../shared/ids";
import { noteScopeOf } from "../../shared/note-scope";
import {
  createNoteSchema,
  createPlayerSchema,
  finishSchema,
  joinSchema,
  leaveSchema,
  NOTE_MAX_LENGTH,
  noteTargetSchema,
  renameTablePlayerSchema,
  saveNoteSchema,
  setTableTagSchema,
  startSchema,
} from "../../shared/schemas";
import type { PlayerRef } from "../../shared/schemas";
import type { NoteTarget, PlayerListItem, Tag } from "../../shared/types";
import { createNote, getNote, saveNote } from "../notes";
import { createPlayer, getPlayerDetail, listPlayers, renamePlayer, setTag } from "../players";
import {
  finishSession,
  getHome,
  getSessionDetail,
  joinTable,
  leaveTable,
  listSessions,
  startSession,
} from "../sessions";
import { listTags } from "../settings";
import { getVenueDetail, listVenues } from "../venues";
import { toResultJson } from "./format";

/** ツールを呼ぶ本人と、結果の日時を表すタイムゾーン。本人はアクセストークンの持ち主。 */
export type ToolContext = { ownerId: string; timezone: string };

export type ToolAccess = "read" | "write";

type Tool = {
  name: string;
  description: string;
  access: ToolAccess;
  register: (server: McpServer, context: ToolContext) => void;
  call: (context: ToolContext, args: unknown) => Promise<CallToolResult>;
};

function failure(
  status: number,
  message: string,
  latest: unknown,
  timezone: string,
): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: toResultJson({ status, error: message, latest }, timezone) }],
  };
}

function defineTool<S extends z.ZodObject>(definition: {
  name: string;
  description: string;
  access: ToolAccess;
  input: S;
  run: (context: ToolContext, input: z.output<S>) => Promise<object>;
}): Tool {
  const call = async (context: ToolContext, args: unknown): Promise<CallToolResult> => {
    const parsed = definition.input.safeParse(args ?? {});
    if (!parsed.success) {
      return failure(400, z.prettifyError(parsed.error), undefined, context.timezone);
    }
    try {
      const result = await definition.run(context, parsed.data);
      return { content: [{ type: "text", text: toResultJson(result, context.timezone) }] };
    } catch (error) {
      // 404・409 などはツールの失敗として返す。cause には最新の状態を入れることがある（update_note）。
      if (error instanceof HTTPException) {
        return failure(error.status, error.message, error.cause, context.timezone);
      }
      throw error;
    }
  };
  return {
    name: definition.name,
    description: definition.description,
    access: definition.access,
    call,
    register: (server, context) => {
      // 入力の検証は call で行う（画面と同じ zod の変換を通す）。SDK には tools/list の JSON Schema として渡す。
      const inputSchema: StandardSchemaWithJSON = definition.input;
      server.registerTool(
        definition.name,
        {
          description: definition.description,
          inputSchema,
          annotations: {
            readOnlyHint: definition.access === "read",
            destructiveHint: false,
            idempotentHint: definition.access === "read",
            openWorldHint: false,
          },
        },
        (args: unknown) => call(context, args),
      );
    },
  };
}

// 入力 ------------------------------------------------------------------------

const id = z.string().min(1).max(64);
const cursor = z.string().nullish().describe("nextCursor from the previous page");
/**
 * 時差つき ISO 8601。UTCミリ秒への変換は run の中で行う。
 * SDK が検証した値を call でもう一度検証するので、入力のスキーマは変換しても同じ値になる形にしておく。
 */
const isoTime = z.iso
  .datetime({ offset: true })
  .describe("ISO 8601 with a UTC offset, for example 2026-12-15T19:05:00+09:00");
/** 省略・null は null。 */
const msOf = (value: string | null | undefined) => (value ? Date.parse(value) : null);
const noteScope = z.enum(["player", "venue", "session"]);

/** 入卓の相手。新しい人物のIDはサーバーが作る。 */
const mcpPlayerRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("existing"), id }),
  z.object({
    kind: z.literal("new"),
    name: createPlayerSchema.shape.name.describe("null registers an Anonymous player"),
  }),
]);

const noteInput = {
  target: noteTargetSchema.describe(
    "summary and observation take a player ID, venue a venue ID, session a session ID",
  ),
  observedAt: isoTime.nullish().describe("Observation time. Only for observations"),
  markdown: z.string().max(NOTE_MAX_LENGTH),
};

/** zod の入力誤りを 400 にする（スキーマの規則を画面と共有するため）。 */
function validated<T>(result: z.ZodSafeParseResult<T>): T {
  if (!result.success) {
    throw new HTTPException(400, { message: z.prettifyError(result.error) });
  }
  return result.data;
}

/** タグのIDを名前つきにする。 */
function tagsOf(tagIds: Array<string>, tags: Array<Tag>) {
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  return tagIds.flatMap((tagId) => {
    const tag = byId.get(tagId);
    return tag ? [{ id: tag.id, name: tag.name, category: tag.category }] : [];
  });
}

function playerItem({ tagIds, ...player }: PlayerListItem, tags: Array<Tag>) {
  return { ...player, tags: tagsOf(tagIds, tags) };
}

// ツール -----------------------------------------------------------------------

export const TOOLS: Array<Tool> = [
  defineTool({
    name: "get_current_table",
    description:
      "Get the session in progress and the players at the table now: tags, summary note, and total time played together (ms). session is null when no session is in progress.",
    access: "read",
    input: z.object({}),
    run: async ({ ownerId }) => {
      const home = await getHome(ownerId);
      if (!home.current) {
        return { session: null, players: [] };
      }
      return {
        session: home.current.session,
        players: home.current.players.map(({ tagIds, ...player }) => ({
          ...player,
          tags: tagsOf(tagIds, home.tags),
        })),
      };
    },
  }),
  defineTool({
    name: "search_players",
    description:
      "List players, most recently played with first. With query, return every player whose name contains it (case-insensitive); Anonymous players have no name.",
    access: "read",
    input: z.object({ query: z.string().trim().min(1).max(100).optional(), cursor }),
    run: async ({ ownerId }, { query, cursor: from }) => {
      const tags = await listTags(ownerId);
      if (!query) {
        const page = await listPlayers(ownerId, { cursor: from });
        return {
          items: page.items.map((item) => playerItem(item, tags)),
          nextCursor: page.nextCursor,
        };
      }
      const needle = query.toLowerCase();
      const items = [];
      let next: string | null = null;
      do {
        const page = await listPlayers(ownerId, { cursor: next, limit: 200 });
        items.push(...page.items.filter((item) => item.name?.toLowerCase().includes(needle)));
        next = page.nextCursor;
      } while (next);
      return { items: items.map((item) => playerItem(item, tags)), nextCursor: null };
    },
  }),
  defineTool({
    name: "get_player",
    description:
      "Get a player: attached tags, summary note, total time played together (ms) and session count, and either observation notes or encounters (time intervals at the same table).",
    access: "read",
    input: z.object({
      playerId: id,
      tab: z.enum(["observations", "encounters"]).default("observations"),
      cursor,
    }),
    run: async ({ ownerId, timezone }, { playerId, tab, cursor: from }) => {
      const detail = await getPlayerDetail(ownerId, playerId, {
        tab,
        cursor: from ?? null,
        timezone,
      });
      return {
        player: detail.player,
        tags: tagsOf(detail.tagIds, detail.tags),
        summary: detail.summary,
        totalMs: detail.totalMs,
        sessionCount: detail.sessionCount,
        asOf: detail.asOf,
        tab: detail.tab,
        observations: detail.observations,
        encounters: detail.encounters,
        nextCursor: detail.nextCursor,
      };
    },
  }),
  defineTool({
    name: "list_sessions",
    description: "List sessions, newest start first. endedAt is null while in progress.",
    access: "read",
    input: z.object({ cursor }),
    run: ({ ownerId }, { cursor: from }) => listSessions(ownerId, from ?? null),
  }),
  defineTool({
    name: "get_session",
    description:
      "Get a session: its encounters (who sat at the table and when, with durations in ms) and session notes.",
    access: "read",
    input: z.object({ sessionId: id }),
    run: async ({ ownerId, timezone }, { sessionId }) => {
      const { session, encounters, notes, asOf } = await getSessionDetail(
        ownerId,
        sessionId,
        timezone,
      );
      return { session, encounters, notes, asOf };
    },
  }),
  defineTool({
    name: "list_venues",
    description: "List venues by name.",
    access: "read",
    input: z.object({}),
    run: ({ ownerId }) => listVenues(ownerId),
  }),
  defineTool({
    name: "get_venue",
    description: "Get a venue and its venue notes, most recently updated first.",
    access: "read",
    input: z.object({ venueId: id, cursor }),
    run: ({ ownerId }, { venueId, cursor: from }) => getVenueDetail(ownerId, venueId, from ?? null),
  }),
  defineTool({
    name: "get_note",
    description:
      "Get the full Markdown and current version of a note. scope is the owner kind (player for summaries and observations) and targetId the owner's ID.",
    access: "read",
    input: z.object({ scope: noteScope, targetId: id, noteId: id }),
    run: async ({ ownerId, timezone }, { scope, targetId, noteId }) =>
      (await getNote(ownerId, { scope, targetId }, noteId, timezone)).note,
  }),
  defineTool({
    name: "list_tags",
    description: "List the player tag definitions.",
    access: "read",
    input: z.object({}),
    run: ({ ownerId }) => listTags(ownerId),
  }),
  defineTool({
    name: "create_note",
    description:
      "Create a note: a player's summary (one per player), an observation about a player, a venue note, or a session note. Returns the new note's id and version.",
    access: "write",
    input: z.object(noteInput),
    run: ({ ownerId }, { target, observedAt, markdown }) => {
      const input = validated(
        createNoteSchema.safeParse({
          id: newId(),
          expectedUserId: ownerId,
          target,
          createdAt: Date.now(),
          observedAt: msOf(observedAt),
          markdown,
        }),
      );
      return createNote(
        ownerId,
        { scope: noteScopeOf(target.kind), targetId: target.targetId },
        input,
      );
    },
  }),
  defineTool({
    name: "update_note",
    description:
      "Save a note's Markdown. expectedVersion is the version you read. If the note changed since then, nothing is saved and the error includes the latest version: show it to the user before overwriting. An observation can move to another player by changing target.targetId.",
    access: "write",
    input: z.object({ noteId: id, expectedVersion: z.number().int().positive(), ...noteInput }),
    run: async (
      { ownerId, timezone },
      { noteId, expectedVersion, target, observedAt, markdown },
    ) => {
      const input = validated(
        saveNoteSchema.safeParse({
          expectedUserId: ownerId,
          expectedVersion,
          target,
          observedAt: msOf(observedAt),
          markdown,
        }),
      );
      const route = { scope: noteScopeOf(target.kind), targetId: target.targetId };
      try {
        return await saveNote(ownerId, route, noteId, input);
      } catch (error) {
        if (error instanceof HTTPException && error.status === 409) {
          const latest = await latestNote(ownerId, target, noteId, timezone);
          // 画面向けの文言（下書きは端末に残る）は MCP では当たらないので、版の不一致だけ言い換える
          throw new HTTPException(409, {
            message:
              latest && latest.version !== expectedVersion
                ? "This note was updated elsewhere. Nothing was saved. Check the latest version."
                : error.message,
            cause: latest,
          });
        }
        throw error;
      }
    },
  }),
  defineTool({
    name: "create_player",
    description:
      "Register a player. name: null registers an Anonymous player. Returns the new player's id.",
    access: "write",
    input: createPlayerSchema.pick({ name: true }),
    run: async ({ ownerId }, { name }) => {
      const playerId = newId();
      await createPlayer(ownerId, { id: playerId, name });
      return { playerId };
    },
  }),
  defineTool({
    name: "rename_player",
    description:
      "Rename a player. expectedVersion is the player's version you read. name: null makes the player Anonymous. Players with the same name are not merged.",
    access: "write",
    input: renameTablePlayerSchema,
    run: async ({ ownerId }, { playerId, ...input }) => {
      await renamePlayer(ownerId, playerId, input);
      return { ok: true };
    },
  }),
  defineTool({
    name: "set_player_tag",
    description: "Attach (attached: true) or detach (attached: false) a player tag.",
    access: "write",
    input: setTableTagSchema,
    run: async ({ ownerId }, { playerId, ...input }) => {
      await setTag(ownerId, playerId, input);
      return { ok: true };
    },
  }),
  defineTool({
    name: "start_session",
    description:
      "Start a session at a venue now (server time). Fails with 409 while another session is in progress. Returns the new session's id.",
    access: "write",
    input: startSchema.pick({ venueId: true }),
    run: async ({ ownerId }, { venueId }) => {
      const sessionId = newId();
      await startSession(ownerId, { sessionId, venueId });
      return { sessionId };
    },
  }),
  defineTool({
    name: "join_table",
    description:
      "Seat a player at the session in progress now (server time). player is an existing player ID or a new player. sessionVersion is the session's version you read. A seat must be free. Returns the encounter and player IDs.",
    access: "write",
    input: joinSchema
      .pick({ sessionId: true, sessionVersion: true, clue: true, seat: true })
      .extend({
        player: mcpPlayerRef,
      }),
    run: async ({ ownerId }, { player, ...input }) => {
      const encounterId = newId();
      const ref: PlayerRef =
        player.kind === "existing" ? player : { kind: "new", id: newId(), name: player.name };
      await joinTable(ownerId, { ...input, encounterId, player: ref });
      return { encounterId, playerId: ref.id };
    },
  }),
  defineTool({
    name: "leave_table",
    description:
      "A player leaves the table now (server time). expectedVersion is the encounter's version you read.",
    access: "write",
    input: leaveSchema,
    run: async ({ ownerId }, input) => {
      await leaveTable(ownerId, input);
      return { ok: true };
    },
  }),
  defineTool({
    name: "finish_session",
    description:
      "Finish the session in progress. Everyone still at the table leaves at the end time. endedAt is only for a session you forgot to finish; it defaults to now.",
    access: "write",
    input: finishSchema.pick({ sessionId: true, expectedVersion: true }).extend({
      endedAt: isoTime.optional(),
    }),
    run: async ({ ownerId }, { endedAt, ...input }) => {
      await finishSession(ownerId, { ...input, endedAt: msOf(endedAt) });
      return { ok: true };
    },
  }),
];

/** 競合したメモの最新。付け替えなどで見つからなければ null。 */
async function latestNote(ownerId: string, target: NoteTarget, noteId: string, timezone: string) {
  try {
    const { note } = await getNote(
      ownerId,
      { scope: noteScopeOf(target.kind), targetId: target.targetId },
      noteId,
      timezone,
    );
    return {
      version: note.version,
      target: note.target,
      observedAt: note.observedAt,
      markdown: note.markdown,
      updatedAt: note.updatedAt,
    };
  } catch (error) {
    if (error instanceof HTTPException && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** 書き込みのツールの名前。`sapphire:write` がなければ呼べない。 */
export const WRITE_TOOLS: ReadonlySet<string> = new Set(
  TOOLS.flatMap((tool) => (tool.access === "write" ? [tool.name] : [])),
);

/** ツールを名前で呼ぶ（テストと、サーバーへの登録で同じ処理を通す）。 */
export async function callTool(
  name: string,
  context: ToolContext,
  args: unknown,
): Promise<CallToolResult> {
  const tool = TOOLS.find((item) => item.name === name);
  if (!tool) {
    throw new Error(`Unknown tool: ${name}`);
  }
  return tool.call(context, args);
}
