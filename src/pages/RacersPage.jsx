import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSocialMeta } from "../hooks/useSocialMeta";
import DataFetchError from "../components/DataFetchError";
import Header from "../components/Header";
import {
  RacerTable,
  SORTABLE_KEYS,
  RacerCompactRow,
  RacerListPagination,
  RacerFilterToolbar,
  extractPeriodNumber,
  calcAge,
  uniqueSorted,
  matchesRacerFilters,
} from "../components/racer";
import { getAllRacersWithGrade } from "../services/racerQueries.js";
import "./RacersPage.css";

const PAGE_SIZE = 50;
const DEFAULT_SORT_KEY = "winRate";
const DEFAULT_SORT_DIR = "desc";
// spec.md FR4 の例（?sort=height）のように、列名の短い呼び方でも並ぶようにする（BOA-470）。
// 画面の操作で作る URL は列のキー（height_cm 等）のまま
const SORT_KEY_ALIASES = { height: "height_cm", weight: "weight_kg" };

/** URL の sort を列のキーに直す。知らないキーは既定（勝率）に戻す（並ばないまま表示しない） */
function normalizeSortKey(raw) {
  const key = SORT_KEY_ALIASES[raw] ?? raw;
  return SORTABLE_KEYS.includes(key) ? key : DEFAULT_SORT_KEY;
}

function parseListParam(searchParams, key) {
  const raw = searchParams.get(key);
  return raw ? raw.split(",").filter(Boolean) : [];
}

function parseNumberParam(searchParams, key) {
  const raw = searchParams.get(key);
  return raw !== null && raw !== "" ? Number(raw) : null;
}

