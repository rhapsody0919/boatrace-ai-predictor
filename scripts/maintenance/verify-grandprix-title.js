#!/usr/bin/env node
/**
 * グランプリの特集の title: 開催中で今日の番組の日目が取れた日は日ごとの題名（初日・N日目・最終日と、その日の段階）、取れない日は特集の題名。
 * 関数 getGrandPrixPageTitle を呼んで見る（DB・ネット不要）。「競艇」の行が許可表に載っているかは verify-kyotei-wording.js が見る。
 */
import { getGrandPrixPageTitle } from "../../src/utils/pageMeta.js";

const ng = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` ${detail}`}`);
  if (!ok) ng.push(name);
}

// 開催の値は固定で渡す（特集のデータの中身でなく、題名の組み方を見る）
const EDITION = { year: 2026, venueName: "大村", shortDates: "12/15〜20" };
const t = (day) => getGrandPrixPageTitle(EDITION, day == null ? null : { day }).title;
const base = t(null);
check("番組の日目が無い日は特集の題名（日程・トライアルの仕組み・過去の優勝戦）", base.endsWith("グランプリ2026特集｜大村12/15〜20の日程・トライアルの仕組み・過去の優勝戦｜龍神レーダー"), base);
check("初日はトライアル1st", t(1).endsWith("グランプリ2026 初日｜トライアル1st｜大村｜龍神レーダー"), t(1));
check("2日目はトライアル1st、3〜5日目はトライアル2nd", t(2).includes(" 2日目｜トライアル1st｜") && t(3).includes(" 3日目｜トライアル2nd｜") && t(5).includes(" 5日目｜トライアル2nd｜"), `${t(2)} / ${t(3)} / ${t(5)}`);
check("最終日は優勝戦", t(6).includes(" 最終日｜優勝戦｜") && !t(6).includes("6日目"), t(6));
check("日ごとの題名は日ごとに違い、特集の題名とも違う", new Set([base, t(1), t(2), t(3), t(4), t(5), t(6)]).size === 7);

if (ng.length > 0) {
  console.error(`verify-grandprix-title: ${ng.length} 件 NG`);
  process.exit(1);
}
console.log("verify-grandprix-title: OK");
