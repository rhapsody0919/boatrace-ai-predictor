import { useTranslation } from "react-i18next";
import "./MyRaceBefore.css";

/**
 * /my の直前情報の部品で、締切前に公式が出す情報がまだ無いときの1行（空白にせず「未発表」と分かる形）。
 * 出る時刻の目安は書かない（当社の取得の中央値はあるが、公式の公開時刻を測った値ではない。data-columns.md）。
 * nameKey: myBoard.beforePending.{exhibition|weather|course|start}
 */
export default function MyBeforePending({ nameKey }) {
  const { t } = useTranslation();
  return (
    <p className="my-before-pending" role="status" data-testid="my-before-pending">
      <span className="my-before-pending-badge">{t("myBoard.beforePending.badge")}</span>
      <span>{t("myBoard.beforePending.message", { name: t(`myBoard.beforePending.${nameKey}`) })}</span>
    </p>
  );
}
