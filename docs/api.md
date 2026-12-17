# 同卓者メモPoC — Web API設計案

[完成条件](README.md)を[DB設計](database.md)で扱う。起動時は `/` だけで現在の卓・各人の累計時間・人物タグ・まとめを確認できる。URLはデータ取得と更新の担当を表し、画面配置は固定しない。

## 共通規約

- Void Pagesの `loader` は画面のpropsを返す。`[playerId]` などはパス変数。更新は `.server.ts` の `actions` に定義する。例：`POST /?join`。別のREST APIは作らない。
- Loader・Actionは認証、`defineHandler.withValidator` による入力検証、応答を担当する。本人のデータへのアクセス、時間計算、訂正の規則は共通のサーバー処理に置く。[MCP](specs/mcp.md)のツールも同じサーバー処理を呼び、画面遷移を持ち込まない。
- 本人は認証結果で決める。参照先も本人に限定する。IDは文字列で新規作成時に端末で一度だけ生成する。名前で同一性を判定しない。日時はUTCミリ秒、時間量はミリ秒。`?` 付きの入力は省略可、`null` は明示的な未設定。
- 訂正・削除・復元には対象行の `expectedVersion` を渡す。初版は1、更新時に1進める。古い版からの変更は `409`。再取得しても入力は残し、古い値を新しい版で自動送信しない。本人・ID・作成時刻・版などの管理情報は訂正対象外。
- 一覧の `cursor` は前回の `nextCursor`。末尾は `null`。日時が同じならIDで順序を確定する。通常の更新は成功後にLoaderで最新表示に戻す。メモの自動保存は後述のとおり別扱い。

## Loader一覧

認証済み画面には本人IDとタイムゾーンを共通で渡す。編集対象のレコードにはIDと `version` を含める。メモの一覧項目には抜粋・観測日時（観測だけ）・作成日時・更新日時を含める。

| GET | 入力・用途 | 主な戻り値 |
| --- | --- | --- |
| `/` | 起動 | `current`、未開始なら店舗候補、進行中なら人物タグ候補・人物用ハイライト・入卓相手の候補（直近に同卓した順、最大200人） |
| `/venues` | 店舗選択・管理 | 店舗名の一覧 |
| `/venues/[venueId]` | `cursor?` | 店舗、店舗メモ一覧 |
| `/sessions` | `cursor?` | 開始の新しい順にセッション、店舗、開始・終了 |
| `/sessions/[sessionId]` | 履歴の追加・訂正 | セッション、店舗、区間ごとの人物・入卓・個別退卓・実効退卓・同卓時間・席・手掛かり、セッションメモ一覧。訂正フォーム用に店舗・人物・移動先セッションの候補 |
| `/players` | `cursor?`。入卓相手の選択にも使う | 名前、直近の店舗・同卓日時・手掛かり、人物タグ |
| `/players/[playerId]` | `tab?`＝`observations` または `encounters`、`cursor?` | 人物、タグと候補、まとめ、総同卓時間・セッション数、選択したタブの一覧（同卓タブは区間だけで、観測は含めない） |
| `/players/[playerId]/notes/new` | `kind`＝`summary` または `observation` | 保存先、対象別ハイライト。GETでは空メモを作らない |
| `/players/[playerId]/notes/[noteId]` | 編集 | 対象、原文、観測・作成・更新日時、現在の版、対象別ハイライト。メモがこの人物のものでなければ `404`。関連先が削除中でも本文は開ける |
| `/venues/[venueId]/notes/new`、`/venues/[venueId]/notes/[noteId]` | 同上 | 同上（店舗メモ） |
| `/sessions/[sessionId]/notes/new`、`/sessions/[sessionId]/notes/[noteId]` | 同上 | 同上（セッションメモ） |
| `/settings` | `scope?`＝`player`・`venue`・`session` | タイムゾーン、人物タグ定義、対象別ハイライトと版 |
| `/settings/drafts` | 端末の下書きの一覧 | 本人ID。端末の下書きはブラウザ側で読む |
| `/trash` | `cursor?` | 削除済みの種別・ID・版・識別用の表示・削除日時。セッションと区間には復元前に確認・訂正する値も含める |

### 現在の卓

