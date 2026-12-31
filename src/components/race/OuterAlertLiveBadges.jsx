/**
 * レース詳細のアラートの札の、展示後の値がある時の形（オーナー承認 2026-12-30）。文で説明せず、朝と展示後の印を並べる。
 * 過去の成績は展示後にアラートの付いた艇の欄にだけ出す（展示後の判定の成績。朝の成績は展示の前の札だけに出す）。
 */
// i18n-allow-file: アラートの節は ja だけ
import BoatBadge from "./BoatBadge";
import TermHintButton from "./TermHintButton";
import OuterAlertMarks from "./OuterAlertMarks";
import DatedText from "./DatedText";
import { liveRecordRows } from "../../pure/exhibitionStory.js";
import { LIVE_ALERT_BASE, liveRecordOf } from "../../pure/outerAlertLiveView.js";
import { say } from "../../pure/exhibitionStoryJa.js";

const word = (key, params) => say({ key, params });
// 展示の前の札（OuterAlertBadgeCard.jsx）と同じ断り
const DISC = () => `買い目ではありません。${word("disclaimerShort")}${word("adult")}`;

function Record({ record, boat }) {
  return liveRecordRows(record, LIVE_ALERT_BASE, boat).map((r) => (
    <p className="oaba-kv" key={say(r.label)}>
      <span>{say(r.label)}</span>
      <span>
        <b>{say(r.value)}</b>
        {r.count && <small>{say(r.count)}</small>}
      </span>
    </p>
  ));
}

function LiveBoat({ boat, past, liveOn, player, record }) {
  return (
    <div className="oaba-row" data-testid={`oaba-${boat}`}>
      <p className="oaba-who">
        <BoatBadge n={boat} size="sm" />
        <b>{word("alert", { boat })}</b>
        <span translate="no">{player?.name ?? `${boat}号艇`}</span>
        <small>{player?.grade}</small>
      </p>
      <OuterAlertMarks morningOn={Boolean(past)} liveOn={liveOn} />
      {liveOn && record && <Record record={record} boat={boat} />}
    </div>
  );
}

/** 朝にも展示後にも付かない時は1行だけ */
function NoAlert() {
  return (
    <section className="oapc-card oaba" data-testid="oaba">
      <p className="oaba-kv">
        <span>{word("noAlert")}</span> <b>{word("off")}</b>
      </p>
    </section>
  );
}

/** boats は [{boat, past|null, liveOn}]（past があるのは朝に付いた艇）。version は展示後の行の版 */
export default function OuterAlertLiveBadges({ boats, players, version }) {
  if (boats.length === 0) return <NoAlert />;
  const record = liveRecordOf(version);
  return (
    <section className={`oapc-card oaba oaba--live${boats.length === 1 ? " oaba--one" : ""}`} data-testid="oaba">
      <h3>
        {word("raceAlert")}
        <TermHintButton termKey="outerAlertLead" explanation={word("helpAlert")} />
      </h3>
      <p className="oaba-lead">{word("raceAlertSub")}</p>
      {boats.map((b) => (
        <LiveBoat key={b.boat} {...b} record={record} player={players.find((p) => p.number === b.boat)} />
      ))}
      {record && boats.some((b) => b.liveOn) && (
        <p className="oaba-note oaba-source">
          <DatedText text={word("liveSource")} />
        </p>
      )}
      <p className="oaba-disc">{DISC()}</p>
    </section>
  );
}
