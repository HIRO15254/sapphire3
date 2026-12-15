// サーバー専用。docs/database.md のSQLを、番号付きパラメーター（?1, ?2 …）のまま実行するための薄い層。
// Drizzle の batch は生SQLのパラメーターを扱えないため、D1 のプリペアドステートメントを直接使う。
// `?1` は常に認証結果の本人ID。
import { db } from "void/db";

export type Param = string | number | null;

type D1Client = Pick<D1Database, "prepare" | "batch">;

function isD1Client(value: unknown): value is D1Client {
  return typeof value === "object" && value !== null && "prepare" in value && "batch" in value;
}

// void/db の型は $client を公開していないが、実体は Drizzle の D1 クライアント（リクエストごとのセッション）。
function client(): D1Client {
  // `db` は get だけを持つ Proxy なので、`in` では判定できない。
  const source: typeof db & { readonly $client?: unknown } = db;
  const candidate = source.$client;
  if (!isD1Client(candidate)) {
    throw new Error("Could not get the D1 client from void/db");
  }
  return candidate;
}

/** batch に渡す1文。 */
export function stmt(sql: string, ...params: Array<Param>): D1PreparedStatement {
  return client()
    .prepare(sql)
    .bind(...params);
}

/** 行を読む。 */
export async function all<T>(sql: string, ...params: Array<Param>): Promise<Array<T>> {
  return (await stmt(sql, ...params).all<T>()).results;
}

/** 先頭の1行、なければ null。 */
export async function first<T>(sql: string, ...params: Array<Param>): Promise<T | null> {
  return (await all<T>(sql, ...params))[0] ?? null;
}

/** 書き込み、変更した行数を返す。0件は成功ではない（呼び出し側で 404 / 409 を判定する）。 */
export async function run(sql: string, ...params: Array<Param>): Promise<number> {
  return (await stmt(sql, ...params).run()).meta.changes;
}

/**
 * 複数の文を1回で実行する。SQLエラー（制約・トリガー）なら全体が取り消される。
 * 0件更新はエラーにならないので、`results[i].meta.changes` や `results[i].results` を確認する。
 */
export async function batch<T = unknown>(
  statements: Array<D1PreparedStatement>,
): Promise<Array<D1Result<T>>> {
  return client().batch<T>(statements);
}

/** SQLエラーの種類。制約・トリガーによる拒否でなければ null（そのまま投げ直す）。 */
export function violationOf(error: unknown): "interval" | "unique" | "foreign" | "check" | null {
  const message = error instanceof Error ? error.message : String(error);
  // v_time_conflicts を見るトリガー（範囲外・同じ人物の区間の重複）
  if (
    message.includes("invalid encounter interval") ||
    message.includes("session conflicts with recorded intervals")
  ) {
    return "interval";
  }
  if (message.includes("UNIQUE constraint failed")) {
    return "unique";
  }
  if (message.includes("FOREIGN KEY constraint failed")) {
    return "foreign";
  }
  if (message.includes("CHECK constraint failed")) {
    return "check";
  }
  return null;
}
