/**
 * DigestResultLine - 紹介の行（カード）に添える結果の1行（docs/design/today-results/design.md §3・§7 A 案）
 * 4状態（締切前・結果待ち・確定・中止）を同じ高さの1行で描き、結果が入っても行が伸びて下がずれない。
 * 結果は事実（N着・1着の艇と決まり手・着順）だけ。当たり外れの印・配当は出さない（design §3）。
 * 言い方は外枠アラートに合わせる（「未確定」「N着」「着なし」）。カードは行全体がレース詳細への <a> なので、
 * 「結果を見る ›」は同じリンクの見せ方だけで、<a> を入れ子にしない。
 */
import "./DigestResultLine.css";

/** @param {{judged: object, podium: number[], winner: number|null}|null} result null は取得前（高さだけ取る） */
function DigestResultLine({ result, deadline, nowHHMM, isToday }) {
  if (result == null) return <p className="digest-result digest-result--wait" aria-hidden="true">結果</p>;
  const { judged, podium, winner } = result;
  if (judged.state === "cancelled") {
    return (
      <p className="digest-result" data-testid="digest-result" data-state="cancelled">
        <span className="digest-result__label">結果</span>
        <span className="digest-result__note">中止</span>
      </p>
    );
  }
  if (judged.state === "pending") {
    const before = isToday && deadline && nowHHMM < deadline;
    const text = !isToday ? "結果の記録がありません（結果はレース詳細で）" : before ? `締切 ${deadline} の後に出ます` : "未確定";
    return (
      <p className="digest-result" data-testid="digest-result" data-state="pending">
        <span className="digest-result__label">結果</span>
        <span className="digest-result__note">{text}</span>
      </p>
    );
  }
  const technique = judged.technique ?? "";
  // 自艇が1着は「1着・逃げ」の1語。そうでなければ「N着」と、1着の艇と決まり手（外れの行も同じ量の情報）
  const finishText = judged.finish === 1 ? `1着${technique ? `・${technique}` : ""}` : judged.finish == null ? "着なし" : `${judged.finish}着`;
  return (
    <p className="digest-result" data-testid="digest-result" data-state="finished">
      <span className="digest-result__label">結果</span>
      <strong className="digest-result__finish">{finishText}</strong>
      {judged.finish !== 1 && <span className="digest-result__how">{`1着は${winner}号艇${technique ? `・${technique}` : ""}`}</span>}
      <span className="digest-result__more">
        {podium.length > 0 && <span>着順 {podium.join("-")}</span>} <span>結果を見る ›</span>
      </span>
    </p>
  );
}

export default DigestResultLine;
