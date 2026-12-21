/**
 * PC（1024px 以上）で、図を左（画面の高さに収まるときは上に止める）、押して変わる結果を右に並べる
 * （BOA-813、承認モック sonar-tab/mock-pc-v1）。狭い画面では囲みが無いのと同じ縦並び（display: contents）。
 * figRight: 1200px 以上で、一覧・表を主として左に、図を対として右に置く（pc-zero の割り付け、オーナー承認
 * 2026-12-05 の見本 zz-pczero-tabs-body「龍神ソナー: 主＝類似レースの一覧、対＝七角形の図」）。DOM の順は変えない
 * @param {{fig: import("react").ReactNode, children: import("react").ReactNode, figRight?: boolean}} props
 */
export default function AnalogySplit({ fig, children, figRight = false }) {
  return (
    <div className={figRight ? "af-split af-split--fig-right" : "af-split"}>
      <div className="af-split-fig">{fig}</div>
      <div className="af-split-side">{children}</div>
    </div>
  );
}
