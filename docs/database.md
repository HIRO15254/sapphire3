# sapphire3 — 同卓者メモのDB設計案

[メモPoC](README.md)の[DDL・ビュー・制約](database.sql)はCloudflare D1を想定したSQLite用の設計例。既存DBへのマイグレーションではない。Better Authの管理分を除き11テーブル。端末の原稿はサーバーに別テーブルを作らず、[Web APIの保存規則](api.md#楽観的更新と原稿保護)に従う。

実装ではテーブルを `db/schema.ts`（Drizzle）で定義してマイグレーションを生成し、ビューとトリガーは初回マイグレーションの末尾に[DDL](database.sql)から手書きで追記している。Drizzle がテーブルを作り直すマイグレーションを生成した場合、そのテーブルのトリガーは作り直す。

| 役割 | テーブル |
| --- | --- |
| 本人と店舗 | `profiles`、`venues` |
| 自分のセッション | `play_sessions` |
| 人物と入卓ごとの区間 | `players`、`encounters` |
| 持ち主ごとのメモの原文 | `player_notes`、`venue_notes`、`session_notes` |
| ハイライト | `editor_settings` |
| 人物タグの定義と付与 | `tags`、`taggings` |

```mermaid
erDiagram
    venues ||--o{ play_sessions : "場所"
    play_sessions ||--o{ encounters : "入卓ごとの区間"
    players ||--o{ encounters : "相手"
    players ||--o{ player_notes : "まとめ・観測"
    venues ||--o{ venue_notes : "店舗メモ"
    play_sessions ||--o{ session_notes : "セッションメモ"
    players ||--o{ taggings : "付与先"
    tags ||--o{ taggings : "定義"
```

## 共通の制約

- `profiles.owner_id` は認証済みの `user.id` と1対1。業務データの主キー・外部キーには本人IDを含める。閲覧権限はアプリで判定する。以下の `?1` は常に認証結果の本人で、本文の入力値ではない。
- 訂正できる行は `version` で競合を検出する。更新・削除・復元のたびに1進める。0件更新は成功ではない。本人の対象がないなら `404`、版や状態の不一致は `409`。D1の [batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) はSQLエラー時に全体が取り消されるが、0件更新はSQLエラーではない。
- 日時はUTCミリ秒。通常の操作時刻はサーバーで確定し、履歴の追加・訂正では指定した時刻を使う。未来・逆順の入力は拒否する。

## セッションと同卓履歴

`play_sessions` は店舗・開始・終了だけで成立する。卓の席数 `seat_count`（既定9）と自分の席 `self_seat` は現在の値だけを持つ。未終了かつ未削除のセッションは `sessions_one_active` により本人ごとに1件まで。同卓者0人でも終了しない。`encounters` は人物が入卓するたびに新しいIDで作り、店舗は所属セッションから求める。`seat` はその区間に座っていた席で、NULLは未設定。

`left_at` は個別退卓だけを表す。NULLならセッションの終了に従う。どちらもNULLなら集計時だけ現在時刻を使う。区間は `[入卓, 退卓)` で、退卓と次の入卓が同時刻でもよい。`v_time_conflicts` とトリガーが範囲外と同一人物の区間重複を拒否する。終了の訂正や削除の取り消しでも同様。合計や同卓中フラグは保存しない。

### 開始・退卓・終了

以下は独立した操作。`?2` はセッションID。開始時の `?3` は店舗ID。退卓時の `?3` は同卓ID、`?4` はその区間の版。終了時の `?3` はセッションの版、`?4` は確認した終了時刻またはNULL。

```sql
INSERT INTO play_sessions (owner_id, id, venue_id)
SELECT owner_id, ?2, id FROM venues
WHERE owner_id = ?1 AND id = ?3 AND deleted_at IS NULL;

UPDATE encounters SET left_at = CAST(unixepoch('subsec') * 1000 AS INTEGER), version = version + 1
WHERE owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4
  AND left_at IS NULL AND deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND id = ?2
              AND ended_at IS NULL AND deleted_at IS NULL);

UPDATE play_sessions SET ended_at = coalesce(?4, CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND ended_at IS NULL AND deleted_at IS NULL
  AND (?4 IS NULL OR ?4 BETWEEN started_at AND CAST(unixepoch('subsec') * 1000 AS INTEGER));
```

### 入卓と終了後の追加

`join` と `addEncounter` は同じ書き込みを使う。`?2` セッションID、`?3` その版、`?4` 新しい同卓ID、`?5` 人物ID、`?6` 入卓時刻、`?7` 個別退卓時刻、`?8` 手掛かり、`?9` 席（未設定ならNULL）。通常の入卓では両時刻をNULLとし、進行中の卓だけを許す。履歴追加は入卓時刻が必須で、終了済みでも追加できる。セッション自体は変更しない。

通常の入卓で席を指定したときは、その席が空いていること（席数の内で、自分の席でなく、同卓中の誰も座っていない）を同じ文で確かめる。履歴追加は席番号をそのまま記録する。

```sql
INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at, left_at, clue, seat)
SELECT s.owner_id, ?4, s.id, p.id, coalesce(?6, CAST(unixepoch('subsec') * 1000 AS INTEGER)), ?7, ?8, ?9
FROM play_sessions s JOIN players p ON p.owner_id = s.owner_id AND p.id = ?5
WHERE s.owner_id = ?1 AND s.id = ?2 AND s.version = ?3 AND s.deleted_at IS NULL
  AND (?6 IS NOT NULL OR s.ended_at IS NULL) AND p.deleted_at IS NULL
  AND (?9 IS NULL OR ?6 IS NOT NULL OR (
    ?9 <= s.seat_count AND ?9 IS NOT s.self_seat
    AND NOT EXISTS (SELECT 1 FROM encounters o WHERE o.owner_id = s.owner_id AND o.session_id = s.id
                    AND o.seat = ?9 AND o.left_at IS NULL AND o.deleted_at IS NULL)));
```

新規人物のときだけ、次の文を上の文の直前に置き、2文を同じ `batch()` で実行する。ここでは `?4` が新しい人物ID、`?5` が名前（Anonymous ならNULL）、`?7` が席。セッションの条件・`?6`・席の条件は2文で共通。不一致なら両方0件。時刻の違反・二重入卓・ID重複ならバッチ全体を取り消す。

```sql
INSERT INTO players (owner_id, id, name)
SELECT s.owner_id, ?4, ?5 FROM play_sessions s
WHERE s.owner_id = ?1 AND s.id = ?2 AND s.version = ?3 AND s.deleted_at IS NULL
  AND (?6 IS NOT NULL OR s.ended_at IS NULL)
  AND (?7 IS NULL OR ?6 IS NOT NULL OR (/* 上の文と同じ、席が空いている条件 */));
```

### 席

席を移るときは、今の区間を閉じ、同じ時刻から新しい席の区間を始める（「何時から何時まで何番席」を残す）。`?2` セッションID、`?3` 同卓ID、`?4` その版、`?5` 移る先の席、`?6` 先に取得したサーバー時刻、`?7` 新しい同卓ID。3文を同じ `batch()` で実行する。席が未設定だった区間は1文目でそのまま席を決め、区間を分けない。3文目は、2文目で閉じたとき（版が1つ進み、退卓が `?6`）だけ続きの区間を作る。1文目も3文目も0件なら、席が埋まっていれば `409`、それ以外は対象なし・版の不一致として扱う。

```sql
UPDATE encounters SET seat = ?5, version = version + 1
WHERE owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4
  AND left_at IS NULL AND deleted_at IS NULL AND seat IS NULL
  AND EXISTS (SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = ?2
              AND s.ended_at IS NULL AND s.deleted_at IS NULL AND (/* ?5 の席が空いている条件 */));

UPDATE encounters SET left_at = ?6, version = version + 1
WHERE owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4
  AND left_at IS NULL AND deleted_at IS NULL AND seat IS NOT NULL
  AND EXISTS (/* 1文目と同じ */);

INSERT INTO encounters (owner_id, id, session_id, player_id, joined_at, clue, seat)
SELECT owner_id, ?7, session_id, player_id, left_at, clue, ?5 FROM encounters
WHERE owner_id = ?1 AND session_id = ?2 AND id = ?3 AND version = ?4 + 1
  AND left_at = ?6 AND seat IS NOT NULL AND deleted_at IS NULL;
```

席数と自分の席は1文で変える。`?3` セッションの版、`?4` 席数、`?5` 自分の席（未設定ならNULL）。人が座っている席は、席数から外せず、自分の席にもできない。

```sql
UPDATE play_sessions SET seat_count = ?4, self_seat = ?5, version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND ended_at IS NULL AND deleted_at IS NULL
  AND (?5 IS NULL OR ?5 <= ?4)
  AND NOT EXISTS (SELECT 1 FROM encounters o WHERE o.owner_id = ?1 AND o.session_id = ?2
                  AND o.left_at IS NULL AND o.deleted_at IS NULL AND (o.seat > ?4 OR o.seat = ?5));
```

席の重複はDBの制約にしない。後からの訂正・復元で同じ席の区間が同時に開くことがあり、そのときは先に入卓した人をその席に表示し、ほかは席の一覧に出さない。

### 訂正

セッションの `?2` はID、`?3` は版、`?4` は店舗ID、`?5` と `?6` は開始・終了。終了をNULLに戻すときも1件制約が働く。非表示の店舗を変更せず日時だけ直すこともできる。

再開直前に `preserve_deleted_departures` が削除中の人物・区間に限り、それまで従っていたセッション終了を `left_at` に残し、区間の版を進める。通常の同卓者は再開し、個別退卓済みの人は変わらない。再開自体が拒否されれば区間の変更も取り消される。

```sql
UPDATE play_sessions SET venue_id = ?4, started_at = ?5, ended_at = ?6, version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL
  AND (venue_id = ?4 OR EXISTS (SELECT 1 FROM venues WHERE owner_id = ?1 AND id = ?4 AND deleted_at IS NULL))
  AND coalesce(?6, ?5) <= CAST(unixepoch('subsec') * 1000 AS INTEGER);
```

区間の `?2` は同卓ID、`?3` はその版、`?4, ?5` は元のセッションIDと版、`?6, ?7` は移動先IDと版（移動なしなら元と同じ）。`?8` 人物ID、`?9` 入卓、`?10` 個別退卓、`?11` 手掛かり。人物を変えてもメモは動かさない（観測の人物の付け替えはメモの保存で行う）。

```sql
UPDATE encounters SET session_id = ?6, player_id = ?8, joined_at = ?9, left_at = ?10,
  clue = ?11, version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND session_id = ?4 AND deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND id = ?4 AND version = ?5 AND deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND id = ?6 AND version = ?7 AND deleted_at IS NULL)
  AND EXISTS (SELECT 1 FROM players WHERE owner_id = ?1 AND id = ?8 AND deleted_at IS NULL);
```

### 削除と復元

`deleted_at` を持つ行は論理削除する。店舗を非表示にしても過去のセッションは残る。人物の削除では `close_deleted_player` が進行中の区間だけを閉じる。メモ本文を連動削除しない。以下の `?2` は対象ID、`?3` は対象の版、`?4` は削除時のサーバー時刻。

```sql
UPDATE play_sessions SET deleted_at = ?4, ended_at = coalesce(ended_at, ?4), version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL;

UPDATE encounters SET deleted_at = ?4, version = version + 1,
  left_at = CASE WHEN left_at IS NULL AND EXISTS (
    SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = encounters.session_id
      AND s.ended_at IS NULL AND s.deleted_at IS NULL
  ) THEN ?4 ELSE left_at END
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL;
```

復元では削除時の終了・退卓を既定値として表示する。訂正を伴う場合も、同じUPDATEで `deleted_at` をNULLに戻して版を進める。親が削除中なら先に親を復元する。以下は時刻を確認して復元する例。`?4` と `?5` はそれぞれ開始・終了または入卓・個別退卓。セッションの再開は本人が明示した場合だけ終了にNULLを渡す。

区間復元の `?6` は本人が同卓の再開を明示した場合だけ1、それ以外は0。終了済みの親に従うNULLと、進行中に戻すNULLを区別する。削除中にセッション終了が入卓より前に訂正され、その後再開された場合は元の退卓時刻を決められないので、復元前に時刻の入力を求める。

```sql
UPDATE play_sessions SET deleted_at = NULL, started_at = ?4, ended_at = ?5, version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NOT NULL
  AND coalesce(?5, ?4) <= CAST(unixepoch('subsec') * 1000 AS INTEGER);

UPDATE encounters SET deleted_at = NULL, joined_at = ?4, left_at = ?5, version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NOT NULL
  AND EXISTS (SELECT 1 FROM play_sessions s WHERE s.owner_id = ?1 AND s.id = encounters.session_id
              AND s.deleted_at IS NULL AND (s.ended_at IS NOT NULL OR ?5 IS NOT NULL OR ?6 = 1))
  AND EXISTS (SELECT 1 FROM players p WHERE p.owner_id = ?1 AND p.id = encounters.player_id AND p.deleted_at IS NULL);
```

### 読み出し

`v_encounter_times` の `left_at` は実効退卓時刻。訂正には `encounters.left_at` を使う。`v_player_totals` は同じセッションで再入卓しても1セッションと数え、時間は各区間の和を返す。[訂正を含めた集計例](specs/sessions.md#確認例)を参照。

起動時の主要な照会をD1の `batch()` で実行する。1文目で未開始と進行中を区別する。2文目が空でもセッションは存在し得る。タグ定義と付与先を分け、時間をタグの数だけ加算しない。人物用の設定がなければ空のルール一覧を返す。

```sql
SELECT s.id AS session_id, s.version, s.venue_id, v.name AS venue_name, s.started_at
FROM play_sessions s JOIN venues v ON v.owner_id = s.owner_id AND v.id = s.venue_id
WHERE s.owner_id = ?1 AND s.ended_at IS NULL AND s.deleted_at IS NULL;

SELECT c.*, t.total_ms, t.session_count, CAST(unixepoch('subsec') * 1000 AS INTEGER) AS as_of
FROM v_current_players c
JOIN v_player_totals t ON t.owner_id = c.owner_id AND t.player_id = c.player_id
WHERE c.owner_id = ?1 AND t.owner_id = ?1 ORDER BY c.joined_at, c.encounter_id;

SELECT c.player_id, g.tag_id FROM v_current_players c
JOIN taggings g ON g.owner_id = c.owner_id AND g.player_id = c.player_id
JOIN tags t ON t.owner_id = g.owner_id AND t.id = g.tag_id
WHERE c.owner_id = ?1 AND t.deleted_at IS NULL ORDER BY c.player_id, g.tag_id;

SELECT id, name, category, color, version FROM tags
WHERE owner_id = ?1 AND deleted_at IS NULL
  AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND ended_at IS NULL AND deleted_at IS NULL)
ORDER BY category, name, id;

SELECT highlights_json, version FROM editor_settings WHERE owner_id = ?1 AND scope = 'player'
  AND EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND ended_at IS NULL AND deleted_at IS NULL);

SELECT id, name, version FROM venues WHERE owner_id = ?1 AND deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM play_sessions WHERE owner_id = ?1 AND ended_at IS NULL AND deleted_at IS NULL)
ORDER BY name, id;
```

## メモとタグ

`players.name` はNULLなら Anonymous。同名でも別IDなら別人。`taggings` の主キーで人物タグの二重付与を防ぐ。`editor_settings` は本人と対象種別ごとのハイライト配列だけを保存する。

卓の画面からタグを作ってそのまま付けるときは、次の2文を同じ `batch()` で実行する。`?2` が人物ID、`?3` が新しいタグID。人物がなければ両方0件（404）。タグIDの重複ならバッチ全体を取り消す（409）。

```sql
INSERT INTO tags(owner_id, id, name, category, color)
SELECT ?1, ?3, ?4, ?5, ?6
WHERE EXISTS (SELECT 1 FROM players WHERE owner_id = ?1 AND id = ?2 AND deleted_at IS NULL);

INSERT INTO taggings(owner_id, player_id, tag_id)
SELECT ?1, ?2, ?3
WHERE EXISTS (SELECT 1 FROM players WHERE owner_id = ?1 AND id = ?2 AND deleted_at IS NULL);
```

メモは持ち主ごとのテーブルに置く。`player_notes` は人物のまとめと観測で、人物につき有効なまとめは1件、観測は複数件。観測日時 `observed_at` は観測だけが持てる任意の値。`venue_notes` と `session_notes` は店舗・セッションのメモ。どのテーブルでも `created_at` は執筆開始、`updated_at` は最終保存で、過去の原文は残さない。メモと同卓記録は結び付けない。

### メモの保存

次の1文で保存する。`?2` はメモID、`?3` 読み込み時の版、`?4` 原文、`?5` 人物ID、`?6` 観測日時。保存時刻はサーバー時刻。観測の人物の付け替えは、まとめでなければ `?5` を変えて保存する。古い版・移り先の人物がいない・観測日時が未来なら0件で、原稿を端末に残す。

```sql
UPDATE player_notes SET markdown = ?4, player_id = ?5, observed_at = ?6,
  updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER), version = version + 1
WHERE owner_id = ?1 AND id = ?2 AND version = ?3 AND deleted_at IS NULL
  AND (player_id = ?5 OR (is_summary = 0 AND EXISTS (
    SELECT 1 FROM players WHERE owner_id = ?1 AND id = ?5 AND deleted_at IS NULL)))
  AND (?6 IS NULL OR ?6 <= CAST(unixepoch('subsec') * 1000 AS INTEGER))
RETURNING id, version, updated_at;
```

店舗・セッションのメモは同じ形で `markdown` と `updated_at` だけを更新し、持ち主は変えない（`venue_notes` は `venue_id = ?5`、`session_notes` は `session_id = ?5` を条件にする）。

## Better Auth が管理するテーブル

`user`・`session`・`account`・`verification`・`passkey` に加えて、MCP の認可のために `jwks`（トークンの署名鍵）と OAuth のテーブル（`oauthClient`・`oauthConsent`・`oauthAccessToken`・`oauthRefreshToken`・`oauthResource`・`oauthClientResource`・`oauthClientAssertion`）がある。いずれも Better Auth の設定（`auth.ts`）から `void db generate` で生成し、[DDL](database.sql)には書かない。列名はキャメルケース。業務データとは外部キーでつながず、`oauthConsent.userId` などが本人ID（`profiles.owner_id`）と同じ値になる。

MCP のアクセストークンは署名つきJWTで、署名・宛先・期限だけでは取り消しを反映できない。そこで `/mcp` は毎回、トークンの本人（`sub`）とクライアント（`azp`）の承認が残っているかを確かめる。

```sql
SELECT 1 FROM oauthConsent WHERE userId = ?1 AND clientId = ?2;
```

連携の取り消しは次の3文を同じ `batch()` で実行する。最後の文が0件なら `404`。

```sql
DELETE FROM oauthAccessToken WHERE userId = ?1 AND clientId = ?2;
DELETE FROM oauthRefreshToken WHERE userId = ?1 AND clientId = ?2;
DELETE FROM oauthConsent WHERE userId = ?1 AND clientId = ?2;
```
