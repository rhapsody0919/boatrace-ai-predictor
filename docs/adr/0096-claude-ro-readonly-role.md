# ADR-0096: Claude のセッションの本番の読み取りは、専用の読み取り専用ロール claude_ro と scripts/db/ro-query.js で行う

- 状態: 提案中（2026-10-19。マイグレーション 166 の適用と settings.json の allow はオーナーの判断）
- 関連: [ADR-0069](./0069-query-error-propagation.md)（失敗がデータなしに化けない）、docs/operation/db-apply.md（書き込みの適用。Session pooler を使う理由）
- 書き込みの自動化（身元の分け方）は対象外。db-apply・guard-pr-merge は変えない

## 背景

オーナーが本番の SQL を毎回実行していて、ボトルネックになっている（2026-10-19 オーナー）。渡してきた SQL の多くは確認の SELECT だった。
Claude のセッションからの本番の読み取り（Management API の `database/query`、Supabase MCP）は、自動モードの判定（[Production Reads]）でよく止められる。
Management API のトークンも MCP も、権限としては書き込みができる経路で、判定に止められるのはそのためでもある。

## 決定

- Postgres に専用のロール `claude_ro` を作る（マイグレーション 166）
  - 付けるのは `public` の USAGE と、表・ビューの SELECT（今ある表と、postgres が今後作る表の既定権限）だけ
  - `BYPASSRLS` を付ける。付けないと RLS の付いた表がエラーでなく0行で返る（ADR-0069 と同じ型）
  - `sns_oauth_tokens`（X のトークンの暗号文）は読ませない
  - 接続は2本まで。ロールの既定で `statement_timeout=30s`・`default_transaction_read_only=on`。ただしこれらは本人が SET で戻せるので、守りの本体にしない
  - 書けないことは権限だけで保証する。166 の末尾の DO ブロックが、`claude_ro` が USAGE を持つ全スキーマについて、SELECT 以外の表の権限（列単位の GRANT を含む）・シーケンスの権限・`claude_ro` が呼べる SECURITY DEFINER 関数（PostgreSQL は既定で EXECUTE を PUBLIC に渡す。STABLE でも中で VOLATILE な関数を呼べば所有者の権限で書け、auth・vault も読めるので volatility を問わない）・CREATE できるスキーマ・データベース単位の設定の秘密らしい名前（`app.settings.jwt_secret` 等。誰でも `current_setting` で読める）・他のロールのメンバー・想定外の属性を調べ、1つでもあれば全体を戻す
  - パスワードはマイグレーションに書かない。`scripts/db/ro-setup.js` が乱数で作り、`.env.local` に書き、SQL Editor には SCRAM の検証子だけを渡す（平文が SQL Editor の履歴・ログに残らない）
- 鍵の置き場は本体の `.env.local` の `SUPABASE_RO_DB_URL`（Session pooler、ユーザー名 `claude_ro.<project-ref>`）。Vercel には置かない。CI は下の「追記: GitHub Actions の審査の材料」の1か所だけ
- 読むのは `scripts/db/ro-query.js` だけにする
  - 1文だけ・先頭は SELECT / WITH / TABLE / VALUES / EXPLAIN / SHOW
  - `BEGIN TRANSACTION READ ONLY` で開き、最後は必ず ROLLBACK
  - 接続したロールが `claude_ro` でなければ実行しない（URL のユーザー名も接続の前に確かめる）
  - 行はカーソルで上限（既定 200、最大 5000）＋1行だけ取り、打ち切りを表示する
- `.claude/settings.json` の allow に `Bash(node --env-file=.env.local scripts/db/ro-query.js *)` を足す。安全はロールの権限で担保し、自動モードの判定には頼らない

## 却下した選択肢

