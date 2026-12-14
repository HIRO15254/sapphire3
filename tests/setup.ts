// DB を使うテストのために、void/db の `db` をテスト用の D1（Miniflare）に差し替える。
// src/server/d1.ts は `db.$client` だけを使う。DB を使わないテストでは Miniflare は起動しない。
import { vi } from "vite-plus/test";
import { currentTestDb } from "./helpers/db";

vi.mock("void/db", () => ({
  db: {
    get $client() {
      return currentTestDb();
    },
  },
}));
