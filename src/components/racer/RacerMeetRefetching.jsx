// 「今節」の段の欄ごとの取り直し中の表示。失敗の表示を見えないまま置いて同じ高さを保つ（押すたびに下が動かない）
import InlineFetchError from "../InlineFetchError";

const S = {
  text: { position: "absolute", top: 0, left: 0, margin: "var(--spacing-1) 0 0", fontSize: "var(--font-size-xs)", color: "var(--text-secondary)" },
};

/** @param {{what: "順位"|"着順", onRetry: () => void}} props */
export default function RacerMeetRefetching({ what, onRetry }) {
  return (
    <div style={{ position: "relative" }} aria-busy="true">
      <div style={{ visibility: "hidden" }}>
        <InlineFetchError message={`今節の${what}を読み込めませんでした。`} onRetry={onRetry} />
      </div>
      <p style={S.text}>今節の{what}を読み込み中…</p>
    </div>
  );
}