| 案 | 不適合 |
|---|---|
| `pg_read_all_data` を付ける | auth.users のメールアドレス・vault・storage まで読める |
| BYPASSRLS を付けず、表ごとに claude_ro 用の SELECT のポリシーを置く | 表を足すたびにポリシーが要り、書き忘れると0行に化ける（黙って間違う）。BYPASSRLS が付けられない版のときだけ使う（下の「付けられない場合」） |
| Management API のトークン・Supabase MCP のまま、判定の allow を広げる | トークン・MCP は書き込みができる経路で、判定の allow を広げると書き込みも通りうる。安全が判定の挙動に依存する |
| ロールの `default_transaction_read_only` だけで守る | 本人が `SET default_transaction_read_only = off` で戻せる |
| PUBLIC の EXECUTE を関数ごとに外して claude_ro を締め出す（166 の中で）。特定のロールからの REVOKE は PUBLIC 経由の EXECUTE を消さない | PUBLIC から外すと anon・authenticated が呼べなくなりうる。166 では検査だけをし、該当があれば止めて別のマイグレーションで影響を確かめて外す |
| psql を使う | 行数の上限が無く、メタコマンド（`\!` でシェル）を通しうる。手元に psql が無い |

## 付けられない場合

Supabase の `postgres` は `rolbypassrls=true`・`rolcreaterole=true`（2026-10-19 本番で確認）。PostgreSQL 16 以降は、BYPASSRLS を持つ CREATEROLE のロールが BYPASSRLS のロールを作れる。15 以前は superuser が要り、166 の CREATE ROLE が失敗して全体が戻る。そのときは、RLS の付いた表ごとに `CREATE POLICY … FOR SELECT TO claude_ro USING (true)` を置くマイグレーションに替え、作った後に service_role と件数を比べる。

## 設定に秘密らしい名前がある

データベース・全ロール向けの設定（`pg_db_role_setting`）は、接続できるロールなら誰でも `current_setting` で値を読める。166 は名前に jwt・secret・key・password・token を含む設定があれば止める（エラーには名前だけを出し、値は出さない）。

- 2026-10-19、オーナーが 166 を SQL Editor で実行したところ、`app.settings.jwt_exp` で止まった（全体が戻り、何も変わっていない）。これは古い Supabase が入れる JWT の有効期限の秒数で、秘密ではない。名前の正規表現による誤検知
- 対処は、秘密でないと確かめた名前だけを**完全一致の許可リスト**で除く形にした（今は `app.settings.jwt_exp` だけ）。正規表現はゆるめない。`app.settings.jwt_secret` や、`jwt_exp` で始まる別の名前は今までどおり止まる（verify-ro-query.js で固定）
- 許可リストに足すのは、値が秘密でないことを確かめた名前だけにする。値を読んで確かめる必要があるときは、オーナーが SQL Editor で確かめる（Claude には値を渡さない）

## 影響

