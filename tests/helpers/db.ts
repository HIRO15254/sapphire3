import { readdirSync, readFileSync } from "node:fs";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll } from "vite-plus/test";

let active: D1Database | null = null;

/** tests/setup.ts のモックが参照する、いま有効なテスト用DB。 */
export function currentTestDb(): D1Database {
  if (!active) {
    throw new Error("テストファイルの先頭で useTestDb() を呼んでください");
  }
  return active;
}

/**
 * このテストファイルの間だけ、マイグレーション適用済みの空の D1 を用意する。
 * テスト同士はデータを消さずに、本人ID（newOwner()）を分けて独立させる。
 */
export function useTestDb() {
  let mf: Miniflare;
  let d1: D1Database;

  beforeAll(async () => {
    mf = new Miniflare({
      workers: [
        {
          config: {
            name: "test",
            compatibilityDate: "2026-03-24",
            env: { DB: { type: "d1", id: "test" } },
            manifest: {
              mainModule: "index.js",
              modules: {
                "index.js": {
                  type: "esm",
                  contents: "export default { fetch() { return new Response(null); } }",
                },
              },
            },
          },
        },
      ],
    });
    d1 = await mf.getD1Database("DB");
    const dir = new URL("../../db/migrations/", import.meta.url);
    for (const file of readdirSync(dir)
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      const statements = readFileSync(new URL(file, dir), "utf8")
        .split("--> statement-breakpoint")
        .map((statement) => statement.trim())
        .filter(Boolean);
      await d1.batch(statements.map((statement) => d1.prepare(statement)));
    }
    active = d1;
  });

  afterAll(async () => {
    active = null;
    await mf.dispose();
  });

  return {
    /** profiles に行を持つ新しい本人IDを作る。 */
    async newOwner(): Promise<string> {
      const ownerId = `owner-${crypto.randomUUID()}`;
      await d1.prepare("INSERT INTO profiles (owner_id) VALUES (?)").bind(ownerId).run();
      return ownerId;
    },
    /** 準備や検証のために生のSQLを実行する。 */
    async query<T>(sql: string, ...params: Array<unknown>): Promise<Array<T>> {
      const result = await d1
        .prepare(sql)
        .bind(...params)
        .all<T>();
      return result.results;
    },
  };
}
