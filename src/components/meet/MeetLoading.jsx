import { useTranslation } from "react-i18next";
import LoadingScreen from "../LoadingScreen";

const md = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/**
 * 取得待ちの本文。読み込み中の札だけにせず、この URL が何のページかを文で出す
 * （描画の途中を見る検索のクローラーに中身の無いページ＝ソフト404 と読まれうる。BOA-1748 の続き）
 */
export default function MeetLoading({ venueName, startDate }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="meet-page__lead">
        {t("meetPage.loadingLead", {
          venue: venueName,
          series: t("meetPage.meetFallback", { date: md(startDate) }),
        })}
      </p>
      <LoadingScreen
        title={t("home.loadingTitle")}
        description={t("home.loadingDesc")}
      />
    </>
  );
}
