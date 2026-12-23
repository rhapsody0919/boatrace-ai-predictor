import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  buildFaqItems,
  isAssistShown,
  toFaqPageLd,
} from "../utils/homeAiIntroFaq.js";
import { formatUpdatedAtJstParts } from "../utils/formatters.js";
import { OPERATOR_NAME } from "../constants/index.js";
import AiPredictionEntryLink from "./AiPredictionEntryLink.jsx";
import { HOME_DATA_GUIDE } from "../pure/homeDataGuide.js";
import { HOME_AI_TAB_GUIDE } from "../pure/homeAiTabGuide.js";
import { HOME_STEPS_TITLE } from "../pure/homeStepsTitle.js";
import { HOME_DATA_SOURCE } from "../pure/homeDataSource.js";
import "./HomeAiIntro.css";

/**
 * トップの「龍神レーダーのボートレースAI予想」セクション（集客レーン Phase3、2026-09-29）
 *
 * 「競艇ai予想 無料」等でトップが6〜8位にいるため、何のサイトかを説明する本文と、
 * 成績ページへのリンクをクロールできる形で置く。
 * 的中率・回収率の数値は出さない（2026-10-01 ユーザー判断）。以前は展開予測の実測的中率を出していたが、
 * 決まり手を見ずに判定しており、予想なしの「1〜3号艇のどれかが1着」を下回ることが分かった（BOA-617）。
 * /accuracy は日本語のみのページ（TRANSLATED_PATHS 未登録）。言語プレフィックスを
 * 付けると /en/accuracy → /accuracy のリダイレクトを挟むため、付けずにリンクする。
 *
 * 「レースを開いたら、この2つで確かめる」（SEO 施策 B1、2026-10-11 ユーザー承認のモック）:
 * 検索から初めて来た人が、龍神ソナー・思考アシストで何が分かり、どう開けばよいかを読めるようにする。
 * 思考アシストの切り替えはレース詳細で ja のときだけ出る（RaceDetailPage の showViewSwitch）ので、
 * そのカードと操作の文は ja だけで出す
 *
 * 短文とよくある質問（SEO 施策 A2、2026-10-12 オーナー承認の原稿）:
 * 答えは <details> の中に置き、閉じていても DOM にある。FAQPage の JSON-LD は、画面に出す問いと答えの
 * 文字列（faqItems）からそのまま作り、画面と食い違わないようにする。
 * 思考アシストに触れる問い・答えは、ja 以外では龍神ソナーだけの言い方（*SonarOnly）に替える。
 * 問い・答えと JSON-LD を組む関数は src/utils/homeAiIntroFaq.js に置き、ボット向け HTML
 * （api/_lib/botPage.js の renderTopHtml）と共有する。ボット向けトップはこのセクションの文言を
 * 同じ i18n のキーで出す（src/utils/botPageModel.js の buildTopModel）。ここで文言・キーを変えたら、
 * あちらも合わせる（照合 verify-bot-html-parity.js が食い違いを見つける）
 *
 * 説明文の直後のデータ・成績の2行（PV09 T2、BOA-1689。運営の行は 2026-12-06 オーナーの指示で節の一番下へ移した）: 検索から初めて来た人が、誰が作り、
 * どのデータを使い、成績をどこで確かめられるかを最初に読めるようにする（信用の側の手当て）。
 * 「公式」はデータの出どころにだけ使い、集計は当サイトと書く。更新の時刻は年つきの JST
 * （formatUpdatedAtJstParts）で、ボット向けも同じ部品から組む。/profile も ja だけのページなので接頭辞を付けない。
 * /accuracy のリンクはこの③の行だけに置き（/hit-races は BOA-822 で /accuracy へ転送）、節の中で2回出さない
 *
 * @param {{lastUpdated?: string|null}} props lastUpdated は VenueGridPage の getRaces() の scrapedAt
 */
