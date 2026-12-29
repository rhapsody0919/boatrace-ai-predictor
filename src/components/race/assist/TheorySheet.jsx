import BaseBar from "./BaseBar";
import BottomSheet from "./BottomSheet";
import Fold from "./Fold";
import BoatBadge from "../BoatBadge";
import { ASSIST_COPY as C } from "../../../data/thinkingAssistCopy";
import { POOL } from "../../../data/glossaryPeriods";
import {
  FLYING_COLS,
  FLYING_OUTER_WIN,
  outerBoats,
  ratePct,
} from "../../../data/theoryCatalog";

const f1 = (v) => (v == null ? "—" : v.toFixed(1));
/** 差（ポイント）。丸めて0になるときは「±0.0」（「-0.0」を出さない。ファン評価 PR5 1周目 指摘14） */
const diffText = (d) => {
  const t = Math.abs(d).toFixed(1);
  return t === "0.0" ? "±0.0" : `${d > 0 ? "+" : "−"}${t}`;
};

/** 今日（当てはまる／当てはまらない／展示の後に分かる）。色だけに頼らず文で書き分ける */
function Today({ today }) {
  if (!today) return null;
  const text =
    today.state === "hit"
      ? C.theoryTodayHit(today.text)
      : today.state === "miss"
        ? C.theoryTodayMiss(today.text)
        : C.theoryTodayPending(today.text);
  return (
    <p
      className={`ta-th-today${today.state === "hit" ? " ta-th-today-hit" : ""}`}
    >
      {text}
    </p>
  );
}

// i18n-allow-start: 思考アシストとレース詳細の龍神ヒントの日本語の画面だけで出す表
/** TC-T4 の艇ごとの値。龍神ヒントから開いた時は、押した艇の行に地を敷く */
function FlyingTable({ boat: on }) {
  return (
    <table className="ta-table ta-table-flying">
      <thead>
        <tr>
          <th scope="col">
            <span className="ta-sr">条件と着順</span>
          </th>
          {FLYING_COLS.map((name) => (
            <th key={name} scope="col">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Object.entries(FLYING_OUTER_WIN).map(([key, { held, none }]) => {
          const boat = Number(key);
          return (
            <tr key={key} className={boat === on ? "ta-flying-on" : undefined} aria-current={boat === on ? "true" : undefined}>
              <th scope="row">
                <BoatBadge n={boat} size="sm" />
                <span className="ta-sr">号艇</span>が
                <br />
                {outerBoats(boat)}が1着
              </th>
              {[held, none].map((v, i) => (
                <td key={i} className="ta-num">
                  {ratePct(v)}%<br />
                  {v[1].toLocaleString("ja-JP")}レース中
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
// i18n-allow-end

/** 過去レースの傾向（実測）。無いカードは「準備中」で数値を出さない（FR-6 受入基準） */
function Measured({ card }) {
  const m = card.meas;
  if (!m)
    return (
      <p className="ta-th-prep">
        {C.theoryPrep}
        {card.prepNote && (
          <>
            <br />
            {card.prepNote}
          </>
        )}
      </p>
    );
  return (
    <div className="ta-th-meas">
      <h3>{C.theoryPast}</h3>
      {(m.scope || m.tag) && (
        <div className="ta-legend">
          {m.scope && <span className="ta-scopechip ta-num">{m.scope}</span>}
          {m.tag && <span className="ta-tag">{m.tag}</span>}
        </div>
      )}
      {/* 件数の札の下に期間の1行（M2）。実測はどのカードも scenario・facts（2019/4/1〜前日）から出す。文だけのカード（meas の scope が無い）には出さない */}
      {m.scope && (
        <p className="ta-note" data-testid="theory-period">
          {POOL}
        </p>
      )}
      {m.bars.length > 0 && <p className="ta-note">{C.theoryBarLegend}</p>}
      {m.bars.map((b) => (
        <BaseBar key={b.label} label={b.label} k={b.k} n={b.n} />
      ))}
      {m.table && (
        <div className="ta-scroll">
          <table className="ta-table">
            <thead>
              <tr>
                {C.theoryWindCols.map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.table.map((r) => (
                <tr key={r.boat}>
                  <td>
                    <BoatBadge n={r.boat} size="sm" />
                  </td>
                  <td className="ta-num">{f1(r.p)}%</td>
                  <td className="ta-num">{f1(r.base)}%</td>
                  <td className="ta-num">
                    {r.p == null || r.base == null
                      ? "—"
                      : diffText(r.p - r.base)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {card.id === "TC-T4" && <FlyingTable boat={card.boat} />}
      {m.notes.map((n) => (
        <p key={n} className="ta-note">
          {n}
        </p>
      ))}
    </div>
  );
}

function CardBody({ card }) {
  return (
    <>
      <dl className="ta-th-rows">
        <dt>{C.theoryCond}</dt>
        <dd>
          <b>{card.cond}</b>
        </dd>
        <dt>{C.theoryLikely}</dt>
        <dd>{card.likely}</dd>
      </dl>
      <Today today={card.today} />
      <Measured card={card} />
      {card.related && <p className="ta-th-related">{card.related}</p>}
    </>
  );
}

/**
 * セオリーカード（FR-6、screens S-1b）。条件 → 起きやすいこと → 今日 → 過去レースの傾向（実測 or 準備中）。
 * 同時に当てはまる逆向きのカード（also）は下に並べる
 * @param {{card: ReturnType<import("../../../utils/assistTheory").theoryCard>, onClose: () => void}} props
 */
export default function TheorySheet({ card, onClose }) {
  return (
    <BottomSheet title={card.title} onClose={onClose}>
      <CardBody card={card} />
      {card.also?.length > 0 && (
        // 区切り線の下に見出し、カードは畳んで条件だけ見せる（デザイナーのレビュー P2-7・P2-8）
        <section className="ta-th-also" aria-label={C.theoryAlso}>
          <h3>{C.theoryAlso}</h3>
          {card.also.map((c) => (
            <Fold
              key={c.id}
              title={`${c.title}（${c.cond}）${c.today?.state === "hit" ? `・${C.theoryTodayHere}` : ""}`}
            >
              <CardBody card={c} />
            </Fold>
          ))}
        </section>
      )}
      <p className="ta-note">{C.theoryFoot}</p>
    </BottomSheet>
  );
}
