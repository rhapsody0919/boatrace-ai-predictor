# SNS の自動送信の例外（承認なしで送ってよい型）

<!-- inventory: what=SNS の自動送信の例外8種の条件; key=型の名（format・kind）; as-of=2026-12-22 -->

条件の正本は各 `scripts/sns/push-*.js` の機械の検査。この文書はその写しで、`.claude/skills/owner-session/SKILL.md` にあった例外の本文をそのまま移した（2026-12-22、規則を削る案 `docs/proposal/harness-rule-prune-2026-12-22.md` の S22）。新しい型を足す作り手は、各 `push-*.js` の検査とこの文書の両方を直す。

- 一覧に無い型・ブログ等は、1件ごとに明示の承認が要る（ブログの掲載は skill の段階0 F）
- リプは付けない。`today_thinking_reply`・投票のリプ・展示後のリプは自動の対象でない（2026-10-31 オーナー決定、#2117。コードは `push-finals-image.js` がまだ受理するが、決まりは不可）
- 止め方: 全体は `sns_x_send_control.paused=true`。全貌動画と /today は `sns_auto_send_control.mode` を manual。ほかの型は型ごとの `sns_auto_send_control.*_enabled=false`
- 設計: `docs/design/sns-pdca-loop/spec.md`、ADR-0094

## 8種の条件（原文）

- (1) 全貌動画（レースの全貌の動画。X の投稿・YouTube 完全版・YouTube Shorts）は、機械の検査が通ったとき（評価役の検査は 2026-10-20 オーナー決定で条件から外した）。機械の検査は新しい型の run-full（`sns-video-studio/remotion/scripts/full-picture/`）と送信の受け取り（`scripts/sns/push-full-picture.js`）の検査で、材料の契約・文の幅と行数・禁止表現・欠けた値・入口版の59秒など、どれかが通らなければ送らず、オーナーに知らせる。

- (2) /today の X 投稿は、機械の検査が通ったとき。新しい型も対象。事前通知（送る前の Slack 通知）は最小限で置き、止めるのはフラグだけ（`sns_auto_send_control.mode` を manual、全体は `sns_x_send_control.paused=true`）。段階は踏まない（承認つきの期間・実送信5件の条件を置かない）。

- (3) 優勝戦の思考投稿（format `finals_image`、X だけ、2026-10-26 オーナー決定）は、送信の受け取り（`scripts/sns/push-finals-image.js`）の機械の検査が通ったとき。対象は、本投稿（画像4枚＋本文、1日1本）の1本だけで、リプは付けない（投票のリプ・展示後のリプは 2026-10-31 オーナー決定でやめた、#2117）。検査は禁止表現・X の重み280・画像の数と大きさ・当日の中止でない優勝戦であること・同じレースで未送信であること。通らなければ送らない。止めるのはフラグだけ（全体は `sns_x_send_control.paused=true`）。

- (4) X の「数字で見たら」（format `research_image`、集計ランキングの画像1枚、月・水・金 19:00、2026-10-27 オーナー決定）は、送信の受け取り（`scripts/sns/push-research-image.js`）の機械の検査が通ったとき。検査は禁止表現（ハッシュタグの #競艇 だけ例外）・X の重み280・本文にリンクが無いこと・画像1枚（PNG 1080×1350、5MB 以内）・同じ日の同じ型で未送信（1日1本）・集計の時刻が期限まで24時間以内。送れるのは送る時刻から60分の間だけ。通らなければ送らない。止めるのはフラグだけ（この型は `sns_auto_send_control.research_image_enabled=false`、全体は `sns_x_send_control.paused=true`）。

