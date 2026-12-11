// ④の着順の流れ｜よく出た3連単（ScenarioFullResult から移した）
import { useTranslation } from "react-i18next";
import FinishSankey from "../FinishSankey";
import AnalogySplit from "../AnalogySplit";
import TrifectaList from "../TrifectaList";
import TermHintButton from "../../TermHintButton";
import { fmtDate } from "../../../../utils/analogyFormat";

// period: シナリオの元の過去レースの期間 [from, to]（data.scenario.period）。無ければ「?」に期間の行を出さない
export default function ScenarioFlowSplit({
  c,
  period,
  racePick,
  racePanel,
  togglePick,
  first,
  setFirst,
  not1,
  setNot1,
  band,
  setBand,
}) {
  const { t } = useTranslation();
  const periodText = period
    ? t("aiPredictionTab.analogy.period", { from: fmtDate(period[0]), to: fmtDate(period[1]) })
    : undefined;
  return (
        <AnalogySplit
          fig={
            <div className="af-scn-blk">
              <h4 className="af-h4">
                {t("aiPredictionTab.analogy.flow.heading")}
                <TermHintButton termKey="sonarFlow" period={periodText} />
              </h4>
              <FinishSankey
                tri={c.tri}
                first={first}
                onFirst={setFirst}
                not1={not1}
                onNot1={setNot1}
                band={band}
                onBand={setBand}
                scenario
              />
            </div>
          }
        >
          <div className="af-scn-blk">
            <h4 className="af-h4">
              {t("aiPredictionTab.analogy.similar.triHeading")}
              <TermHintButton termKey="sonarTrifecta" period={periodText} />
            </h4>
            <TrifectaList
              tri={c.tri}
              first={first}
              not1={not1}
              band={band}
              scenario
              picked={
                racePick?.kind === "tri" ? racePick.combo.join("-") : null
              }
              onPick={(combo) =>
                togglePick({ group: "tri", kind: "tri", combo })
              }
              bandPicked={racePick?.kind === "band"}
              onBandRaces={
                band
                  ? () =>
                      togglePick({
                        group: "tri",
                        kind: "band",
                        p: band.p,
                        a: band.a,
                        b: band.b,
                      })
                  : undefined
              }
            />
            {racePanel("tri")}
          </div>
        </AnalogySplit>
  );
}
