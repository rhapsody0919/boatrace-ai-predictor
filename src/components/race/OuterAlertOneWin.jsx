/**
 * AI予想タブの一番上（PC の 1200px 以上だけ）: 1号艇の1着の「AI の見込み」と「過去の実績」の割合を並べる（B1、オーナー承認 2026-12-14）。
 * - AI の見込み: outer_alert_predictions の p_win[0]（下の「着順の見込み」の1号艇の1着と同じ値）
 * - 過去の実績: イン崩れ注意度（inCaution、朝の生成の値）の 100 − pct。注意度は「1着を逃した割合」なので、同じ艇・同じ着（1号艇の1着）にそろえる。
 *   母数（n）と期間（2019/4/1〜through）を数字のすぐ下に添える。準優勝戦・優勝戦はそれだけの過去レース
 * - 2行に積み、札｜棒｜数字の列をそろえて棒の長さで比べる（visual-designer 12/14。左右に分けると棒が離れて比べられない）
 * - 注意度が無い・1号艇が欠場のレースは出さない（片方だけを並べない）。スマホは今のまま（CSS で 1200px 未満は出さない）
 */
// i18n-allow-file: 新しい節は ja だけ（呼び出し側が i18n.resolvedLanguage === "ja" のときだけ描く）
import BoatBadge from "./BoatBadge";
import { useBoat1Absent } from "../../hooks/useBoat1Absent.js";
import { IN_CAUTION_CONFIG } from "../../constants/inCautionConfig";
import { slashDate } from "../../utils/inCautionLevel";

// 母集団の文。準優勝戦・優勝戦も勝率差の帯で絞る（scripts/lib/inCaution.js の (ラウンド, 帯)。ファン評価 12/14 で帯の条件が抜けていた）
const GAP = "1号艇と、他の艇で一番高い勝率の差が今日と同じくらいの";
const POOL = {
  junyu: `準優勝戦だけで、${GAP}全国の過去レース`,
  yusho: `優勝戦だけで、${GAP}全国の過去レース`,
};

function Figure({ label, value, unit, width, kind, children }) {
  return (
    <div className={`oapc-one-v oapc-one-v--${kind}`}>
      <span className="oapc-one-k">{label}</span>
      <span className="oapc-vb" aria-hidden="true">
        <i style={{ width: `${width}%` }} />
      </span>
      <b>
        {value}
        <small>{unit}</small>
      </b>
      <span className="oapc-one-s">{children}</span>
    </div>
  );
}

/**
 * @param {{raceId: string, ai: [string, string], aiWidth: number, inCaution: object|null, live?: boolean}} props
 *   ai は「着順の見込み」と同じ書き方（[数, 単位]。0.5%未満は「1%未満」）
 */
export default function OuterAlertOneWin({ raceId, ai, aiWidth, inCaution, live = false }) {
  const absent = useBoat1Absent(inCaution ? raceId : null);
  const ic = inCaution;
  if (!ic || absent || !Number.isFinite(ic.pct) || !Number.isFinite(ic.n)) return null;
  const past = 100 - ic.pct;
  const source = live ? "展示後の予想" : "朝の出走表の材料";
  const pool = POOL[ic.round] ?? `${GAP}全国の過去レース`;
  return (
    <section className="oapc-card oapc-one" data-testid="oapc-one" aria-label="1号艇が1着になる割合">
      <h3>
        <BoatBadge n={1} size="sm" />
        1号艇が1着になる割合
      </h3>
      <div className="oapc-one-pair">
        <Figure label="AI の見込み" value={ai[0]} unit={ai[1]} width={aiWidth} kind="ai">
          {/* 値は朝の生成（generate-outer-alert、07:40・08:10）の outer_alert_predictions で、展示の材料を含まない（ファン評価 12/14 の P1） */}
          <span>{live ? source : "このレースの朝の出走表の材料から（展示の前の値）"}</span>
        </Figure>
        <Figure label="過去の実績" value={past} unit="%" width={past} kind={ic.lowSample ? "past low" : "past"}>
          <span className="oapc-one-n">
            {ic.n.toLocaleString("ja-JP")}件中{ic.lowSample && "（件数少なめ）"}・{slashDate(IN_CAUTION_CONFIG.from)}〜
            {slashDate(ic.through)}
          </span>
          <span>{pool}</span>
          {/* 下のイン崩れ注意度は同じ母集団の「1着を逃した割合」。向きが逆の同じ値だとつなぎ、比べる基準（全レース）も添える（ファン評価 12/14） */}
          <span>
            下のイン崩れ注意度の「1着を逃した {ic.pct}%」の裏
            {/* 全レースの割合（basePct）は予選・一般戦も含む全体。準優勝戦・優勝戦の基準にはならないので、その2つは注意度のカードと同じ注記にする（ファン評価 2周目） */}
            {POOL[ic.round]
              ? "。準優勝戦・優勝戦は、勝率差が違っても割合があまり変わらない"
              : Number.isFinite(ic.basePct) && `。全レースでは ${100 - ic.basePct}%`}
          </span>
        </Figure>
      </div>
      <p className="oapc-one-disc">
        AI の見込みは{source}、過去の割合は勝率の差などで絞った過去の実績で、条件が違うため一致しません。AI
        の見込みも過去の実績の割合も、このレースの結果を保証するものではありません。
      </p>
    </section>
  );
}
