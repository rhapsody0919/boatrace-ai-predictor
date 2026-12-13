/**
 * 1着の艇を決めたときの、2着（行）×3着（列）の出方をマスで出す（G4 T-04。plan.md §14: 値と母数を出し、判定の色を付けない）。
 * マスには出現率と平均配当、下に出現率の長さの灰の棒（長さはページの中の最大のマスに合わせる）。6回未満のマスは細字の灰で棒なし。
 * 20行の表を縦に読む代わりに、多い組を位置で見つけられる。データは props で受け取る（§13）。
 * patterns: [{ second_boat, third_boat, count, probability, avg_payout }]
 */
import BoatBadge from "../race/BoatBadge";
import "./TrifectaGrid.css";

const BOATS = [1, 2, 3, 4, 5, 6];

// 出現回数がこれ未満のマスは細字の灰にし、棒を出さない（design-system「表とグラフ」6。1回の組を多い組と同じ重さで並べない）
const FEW_COUNT = 6;

// 10万円以上は「¥12.6万」（375px の1マスに6桁が入らない）
const payoutText = (v) =>
  !v ? "-" : v >= 100000 ? `¥${(v / 10000).toFixed(1)}万` : `¥${Math.round(v).toLocaleString()}`;

function Cell({ combo, pattern, maxPct }) {
  if (!pattern) {
    return (
      <td className="tfg-cell tfg-cell--zero" title={combo} aria-label={`${combo} 0`}>
        0
      </td>
    );
  }
  const few = pattern.count < FEW_COUNT;
  const pct = pattern.probability.toFixed(1);
  const payout = payoutText(pattern.avg_payout);
  return (
    <td
      className={`tfg-cell${few ? " tfg-cell--few" : ""}`}
      title={combo}
      aria-label={`${combo} ${pct}% ${payout}`}
    >
      <span className="tfg-pct">
        {pct}
        <small>%</small>
      </span>
      <span className="tfg-payout">{payout}</span>
      {!few && <span className="tfg-bar" style={{ width: `${(pattern.probability / maxPct) * 100}%` }} />}
    </td>
  );
}

function TrifectaGrid({ firstBoat, patterns, maxPct, cornerLabel, thirdLabel }) {
  const others = BOATS.filter((b) => b !== firstBoat);
  const at = new Map(patterns.map((p) => [`${p.second_boat}-${p.third_boat}`, p]));
  return (
    <table className="tfg">
      <thead>
        <tr>
          <th aria-hidden="true" />
          <th className="tfg-axis" colSpan={others.length}>
            {thirdLabel}
          </th>
        </tr>
        <tr>
          <th className="tfg-corner">{cornerLabel}</th>
          {others.map((b) => (
            <th key={b} scope="col">
              <BoatBadge n={b} size="sm" />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {others.map((second) => (
          <tr key={second}>
            <th scope="row">
              <BoatBadge n={second} size="sm" />
            </th>
            {others.map((third) =>
              third === second ? (
                <td key={third} className="tfg-cell tfg-cell--none" aria-hidden="true" />
              ) : (
                <Cell
                  key={third}
                  combo={`${firstBoat}-${second}-${third}`}
                  pattern={at.get(`${second}-${third}`)}
                  maxPct={maxPct}
                />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 1着の艇ごとにマスを並べる（逃げ成功時 T-04・出目分布 T-01）。data: { [1着の艇]: patterns }。
 * 棒の長さはページの中の最大のマスに合わせる（艇をまたいで見比べられる）。出方の無い艇は空の箱を並べず、emptyText の1行にまとめる。
 * heading(firstBoat, races): 艇ごとの見出し（races はその艇が1着のレース数＝マスの回数の合計）
 */
export default function TrifectaGroups({ data, heading, emptyText, cornerLabel, thirdLabel }) {
  const withData = BOATS.filter((b) => (data[b] || []).length > 0);
  const empty = BOATS.filter((b) => !withData.includes(b));
  const maxPct = Math.max(...withData.flatMap((b) => data[b].map((p) => p.probability)));
  return (
    <div className="tfg-groups">
      {withData.map((firstBoat) => (
        <section key={firstBoat} className="tfg-group">
          <h3 className="tfg-group-title">
            {heading(firstBoat, data[firstBoat].reduce((n, p) => n + p.count, 0))}
          </h3>
          <TrifectaGrid
            firstBoat={firstBoat}
            patterns={data[firstBoat]}
            maxPct={maxPct}
            cornerLabel={cornerLabel}
            thirdLabel={thirdLabel}
          />
        </section>
      ))}
      {empty.length > 0 && <p className="tfg-group-empty">{emptyText(empty)}</p>}
    </div>
  );
}

/**
 * 読み込み中の場所取り。読み終わりと同じ形（1着の6艇ぶんの見出しと5×5のマスの枠）を、中身を空にして並べる。
 * 「読み込み中」の1行だけだと、読み終わった時にマスが入って伸び、下の節を押し下げて跳ねさせる（出目分布、PC 幅の CLS 0.09〜0.18）。
 * 読む前から決まる字（見出しの艇番・軸の字・艇番の札）は本物と同じ値で出し、空けるのはデータの入るマスだけ（visual-designer 2026-12-12）
 */
export function TrifectaGroupsSkeleton({ heading, cornerLabel, thirdLabel }) {
  return (
    <div className="tfg-groups" aria-hidden="true">
      {BOATS.map((firstBoat) => {
        const others = BOATS.filter((b) => b !== firstBoat);
        return (
        <section key={firstBoat} className="tfg-group">
          <h3 className="tfg-group-title">{heading(firstBoat)}</h3>
          <table className="tfg">
            <thead>
              <tr>
                <th />
                <th className="tfg-axis" colSpan={others.length}>
                  {thirdLabel}
                </th>
              </tr>
              <tr>
                <th className="tfg-corner">{cornerLabel}</th>
                {others.map((b) => (
                  <th key={b}>
                    <BoatBadge n={b} size="sm" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {others.map((second) => (
                <tr key={second}>
                  <th>
                    <BoatBadge n={second} size="sm" />
                  </th>
                  {others.map((third) => (
                    <td key={third} className={`tfg-cell tfg-cell--skeleton${third === second ? " tfg-cell--none" : ""}`}>
                      {/* 本物のマスと同じ2行（出現率・平均配当）の高さを、見えない字で取る */}
                      <span className="tfg-pct">
                        0.0<small>%</small>
                      </span>
                      <span className="tfg-payout">¥0</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        );
      })}
    </div>
  );
}
