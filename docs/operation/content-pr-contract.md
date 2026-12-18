# 記事の中身だけの PR の契約（hq の実行役向け）

記事を作って PR を出す側（hq の実行役）と、PR を機械で判定する関門の間の約束。
関門は `scripts/content/check-content-pr.js`（判定の本体は `scripts/lib/contentPrGate.js`、設定は `scripts/content/content-pr-gate.json`）。

**位置づけ**: 今は必須チェック（ブランチ保護の必須の CI）ではなく、判定の道具。必須にするのは④のレーンで行う。

```bash
node scripts/content/check-content-pr.js [--base origin/master]
```

`git diff --raw -z --no-renames <base>...HEAD` の差分（変更後のファイルの型 mode つき）・HEAD の中身・base と HEAD のファイル一覧から判定し、結果の JSON を標準出力に出す。

| 終了コード | 意味 |
|---|---|
| 0 | errors が0 |
| 1 | errors が1件以上 |
| 2 | 判定できない（git の失敗、HEAD にあるはずのファイルを読めない等） |

## 結果の JSON

```json
{
  "ok": true,
  "errors": [],
  "judgementWordsFound": [],
  "metaKyotei": [],
  "p1Recorded": { "fan": 0, "seo-marketer": 0 },
  "manifest": "docs/content-manifests/<id>.json"
}
```

- `ok`: errors が0のとき true
- `judgementWordsFound`: 変えた行・値で見つかった判断が要る句（回収率の主張は正規化した後の当たった文字列）
- `metaKyotei`: meta（最上位の `metaTitle`・`metaDescription`）に「競艇」がある記事の一覧。その PR で変えた JSON についての記録で、全記事の台帳ではない
- `p1Recorded`: fan と seo-marketer の P1 の件数（関門は通す。記録のため）

## PR に入れてよいもの

これ以外の変更が1つでもあれば error。

| パス | 中身 |
|---|---|
| `public/blog/<name>.md` | 記事の本文（1階層。翻訳の `<id>-en.md`・`-ko.md`・`-zh-tw.md` を含む） |
| `src/data/blog-posts/<id>.json` | 日本語版のメタデータ |
| `src/data/blog-posts/{en,ko,zh-TW}/<id>.json` | 翻訳版のメタデータ |
| `public/images/blog/<name>.jpg` / `.jpeg` | 画像。JPEG だけ（寸法はビルドの時に JPEG のヘッダーから作るため）。拡張子は小文字 |
| `public/blog-charts/<id>-<図id>.json` | 図の JSON（`docs/design/blog-charts/contract.md`）。名前は manifest の記事 id＋`-`＋空でない図 id で、manifest.id を接頭辞に持つ別の記事 id（`a` に対する `a-b`）で始まらない。`article` が記事 id（変更なら base の `article` も）。図を変える PR は同じ記事の本文（.md）の差分も要る（図だけ更新しない）。「競艇」と判断が要る句は記事の JSON と同じに見るが、meta の例外は効かない。図の中の `/images/blog/` は画像の参照に数えない。形・参照・孤立・廃止語は `npm run verify:blog-charts`（CI）が見る |
| `data/analysis/articles/<id>/query.sql`・`result.json` | 記事の分析の証拠。`<id>` は manifest の `id`。2つ一緒に変える。manifest の `paths` に入れる。形は下の「分析の証拠」 |
| `docs/content-manifests/<id>.json` | manifest。PR にちょうど1つ |
| `scripts/content/content-pr-gate.json` | 免除の一覧（`internalLinkGrandfathered`）からこの記事の行を外す変更だけ。条件は下の「一覧から外す変更は記事の PR に入れてよい」。manifest の `paths` には入れない |

- 追加（A）と変更（M）だけ。**削除は許さない**（削除は別の道、通常の PR で行う）。種類の変更（T）も error
- ファイルの型は通常のファイル（mode `100644`）だけ。symlink（`120000`）・実行ビット（`100755`）・gitlink（`160000`）は error
- サブディレクトリ・大文字違い・`.` や `..` を含むパスは error
- 1つの PR に1記事。変えた .md・JSON はすべて manifest の `id` の記事（日本語版と翻訳版）

## manifest

`docs/content-manifests/<id>.json`。PR に必ず1つ（新規は追加、改稿は変更）。JSON のオブジェクトであること。

