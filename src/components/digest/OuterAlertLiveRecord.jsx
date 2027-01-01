/**
 * 「外枠が絡みやすいレース」の一覧の下の成績（OuterAlertSection.jsx が使う）: 展示後の過去の成績と期間、比べる相手の全部の艇の割合。
 */
// i18n-allow-file: ja だけ（呼び出し側が ja のときだけ描く）
import DatedText from "../race/DatedText.jsx";
import { say } from "../../pure/exhibitionStoryJa.js";
import { liveRecordRows } from "../../pure/exhibitionStory.js";
import { LIVE_ALERT_BASE, liveRecordOf } from "../../pure/outerAlertLiveView.js";

// 全国の全レースの3着内の割合（研究の確認の期 2024-01-01〜2025-12-02、新人の艇を除く。帯の実績と同じ期間）
const BASE_TOP3 = { 5: "38%", 6: "30%" };

/** 一覧の下の成績の版: 展示後にありの行が全部同じ知っている版の時だけ。知らない版や版が混じる時は null（どの行の成績か言えない） */
function shownVersion(live) {
  const versions = new Set([...live.on].filter(([, on]) => on).map(([key]) => live.versions.get(key.split(":")[0])));
  const [version] = versions;
  return versions.size === 1 && liveRecordOf(version) ? version : null;
}

/** 比べる相手: 全国の全レースのその艇番の3着以内 */
function AllBoats() {
  return (
    <>
      全部の5号艇の3着以内 {BASE_TOP3[5]}・<span className="outer-alert__nw">6号艇 {BASE_TOP3[6]}</span>
    </>
  );
}

/** 展示後の成績と、その期間と条件。展示後にありの行がある時だけ1回 */
export function LiveSource({ live }) {
  const record = liveRecordOf(shownVersion(live));
  if (!record) return null;
  // 期間の行は「新人の艇を除く」の前で折る
  const [period, rookie] = say({ key: "liveSource" }).split("・新人");
  return (
    <>
      <div className="outer-alert__live-source">
        <p>{say({ key: "pastLive" })}</p>
        {/* 艇ごとに1行。数字の塊は折らない */}
        {[5, 6].map((boat) => {
          const [mine] = liveRecordRows(record, LIVE_ALERT_BASE, boat);
          return (
            <p key={boat}>
              {boat}号艇 <span className="outer-alert__nw">{say(mine.value)}（{say(mine.count)}）</span>
            </p>
          );
        })}
      </div>
      <p className="outer-alert__live-source">
        <DatedText text={`${period}・`} />
        <span className="outer-alert__nw">新人{rookie}</span>
      </p>
      <p className="outer-alert__live-source">
        <AllBoats />
      </p>
    </>
  );
}

/** カードの下の断り。展示後の成績を出す時は、全部の艇の割合は成績の段に置き、断りと離す */
export function NotBuy({ live, phase }) {
  const hasRecord = live !== null && phase !== "notReady" && liveRecordOf(shownVersion(live)) !== null;
  return (
    <p className="outer-alert__notbuy">
      買い目ではありません。
      {!hasRecord && <AllBoats />}
    </p>
  );
}