- オーナーに渡す SQL から確認の SELECT が減る。書き込みは今までどおりオーナー（db-apply か SQL Editor）
- postgres が今後 `public` に作る表は、既定権限で自動で claude_ro から読める。秘密の値を入れる表を足すときは、同じマイグレーションで `REVOKE ALL ON <表> FROM claude_ro` を書く
- 113 より前に作られ PUBLIC が EXECUTE できる SECURITY DEFINER の関数は 166 が止める。今後 SECURITY DEFINER の関数は verify-migration-rls（規則7）で PUBLIC に付けられない。Supabase が作った関数（所有者 supabase_admin）が引っかかったときは postgres から REVOKE できないので、その関数のスキーマの USAGE を外せるか等を別に設計する
- `claude_ro` は直接接続なら自分のロールの設定（`ALTER ROLE claude_ro SET …`）とパスワードを変えられる（PostgreSQL の仕様）。アプリのデータは変わらない。ro-query.js は先頭の語で拒否する
- `analogy_feedback` の `comment`（利用者が書いた最大200字）と `client_key`（仮名の ID）は読める。秘密ではないが利用者の入力を含む
- 秘密の表を足すときの `REVOKE ... FROM claude_ro` は、verify-migration-rls（規則8）が 167 番以降のマイグレーションで検査する。`CREATE TABLE` と `ALTER TABLE ... ADD COLUMN`（public）の列名に token・secret・ciphertext・credential・password・passphrase・api_key（apikey）・private_key を含む表は、同じファイルに SELECT か ALL を表単位で外す `REVOKE ... ON <表> FROM claude_ro` か `-- ro-exempt: <表> <理由>` が無いと CI が落ちる。列単位の `REVOKE SELECT (列)` は数えない（表単位で付いた SELECT は外れない）。列名で拾うので、当たらない名前の列と、`CREATE TABLE ... AS`・`LIKE`・`PARTITION OF` で作る表、REVOKE の後の GRANT し直しは検査されない。166 より前の `sns_drafts.external_operation_token`（138、外部送信の排他用の uuid）と `sns_auto_send_items.stop_token_hash`（153、止めるリンクの token の SHA-256）は規則8に当たる名前だが、秘密の値ではないので claude_ro から読めるままにしている
- `claude_ro` は一時表・ラージオブジェクト・advisory lock を作れる（PostgreSQL の既定で PUBLIC に許される）。どれもアプリのデータを変えない。ro-query.js は READ ONLY のトランザクションなのでラージオブジェクトも作らない
- 証明書は検証しない（libpq の `sslmode=require` と同じ）。Supabase の CA は公開の CA でない

## 追記: GitHub Actions の審査の材料（ADR-0097）

[ADR-0097](./0097-identity-separation-auto-review-and-db-apply.md) の審査（`review.yml`、`pull_request_target`）が、SQL の審査の材料として本番の状態を claude_ro で読む。CI で claude_ro を使うのはこの1か所だけにする。

- 読むのは材料の job だけ。PR の差分を扱う job・LLM を呼ぶ job・承認の job とは分ける
- 表の名前は PR の SQL から取り出し、引数（識別子の形を検査した値）で渡す。SQL の本文を組み立てて渡さない
- 返すのは件数と定義（列・型・索引・policy の一覧）だけ。行の中身は返さない（LLM に本番のデータを渡さないため）
- 接続文字列は Environment `db-readonly`（Deployment branches は master だけ）の `CLAUDE_RO_DB_URL`。repo の secret には置かない（どのブランチの workflow からも読めるため）
- 接続の上限2本は、手元の ro-query.js と取り合う。材料の job は1本だけ使い、接続できなければ材料なしで審査を続けず、審査を失敗にする（材料が無いまま承認しない）
- 読み方は ro-query.js と同じ（`BEGIN TRANSACTION READ ONLY`、最後は ROLLBACK、接続したロールが `claude_ro` か確かめる）

## 追記: hq が本番に書くのは、龍神のスクリプトを .env.local で動かす道だけ（2026-10-25、PD02）
- hq 自身が持つ本番の鍵は claude_ro（読み取り専用）だけ。本番に書くのは、同じ Mac の本リポジトリで龍神のスクリプトを `node --env-file=.env.local` で動かす道に限る（service key は node のプロセスだけが読む）
- 今ある道: `scripts/sns/push-full-picture.js`（全貌の下書き・item・承認）と `scripts/sns/push-today-types.js`（/today の型の列 `sns_today_type_schedule`）。形・禁止表現の検査は龍神のスクリプトが持ち、hq の側に写しを置かない
- 書いた結果は hq が claude_ro で読み返す

## 追記: マーケの窓口の読み取り（2026-12-05 オーナー）

オーナーが「マーケ関連はまとめて窓口を用意して管理する」「マーケの窓口に DB の読み取りも持たせる」と決めた。マーケの窓口（旧「マーケの取りまとめ」、2026-12-04 に立てたセッション）は、マーケの数字（`growth_*` 等）を自分で読むため claude_ro を使ってよい。読み取りだけで、書き込み・鍵の読み出し・マイグレーションはしない。

