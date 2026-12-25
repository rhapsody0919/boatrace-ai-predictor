/**
 * RaceCardDataTable - レース一覧カード内のミニ出走表
 * 勝率・当地・モーター・ボートの4行はentries（一覧APIレスポンス）だけで表示でき、
 * 追加のデータ取得は発生しない。折りたたみを開いた時だけそのレースの
 * useRaceAnalysisDataを取得し、残りの行（調子〜単勝回収率、チルト・調整重量含む）を同じ表の2つ目の tbody に表示する。
 * 行定義はDataRaceTableと同じraceIndicators.jsxのbuildIndicatorRowsを共有する。
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRaceAnalysisData } from "../../hooks/useRaceAnalysisData";
import { useHorizontalScrollHint } from "../../hooks/useHorizontalScrollHint";
import HorizontalScrollButtons from "../common/HorizontalScrollButtons";
import { buildIndicatorRows } from "./raceIndicators";
import InlineFetchError from "../InlineFetchError";
import { sortPlayers, partitionRows } from "./RaceCardDataTableLogic";
import { RcdtHead, RcdtRows } from "./RaceCardDataTableParts";
import RaceCardPeriodLines from "./RaceCardPeriodLines";
import { TrendBody } from "./assist/AssistTrendFold";
import "./RaceCardDataTable.css";

/**
 * 6艇の平均ST（直近30走）の推移の畳み（V-35、オーナー 2026-12-03 案1「推移の部品を再利用」）。
 * 基本情報タブ・思考アシストと同じ部品で、押したときだけ6人分の走を取る
 */
function St30Trend({ players, raceId }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="rcdt-expand-btn rcdt-st30-btn"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {t("basicInfo.trend.title", { metric: t("basicInfo.metrics.avgSt") })}
        <span className={`rcdt-chevron ${open ? "rcdt-chevron-open" : ""}`}>
          ▾
        </span>
      </button>
      {/* 期ごとの線と同じ枠（.rcpl）に入れ、カードの中の図だと分かるようにする（ファン評価 12/03） */}
      {open && (
        <section className="rcpl">
          <TrendBody
            metric="avgSt"
            racers={players.map((p) => ({
              boat: p.number,
              name: p.name,
              racerId: p.racerId,
            }))}
            raceId={raceId}
          />
        </section>
      )}
    </>
  );
}

/**
 * 表を包む横スクロールの箱。1199px 以下は字を 11px 以上にするので、入らない幅では横に送る
 * （先頭の列は貼り付き、続きの手がかり「›」「‹」を出す）。行・艇の数が変わったら測り直す
 */
function HintScroller({ deps, children }) {
  const { ref, hasMore, hasLess, update, scrollRight, scrollLeft } =
    useHorizontalScrollHint(deps);
  return (
    <div className={`rcdt-hscroll hscroll-hint${hasMore ? " has-more" : ""}`}>
      <HorizontalScrollButtons
        hasMore={hasMore}
        hasLess={hasLess}
        onMore={scrollRight}
        onLess={scrollLeft}
      />
      <div className="rcdt-table-wrapper" ref={ref} onScroll={update}>
        {children}
      </div>
    </div>
  );
}

/** ブラウザの外（検査のサーバー側の描画）には画面の測りが無いので、手がかり無しの同じ箱にする */
function PlainScroller({ children }) {
  return (
    <div className="rcdt-hscroll hscroll-hint">
      <div className="rcdt-table-wrapper">{children}</div>
    </div>
  );
}

const Scroller =
  typeof requestAnimationFrame === "function" ? HintScroller : PlainScroller;

function RaceCardDataTable({ raceId, players, linkRacerNames = false }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  // expanded=falseの間はraceIdの代わりにnullを渡し、フックの呼び出し順は
  // 保ったままデータ取得だけを遅延させる（useRaceAnalysisDataはraceId無しなら
  // 内部のuseEffectが何もしないため、フェッチが発生しない）
  const analysis = useRaceAnalysisData(expanded ? raceId : null);

  const sortedPlayers = sortPlayers(players);
  if (sortedPlayers.length === 0) return null;

  const rows = buildIndicatorRows({
    t,
    players: sortedPlayers,
    analysis,
    pending: analysis.pending,
  });
  const { alwaysRows, collapsedRows } = partitionRows(rows);

  return (
    <div className="rcdt" onClick={(e) => e.stopPropagation()}>
      {/* 取得失敗を「—」の羅列（データなし）に化けさせない（BOA-359） */}
      {analysis.hasFailure && <InlineFetchError onRetry={analysis.reload} />}
      <Scroller deps={[expanded, players?.length]}>
        <table className="rcdt-table">
          <RcdtHead
            sortedPlayers={sortedPlayers}
            linkRacerNames={linkRacerNames}
          />
          <tbody>
            <RcdtRows list={alwaysRows} sortedPlayers={sortedPlayers} />
          </tbody>
          {/* 開いた行も同じ表に置き、列の幅を見出し（艇番）と共有する。別の表にすると列の幅が
              中身で決まり、展示ST 等が隣の艇の列の下に出て、6号艇の列が枠の外へ切れた（2026-11-23 ファン評価 P0） */}
          {expanded && (
            <tbody className="rcdt-collapsed-rows">
              <RcdtRows list={collapsedRows} sortedPlayers={sortedPlayers} />
            </tbody>
          )}
        </table>
      </Scroller>

      {/* 開いたときだけ、6艇の公式の期ごとの線（V-29・V-34、オーナー 2026-12-01 案B） */}
      {expanded && (
        <RaceCardPeriodLines
          players={sortedPlayers}
          raceDate={String(raceId).slice(0, 10)}
        />
      )}

      {/* 開いたときだけ、6艇の平均ST（直近30走）の推移（V-35） */}
      {expanded && <St30Trend players={sortedPlayers} raceId={raceId} />}

      <button
        type="button"
        className="rcdt-expand-btn"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        {t("raceCard.dataTableExpand")}
        <span className={`rcdt-chevron ${expanded ? "rcdt-chevron-open" : ""}`}>
          ▾
        </span>
      </button>
    </div>
  );
}

export default RaceCardDataTable;