- 未開始は `current: null`。進行中なら `current: { session, players }`。最後の1人が退卓しても `players: []` のままセッションは続く。
- `session` は `id, version, venueId, venueName, startedAt, seatCount, selfSeat`。各行は `playerId, playerVersion, name, encounterId, encounterVersion, clue, seat, joinedAt, summary, tagIds, totalMs, sessionCount, asOf`。席が未設定なら `seat: null`、`selfSeat: null`。Anonymous は `name: null`。`summary` は `{ id, version, markdown }` または `null`。
- `totalMs` には `asOf` までの進行分を含む。画面ではそこからの経過分だけを加算し、再取得時に置き換える。同卓歴のない人物の集計は `null` とし、0ミリ秒とは区別する。

## Action一覧

### 現在の卓と事後訂正

| POST | 入力 | 成功時の変化 |
| --- | --- | --- |
| `/?start` | `sessionId, venueId` | サーバー時刻で開始。進行中の別セッションは終了しない |
| `/?join` | `sessionId, sessionVersion, encounterId, player, clue?, seat?` | 指定した未終了セッションに現在時刻で入卓。再入卓は新しい同卓ID。`seat` を指定したら、その席が空いていなければ `409` |
| `/?leave` | `sessionId, encounterId, expectedVersion` | 指定した進行中の区間だけを現在時刻で退卓 |
| `/?moveSeat` | `sessionId, encounterId, expectedVersion, newEncounterId, seat` | 同卓中の人を空いている席へ移す。今の区間を現在時刻で閉じ、同じ時刻から `newEncounterId` の区間を始める。席が未設定だった区間は、分けずに席を決める |
| `/?setSeats` | `sessionId, expectedVersion, seatCount, selfSeat` | 卓の席数（2〜10）と自分の席を変える。変えない側は今の値を送る。人が座っている席を外す・自分の席にするのは `409` |
| `/?finish` | `sessionId, expectedVersion, endedAt?` | 通常は現在時刻、終了忘れなら確認した時刻で終了。個別退卓済みの人の時刻は変えない |
| `/?createVenue` | `id, name` | セッション開始時にその場で店舗を登録。`/venues?create` と同じ処理 |
| `/?renamePlayer` | `playerId, expectedVersion, name` | 卓の画面から人物の名前を変更する。`/players/[playerId]?rename` と同じ処理 |
| `/?setTag` | `playerId, tagId, attached` | 卓の画面から人物タグを付け外しする。`/players/[playerId]?setTag` と同じ処理 |
| `/?createTag` | `id, name, category, color, playerId` | 卓の画面から人物タグを作成し、そのまま指定した人物に付ける。人物がなければタグも作らない |
| `/sessions/[sessionId]?addEncounter` | `sessionVersion, encounterId, player, joinedAt, leftAt, clue?, seat?` | 開始済み・終了済みを問わず、指定したセッションに1区間を追加。現在の卓は切り替えない |
| `/sessions/[sessionId]?correct` | `expectedVersion, venueId, startedAt, endedAt` | 店舗と期間を訂正。`endedAt: null` で終了の取り消しも可能 |
| `/sessions/[sessionId]?correctEncounter` | `encounterId, expectedVersion, sessionVersion, playerId, joinedAt, leftAt, clue, seat, destination?` | 同じ区間の人物・時刻・席・手掛かりを訂正。移動先は `destination: { sessionId, version }` |

`player` は `{ kind: "existing", id }` または `{ kind: "new", id, name }`。新規人物と入卓は一括で確定し、人物だけを残さない。`sessionVersion` は操作対象のセッション行の版、区間の `expectedVersion` は同卓行の版。表示中の卓を推測してIDを差し替えない。

例：終了済みのセッション `s1` に、同日の日本時間19:10〜19:40の Anonymous を追加する。`POST /sessions/s1?addEncounter`：

```json
{
  "sessionVersion": 2,
  "encounterId": "e1",
  "player": { "kind": "new", "id": "p1", "name": null },
  "joinedAt": 1691489400000,
  "leftAt": 1691491200000,
  "clue": "奥の卓、3番席"
}
```

- `leftAt` は個別退卓。`null` はセッション終了に従い、未終了なら同卓中。訂正フォームには実効退卓時刻を書き戻さない。未来・逆順・セッション外・同じ人の時間の重複を拒否する。終了と次の開始が同時刻ならよい。
- 人物を変えても、メモは移さない。観測の人物の付け替えは、メモの保存で行う。移動では元と先のセッションを検証する。
- 二重開始・別IDでの二重入卓・他のセッションが進行中の再開は `409`。古い画面からの訂正によって、確定した退卓を取り消さない。

### 店舗・人物・タグ