```json
{
  "schema": "content-pr-manifest/v1",
  "id": "<記事の slug>",
  "kind": "new",
  "ticket": "BOA-123",
  "paths": ["public/blog/<id>.md", "src/data/blog-posts/<id>.json", "public/images/blog/<id>-ja.jpg"],
  "files": { "public/blog/<id>.md": "<sha256>", "src/data/blog-posts/<id>.json": "<sha256>", "public/images/blog/<id>-ja.jpg": "<sha256>" },
  "content_sha256": "<sha256>",
  "content_at": "2026-10-20T00:00:00Z",
  "judgement_words": [],
  "reviews": [
    { "role": "content-qa", "agent": "content-qa", "result": "pass", "p0": 0, "p1": 0, "reviewed_sha256": "<content_sha256>", "model": "<型番>", "at": "2026-10-20T01:00:00Z" },
    { "role": "wording-editor", "agent": "wording-editor", "result": "pass", "p0": 0, "p1": 0, "reviewed_sha256": "<content_sha256>", "model": "<型番>", "at": "..." },
    { "role": "fan", "agent": "boatrace-fan-reviewer", "result": "pass", "p0": 0, "p1": 0, "reviewed_sha256": "<content_sha256>", "model": "<型番>", "at": "..." },
    { "role": "seo-marketer", "agent": "seo-marketer", "result": "pass", "p0": 0, "p1": 0, "reviewed_sha256": "<content_sha256>", "model": "<型番>", "at": "..." }
  ],
  "author": { "model": "<作り手の型番>", "lane": "<実行役の名前>" },
  "created_at": "2026-10-20T02:00:00Z"
}
```

| 項目 | 意味 | 関門 |
|---|---|---|
| `schema` | 契約の版 | `content-pr-manifest/v1` と一致 |
| `id` | 記事の slug | manifest のファイル名（拡張子なし）と一致。変えた記事の id もすべてこれ |
| `kind` | `new`（新規）か `revision`（改稿） | `new` なら日本語版 JSON の追加がある。`revision` なら日本語版 JSON の追加が無く、base に `src/data/blog-posts/<id>.json` がある（実在する記事の改稿） |
| `ticket` | 起票の番号（Linear の `BOA-123` か hq の台帳の番号） | 空でない文字列 |
| `paths` | PR で変えたパス（manifest 自身を除く） | 空でない（manifest だけの PR は error）。差分のパスと集合として完全に一致。重複なし。先頭の `-`（削除）は error |
| `files` | `paths` の各パス → HEAD の中身の sha256（16進小文字） | キーが `paths` と一致し、値が HEAD の中身と一致 |
| `content_sha256` | 中身全体の指紋（下の計算） | `files` からの計算と一致 |
| `content_at` | 中身ができた時刻 | ISO 8601 で、末尾が `Z` か `±hh:mm`。実在する日時（`2026-02-30`・`T24:00` は error）。小数秒は3桁まで |
| `judgement_words` | 判断が要る語の一覧。PR の中では常に空 | 空の配列（空でなければ error） |
| `reviews` | 4つの役のレビュー（下） | 下の表 |
| `author.model` / `author.lane` | 作り手の型番・実行役の名前 | 空でない |
| `created_at` | manifest を作った時刻 | `content_at` と同じ形 |

### reviews の関門

- 4つの役（`content-qa`・`wording-editor`・`fan`・`seo-marketer`）がちょうど1行ずつ
- `agent` が、設定の `allowedReviewAgents` でその役に許された名前

| role | 許す agent（初期値） |
|---|---|
| content-qa | `content-qa` |
| wording-editor | `wording-editor` |
| fan | `boatrace-fan-reviewer`、`discussion-panel` |
| seo-marketer | `seo-marketer` |

  hq の観点表でレビューする場合は `hq-review:<名前>` の形の名前を使い、設定の一覧に足す（コードは変えない）。
- 4行の `reviewed_sha256` が `content_sha256` と同じ（レビューした中身と出す中身が同じ）
- `result` が `pass`
- `p0` が4つの役すべてで0。`p1` は content-qa と wording-editor で0。fan と seo-marketer の `p1` は件数を `p1Recorded` に記録するだけで通す
- `at` が `content_at` と同じ形で、`content_at` 以後、`created_at` 以前。`model` が空でない
- 同じモデルの自己レビューは禁じない

**reviews と時刻は自己申告**。関門は形と整合（役・agent の名前・指紋・件数・時刻の順）だけを見て、実際に審査が行われたことは確かめない。審査の独立性は運用で担保する。

中身を直したら `files`・`content_sha256` が変わるので、4つのレビューをやり直して `reviewed_sha256` をそろえる。

