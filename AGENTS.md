<!--injected-by-void-v1.14.0-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->

# このリポジトリで作業するエージェント向けガイド

sapphire3 は同卓者メモのPoC。**仕様の正は `docs/`**（[概要](docs/README.md)、[セッション](docs/specs/sessions.md)、[メモ](docs/specs/notes.md)、[DB](docs/database.md)、[API](docs/api.md)、[方針](docs/development.md)）。
実装と仕様が違うとき、実装を理由に仕様を書き換えない。仕様にない機能（[将来の候補](docs/roadmap.md)）を足さない。

仕様書・コメント・テスト名は日本語、画面の文言（エラーメッセージを含む）・識別子・コミットメッセージは英語。

## スタックとコマンド

Node.js 26 / pnpm 12 / Vite+（`vp`）/ Void 1.14（SSR、Cloudflare Workers）/ React 19（React Compiler 有効）/ Mantine 10（`10.0.0-alpha.0` 固定）/ D1 / Better Auth（メール+パスワード、パスキー）/ CodeMirror 6 / idb-keyval。
tRPC・TanStack・Tiptap・`@mantine/form`・独自デザインシステムは入れない。依存を足す前に相談する。

| コマンド                               | 内容                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm dev`                             | 開発サーバー（workerd + ローカルD1）                                                 |
| `pnpm check` / `pnpm fix`              | lint とフォーマットの確認 / 自動修正                                                 |
| `pnpm typecheck`                       | 型チェック。ページを増減したら先に `pnpm exec void prepare`（型付きルートの再生成）  |
| `pnpm test`                            | テスト（`vp test run`）。1ファイルだけなら `pnpm exec vp test run tests/xxx.test.ts` |
| `pnpm build`                           | 本番ビルド                                                                           |
| `pnpm db:generate` / `pnpm db:migrate` | マイグレーションの生成 / ローカルD1への適用                                          |
| `pnpm run deploy`                      | Cloudflare へデプロイ（D1 のマイグレーションも適用）。`pnpm deploy` は別のコマンド   |

作業の最後に `pnpm check && pnpm typecheck && pnpm test && pnpm build` を通す。

デプロイ先は `void.lock.json` のアカウント。初回だけ対話端末で `pnpm exec void connect --platform cloudflare` を実行してログインする。デプロイは依頼されたときだけ行う。
本番は https://sapphire3.hiro15254.com （Cloudflare のカスタムドメイン。`workers.dev` の URL は無効）。ドメインの追加・削除は `pnpm exec void domain add|delete <hostname>`。

lint は厳しい。型アサーション（`as`、`as unknown as`）・`any`・値が `unknown` の `Record`・`import()` 型は拒否される。
外から来た値は zod か型ガード（`value is T`）で絞り込む。自分のファイルだけ確かめるなら `pnpm exec vp lint <path>` と `pnpm exec vp fmt <path>`。

## 構成

```
pages/            画面（*.tsx）と、同名の *.server.ts（loader / actions / head）。URL は docs/api.md のとおり
middleware/       配色スクリプト、本人とタイムゾーンの共有（useShared()）、初回ログイン時の profiles 作成
auth.ts           Better Auth の設定（パスキー）
db/schema.ts      テーブル定義（Drizzle）。ビューとトリガーは初回マイグレーションの末尾に手書き
src/shared/       画面とサーバーの両方から読む。types.ts（Loader の戻り値）、schemas.ts（Action の入力、zod）、time.ts、highlights.ts、ids.ts
src/server/       サーバー専用の処理。本人のデータへのアクセス・時間計算・訂正の規則はここに置く
src/components/   画面部品。editor/（CodeMirror）、notes/（下書き保護つきの入力欄）
src/lib/          画面側の小さな関数（auth-client.ts、action-error.ts など）
tests/            テスト。pages/ と routes/ には置かない（ルートとして扱われる）
```

`pages/venues/index.tsx` と `pages/venues/index.server.ts`、`src/server/venues.ts` が書き方の見本。

## サーバーの書き方

- Loader・Action は認証、`defineHandler.withValidator({ body: xxxSchema })` による入力検証、応答だけを担当し、`src/server/` の関数を呼ぶ。
  本人は `ownerForLoader(c)`（未認証は `/login` へ）か `ownerForAction(c)`（未認証は 401）で決める。入力値から本人を決めない。
- Action は何も返さなければ、その action を持つ画面の loader が再実行される。**別の画面の action を呼ぶとその画面へ移動する**ので、画面で使う操作はその画面の `.server.ts` に置く。
  移動させたくない操作（メモの作成・保存、各画面から呼ぶ `/trash?delete`）だけ `definePageAction(handler, { reload: false })` にし、必要なら呼び出し側で `router.refresh()` する。
  `actions` はオブジェクトリテラルで書く（Void が静的に解析する）。パス変数は `c.req.param("playerId")`、クエリは `c.req.query("cursor")`。
- DB は `src/server/d1.ts` の `all` / `first` / `run` / `batch` + `stmt` を使い、[docs/database.md](docs/database.md) のSQLを番号付きパラメーター（`?1` は常に本人ID）のまま書く。
  Drizzle のクエリビルダーは使わない（batch が生SQLのパラメーターを扱えないため。Drizzle はスキーマとマイグレーション用）。
- **0件更新は成功ではない。** `run` の戻り値や `batch` の `meta.changes` を必ず確認し、`rejectNoChange()`（対象なし→404、版や状態の不一致→409）か `conflict("英語の理由")` を呼ぶ。
  制約・トリガーによる拒否は `violationOf(error)` で判定して 409 にする。それ以外の例外は握りつぶさない。
- 複数の文で1つの操作を確定するときは `batch`（SQLエラーで全体が取り消される）。0件で後続を止めたいときは、後続の文にも同じ条件を入れる（docs/database.md の「新規人物」の例）。
- 日時はUTCミリ秒。通常の操作時刻はSQL側のサーバー時刻（`CAST(unixepoch('subsec') * 1000 AS INTEGER)`）を使い、端末の時計を持ち込まない。
- スキーマを変えたら `pnpm db:generate`。Drizzle がテーブルを作り直すマイグレーションを出したら、そのテーブルのトリガーが消えるので作り直す。

## 画面の書き方

- スマホが主。Mantine の部品と props で組み、CSSファイルは増やさない（共通は `src/app.css`）。文言は英語（文頭だけ大文字。ボタンと見出しに句点を付けない）。
- `pages/*.tsx` はブラウザでも動く。`void/db`・`void/auth`・`db/schema.ts`・`src/server/*` を import しない（`import type` は可）。
- サーバー通信：
  - フォームは React のフォームアクション（`useActionState` + `action()`）か Void の `useForm`。送信ボタンは `SubmitButton`。
  - フォーム以外（削除・退卓など）は `ActionButton`、または `startTransition` + `action()`。
  - `action()` は 4xx を例外にせず `{ ok: false, error }` を返す。`actionErrorMessage(result.error)` で画面に出す。競合（409）で入力を消さない。
  - 通信断・401・5xx では `action()` も `router.refresh()` も例外を投げ、Transition の中だと画面全体が消える。`attempt(() => action(...))`（`src/lib/attempt.ts`）で包んで失敗として受ける。応答が不明なときに再取得して照合する処理（入退卓・タグ）だけは自前の try/catch を使う。
  - Transition の中（フォームアクション、`useActionState`、`ActionButton`）で `router.visit()` / `router.refresh()` を await するときは必ず `{ resolveOn: "data" }` を付ける。
  - リンクは `<Link href={routeUrl("/players/[playerId]", { params: { playerId } })}>`（`void/routes`）。Mantine には `component={Link}` で渡す。
  - リンク先は型で検査される（`RouteUrl`）。クエリは `routeUrl("/players", { query: { cursor } })`。文字列の連結で作らない。
- 共通部品：`TagBadge`（人物タグ）、`DeleteButton`（論理削除。`/trash?delete` を呼ぶ）、`MoreLink`（一覧の続き）、`playerLabel()`（`src/lib/labels.ts`。仮登録の表示）、
  `NoteEditor`（Markdown の表示と編集）、`NoteComposer`（自動保存と下書き保護つきの入力欄）。同じ役割の部品を画面ごとに作らない。
- IDは `newId()` で端末側が作る。日時の表示と入力は `src/shared/time.ts`（`formatDateTime(ms, timezone)`、`toLocalInput` / `fromLocalInput`）。タイムゾーンは `useShared().timezone`。
- ハイドレーション前の入力が消えないよう、最初に触られやすいフォームは `name` 属性 + FormData の非制御入力にする。
- SSR と一致させる：画面幅・配色・localStorage・現在時刻で描画内容を分岐しない。幅は `hiddenFrom` / `visibleFrom`、配色は `lightHidden` / `darkHidden`。
  ブラウザだけで分かる値（現在時刻からの経過、IndexedDB の下書き）は、マウント後に `useEffect` で state に入れて表示する。
- Mantine：`useFetch`・`useId`・`useDidUpdate`・`useShallowEffect`・`usePrevious`・`useIsFirstRender`・`useForceUpdate`・`useMounted`・`ColorSchemeScript` は lint で禁止。
  `@mantine/*` は core と hooks だけ（同じ alpha に完全一致で固定）。既定パレットは OKLCH なので `--mantine-color-*` を hex 前提で扱わない。アイコンは `@tabler/icons-react`。
- React Compiler が有効。`useMemo` / `useCallback` / `React.memo` は原則書かない。描画中に props / state / `ref.current` を書き換えない。

## テスト

- `vite-plus/test` から import する。DOM が必要なら先頭に `// @vitest-environment jsdom`。
- DB を使うテストは `tests/helpers/db.ts` の `useTestDb()` を describe の先頭で呼ぶ（Miniflare の D1 にマイグレーションを適用し、`void/db` を差し替える）。
  テスト同士はデータを消さず、`newOwner()` で本人IDを分ける。見本は `tests/db-harness.test.ts`。
- 仕様の確認例（docs/specs の「確認例」）と、競合・境界（0件更新、時刻の逆転、区間の重複）をテストにする。配線や文言の写しだけのテストは書かない。
- 本番データ・個人データを使わない。

## 保護対象

認証・認可、DBスキーマ、依存の追加、CI/CD、この文書、仕様の意味の変更は、人間の承認なしに変えない。