| POST | 入力 | 成功時の変化 |
| --- | --- | --- |
| `/venues?create` | `id, name` | 店舗登録。自動ではセッションを開始しない |
| `/venues/[venueId]?rename` | `expectedVersion, name` | 店名を訂正 |
| `/players?create` | `id, name` | セッションなしでも登録可。`name: null` で Anonymous |
| `/players/[playerId]?rename` | `expectedVersion, name` | 名前を変更。別の同名人物とは統合しない |
| `/settings?createTag` | `id, name, category, color` | 人物タグを作成 |
| `/settings?updateTag` | `tagId, expectedVersion, name, category, color` | 付与先を保ったまま定義を変更 |
| `/players/[playerId]?setTag` | `tagId, attached` | 反転ではなく、付与済みかどうかを指定した真偽値にする |
| `/players/[playerId]?createTag` | `id, name, category, color` | 人物タグを作成し、そのままこの人物に付ける。`/?createTag` と同じ処理 |

### メモと設定

| POST | 入力 | 成功時の変化 |
| --- | --- | --- |
| `…/notes/new?create`（人物・店舗・セッションの下の3か所） | `id, expectedUserId, target, createdAt, observedAt, markdown` | 初版の `{ id, version, updatedAt }`。下書きを書き始めた時刻を保持 |
| `…/notes/[noteId]?save`（同上） | `expectedUserId, expectedVersion, target, observedAt, markdown` | 本文・対象・観測日時を保存し `{ version, updatedAt }` を返す |
| `/settings?setTimezone` | `timezone` | 表示のタイムゾーンを変更。記録済みの日時は変えない |
| `/settings?saveHighlights` | `scope, expectedVersion, highlights` | 対象別のルールを順番ごと保存。初回の版指定は `null` |

`target` は `{ kind, targetId }`。`kind` は `summary`・`observation`・`venue`・`session`。前2つは人物IDを指定する。パス変数（人物・店舗・セッションのID）は `target.targetId` と同じで、`kind` はそのパスの種類に属する（人物の下は `summary` か `observation`）。違えば `409`。非NULLの `observedAt` は観測だけで使い、未来は拒否する。`observedAt: null` は未設定。まとめの重複は `409`。観測の人物の付け替えは、付け替え先の人物のパス（`/players/[新しい人物ID]/notes/[noteId]?save`）へ `target.targetId` を新しい人物にして保存する。付け替えられるのは観測だけで、まとめと観測の種類は変えられない。例：`POST /players/p1/notes/n1?save`：

```json
{
  "expectedUserId": "u1",
  "expectedVersion": 3,
  "target": { "kind": "observation", "targetId": "p1" },
  "observedAt": null,
  "markdown": "## Preflop\nOpen 2: BTN A2o"
}
```

`highlights` は `id, pattern, mode, caseSensitive, enabled, color, background, bold, italic, underline` を持つ順序付き配列。`mode` は `literal` または `regex`。設定時にプレビューし、不正なパターンを保存しない。メモ本文の版には影響しない。

### 論理削除と取り消し

| POST | 入力 | 成功時の変化 |
| --- | --- | --- |
| `/trash?delete` | `kind, id, expectedVersion` | 進行中でも削除可。未終了の対象は削除時刻で計時を止める。各画面から呼ぶので `reload: false` とし、呼び出し側が再取得・移動する |
| `/trash?restore` | `kind, id, expectedVersion, correction?` | 削除を取り消す。セッションと区間は必要なら同時に訂正する |

`kind` は `venue, session, player, encounter, playerNote, venueNote, sessionNote, tag`。`correction` は `{ start, end, resume? }`（セッションの開始・終了、または区間の入卓・退卓。`resume` は区間を進行中の卓へ同卓中として戻す明示の指定）で、復元と一括で確定する。指定しない場合は記録済みの終了・退卓を維持する。進行中に戻る場合は明示的な確認が必要。削除中の親セッションは先に復元する。重複や版の競合なら削除状態を維持する。本文の過去版を書き戻す操作ではない。

セッションを再開する場合は復元時も含め、削除中の人物・区間が従っていた旧終了時刻を個別退卓として残す。復元だけで同卓を再開しない。過去の訂正で元の区間がセッション外になり退卓時刻を決められない場合は、区間の復元時に時刻の指定を求める。

## 楽観的更新と原稿保護