- 接続先は、`SUPABASE_RO_DB_URL` の1行だけを入れた別の env ファイル `$HOME/.config/ryujin/private/ro-db.env`（作るのはオーナー、権限 600）。`.env.local` は読み込まない（`--env-file=.env.local` は管理者キーも process.env に載せ、同じシェルの後のコマンドが本番キーで動く）
- 呼び方は `node --env-file=$HOME/.config/ryujin/private/ro-db.env scripts/db/ro-query.js "<SELECT>"` だけ。作業ツリー（.env の無い複製）から回し、メインの checkout へ移らない
- 読む表はマーケの表（`growth_*`・GA4・GSC の取り込み）を主にする。claude_ro は public の表を広く読めるので、利用者の入力を含む表（`analogy_feedback` 等）は読まない運用にする
- 読んだ数字は非公開。PR・docs・コミットに実数を書かず、`~/.config/ryujin/private/` に置く
- 接続の上限2本は、窓口の ro-query.js と CI の材料の job（ADR-0097）と取り合う。繋がらなければ待って1回だけやり直し、続けて落ちたら窓口に頼む
- AGENTS.md の安全の #2（作り手は本番に接続しない）の例外は、この1つのセッションの役目だけ。マーケの窓口が立てる作り手のセッションには渡さない
- GA4・GSC の API の写しは、毎朝の `scripts/maintenance/google-detail-collect.js`（launchd）が非公開の outDir に書く物を読む。API を手で回さない

## 追記: SNS の発信のセッションの読み取り（2026-12-07 オーナー）

オーナーが「SNS で効果のある発信をするには、X・YouTube のセッションも本番に繋げたほうがよい」と決めた。きっかけは、福岡支部の新人を題材にするとき（D42）、新人の成績の確かめを窓口へ取り次ぐ必要があり、題材が止まったこと。X の機能紹介のセッションと YouTube ショートのセッション（オーナーと対話する発信の役目の2つ）も、題材の数字を確かめるために claude_ro を使ってよい。呼び方・接続先の env ファイル・作業ツリーから回す決まりは、上のマーケの窓口と同じ。違う所を書く。

- 読む表は、公式に公開された成績（`races`・`race_entries`・`race_results`・`racer_profiles`・`racer_*_stats` 等）だけにする。`results`（001）は使われていない古い表なので読まない
- 読まない表: 利用者の入力を含む表（`analogy_feedback` 等。権限で外れているのは `sns_oauth_tokens`・`site_feedback` だけで、ほかは運用で守る）と、マーケの数字（`growth_*`・`sns_*`。自分の投稿の数字もマーケの窓口から受け取る）
- 接続の上限2本を、マーケの窓口・ADR-0097 の材料の job と取り合う。材料の job は繋がらないと審査を失敗にするので、同時に回すのは1本だけにし、バックグラウンドや並列で回さない。30s に近い重い集計は期間を区切って分ける。繋がらなければ待って1回だけやり直し、続けて落ちたらマーケの窓口に頼む
- 件数と割合は SQL の count・集計で数え、行を取って手で数えない（ro-query.js は既定 200 行で切る）。中止・順延は `races.cancellation_status` で除く。投稿・動画に出す数字には期間と母数を持たせ、サイトに同じ値があればサイトの表示と判定に合わせる。集計の SQL と結果は `~/.config/ryujin/private/sns/` に残す
- AGENTS.md の安全の #2 の例外は、この2つのセッションの役目だけ。コードを変える作業（台本の道具・記事・画面）は、今までどおり .env の無い作業ツリーで本番に繋がずに行う。この2つのセッションが立てる作り手のセッションには渡さない
- 守りは文の運用だけ（`.claude/settings.json` の `Bash(node:*)` が ro-query.js の個別の許可を包み、env ファイルの選び方を機械では止めない）。マーケの窓口と同じ形

## 追記: ご意見ボックスの読み取り（2026-12-15 オーナー）