### content_sha256 の計算

1. `files` の各値は、コミットした（HEAD の）ファイルのバイト列そのものの sha256（16進小文字）。作業ツリーのファイルではなく、`git show HEAD:<path>` で取り出した中身で計算する
2. `files` のキー（パス）を昇順（文字コード順。パスは ASCII）に並べる
3. 各パスについて `<path>\t<sha256>\n`（タブ区切り、末尾に改行）の行を作り、そのままつなぐ
4. つないだ文字列を UTF-8 にして sha256 を取り、16進小文字で書く

```bash
git show HEAD:public/blog/<id>.md | shasum -a 256   # files の値
```

```js
import { execFileSync } from "node:child_process";
import { computeContentSha256, sha256Hex } from "./scripts/lib/contentPrGate.js";
const blob = (p) => execFileSync("git", ["show", `HEAD:${p}`]);
const files = Object.fromEntries(paths.map((p) => [p, sha256Hex(blob(p))]));
computeContentSha256(files);
```

## 本文の関門

追加・変更したファイルに当てる。

| 関門 | 対象 | 通る条件 |
|---|---|---|
| 生の HTML | .md | Markdown（GFM。記事の描画と同じ）として読み、`html` のノードが0件。例外は下の「図のタグ」だけ |
| 「競艇」 | .md | 本文に0件。例外は設定の `kyoteiExceptions`（`public/blog/venue-visit-guide-ko.md` の今ある1行。行の中身の完全一致） |
| 「競艇」 | JSON | `metaTitle`・`metaDescription`（設定 `kyoteiMetaAllowedKeys`）以外のすべての文字列値（`title`・`description`・`tags`・`category` 等）に0件。`metaTitle`・`metaDescription` の「競艇」は通す（暫定の例外。下の「競艇」） |
| 判断が要る句 | .md の変えた行・足した行を含む段落、JSON の変えた値 | 0件（下の「判断が要る語」） |
| slug | 足した日本語版 JSON | `id` が `^[a-z0-9]+(-[a-z0-9]+)*$`、末尾が `-en`・`-ko`・`-zh-tw` でない、ファイル名と一致、base に同じ id の JSON も .md も無い |
| .md と JSON の対応 | .md・JSON | 足した日本語版 .md には同じ id の日本語版 JSON（base か HEAD）がある。逆も同じ。翻訳の .md は `<id>-en|-ko|-zh-tw.md` の形で `<id>` の日本語版 JSON がある。翻訳の JSON は id がファイル名と一致し、日本語版 JSON がある |
| 画像 | .md・JSON が参照する `/images/blog/...` | HEAD に実在し、JPEG のヘッダーから幅と高さが読める。足した画像も差し替えた画像も、この PR で変えた .md か JSON のどれかが参照している（別の記事の画像だけを差し替える PR は error） |
| featured | 日本語版 JSON | 新規は `featured: false` で `featuredRank` を置かない。改稿は `featured`・`featuredRank` を base から変えない |
| 内部リンク | .md（日本語版と翻訳版） | `/` で始まるリンクが1本以上。画像（`![..](/..)`）とプロトコル相対（`//`・`/\`）は数えない。参照リンク（`[x][r]` と `[r]: /..`）は数える |

### 生の HTML の数え方

- フェンスのコードブロック・4字下げのコードブロック・インラインコードの中は `code`・`inlineCode` なので数えない
- 自動リンク `<https://…>` は `link` なので数えない
- HTML のコメント `<!-- -->` は `html` なので数える
- フェンスに見えても CommonMark でフェンスにならないもの（タブの字下げ、情報文字列に `` ` `` を含む等）は、その後の HTML を数える

### 図のタグ（生の HTML の唯一の例外）

次をすべて満たす行だけを許す。形の正本は `src/utils/blogChartTag.js` の `parseBlogChartLine`。

```markdown

<ryujin-chart src="/blog-charts/<name>.json" rows="3"></ryujin-chart>

