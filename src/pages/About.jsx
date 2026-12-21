import { useNavigate, Link } from "react-router-dom";
import Header from "../components/Header";
import { useSocialMeta } from "../hooks/useSocialMeta";
import {
  InCautionCtaSection,
  InCautionFeaturesSection,
  InCautionHowSection,
  InCautionResultsSection,
  InCautionTabIntro,
  InCautionTabItem,
  InCautionWhatIsSection,
} from "./AboutInCautionSections";
import "./About.css";

// イン崩れ注意度の公開の後（BOA-822 task 38、フラグの側）。「AI予想」と言わない・「数える」を使わない（wording-editor 2026-11-24）
const IN_CAUTION_META = {
  title: "龍神レーダーについて | ボートレースのデータ分析サービスの詳細",
  subtitle: "ボートレースのデータを、自分で確かめられる形に",
  description:
    "龍神レーダーは、選手成績・モーター・展示・スタートのデータを、過去の実際のレース結果から割合を出して見える化するボートレースのデータ分析サービスです。完全無料・登録不要で使えます。",
  keywords: "龍神レーダー,ボートレース,データ分析,イン崩れ,過去データ,無料",
};

function AboutRaceTabsSection() {
  return (
    <section className="about-section">
      <h2>🗂️ レース詳細で見られるもの（タブ構成）</h2>
      <p>
        各レースの詳細ページは、見たい切り口ごとにタブに分かれています。発走前は
        {/* 龍神ソナーのタブも数える（ファン評価 2026-11-24 P2） */}
        <strong>8つ</strong>
        、レースが確定すると「結果」が加わって
        <strong>9つ</strong>
        になります。
        <InCautionTabIntro />
      </p>
      <ul className="about-tab-list">
        <li>
          <strong>基本情報</strong>:
          勝率・2連対率・3連対率・平均STを、会場（全国/当地）・グレード（全レース/一般戦/SG・G1）・期間（今期/直近3ヶ月/直近1ヶ月）で切り替えて比較。走数も併記します
        </li>
        <li>
          <strong>枠別情報</strong>:
          本日入る想定コースでの成績に加え、ST考察（安定率・抜出・出遅率を同じコース・同じ級別の平均との差つきで表示）と逃げシミュレーション（1コースが逃げたとき2着に来たコースの割合）
        </li>
        <li>
          <strong>モーター</strong>: この会場のモーターの成績・調子
        </li>
        <li>
          <strong>今節</strong>:
          出走6選手の今節の得点率・節内順位・準優の目安までの必要得点。勝負駆けがかかっているのが誰かを読めます
        </li>
        <li>
          <strong>龍神ソナー</strong>:
          今日と条件の近い過去のレース（類似レース）で、どの艇がどう決まったか
        </li>
        <li>
          <InCautionTabItem />
        </li>
        <li>
          <strong>直前情報</strong>: 展示タイム・気象・ピットレポート
        </li>
        <li>
          <strong>オッズ</strong>: 発売中のオッズ
        </li>
        <li>
          <strong>結果</strong>:
          レース確定後の着順と配当。確定するまでこのタブは出ません
        </li>
      </ul>
      <p className="note">
        ※ 各タブの使い分けは<Link to="/how-to-use">使い方ガイド</Link>
        で手順つきに説明しています
      </p>
    </section>
  );
}

function AboutDataSection() {
  return (
    <section className="about-section">
      <h2>📊 龍神レーダーが扱うデータ</h2>
      <div className="data-grid">
        <div className="data-category">
          <h3>選手データ</h3>
          <ul>
            <li>級別（A1, A2, B1, B2）</li>
            <li>全国勝率</li>
            <li>当地勝率</li>
            <li>2連対率</li>
            <li>3連対率</li>
            <li>平均スタートタイミング</li>
          </ul>
        </div>
        <div className="data-category">
          <h3>モーターデータ</h3>
          <ul>
            <li>モーター2連対率</li>
            <li>直近の成績</li>
            <li>モーター番号</li>
          </ul>
        </div>
        <div className="data-category">
          <h3>ボートデータ</h3>
          <ul>
            <li>ボート2連対率</li>
            <li>ボート番号</li>
          </ul>
        </div>
        <div className="data-category">
          <h3>レース条件</h3>
          <ul>
            <li>コース（1-6号艇）</li>
            <li>風向き・風速</li>
            <li>水面状況</li>
            <li>気温・水温</li>
            <li>ボートレース場の特性</li>
          </ul>
        </div>
        <div className="data-category">
          <h3>展示航走データ</h3>
          <ul>
            <li>展示タイム</li>
            <li>ターンの回り足</li>
            <li>行き足</li>
            <li>伸び足</li>
          </ul>
        </div>
        <div className="data-category">
          <h3>過去データ</h3>
          <ul>
            <li>同条件レースの傾向</li>
            <li>選手同士の対戦成績</li>
            <li>ボートレース場別の傾向</li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function AboutTermsSection() {
  return (
    <section className="about-section">
      <h2>📜 利用規約・免責事項</h2>
      <p>
        龍神レーダーの分析結果は参考情報であり、結果を保証するものではありません。舟券の購入は自己責任で行ってください。詳しい利用条件・禁止事項は
        <Link to="/terms">利用規約</Link>
        をご確認ください。
      </p>
    </section>
  );
}

/** 本文の節（BOA-822 の公開で「AI予想」・展開予測の節を注意度の節に替えた） */
function AboutSections({ navigate }) {
  return (
    <>
      <InCautionWhatIsSection />
      <AboutRaceTabsSection />
      <AboutDataSection />
      <InCautionFeaturesSection />
      <InCautionHowSection />
      <InCautionResultsSection />
      <AboutTermsSection />
      <InCautionCtaSection navigate={navigate} />
    </>
  );
}

export default function About() {
  const navigate = useNavigate();
  const meta = IN_CAUTION_META;

  useSocialMeta({
    title: meta.title,
    description: meta.description,
    url: "https://www.boat-ai.jp/about",
    keywords: meta.keywords,
  });

  return (
    <>
      <title>{meta.title}</title>
      <meta name="description" content={meta.description} />
      <link rel="canonical" href="https://www.boat-ai.jp/about" />

      {/* BreadcrumbList */}
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "ホーム",
              item: "https://www.boat-ai.jp/",
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "龍神レーダーについて",
              item: "https://www.boat-ai.jp/about",
            },
          ],
        })}
      </script>

      <Header />

      <div className="about-container">
        <div className="about-header">
          <h1>🚀 龍神レーダーについて</h1>
          <p>{meta.subtitle}</p>
        </div>

        <AboutSections navigate={navigate} />
      </div>
    </>
  );
}