- (5) /today の対象レースの思考投稿（format `today_thinking_image`、X だけ、2026-10-27 オーナー決定、BOA-1169・マイグレーション 189）は、送信の受け取り（`scripts/sns/push-finals-image.js` の today_thinking の検査）の機械の検査が通ったとき。対象は、本投稿（画像4枚＋本文）の1本だけで、リプは付けない（投票のリプ・展示後のリプは 2026-10-31 オーナー決定でやめた、#2117）。検査は禁止表現・X の重み280・本文に URL が無いこと・画像4枚（PNG 1080×1350、5MB 以内）・当日の中止でないレースであること・その日の /today の X 投稿が送られていて（posted）、そのレースがその対象（featured か list）か、その日の格の最上位（SG ＞ PG1 ＞ G1、同じ格が2場以上なら 12R の締切が遅い方）の場の 10〜12R であること（2026-10-31・11-02 オーナー決定、hq の a2）・同じレースで未送信であること・X の日の上限と取り置き（today_thinking）に空きがあること。本投稿は締切の15分前を過ぎたら受け取らない。通らなければ送らない。止めるのはフラグだけ（この型は `sns_auto_send_control.today_thinking_enabled=false`、全体は `sns_x_send_control.paused=true`）。

- (6) YouTube Shorts「節の機力」（format `setsu_kiryoku_short`、YouTube だけ、1日1本、2026-11-02 オーナー決定、BOA-1209・マイグレーション 193）は、送信の受け取り（`scripts/sns/push-setsu-kiryoku-short.js`）の機械の検査が通ったとき。検査は型の検査（`sns-video-studio/remotion/src/setsuKiryoku/model.js` の checkBundle: 禁止表現・言い切り・画面の文の数と束の値の照合・名前と級・優勝戦の日）・題と説明欄は束の値のまま（題100字・説明欄5000バイト・< > なし、リンクはその会場のページちょうど1つ）・動画は縦・60秒まで・32 MiB まで・同じ日の同じ型で未送信（1日1本）・同じ優勝戦を前夜と当日で2回出さない・優勝戦が今日なら中止・欠場が無い・YouTube の日の上限とクォータに入ること。通らなければ送らない。止めるのはフラグだけ（この型は `sns_auto_send_control.setsu_kiryoku_short_enabled=false`、全体は `sns_x_send_control.paused=true`）。

- (7) X の「節の機力」（kind `setsu_kiryoku`、画像1枚＋本文、毎日 21:30、2026-11-02 オーナー決定、BOA-1209・マイグレーション 194）は、送信の受け取り（`scripts/sns/push-setsu-kiryoku.js`）の機械の検査が通ったとき。検査は禁止表現（ハッシュタグの #競艇 だけ例外）・X の重み280（本文＋改行2つ＋タグ）・本文にリンクが無いこと・画像1枚（PNG 1080×1350、5MB 以内）・画像の材料の選手の全員に名前と級（A1・A2・B1・B2）があること・同じ日の同じ型で未送信（1日1本）・集計の日が今日。送れるのは 21:30 から60分の間だけ。通らなければ送らない。止めるのはフラグだけ（この型は `sns_auto_send_control.setsu_kiryoku_enabled=false`、全体は `sns_x_send_control.paused=true`）。

- (8) YouTube Shorts の「人気薄の1着」（kind `upset_win_short`、YouTube だけ、2026-11-04 オーナー決定、BOA-1284・マイグレーション 200）は、送信の受け取り（`scripts/sns/push-upset-win-short.js`）の機械の検査が通ったとき。対象は毎朝 7:00〜7:50 に1本（前日の結果から機械で選ぶ。該当が無い日は0本）。検査は、選びを値から作り直して照らす・直近の回数の日ごとの和・画面の文と声と題と説明欄が値から作った文と同じこと・6艇の名前と級と勝率と展示タイムとモーター2連率と単勝と1着と決まり手を DB で読み直して一致すること・題と1コマ目に配当の円が無いこと・禁止表現（射幸心・次の予想・因果の語を含む）・尺 25〜35秒・同じ日で未送信（1日1本）・YouTube の日の上限とクォータに空きがあること。通らなければ送らない。止めるのはフラグだけ（この型は `sns_auto_send_control.upset_win_short_enabled=false`、全体は `sns_x_send_control.paused=true`）。

## その他

ほかの投稿（ブログ等）は今までどおり（ブログの掲載は 下の「マージしてよい範囲」の段階0 F）。設計: `docs/design/sns-pdca-loop/spec.md`、ADR-0094
