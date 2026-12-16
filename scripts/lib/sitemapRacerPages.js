import { hasFreshNews } from "../../src/pure/racerNewsDate.js";

/** 画面に出る記事（掲載から90日以内）がある選手の登録番号の集合。rows は racer_news の { racer_id, published_at } */
export function freshNewsRacerIdsOf(rows, today) {
  const byRacer = new Map();
  for (const row of rows ?? []) {
    byRacer.set(row.racer_id, [...(byRacer.get(row.racer_id) ?? []), row]);
  }
  return new Set([...byRacer].filter(([, items]) => hasFreshNews(items, today)).map(([id]) => id));
}

// generate-sitemap.js の getRacerPages から字のまま移した、選手1人の sitemap の行の組み立て（載せる判定は isRacerIndexable）。DB には触らない
import { isRacerIndexable } from "../../src/utils/racerIndexPolicy.js";

/**
 * 載せる選手なら sitemap の行と「ニュース掲載か」を返す。載せない選手は null
 * @returns {{ page: {loc: string, lastmod: string, changefreq: string, priority: string}, hasNews: boolean } | null}
 */
export function racerSitemapEntry(racerId, newsDateByRacerId, latestByRacerId, activeSince, freshNewsRacerIds) {
  const latest = latestByRacerId.get(racerId);
  const latestRaceDate = latest ? latest.race_id.slice(0, 10) : null;
  // 画面に出る記事（掲載から90日以内）がある選手だけ。ページ側 buildIndexInput と同じ判定（hasFreshNews）で作った集合
  const hasNews = freshNewsRacerIds.has(racerId);
  if (
    !isRacerIndexable({
      hasNews,
      latestGrade: latest?.grade ?? null,
      latestRaceDate,
      activeSince,
    })
  ) {
    return null;
  }
  const lastmod = [newsDateByRacerId.get(racerId), latestRaceDate]
    .filter(Boolean)
    .sort()
    .at(-1);
  return {
    page: {
      loc: `/racer/${racerId}`,
      lastmod,
      changefreq: "weekly",
      priority: "0.5",
    },
    hasNews,
  };
}
