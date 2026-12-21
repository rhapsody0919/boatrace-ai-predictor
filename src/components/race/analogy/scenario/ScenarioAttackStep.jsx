// ③攻める艇のステップ（ScenarioTab から移した）
import { useTranslation } from "react-i18next";
import AttackTable from "../AttackTable";
import TermHintButton from "../../TermHintButton";
import { fmtDate, scopeName } from "../../../../utils/analogyFormat";
import { k } from "./consts";

// 「?」の「集計期間」の行（シナリオの範囲のファイルの period。2019-04-01〜レースの前日）
function poolPeriodText(t, data) {
  const p = data?.scenario?.period;
  return p
    ? t("aiPredictionTab.analogy.period", {
        from: fmtDate(p[0]),
        to: fmtDate(p[1]),
      })
    : undefined;
}

export default function ScenarioAttackStep({
  slit,
  openSlit,
  ctx,
  scope,
  sc,
  data,
  waku,
  exhibitionStage,
  exhibition,
  motorRank,
  cls,
  classScope,
  c,
}) {
  const { t } = useTranslation();
  return (
      <section className="af-scn-sec" id="af-scn-s3">
        <h3 className="af-h3 af-scn-h">
          <span className="af-stepn">{t(`${k}.stepLabel`, { n: 3 })}</span>
          {t(`${k}.attackHeading`)}
          {/* 1号艇の展示タイムの割り引きの注記は「?」の頭（展示前も読める。spec C-4 Q-E を「?」で満たす。
              取りまとめの判断 2026-12-01、G1 束9）。展示後は「今日の1号艇」の「?」にも出す */}
          <TermHintButton
            termKey="sonarAttackStep"
            period={poolPeriodText(t, data)}
          />
        </h3>
        {slit !== "any" && (
          <div className="af-scn-tagrow">
            <button type="button" className="af-ctx-tag" onClick={openSlit}>
              {ctx} ✎
            </button>
            <span className="af-info-tag">{scope}</span>
          </div>
        )}
        <AttackTable
          attack={sc.attack}
          refAttack={data.reference?.attack ?? null}
          refName={
            data.reference
              ? scopeName(data.reference.scope, t, { short: true })
              : null
          }
          slit={slit}
          waku={waku}
          exhibitionStage={exhibitionStage}
          exhRank={exhibition?.exh_time_rank ?? null}
          motorRank={motorRank}
          classes={cls}
          boats={data.boats ?? null}
          classScope={classScope}
          scenarioN={c.n}
        />
      </section>
  );
}