- 接続中の入退卓・人物登録・改名・タグ付けは、Loaderの結果に送信中の変更だけを重ねる。拒否時は仮表示を戻す。応答が不明なら再取得し、同じIDで照合する。同じ人物の同じタグは結果が分かるまで再操作させない。メモ以外の操作を端末に蓄積・自動再送しない。
- 入卓確定までは Anonymous への追加の更新を送らない。応答が不明なら元のセッション詳細で同卓IDと人物IDを照合する。
- メモ作成・保存だけは `definePageAction` の `reload: false` とReactの `action()` を使い、`reply.result` を受け取る。`expectedUserId` は端末の下書きの本人と認証結果の照合専用で、所有者の指定ではない。
- IndexedDBのキーは `[本人ID, メモID]`。新規も入力開始時にメモIDを決める。原稿の `target.kind` で保存先のテーブルが決まる。対象・対象名・執筆日時・観測日時・本文・読み込み時の版・入力世代・状態を残す。入力世代は送信後の追記を区別するために使う。
- 入力が途切れたらメモ単位で直列に送る。初版が確定してから次の保存を行う。成功応答で消すのは送信した世代まで。追記があればその原稿を維持し、返った版で続きを保存する。端末への書き込みに失敗した場合も入力は消さない。
- 通信断後は同じ内容を読み込み時の版で再送し、サーバーが本人と最新版を照合する。保存先が確定した新規メモが未作成なら同じIDで作成する。すでに存在し、対象・観測日時・本文が原稿と一致すれば、版が進んでいても確定済みとして現在の版を返す。読み込み時と版が同じなら保存を再開できる。
- Void のActionは、別の画面のものを呼ぶとその画面へ移動する。卓の画面で使う店舗登録・タグ付けは `/` にも同じActionを置く。
- `409`・異なる変更・削除では「要確認」とし、原稿を残して自動送信を止める。最新版を取得しただけでは原稿の版を更新しない。本人不一致では非表示・送信停止とし、元の本人が再ログインして確認した後に再開する。

## 認証・エラー

`/login` と設定画面からBetter Authの `/api/auth/*` を使い、メールアドレス・パスワードとパスキーを扱う。ログアウトで卓は終了しない。未認証のLoaderは `/login` へ、Actionは `401`。本人以外のIDは存在しない場合と同じ `404`。入力誤りはフィールドエラー、状態の競合は `409`。非公開ページは `Cache-Control: private, no-store`。

## MCP と OAuth

外部の Claude からの操作は [MCP の仕様](specs/mcp.md)に従う。画面の Loader・Action は変えない。

| パス | 内容 |
| --- | --- |
| `POST /mcp` | MCP（Streamable HTTP、状態を持たない）。`Authorization: Bearer` のアクセストークンが必要。なければ `401` と `WWW-Authenticate: Bearer resource_metadata="…"`。`sapphire:read` がない・取り消し済みの承認も `401` / `403`。`GET` と `DELETE` は `405` |
| `GET /.well-known/oauth-protected-resource`（`/mcp` 付きの別名も） | 保護されたリソースの情報（RFC 9728）。`resource` は `/mcp` の完全なURL |
| `GET /.well-known/oauth-authorization-server/api/auth`、`/api/auth/.well-known/openid-configuration` | 認可サーバーの情報。発行者は `/api/auth` |
| `/api/auth/oauth2/register`・`authorize`・`token`・`revoke` | Better Auth の OAuth。動的登録（DCR）、PKCE S256 の認可コード、リフレッシュトークンのローテーション |
| `GET /oauth/consent` | 承認画面。署名つきの問い合わせ（`sig` を含むクエリ）で開く。未ログインならまず `/login` へ行き、ログイン後にこの画面へ戻る。Approve / Deny は `/api/auth/oauth2/consent` に送る |
| `GET /settings/connected-apps` | 承認済みのアプリの一覧（名前、権限、承認日時） |
| `POST /settings/connected-apps?revoke` | `clientId`。承認とそのアプリのリフレッシュトークン・アクセストークンを消す。承認がなければ `404` |

`/login` はクエリに `sig` があれば承認の続きなので、ログイン後にホームではなく認可サーバーが返す先へ移る。

[Void PagesのLoader](https://void.cloud/guide/pages-routing/loaders)・[Action](https://void.cloud/guide/pages-routing/actions-and-forms)・[認証](https://void.cloud/guide/auth)・[Better Authのパスキー](https://www.better-auth.com/docs/plugins/passkey)・[Reactの楽観的更新](https://react.dev/reference/react/useOptimistic)・[技術選定](development.md#技術選定)
