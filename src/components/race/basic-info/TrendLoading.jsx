/**
 * 推移の読み込み中の場所取り。読み終わった後と同じ形（左に図の高さの箱、右に6艇の札と注記）で場所を取る。
 * 「読み込み中」の1行だけだと、読み終わった時に約400px 伸びて下の6艇の表が跳ね、読んでいた行がずれる
 * （推移を既定で出した #4771 の後、e2e の favorites-race-table が赤）。図の箱は本物の図と同じ座標の幅の決め方
 * （useChartWidth）の空の svg にし、狭い枠で図が幅に比例して伸びる分まで同じ高さにする
 */
import { useTranslation } from "react-i18next";
import { useChartWidth } from "./useChartWidth.js";

export default function TrendLoading({
  height,
  picker,
  note,
  pickRow = false,
}) {
  const { t } = useTranslation();
  const [ref, W] = useChartWidth();
  return (
    <div className="race-split trc-split" aria-busy="true">
      <div className="race-split__main">
        <div className="trc-chartbox trc-loading-box">
          {/* 本物の図の .trc-svg と別の名前にする。同じ名前だと、図が出たのを待つ試験が読み込み中の空の図を拾い、
              測る間に本物と入れ替わって箱が取れず落ちた（#4798 の後の basic-info-trend-default） */}
          <svg
            ref={ref}
            className="trc-loading-svg"
            viewBox={`0 0 ${W} ${height}`}
            aria-hidden="true"
          />
          <p className="trc-note trc-loading-note">{t("basicInfo.loading")}</p>
        </div>
        {/* 勝率の段は図の下に「押した期の値」の枠（TrendPickFrame）があるので、同じ枠で高さを取る */}
        {pickRow && (
          <div className="tl-pick" aria-hidden="true">
            <p className="tl-pick-hint">{t("trendLegend.pickHint")}</p>
          </div>
        )}
      </div>
      <div className="race-split__side">
        {picker}
        <p className="trc-note">{note}</p>
      </div>
    </div>
  );
}