```

- 前後が空行の1行で、行がタグだけ（mdast では html ノードだけの段落、またはブロックの html ノードで、その1行全体）。1行目や、末尾の改行が無い最後の行は、前や後の行が無いことを空行と同じに扱う
- 属性は `src`（`^/blog-charts/[a-z0-9-]+\.json$`）→ `rows`（1〜12 の整数）の順で、この2つだけ。二重引用符
- 閉じタグ `></ryujin-chart>` が必須（`/>` は不可）
- `src` の JSON（`public/blog-charts/<name>.json`）が HEAD か base（master）に実在する。同じ PR で足した図の JSON も HEAD にあるので通る
- コードの中の `<ryujin-chart …>` は数えない（上と同じ）

### 内部リンクの免除

今 master にある内部リンクの無い記事（設定の `internalLinkGrandfathered`。画像のリンクしか無い記事を含む）の改稿だけ免除する。新規には効かない。内部リンクを足したら一覧から外す（外し忘れは `verify-content-pr-gate.js` が落とす）。

#### 一覧から外す変更は記事の PR に入れてよい（オーナー決定 2026-10-26）

一覧にある記事の改稿で内部リンクを足すと、一覧に残せば `verify-content-pr-gate.js` が「外せ」で落ち、先に外す PR を出すと「一覧に無い記事に内部リンクが無い」で落ちる（#1934→#1938）。そこで記事の PR は、`scripts/content/content-pr-gate.json` の変更を、次を**すべて**満たすときだけ含めてよい。範囲は「外す」だけ（関門を締める側）。一覧に足す（緩める）変更は今までどおり通常の PR でオーナー承認。

| 条件 | 関門の見方 |
|---|---|
| 変更（M）である | 追加・削除・種類の変更は error |
| `internalLinkGrandfathered` から行を外すだけ | base（分岐元）と HEAD の設定を JSON として読み、HEAD が「base の一覧から外した行を除いたもの」と完全に一致する。一覧の外のキー・キーの順・残った行の順が変わる、行を足す・重複させる、何も外さない（整形だけ）は error。比べるのは JSON の値なので、行を外すのと同時に空白・字下げを変えても通る（値は同じ） |
| 外した行が、この PR の manifest の記事 | 外した各パスが `public/blog/<name>.md` の形で、manifest の `paths` にある（日本語版・翻訳版のどちらも可。`paths` は1記事なので、他の記事の行は外せない） |
| 外した記事の改稿後の本文に内部リンクがある | HEAD の .md を、上の「内部リンク」の関門と同じ数え方（`countInternalLinks`）で数えて1本以上 |

- 設定のパスは manifest の `paths`・`files` に**入れない**（入れたら「paths の … が差分に無い」で error）
- 許可の型（`allowedPathPatterns`）には足していない。型を PR の側で足しても、設定の変更は必ず上の条件で見る
- 違反は `[gate-config]` の error
- e2e の範囲（`scripts/maintenance/e2e-scope.js`）は、この変更だけなら記事の PR と同じ軽い組のまま扱う（base とマージコミットの設定を比べる）。マージの照合（`guard-pr-merge.js`）も、PR の分岐元と先頭の設定を `gh api` で読んで同じく判定する。確かめられないときは全部流す側に倒す

## 判断が要る語

実行役は、判断が要る句がある記事は PR にせず、オーナーの判断へ回す（2026-10-20 オーケストレーター決定）。PR に来た時点で道を外れているので、関門は error にする。何を判断の対象にするかはユーザーの判断 (a)（2026-10-20）。

**語の一覧の正本は `scripts/content/content-pr-gate.json`**。hq の検査はこのファイルを読み、写さない。

### 見る範囲: 変えた行・足した行だけ

| ファイル | 見る範囲 |
|---|---|
| 足したファイル | 全部（.md は全段落、JSON は全部の文字列値） |
| 変えた .md | base（分岐元）と HEAD を行ごとの出現回数で比べ、base より増えた行（今ある行の複製も増えた分は見る。並べ替えただけの行は見ない）。照合は、その行を1つでも含む段落（空行で区切ったまとまり）の単位で、段落の改行を消してつないだ文で行う |
| 変えた JSON | base と値が変わった文字列値だけ（キーの道筋で比べる。配列は添字をつぶした同じ道筋のどこかに同じ値があれば見ない） |

- 触っていない段落・値に「回収率150%」等があっても、改稿の PR は落ちない
- JSON の同じ形の配列の間で、今ある値を動かしただけのものは見ない（既にある文の移動のため）
- 同じ行が繰り返し出るとき（表の区切りの行など）、変えた行がどの段落に付くかがずれることがある。安全側で、見る範囲が広がるだけ
- 空行を消して段落をつないだだけの変更は見ない（増えた行が無いため）
- 段落の単位で見るので、句のある段落を少しでも直すと（誤字の修正でも）その段落の句で落ちる

### 照合の前の正規化

文にも、句の一覧・決まり文の一覧にも、同じ正規化をかけてから比べる。

1. 実体参照（`&#24517;`・`&#x5FC5;`・`&nbsp;` 等の数値・名前付き）を文字に戻す
2. NFKC にそろえる（全角と半角の英数字・記号が1つになる）。数と数の間の空白は `|` に置き換える（「回収率 R1 150%」が 1150% にならないように）
3. 強調などの記号（`*`・`_`・`~`・`` ` ``）、空白（全角を含む）、ゼロ幅文字（U+200B〜U+200D・U+FEFF・U+2060）を消す

「**必ず**当たる」「必ず　当たる」「必ず（改行）当たる」も「必ず当たる」として当たる。

### 句と回収率の主張

誤解を生む句だけを見る。「保証」「必ず」「絶対」「利益」「的中率」「回収率」の単語だけは、もう判断の対象にしない。

| 設定 | 照合 | 初期値 |
|---|---|---|
| `judgementPhrases` | 部分一致 | 必ず当たる・必ず勝てる・必ず儲か・絶対に当たる・絶対に勝てる・絶対儲か・的中保証・的中を保証・儲かる・儲けられる・稼げる・利益が出る・利益を保証・負けない・損しない・元が取れる |
| `judgementRate` | 数を取り出して比べる | 「回収率」＋最大12字＋数＋`%`・`パーセント`（100 以上）、「回収率」＋最大4字＋数＋`倍`（1 以上）、数＋`%`・`パーセント`＋最大6字＋「回収率」（100 以上。逆の語順は `倍` を受けない）。数はコンマを除いた値。間の字に数字と区切り（`gapStopChars`: `。` `!` `?` `|` `、` `×` `=` `-`。正規化の後の文・表の列・箇条の区切り）を含めない。数の直後が「未満」「以下」「切る」「下回る」なら主張とみなさない |
| `judgementAllowedLines` | 部分一致。決まり文の部分だけを消し、残りで照合する | 保証するものではありません・保証されません・保証はありません・保証しません・保証はしません |

- 100% 未満の的中率・回収率は、データの記述として通す
- 漢数字（「百二十パーセント」）、払戻率・ROI は今は対象外
- `judgementAllowedLines` は免責の決まり文の逃げ道。消すのは決まり文の部分だけなので、「必ず当たる。結果は保証されません」は「必ず当たる」で当たる。「的中保証はしません」は「保証はしません」を消すと「的中」だけが残るので通る
- 否定文も当たる（「必ず当たるわけではありません」等）。安全側に倒し、オーナーの判断へ回す

### 「競艇」

- 本文（.md）と、JSON の `metaTitle`・`metaDescription` 以外の値の「競艇」は、上の「本文の関門」の `[kyotei]` の error（差分の行に限らず全部）
- JSON の最上位の `metaTitle`・`metaDescription`（設定 `kyoteiMetaAllowedKeys`）の文字列値の「競艇」は通す。入れ子（`x.metaTitle`）や `metaTitle` の下の値（`metaTitle.title`・配列）は通さない。オーナー決定（2026-10-20）と `.claude/rules/code-style.md` の例外1に合わせた、役所への営業の前に外す暫定の措置
- 後で一括で外せるように、結果の JSON の `metaKyotei`（`[{ "id": "<記事 id>", "path": "…", "keys": ["metaTitle"] }]`）に出す。PR の本文に「meta に競艇あり: <記事 id>」と書き写すとよい

### manifest

- `judgement_words` が空でなければ error（今までどおり）

### 分析の証拠

書き手が読み取り専用ロール `article_ro`（docs/design/article-ro/spec.md、ADR-0120）で集計した記事は、SQL と結果を置く。`.js` は許さない（実行する物を PR に入れない）。

- `query.sql`: `SELECT` か `WITH` で始まる1文
- `result.json`（JSON のオブジェクト）: `sql_sha256`（query.sql の sha256）・`role`（`article_ro`）・`fetched_at`（ISO 8601、末尾が `Z` か `±hh:mm`）・`window`（`{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }`、from<=to）・`row_count`（`rows` の件数と一致）・`rows`（配列）。`truncated` が true なら error（集計は SQL の中で行う）
- 記事の数字の母数・期間は、この `window` と `row_count` と照らせること。数え方は `docs/knowledge/data-definitions.md`
- 実装は `scripts/lib/contentPrGateEvidence.js`、検査は `npm run verify:ci` の `verify-article-evidence-gate.js`

## 検査

関門そのものの検査は `npm run verify:content-pr-gate`（`scripts/maintenance/verify-content-pr-gate.js`、tier ci）。
