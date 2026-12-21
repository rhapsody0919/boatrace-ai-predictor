import "./RacerOfficialStats.css";
import { OfficialHeading } from "./RacerOfficialStats.jsx";

// 公式の期別成績が届くまでの枠。読み終わりと同じ見出し・同じクラスで表の頭と数行を空で置き、場所を取る
// （届いた時に下の節が跳ねない。PC の CLS）。中身は RacerOfficialStats と同じクラスなので、高さは中身で決まる
const HEADS = ["期（集計期間）", "勝率", "2連対率", "3連対率", "出走", "1着", "優出", "優勝", "平均ST", "この期で決まった級"];
const ROWS = [0, 1, 2, 3];
const NBSP = " ";

export default function RacerOfficialStatsLoading({ racerName }) {
  return (
    <section
      className="racer-official-stats racer-official-stats--loading"
      aria-labelledby="racer-official-loading-h2"
      aria-busy="true"
    >
      <OfficialHeading id="racer-official-loading-h2" racerName={racerName} />
      <div className="racer-official-block">
        <h3>期別成績（公式）</h3>
        <p className="racer-official-note">期別成績を読み込み中...</p>
        <div className="racer-official-table-wrap" aria-hidden="true">
          <table className="racer-official-table">
            <thead>
              <tr>
                {HEADS.map((h) => (
                  <th key={h} scope="col">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r}>
                  <th scope="row">
                    {NBSP}
                    {/* 本物の行の印 .racer-official-sub は付けない（試験・読み手が待ちの空の行を最新の期と取り違えた、#4826 の e2e） */}
                    <span className="racer-official-sub-loading">{NBSP}</span>
                  </th>
                  <td colSpan={9}>{NBSP}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
