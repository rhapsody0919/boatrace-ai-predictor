import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

/**
 * /my の部品の枠（docs/design/my-dashboard/screens.md §2）。題（副題は題の下の行）・「詳しく →」・本体。
 * 持ち手 ⠿ と「⋯」（上へ・下へ・外す）は後の PR で足す
 */
export default function MyPartFrame({ partKey, name, sub, detailTo, onDetail, children }) {
  const { t } = useTranslation();
  return (
    <section className="my-part" data-part-key={partKey} aria-label={name}>
      <div className="my-part__head">
        <div className="my-part__title">
          <h2>{name}</h2>
          {sub && <div className="my-part__sub">{sub}</div>}
        </div>
        {detailTo && (
          <Link className="my-part__more" to={detailTo} onClick={onDetail}>
            {t("myBoard.more")}
          </Link>
        )}
      </div>
      <div className="my-part__body">{children}</div>
    </section>
  );
}
