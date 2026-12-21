/**
 * レース詳細の AI予想タブの頭の「このレースのアラート」（5号艇・6号艇アラート、モック mock2 をオーナーが承認 2026-12-17）。
 * 値は outer_alert_predictions の alert5_band・alert6_band（その艇が対象のときだけ値がある）を帯の実績（outerAlertBands.js）で引く。
 * モデルの%は出さない（stat-findings「AI予想」: モデルは同じアラートの中で実際より5〜8pt低い）。率は帯の実績と直近30日（1日は出さない）。
 * 確定後も同じ札で、着は添えない（オーナー 12/17）。見込みの元の値と進入の1行（spec FR-4）は後の PR。
 */
// i18n-allow-file: 新しい節は ja だけ（呼び出し側が i18n.resolvedLanguage === "ja" のときだけ描く）
import { useEffect, useState } from "react";
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import InlineFetchError from "../InlineFetchError";
import { getOuterAlertRecentDaily } from "../../services/predictionQueries5.js";
import { summarizeRecent } from "../../pure/outerAlert.js";
import {
  alertBoatsOf,
  OUTER_ALERT_BASE_TOP3,
  OUTER_ALERT_PAST_PERIOD,
} from "../../pure/outerAlertBands.js";
import "./OuterAlertBadgeCard.css";

const fmt = (n) => n.toLocaleString("ja-JP");
const pct = (x) => `${Math.round(x * 100)}%`;
const ymd = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};
const PERIOD = `${ymd(OUTER_ALERT_PAST_PERIOD.from).replace(/1日$/, "")}〜${ymd(OUTER_ALERT_PAST_PERIOD.to)}`;
const EXPLAIN =
  "AI の見込み（朝の出走表と前日までの走から）で、5号艇・6号艇（外枠）が3着以内に入る見込みが高いレースに付きます。行の右の割合は、同じくらいの見込みだった過去のレースで、その艇が実際に3着以内に入った割合で、今日のその艇の見込みではありません。公開前の検証は、登録番号5070以上の選手を全員除いて数えました。今のアラートは、5070以上でデビューから730日（約2年）以内の選手だけを除きます。";

function useRecent(enabled) {
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    getOuterAlertRecentDaily()
      .then((rows) => alive && setState({ status: "ok", recent: summarizeRecent(rows) }))
      .catch((error) => {
        console.error("直近30日のアラートの実績を読み込めませんでした:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}

function BoatRow({ boat, past, player, first }) {
  const rate = past.hit / past.n;
  return (
    <div className="oaba-row" data-testid={`oaba-${boat}`}>
      <p className="oaba-who">
        <BoatBadge n={boat} size="sm" />
        <b>{boat}号艇アラート</b>
      </p>
      {[
        ["oaba-l oaba-past", `同じくらいの見込みだった過去の${boat}号艇`, rate],
        ["oaba-l", `全国の全レースの${boat}号艇`, OUTER_ALERT_BASE_TOP3[boat]],
      ].map(([cls, label, v]) => (
        <div key={label} className={cls}>
          <span>{label}</span>
          <span className="oaba-bar">
            <i style={{ width: `${Math.round(v * 100)}%` }} />
          </span>
          <em>{pct(v)}</em>
        </div>
      ))}
      <p className="oaba-note">
        {fmt(past.n)}件中{fmt(past.hit)}件が3着以内（{first ? `${PERIOD}の検証。全国の率も、この検証の中で同じ除き方` : "検証の期間・除き方は上と同じ"}）。今日の{boat}号艇は{" "}
        <span className="oaba-nw" translate="no">
          {player?.name ?? `${boat}号艇`}
          {player?.grade ? `（${player.grade}）` : ""}
        </span>
      </p>
    </div>
  );
}

export default function OuterAlertBadgeCard({ row, players = [] }) {
  const boats = alertBoatsOf(row);
  const state = useRecent(boats.length > 0);
  if (boats.length === 0) return null;
  const parts =
    state.status === "ok"
      ? boats.flatMap(({ boat }) => {
          const b = state.recent.boats[boat];
          return b.n > 0 ? [`${boat}号艇 ${fmt(b.n)}件中${fmt(b.hit)}件（${pct(b.rate)}）`] : [];
        })
      : [];
  return (
    <section className="oapc-card oaba" data-testid="oaba">
      <h3>
        このレースのアラート
        <TermHintButton termKey="outerAlertLead" explanation={EXPLAIN} />
      </h3>
      <p className="oaba-lead">
        AI の見込みで、外枠の艇が3着以内に入りやすいと見たレースです。下の割合は過去の実績で、今日の艇の見込みではありません。
      </p>
      <div className="oaba-main">
      {boats.map(({ boat, past }, i) => (
        <BoatRow key={boat} boat={boat} past={past} first={i === 0} player={players.find((p) => p.number === boat)} />
      ))}
      </div>
      <div className="oaba-side">
      {parts.length > 0 && (
        <p className="oaba-note" data-testid="oaba-recent">
          直近30日のアラート全部（見込みの高さを問わず）：{parts.join("・")}が3着以内
          {state.recent.full ? "" : `（${state.recent.days}日分）`}
        </p>
      )}
      {state.status === "error" && <InlineFetchError message="直近30日のアラートの実績を読み込めませんでした" />}
      <p className="oaba-disc">
        3着以内に入りやすいかの目安で、舟券の買い目ではありません。結果を保証するものではありません。3着以内は、複勝（2着まで）とは別の数字です。舟券の投票は、日本国内に住む20歳以上の方だけができます。
      </p>
      </div>
    </section>
  );
}