オーナーが「ご意見ボックスは全部読ませる」と決めた。届いた声を、利用者の疑問に沿ったアウトプットを出せているかの評価（マーケの取りまとめの週1回の点検）に入れるため。件数だけの集計ビューと比べたうえで、全行を読む方を選んだ。マイグレーション 237 が `site_feedback` の SELECT を `claude_ro` に与える。上の追記の「権限で外れているのは `sns_oauth_tokens`・`site_feedback` だけ」は、237 の後は `sns_oauth_tokens` だけになる。

- プライバシーポリシーの「ご意見・ご要望は運営者だけが読みます」は変えない（審査は改定を先に求めたが、オーナーが 2026-12-15 に「直さなくて良い」と決めた。運営者の分析の道具として Claude が読む扱い）
- 読むのはマーケの取りまとめの見回り（1日2回）だけ（2026-12-16 オーナーが週1回から改めた。週1回では届いた声に2週間気づかなかった）。SNS の発信のセッションは読まない（権限の上では読めるので、運用で守る）
- 選ぶ列は `id, created_at, kind, rating, page_type, lang, comment`。`client_key` は選ばない
- 原文と要約は公開の repo・PR・Linear・コミット・SNS の題材に出さず、`~/.config/ryujin/private/<話題>/` に置く。外へ出すのは要約と件数だけで、少ない件数の具体の引用で書いた人が分かる形にしない。名前・連絡先らしい文字は要約の段で落とす
- 208 を当て直すと 237 の権限が黙って消える。208 を当て直したら 237 も当て直す

## 追記: 記事の書き手の読みは article_ro（2026-12-18 オーナー）

オーナーが「記事の書き手が公式の成績の表以外も集計できるように、別のロールを立てる」と承認した（設計は `docs/design/article-ro/spec.md`）。「本番を読む口は claude_ro だけ」は、この追記で次に改める: 口は claude_ro と、記事の書き手用の `article_ro` の2つ。

- article_ro は BYPASSRLS を付けず、`ALTER DEFAULT PRIVILEGES` を使わず、表の一覧で1つずつ GRANT する。接続は1本。claude_ro の権限と使い手（マーケの窓口・SNS の発信・ご意見の見回り）は変えない
- 上の比較表の「BYPASSRLS を付けず表ごとに policy を置く」案を退けた理由（書き忘れると0行に化ける）は claude_ro について正しい。article_ro は許可した表を名指しし、適用の時点で「RLS の表に効く SELECT policy が無ければ例外」の検査で止めるので、policy を足す形を採る
- AGENTS.md 安全の #2 の例外は、記事の書き手の article_ro の読みだけ。claude_ro の例外は広げない
- 鍵は別の env ファイル（`~/.config/ryujin/private/article-ro.env`）。claude_ro の `ro-db.env` が同じ Mac の無人の書き手から読める件は、`docs/design/article-ro/spec.md` の P1 に案を書いた（未解決）

## 追記: 接続の確立の自動の回し直し（2026-12-20 オーナー、PR #5302）

12/20 夜、Session pooler への接続が TLS の握手の途中でときどき切られた（6回に1回、続けて2回のこともあり、回し直すと通る）。`ro-query.js` は、接続の確立（`client.connect`）の一時の切断だけを、間を空けて（0.5秒・1.5秒）自動で2回まで回し直す。

- 回し直すのは「Client network socket disconnected before secure TLS connection was established」・`ECONNRESET`・「Connection terminated unexpectedly」だけ。SQLSTATE の付く失敗（認証・権限・上限の拒否）と、問い合わせの途中の失敗は回し直さない。判定は `scripts/lib/roQuery.js` の `isRetryableConnectError`
- 全部落ちると「（接続を 3 回試した）」が付いて落ちる。上の「待って1回だけやり直し」は、この自動の回し直しの後でも落ちたときの人の運用として残す（最大で自動3回×人2回）
- 原因（pooler 側の一時の切断か）は未検証。Supabase の文書・公開情報に、この症状の既知の記述は見つからなかった
