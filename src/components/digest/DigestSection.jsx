/**
 * DigestSection - 「本日のデータ一覧」の各セクションの共通枠（BOA-402、screens.md C-2）
 *
 * 見出し・1行の説明・件数・空状態を1箇所にまとめる。
 * 逃げ／まくり／逃がし／フライング／帰郷の5セクションで使い回す
 * （`.claude/rules/component-reuse.md`「同じUIパターンが2箇所以上なら共通化」）。
 *
 * **空状態でセクションごと消さない。** 「該当0件」と「読み込めていない」を
 * 利用者が区別できるようにするため、0件でも見出しと説明は残して
 * 「本日、条件に該当するレースはありません」と明示する（spec §6）。
 */
import "./DigestSection.css";

/** 件数の札。取得前・失敗（confirmed が null）は「うち○○」を出さない。上位だけ出すときは全体の件数を添える */
function countText({ count, total, confirmed, confirmedLabel = "確定" }) {
  const part = confirmed !== null ? `（うち${confirmedLabel}${confirmed}件）` : "";
  return total !== null && total > count ? `上位${count}件${part} / ${total}件` : `${count}件${part}`;
}

function DigestSection({
  title,
  description,
  count = null,
  total = null,
  confirmed = null,
  confirmedLabel,
  emptyMessage = "本日、条件に該当するレースはありません",
  notice = null,
  after = null,
  children,
}) {
  const isEmpty = count === 0;

  return (
    <section className="digest-section">
      <div className="digest-section__head">
        <h2 className="digest-section__title">{title}</h2>
        {count !== null && (
          <span className="digest-section__count">
            {/* 結果の取得前・失敗は「うち確定」を出さない（0件と取り違えない）。確定は表示した件数のうち（design §7 A） */}
            {countText({ count, total, confirmed, confirmedLabel })}
          </span>
        )}
      </div>
      {description && (
        <p className="digest-section__description">{description}</p>
      )}
      {notice && <p className="digest-section__notice">{notice}</p>}
      {isEmpty ? (
        <p className="digest-section__empty">{emptyMessage}</p>
      ) : (
        children
      )}
      {/* 0件でも出す補足（逃がしの3号艇の折りたたみ。2026-10-15） */}
      {after}
    </section>
  );
}

export default DigestSection;
