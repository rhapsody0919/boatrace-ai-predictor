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
import OuterAlertLiveBadges from "./OuterAlertLiveBadges";
import { liveAlertOn } from "../../pure/outerAlertLiveView.js";
import { getOuterAlertRecentDaily } from "../../services/predictionQueries5.js";
import { getRaceExhibitionBasics } from "../../services/raceQueries2.js";
import { summarizeRecent } from "../../pure/outerAlert.js";
import {
  alertBoatsOf,
  OUTER_ALERT_BASE_TOP3,
  OUTER_ALERT_HELP,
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

const NONE = new Set();

/** 直前情報の欠場の艇（締切の前に分かる）。アラートの艇があるレースだけ読む */
function useScratched(raceId, enabled) {
  const [state, setState] = useState({ boats: NONE });
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    getRaceExhibitionBasics(raceId)
      .then((rows) => alive && setState({ raceId, boats: new Set(rows.filter((r) => r.absent).map((r) => r.boat)) }))
      .catch((error) => {
        console.error("欠場の情報を読み込めませんでした:", error);
        if (alive) setState({ raceId, boats: NONE, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [raceId, enabled]);
  return state.raceId === raceId ? state : { boats: NONE };
}

/** 欠場でアラートが全部外れた時は、欄を黙って消さない */
function Scratched() {
  return (
    <section className="oapc-card oaba" data-testid="oaba">
      <p className="oaba-kv">
        <span>5・6号艇アラート</span> <b>計算なし（欠場）</b>
      </p>
    </section>
  );
}

function BoatRow({ boat, past, player }) {
  const rate = past.hit / past.n;
  return (
    <div className="oaba-row" data-testid={`oaba-${boat}`}>
      <p className="oaba-who">
        <BoatBadge n={boat} size="sm" />
        <b>{boat}号艇アラート</b>
        <span translate="no">{player?.name ?? `${boat}号艇`}</span>
        <small>{player?.grade}</small>
      </p>
      {[
        ["oaba-l oaba-past", "過去のアラートの3着以内（見込みが同程度）", rate, `${fmt(past.n)}件中${fmt(past.hit)}件`],
        ["oaba-l", `全部の${boat}号艇の3着以内`, OUTER_ALERT_BASE_TOP3[boat]],
      ].map(([cls, label, v, count]) => (
        <div key={label} className={cls}>
          <span>{label}</span>
          <span className="oaba-bar">
            <i style={{ width: `${Math.round(v * 100)}%` }} />
          </span>
          <em>{pct(v)}</em>
          {count && <small className="oaba-n">{count}</small>}
        </div>
      ))}
    </div>
  );
}

/** 展示後の値がある時の艇の並び。朝にも展示後にも付かない艇は出さない。展示後の値が使えなければ null */
function liveBoatsOf(row, live, morningBoats) {
  if (liveAlertOn(row, live, 5) === null) return null;
  return [5, 6].flatMap((boat) => {
    const past = morningBoats.find((a) => a.boat === boat)?.past ?? null;
    const liveOn = liveAlertOn(row, live, boat);
    return past || liveOn ? [{ boat, past, liveOn }] : [];
  });
}

export default function OuterAlertBadgeCard({ row, players = [], live = null, absent }) {
  // 欠場の艇のアラートは出さない
  const morning = alertBoatsOf(row);
  const scratched = useScratched(row.race_id, morning.length > 0);
  const boats = morning.filter((a) => !absent?.has(a.boat) && !scratched.boats.has(a.boat));
  const removed = morning.length - boats.length;
  const liveBoats = liveBoatsOf(row, live, boats);
  const state = useRecent(boats.length > 0 && !liveBoats);
  if (liveBoats) return <OuterAlertLiveBadges boats={liveBoats} players={players} version={live.live_model_version} />;
  if (boats.length === 0) return removed > 0 ? <Scratched /> : null;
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
        <TermHintButton termKey="outerAlertLead" explanation={OUTER_ALERT_HELP} />
      </h3>
      <p className="oaba-lead">3着以内の見込みが高い5・6号艇</p>
      <div className="oaba-main">
      {boats.map(({ boat, past }) => (
        <BoatRow key={boat} boat={boat} past={past} player={players.find((p) => p.number === boat)} />
      ))}
      <p className="oaba-note">{PERIOD}の過去レースで計算（新人の艇は除く）</p>
      </div>
      <div className="oaba-side">
      {removed > 0 && <p className="oaba-note">欠場で外したアラート {removed}件</p>}
      {scratched.failed && <InlineFetchError message="欠場の情報を読み込めませんでした" />}
      {parts.length > 0 && (
        <p className="oaba-note" data-testid="oaba-recent">
          直近30日の全部のアラートの3着以内：{parts.join("・")}
          {state.recent.full ? "" : `（${state.recent.days}日分）`}
        </p>
      )}
      {state.status === "error" && <InlineFetchError message="直近30日のアラートの実績を読み込めませんでした" />}
      <p className="oaba-disc">買い目ではありません。結果を保証するものではありません。舟券の投票は、日本国内に住む20歳以上の方だけができます。</p>
      </div>
    </section>
  );
}
