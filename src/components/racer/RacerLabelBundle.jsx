import { useState } from "react";
import { useTranslation } from "react-i18next";
import "./RacerLabelBundle.css";

/**
 * 選手の札の束（名前の右に並べる札。並びは src/pure/racerLabels.js の racerLabelList が決める）。
 * 767px 以下は先頭の2つまで出し、残りは「+N」を押して開く（開くと同じ行の中で折り返して全部出す）。
 * 768px 以上は全部出す。札の根拠（イン屋の前付けの走数・新人の1年目と2年目・地元の支部）は札に書かず、
 * 使い手の見出しの「?」に置く（racerLabels.help.*）。
 *
 * flat: 全部を並べ「+N」を出さない（行全体がリンクの一覧用。リンクの中にボタンを入れない）。
 *
 * @param {{labels: {kind: string, n?: number, year?: number}[], className?: string, flat?: boolean}} props
 */
export default function RacerLabelBundle({ labels, className = "", flat = false }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!labels || labels.length === 0) return null;
  const hidden = flat ? 0 : labels.length - 2;
  const text = (l) => {
    if (l.kind === "flying") return `F${l.n}`;
    if (l.kind === "late") return `L${l.n}`;
    return t(`racerLabels.${l.kind}`);
  };
  return (
    <span className={`rlb${open || flat ? " is-open" : ""}${className ? ` ${className}` : ""}`} data-testid="racer-labels">
      {labels.map((l) => (
        <span
          key={l.kind}
          className={`rlb__chip rlb__chip--${l.kind === "late" ? "flying" : l.kind}`}
          data-kind={l.kind}
          aria-label={l.kind === "rookie" ? t("racerLabels.rookieAria", { year: l.year }) : undefined}
        >
          {text(l)}
        </span>
      ))}
      {hidden > 0 && !open && (
        <button
          type="button"
          className="rlb__more"
          aria-expanded={false}
          aria-label={t("racerLabels.more", { n: hidden })}
          onClick={() => setOpen(true)}
        >
          +{hidden}
        </button>
      )}
    </span>
  );
}
