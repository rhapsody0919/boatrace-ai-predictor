// ②形のステップ（ScenarioTab から移した）
import { useTranslation } from "react-i18next";
import TermHintButton from "../../TermHintButton";
import { fmtDate } from "../../../../utils/analogyFormat";
import SlitHint from "../SlitHint";
import SlitShapePicker, { SlitChosen } from "../SlitShapePicker";
import { ATTACK_BOAT } from "../../../../utils/analogyScenario";
import { k } from "./consts";
import ScenarioSlitToday from "./ScenarioSlitToday";
import ScenarioTermsFold from "./ScenarioTermsFold";

// 期間の文（「?」の集計期間の行）。無ければ行を出さない
const periodText = (t, p) =>
  p?.[0] && p?.[1]
    ? t("aiPredictionTab.analogy.period", { from: fmtDate(p[0]), to: fmtDate(p[1]) })
    : undefined;

// 形・手がかりの期間はシナリオの元の過去レース（data.scenario.period）、展示→本番の一致は全国の agreement.period
export default function ScenarioSlitStep({
  data,
  players,
  cells,
  entry,
  slit,
  version,
  setVersion,
  pick,
  rows,
  badges,
  exhibition,
  exhibitionStage,
  exhForms,
  flyBoats,
  agreement,
  raceId,
  waku,
  slitCollapsed,
  openSlit,
  chooseForm,
  bar2,
  formName,
  onOpenMeetForm,
}) {
  const { t } = useTranslation();
  const period = periodText(t, data.scenario?.period);
  return (
      <section className="af-scn-sec" id="af-scn-s2">
        <h3 className="af-h3 af-scn-h">
          <span className="af-stepn">{t(`${k}.stepLabel`, { n: 2 })}</span>
          {t(`${k}.slitHeadingShort`)}{" "}
          <TermHintButton termKey="sonarSlitShape" period={period} />
        </h3>
        {slitCollapsed ? (
          <SlitChosen
            forms={cells[entry].forms}
            slit={slit}
            onChange={openSlit}
          />
        ) : (
          <>
            <SlitHint
              courseSt={data.course_st}
              players={players}
              version={version}
              onVersion={pick(setVersion)}
              rows={rows}
              exhibition={exhibition}
              exhibitionStage={exhibitionStage}
              venue={Number(String(raceId).split("-")[3])}
              selectedForm={slit}
              onForm={chooseForm}
              waku={waku}
              period={period}
            />
            <SlitShapePicker
              forms={cells[entry].forms}
              slit={slit}
              onSlit={chooseForm}
              badges={badges}
              todayForms={
                exhibitionStage && !exhibition?.forms_excluded ? exhForms : []
              }
            />
            {exhibitionStage && (
              <ScenarioSlitToday
                exhForms={exhForms}
                agreement={agreement}
                exhibition={exhibition}
                flyBoats={flyBoats}
                bar2={bar2}
                formName={formName}
                agreePeriod={periodText(t, agreement?.period)}
              />
            )}
            {!exhibitionStage && <p className="af-foot">{t(`${k}.slitPre`)}</p>}
            <ScenarioTermsFold formName={formName} />
          </>
        )}
        {/* 攻める艇の今節の足へ（BOA-885）。攻める艇が決まる形（カド・ダッシュ等）を枠なりで見ているときだけ */}
        {onOpenMeetForm && waku && ATTACK_BOAT[slit] && (
          <button
            type="button"
            className="af-link af-meetform-link"
            onClick={() => onOpenMeetForm(ATTACK_BOAT[slit])}
          >
            {t(`${k}.meetFormLink`, { b: ATTACK_BOAT[slit] })}
          </button>
        )}
      </section>
  );
}