function HomeAiIntro({ lastUpdated = null }) {
  const { t, i18n } = useTranslation();
  const showAssist = isAssistShown(i18n.resolvedLanguage);
  const faqItems = buildFaqItems(t, showAssist);
  const updated = formatUpdatedAtJstParts(lastUpdated);

  return (
    <section className="home-ai-intro" aria-labelledby="home-ai-intro-title">
      <h2 id="home-ai-intro-title">{t("home.aiIntro.title")}</h2>
      <p>{t("home.aiIntro.lead")}</p>
      <ul className="home-ai-intro__facts">
        <li>
          <span>{t("home.aiIntro.data")}</span>
          {updated && (
            <>{" "}<time dateTime={updated.datetime}>{t("home.aiIntro.updated", updated)}</time></>
          )}
        </li>
        <li>
          <span>{t("home.aiIntro.results")}</span>{" "}
          <Link to="/accuracy">{t("home.aiIntro.accuracyLink")}</Link>{" "}
          <span>{t("home.aiIntro.hitRacesNote")}</span>
        </li>
      </ul>
      <p>{t("home.aiIntro.method")}</p>
      {i18n.resolvedLanguage === "ja" && <HomeAiTabGuide />}
      <p className="home-ai-intro__tools-intro">
        {showAssist
          ? t("home.aiIntro.toolsIntro")
          : t("home.aiIntro.toolsIntroSonarOnly")}
      </p>

      <AiPredictionEntryLink linkSource="top" withNote block />
      <div className="home-ai-intro__check">
        <h3>{t("home.aiIntro.checkTitle")}</h3>
        <div className="home-ai-intro__tools">
          <div className="home-ai-intro__tool">
            <p className="home-ai-intro__tool-name">{t("raceTabs.sonar")}</p>
            <p className="home-ai-intro__tool-where">
              {t("home.aiIntro.sonarWhere")}
            </p>
            <ul>
              <li>{t("home.aiIntro.sonarQ1")}</li>
              <li>{t("home.aiIntro.sonarQ2")}</li>
            </ul>
          </div>
          {showAssist && (
            <div className="home-ai-intro__tool">
              <p className="home-ai-intro__tool-name">
                {t("raceDetailPage.assistSwitch.assist")}
              </p>
              <p className="home-ai-intro__tool-where">
                {t("home.aiIntro.assistWhere")}
              </p>
              <ul>
                <li>{t("home.aiIntro.assistQ1")}</li>
                <li>{t("home.aiIntro.assistQ2")}</li>
              </ul>
            </div>
          )}
        </div>
        {i18n.resolvedLanguage === "ja" && (
          <p className="home-ai-intro__steps-title">{HOME_STEPS_TITLE}</p>
        )}
        <ol className="home-ai-intro__steps">
          <li>{t("home.aiIntro.step1")}</li>
          <li>{t("home.aiIntro.step2", { button: t("raceCard.view") })}</li>
          <li>
            {showAssist
              ? t("home.aiIntro.step3")
              : t("home.aiIntro.step3SonarOnly")}
          </li>
        </ol>
        <a className="home-ai-intro__venues-link" href="#today-venues">
          {t("home.aiIntro.venuesLink")}
        </a>
        <p className="home-ai-intro__note">{t("home.aiIntro.disclaimer")}</p>
        {/* 公営競技の断り（AGENTS.md「断り」、BOA-1722） */}
        <p className="home-ai-intro__note">{t("home.aiIntro.ageNotice")}</p>
      </div>

      {i18n.resolvedLanguage === "ja" && <HomeDataGuide />}

      <HomeAiIntroFaq title={t("home.aiIntro.faqTitle")} faqItems={faqItems} />

      {i18n.resolvedLanguage === "ja" && <HomeDataSource />}

      {/* 運営者は節の一番下（オーナー 2026-12-06「ユーザーからすれば不要な情報なので一番下で良い」）。
          検索の評価の材料として DOM には残す。ボット向け HTML（botPageModel の facts.operator）は順を変えていない */}
      <p className="home-ai-intro__operator">
        <OperatorText text={t("home.aiIntro.operator", { name: OPERATOR_NAME })} />{" "}
        <Link to="/profile">{t("home.aiIntro.profileLink")}</Link>
      </p>
    </section>
  );
}

