import { describe, expect, it } from "vite-plus/test";
import { all, batch, run, stmt } from "../src/server/d1";
import { useTestDb } from "./helpers/db";

describe("テスト用D1", () => {
  const t = useTestDb();

  it("マイグレーション済みのDBを読み書きでき、ビューで集計できる", async () => {
    const ownerId = await t.newOwner();
    expect(
      await run("INSERT INTO venues (owner_id, id, name) VALUES (?1, 'v1', ?2)", ownerId, "店"),
    ).toBe(1);
    await run(
      "INSERT INTO play_sessions (owner_id, id, venue_id, started_at, ended_at) VALUES (?1, 's1', 'v1', 1000, 5000)",
      ownerId,
    );
    await run("INSERT INTO players (owner_id, id) VALUES (?1, 'p1')", ownerId);
    await run(
      "INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at) VALUES (?1, 'e1', 's1', 'p1', 2000)",
      ownerId,
    );
    expect(
      await all<{ total_ms: number }>(
        "SELECT total_ms FROM v_player_totals WHERE owner_id = ?1",
        ownerId,
      ),
    ).toEqual([{ total_ms: 3000 }]);
  });

  it("トリガーが拒否したら、同じ batch の先行する文も取り消される", async () => {
    const ownerId = await t.newOwner();
    await run("INSERT INTO venues (owner_id, id, name) VALUES (?1, 'v1', '店')", ownerId);
    await run(
      "INSERT INTO play_sessions (owner_id, id, venue_id, started_at, ended_at) VALUES (?1, 's1', 'v1', 1000, 5000)",
      ownerId,
    );
    await expect(
      batch([
        stmt("INSERT INTO players (owner_id, id) VALUES (?1, 'p1')", ownerId),
        // セッション終了（5000）より後の入卓
        stmt(
          "INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at) VALUES (?1, 'e1', 's1', 'p1', 9000)",
          ownerId,
        ),
      ]),
    ).rejects.toThrow(/invalid encounter interval/);
    expect(await t.query("SELECT id FROM players WHERE owner_id = ?", ownerId)).toEqual([]);
  });
});