function useRacersFetch() {
  const [racers, setRacers] = useState(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getAllRacersWithGrade()
      .then((data) => {
        if (cancelled) return;
        setRacers(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("選手一覧取得エラー:", err.message);
        setFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { racers, failed, loading };
}

function useRacerFilters(searchParams) {
  return useMemo(
    () => ({
      branch: searchParams.get("branch") ?? "",
      heightRange: {
        min: parseNumberParam(searchParams, "heightMin"),
        max: parseNumberParam(searchParams, "heightMax"),
      },
      weightRange: {
        min: parseNumberParam(searchParams, "weightMin"),
        max: parseNumberParam(searchParams, "weightMax"),
      },
      grade: parseListParam(searchParams, "grade"),
      period: parseListParam(searchParams, "period"),
      hometown: parseListParam(searchParams, "hometown"),
    }),
    [searchParams],
  );
}

function readSortAndPage(searchParams) {
  const sortKey = normalizeSortKey(searchParams.get("sort"));
  const sortDir = searchParams.get("dir") === "asc" ? "asc" : DEFAULT_SORT_DIR;
  // ?page=abc等の不正な値はNaNになりうるため、有効な正の整数以外は1にフォールバックする
  const rawPage = Number(searchParams.get("page"));
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  return { sortKey, sortDir, currentPage };
}

function createUrlHandlers({ searchParams, setSearchParams, sortKey, sortDir }) {
  const updateSearchParams = (updates) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (
        value === null ||
        value === "" ||
        (Array.isArray(value) && value.length === 0)
      ) {
        next.delete(key);
      } else if (Array.isArray(value)) {
        next.set(key, value.join(","));
      } else {
        next.set(key, String(value));
      }
    }
    setSearchParams(next);
  };

  const handleFilterChange = (newFilters) => {
    updateSearchParams({
      branch: newFilters.branch,
      heightMin: newFilters.heightRange.min,
      heightMax: newFilters.heightRange.max,
      weightMin: newFilters.weightRange.min,
      weightMax: newFilters.weightRange.max,
      grade: newFilters.grade,
      period: newFilters.period,
      hometown: newFilters.hometown,
      page: null,
    });
  };

  const handleReset = () => {
    setSearchParams(new URLSearchParams());
  };

  const handleSortChange = (key) => {
    if (key === sortKey) {
      updateSearchParams({
        dir: sortDir === "asc" ? "desc" : "asc",
        page: null,
      });
    } else {
      updateSearchParams({ sort: key, dir: "desc", page: null });
    }
  };

  return { handleFilterChange, handleReset, handleSortChange };
}

function handlePageChange() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function compareRacers(a, b, sortKey, sortDir) {
  const withCompareValue = (r) => {
    if (sortKey === "registration_period")
      return extractPeriodNumber(r[sortKey]);
    return r[sortKey];
  };
  const va = withCompareValue(a);
  const vb = withCompareValue(b);
  if (va == null && vb == null) return 0;
  if (va == null) return 1;
  if (vb == null) return -1;
  if (typeof va === "string") {
    return sortDir === "asc"
      ? va.localeCompare(vb, "ja")
      : vb.localeCompare(va, "ja");
  }
  return sortDir === "asc" ? va - vb : vb - va;
}

function useRacerList(racers, filters, sortKey, sortDir) {
  const racersWithAge = useMemo(() => {
    if (!racers) return [];
    return racers.map((r) => ({ ...r, age: calcAge(r.birth_date) }));
  }, [racers]);

  const filterOptions = useMemo(
    () => ({
      branches: uniqueSorted(racersWithAge.map((r) => r.branch)),
      periods: Array.from(
        new Set(
          racersWithAge.map((r) => r.registration_period).filter(Boolean),
        ),
      ).sort((a, b) => extractPeriodNumber(b) - extractPeriodNumber(a)),
      hometowns: uniqueSorted(racersWithAge.map((r) => r.hometown)),
    }),
    [racersWithAge],
  );

  const filtered = useMemo(
    () => racersWithAge.filter((r) => matchesRacerFilters(r, filters)),
    [racersWithAge, filters],
  );

  const sorted = useMemo(
    () => [...filtered].sort((a, b) => compareRacers(a, b, sortKey, sortDir)),
    [filtered, sortKey, sortDir],
  );

  return { racersWithAge, filterOptions, sorted };
}

function buildPageMeta(currentPage, searchParams) {
  const title = currentPage >= 2
    ? `選手一覧（${currentPage}ページ目）| 龍神レーダー`
    : "選手一覧 | 龍神レーダー";
  const description = "支部・身長・体重・級別・登録期・出身地で絞り込み、勝率などでソートできる選手一覧。";
  const canonicalUrl =
    currentPage >= 2 &&
    ![
      "branch", "heightMin", "heightMax", "weightMin", "weightMax",
      "grade", "period", "hometown", "sort", "dir",
    ].some((key) => searchParams.has(key))
      ? `https://www.boat-ai.jp/racers?page=${currentPage}`
      : "https://www.boat-ai.jp/racers";
  return { title, description, canonicalUrl };
}

function RacersResults({
  pageItems,
  sortKey,
  sortDir,
  onSortChange,
  expandedRacerId,
  onToggleExpand,
  safePage,
  totalPages,
}) {
  return (
    <>
      <div className="racers-page-table-view">
        <RacerTable
          racers={pageItems}
          sortKey={sortKey}
          sortDir={sortDir}
          onSortChange={onSortChange}
        />
      </div>
      <div className="racers-page-mobile-view">
        {pageItems.map((racer) => (
          <RacerCompactRow
            key={racer.racer_id}
            racer={racer}
            isExpanded={expandedRacerId === racer.racer_id}
            onToggleExpand={onToggleExpand}
          />
        ))}
      </div>

      <RacerListPagination
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={handlePageChange}
      />
    </>
  );
}

/**
 * 選手一覧ページ（/racers）。支部・身長・体重・級別・登録期・出身地で
 * 絞り込み、支部・身長・体重・級別・登録期・出身地・勝率・年齢でソートする。
 * フィルタ・ソート・ページはURLクエリパラメータと同期する（FR2・FR4）。
 * ja専用（TRANSLATED_PATHS未登録）のためt()を使わず直接日本語文字列で実装する
 * （既存RacerProfile.jsxと同じ方針）
 */
export default function RacersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [expandedRacerId, setExpandedRacerId] = useState(null);
  const { racers, failed, loading } = useRacersFetch();
  const filters = useRacerFilters(searchParams);
  const { sortKey, sortDir, currentPage } = readSortAndPage(searchParams);
  const { handleFilterChange, handleReset, handleSortChange } =
    createUrlHandlers({ searchParams, setSearchParams, sortKey, sortDir });
  const { racersWithAge, filterOptions, sorted } = useRacerList(
    racers,
    filters,
    sortKey,
    sortDir,
  );

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const pageItems = sorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const toggleExpand = (racerId) => {
    setExpandedRacerId((current) => (current === racerId ? null : racerId));
  };

  const { title, description, canonicalUrl } = buildPageMeta(
    currentPage,
    searchParams,
  );

  useSocialMeta({ title, description, url: canonicalUrl });

  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonicalUrl} />

      <Header />

      <div className="racers-page">
        <h1 className="racers-page-title">選手一覧</h1>
        <Link to="/racers/st-ranking" className="racers-page-st-link">スタートの速さランキングを見る ›</Link>

        <RacerFilterToolbar
          filters={filters}
          onFilterChange={handleFilterChange}
          filterOptions={filterOptions}
          matchCount={sorted.length}
          totalCount={racersWithAge.length}
          onReset={handleReset}
        />

        {loading && <p className="racers-page-status">読み込み中...</p>}

        {failed && <DataFetchError />}

        {!loading && !failed && sorted.length === 0 && (
          <p className="racers-page-status">
            条件に一致する選手が見つかりません
          </p>
        )}

        {!loading && !failed && sorted.length > 0 && (
          <RacersResults
            pageItems={pageItems}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={handleSortChange}
            expandedRacerId={expandedRacerId}
            onToggleExpand={toggleExpand}
            safePage={safePage}
            totalPages={totalPages}
          />
        )}
      </div>
    </>
  );
}
