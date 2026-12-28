# ADR-0107: 他言語の /race を検索に出さない（ページは残す）

## 状況

- GSC の「重複・Google が別の正規を選択」と「検出 - 未登録」の例の大半が他言語（/en・/zh-TW・/ko）の /race だった
- 他言語の /race の検索流入はほぼ無く、ja の /race は自然検索の主な入口の1つ
- /race の取得（クロール）のほぼ半分が他言語に向き、ja の /race の取得されていない割合が大きい
- 実数は hq（非公開）の票D（PV10、BOA-1701）。決定の正本は hq の docs/decisions/localized-race-deindex.md（オーナー 2026-11-22 yes）

## 決定

1. 他言語の /race（/en/race/・/zh-TW/race/・/ko/race/ の配下）は検索に出さない。ページは残す（人の言語の切り替えは今のまま、`getAvailableLanguages` は変えない）
2. 検索に出す・出さないの表は `src/config/languages.js` の `NOINDEX_LOCALIZED_PREFIXES` と `isSearchIndexed(basePath, lang)` の1か所。応答のヘッダ・sitemap・hreflang はこの表に従う
   - 応答のヘッダ: `vercel.json` の headers に `X-Robots-Tag: noindex` の1規則（source `/((?:en|zh-TW|ko)/race/.*)`、言語の接頭は必須。has・missing は付けず、人・Googlebot・bot 向け HTML の全経路に付ける）
   - sitemap: `scripts/generate-sitemap.js` は他言語の /race を載せない。検索に出さない URL が混じれば黙って落とさず throw する
   - hreflang: `getHreflangAlternates` は検索に出す言語だけで組む。/race/<id> は ja だけになり空（画面の HreflangTags・sitemap の xhtml:link・bot 向け HTML が同時に変わる）
3. 外し方は X-Robots-Tag: noindex で、robots.txt では塞がない。塞ぐと Google は noindex を読めず、登録済みの URL が消えない（https://developers.google.com/search/docs/crawling-indexing/block-indexing 、https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag ）。`Disallow` を足すのは、登録済みが0になった後の別の決定
4. BOA-1459 の「ja の /race の言語版を sitemap に足して対を閉じる」は、「対を両側（sitemap と hreflang）から外して閉じる」に置き換える
5. 守り: `scripts/maintenance/verify-search-index-policy.js`（tier ci）が、見本の URL × 4言語の期待の表と、表・sitemap・hreflang・vercel.json の規則・robots.txt を突き合わせる。ja の /race を巻き込む形（接頭が任意の source 等）で落ちる

## 戻し方

`NOINDEX_LOCALIZED_PREFIXES` から `/race/` を外し、`vercel.json` の X-Robots-Tag の1規則を消す（sitemap の他言語の /race を戻すなら `generate-sitemap.js` の言語版の展開も戻す）。verify の期待の表も同じ PR で直す。

## 選ばなかった案

- sitemap だけ外す: ja の /race の hreflang と言語版のリンクから毎日見つかり続け、取得も索引も変わらない
- JS で入る `<meta name="robots" content="noindex">`: 描画しないと読まれず、言語の判定を誤ると ja の /race に掛かる
- robots.txt の Disallow: 取得は止まるが、登録済みの URL を中身の取り直しで外せない（上の 3）
- canonical を ja へ向ける: canonical は JS で入るので読まれないことが在り、取得も止まらない

## 追記（2026-12-09、オーナー決定「外して良い」）

- 範囲を広げる。他言語の会場（`/venue/` の配下。節 `/venue/N/meet/*` を含む）・来場者のガイド（`/venues` とその配下）・ガイド（`/guide`）・ブログ（`/blog` とその配下）も検索に出さない。言語版のトップ（`/en` 等）と `/winning-technique` は出したまま
- 理由: GSC の「重複・Google が別の正規を選択」の残りが、言語版どうし（en↔ko 等）で束ねられた会場・ブログ・ガイドだった。訳は画面の文字だけで本文が ja と同じ。言語版の検索の流入は ja に比べて無視できる大きさ（実数は非公開の canonical-audit-2026-12）
- `/venues` は ja 版が無い言語版だけのページで、重複は理由にならない。外す理由は需要の小ささだけで、外すとこの中身を検索に出す URL は無くなる（決定のときに確かめ済みの前提）
- 表の照らし方: `NOINDEX_LOCALIZED_PREFIXES` の「/」で終わる物は前方一致、終わらない物はそのパスかその配下（`/guide` は `/guidelines` に当てない）
- 応答のヘッダ: `vercel.json` の X-Robots-Tag の1規則の source を `/((?:en|zh-TW|ko)/(?:race/.*|venue/.*|(?:venues|guide|blog)(?:/.*)?))` にする。has・missing を付けないのは同じ
- sitemap: 言語版の表（`scripts/lib/sitemapLanguagePages.js`）と節（`getMeetPages`）は `isSearchIndexed` で絞る。表を変えれば sitemap も従う
- 出し方: `public/sitemap.xml` は build では作られず、update-sitemap（JST 23:30）がコミットして次の定時で出る。ヘッダと sitemap を同じ定時に出すため、マージは JST 17:45〜23:30 の間にするか、マージの後に update-sitemap を回す
- 戻し方: `NOINDEX_LOCALIZED_PREFIXES` から語を外し、`vercel.json` の source から同じ語を消す。sitemap は表に従うので別に戻さない。verify の期待の表も同じ PR で直す

## 追記（2026-12-28）日本語の記事を1本ずつ検索から外す

- 対象: Google に登録されていない古い記事のうち、オーナーが外すと決めた物。本文と URL は残し、代わりに見るページを案内する（オーナー 2026-12-28）
- 対象の23本: weekly-report-1210・weekly-report-1210-1214・weekly-report-1215-1221・weekly-report-1222-1228・monthly-report-202601・monthly-report-202603・venue-monthly-202512・10000-races-analysis・venue-amagasaki・venue-fukuoka・venue-gamagori・venue-hamanako・venue-karatsu・venue-kojima・venue-marugame・venue-mikuni・venue-miyajima・venue-naruto・venue-omura・venue-shimonoseki・venue-tamagawa・venue-tokoname・venue-wakamatsu。venue-tsu・venue-kiryu・venue-edogawa は残す
- 表: 記事ごとの印は `src/config/blogSearchExclusions.js` の1か所。言語版の表（上の `NOINDEX_LOCALIZED_PREFIXES`）とは別で、接頭でなく記事の id で引く
- 応答のヘッダ: 印は記事の id ごとなので `vercel.json` の規則にせず、`middleware.js` が `X-Robots-Tag: noindex` を付ける（`/blog/<id>`・`/blog/<id>.md`・末尾の `/`）。画面とボット向けの描画済み HTML は `<meta name="robots">` も noindex にする
- 入口: sitemap・ブログ一覧・関連記事・トップ・会場ページの記事欄・llms.txt から外す。会場ガイドを組み立てるリンクは代わりのページ（無ければ会場ページ）へ向ける。記事の本文に手で書いたリンクは記事の PR で直す
- robots.txt では塞がない（決定 3 と同じ理由）
- 守り: `scripts/maintenance/verify-blog-search-exclusions.js`（表の形・sitemap・ヘッダ・画面）・`verify-blog-search-exclusion-lists.js`（一覧）・`verify-venue-guide-excluded-links.js`（組み立てるリンク）
- 出し方: ヘッダと画面は次の定時で出る。sitemap と llms.txt は update-sitemap（JST 23:30 の予定。実際は翌 3〜7時台に動くことが多い）がコミットして、その次の定時で出る
- 戻し方: 表から id の行を消す