// 運営の行の文。法人の名は固有名詞なので、ブラウザの翻訳に訳させない（translate="no"）。
// 訳の文（{{name}} を差し込んだ後）を名の前後で分けるだけで、文字は変えない
function OperatorText({ text }) {
  const [before, ...rest] = text.split(OPERATOR_NAME);
  if (rest.length === 0) return <span>{text}</span>;
  return (
    <span>
      {before}
      <span translate="no">{OPERATOR_NAME}</span>
      {rest.join(OPERATOR_NAME)}
    </span>
  );
}

// よくある質問と FAQPage の JSON-LD（画面の問いと答えの文字列からそのまま作る）
function HomeAiIntroFaq({ title, faqItems }) {
  return (
    <div className="home-ai-intro__faq">
      <h3>{title}</h3>
      {faqItems.map(({ question, answer }) => (
        <details key={question} className="home-ai-intro__faq-item">
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
      <script type="application/ld+json">
        {JSON.stringify(toFaqPageLd(faqItems))}
      </script>
    </div>
  );
}

/**
 * 「レースの AI予想タブで見られること」（2026-12-17）。ja だけ。見出し「ボートレースAI予想」の説明文・データと成績の3行・データの紹介文の直後に置き、
 * 検索から来た人と検索エンジンに、AI予想の中身（レース詳細のどのタブで何が分かるか）を先に読ませる。
 * 龍神ソナー・思考アシストの説明は、その後の「この2つで確かめる」へ回した。文は src/pure/homeAiTabGuide.js（ボット向けと共有）
 */
function HomeAiTabGuide() {
  const g = HOME_AI_TAB_GUIDE;
  return (
    <div className="home-ai-intro__aitab">
      <h3>{g.title}</h3>
      <p>{g.lead}</p>
      <ul>
        {g.items.map((item) => (
          <li key={item.label}>
            <strong>{item.label}</strong>
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
      <p>{g.note}</p>
      <p>
        {g.example.lead}
        <Link to={g.example.href}>{g.example.text}</Link>
      </p>
    </div>
  );
}

/**
 * 「ボートレースのデータ分析で見られること」の節（2026-12-02、コアアップデートからの回復の手1）。ja だけ。
 * 「この2つで確かめる」の流れを切らないよう、確かめ方のブロックの後・よくある質問の前に置く（ファン評価 2026-12-02）。
 * 過去の実際のレースのデータの深いページへの入口。文と行き先は src/pure/homeDataGuide.js（ボット向けと共有）
 */
function HomeDataGuide() {
  const g = HOME_DATA_GUIDE;
  return (
    <div className="home-ai-intro__data">
      <h3>{g.title}</h3>
      <p>{g.lead}</p>
      <ul>
        {g.items.map((item) => (
          <li key={item.href}>
            <Link to={item.href}>{item.label}</Link>
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 「データの出どころ・集計の期間・分析の限界」の節（2026-12-06、コアアップデートからの回復の打ち手 C）。ja だけ。
 * 確かめ方の流れ（toolsIntro → この2つで確かめる）を切らないよう、節の最後（よくある質問の後）に置く（visual-designer 2026-12-06）。
 * 札と本文の対なので dl で組む。文は src/pure/homeDataSource.js
 */
function HomeDataSource() {
  const s = HOME_DATA_SOURCE;
  return (
    <div className="home-ai-intro__source">
      <h3>{s.title}</h3>
      <dl>
        {s.rows.map((row) => (
          <div key={row.head} className="home-ai-intro__source-row">
            <dt>{row.head}</dt>
            <dd>
              {row.lead && <span>{row.lead}</span>}
              {row.items.length === 1 && !row.lead ? (
                <span>{row.items[0]}</span>
              ) : (
                <ul>
                  {row.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default HomeAiIntro;
