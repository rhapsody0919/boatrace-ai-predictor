import { Link } from "react-router-dom";
import { useLocalizedPath } from "../hooks/useLocalizedPath";
import { OPEN_SITE_FEEDBACK_EVENT } from "../components/siteFeedback/openEvent";
import { OPERATOR_NAME } from "../constants";

// 本文はオーナー確認済みの第3版（2026-12-23）。文を足したり言い換えたりするときはオーナーの確認が要る。
// 固有名詞はブラウザの翻訳に訳させない
function Name({ children }) {
  return <span translate="no">{children}</span>;
}

const X_URL = "https://x.com/kyouteiboatai";

// ご意見ボックスには URL が無いので、リンクでなくパネルを開くボタンにする（フッターと同じイベント）
const openFeedback = (e) =>
  window.dispatchEvent(
    new CustomEvent(OPEN_SITE_FEEDBACK_EVENT, {
      detail: { opener: e.currentTarget },
    }),
  );

// カードの3行。運営（法人）と開発者（個人）の役を分ける
export function ProfileCardSection() {
  return (
    <div className="profile-card">
      <p className="profile-name" translate="no">
        らぷそでぃ
      </p>
      <p className="profile-title">
        <span className="profile-phrase">
          <Name>龍神レーダー</Name> 開発者 ／
        </span>{" "}
        <span className="profile-phrase">インフラエンジニア</span>
      </p>
      <p className="profile-operator">
        運営: <Name>{OPERATOR_NAME}</Name>
      </p>
    </div>
  );
}

export function ProfileStorySections() {
  const localize = useLocalizedPath();
  return (
    <>
      <section className="profile-section">
        <h2>若松の唐揚げは、うまかった</h2>
        <p>
          はじめまして。<Name>龍神レーダー</Name>を作っている、
          <Name>らぷそでぃ</Name>です。
        </p>
        <p>
          ボートレース歴は5年。<Name>ボートレース若松</Name>
          で食べた唐揚げがおいしかったことを、今もよく覚えています。
        </p>
        <p>舟券のほうは、最初の1年で50万円負けました。</p>
        <p>
          公式サイトには数字がたくさんあります。ただ、私には数字の並びだけでは、どこを見ればいいのかが分かりませんでした。自信が持てず、迷うばかりで、予想が楽しくなかったのです。
        </p>
      </section>

      <section className="profile-section">
        <h2>
          <span className="profile-phrase">本業はエンジニア。</span>
          <span className="profile-phrase">なら作ろう</span>
        </h2>
        <p>
          本業はインフラエンジニアです。見て分かる形が欲しいなら、自分で作ろうと思いました。
        </p>
        <p>
          選手の調子やモーターの成績は、上がっているのか、下がっているのか。今の数字だけでなく、その流れをグラフで追えるようにしています。
        </p>
        <p>
          AI の予想も載せています。仕組みと成績は、外れも含めて「
          <Link to={localize("/ai-prediction")}>AI予想の仕組みと成績</Link>
          」で公開しています。あなたが考えるときの材料のひとつにしてください。
        </p>
      </section>

      <section className="profile-section">
        <h2>要望には、なるべく応えます</h2>
        <p>
          私はエンジニアなので、「これが欲しい」「ここが使いにくい」は、自分の手で形にできます。
        </p>
        <p>
          {/* 右下のボタンはスマホで下へ読む間は隠れるので、本文の語からも開けるようにする */}
          画面の右下の「
          <button
            type="button"
            className="profile-inline"
            onClick={openFeedback}
          >
            ご意見
          </button>
          」から、登録もログインもなしで送れます。「出走表にモーターの直近の成績も並べてほしい」。このくらいの一言で十分です。
        </p>
        <p>
          実際に、展示で進入が変わったレースについての声をきっかけに調べ直し、レースのページの「想定進入」が展示のコースを反映するように直しました。届いた声は、作っている私も読んでいます。
        </p>
        <p>
          全部を作れるとは限りません。ご意見ボックスは名前が届かない仕組みなので、個別のお返事もできません。お返事が必要なご用件は、
          <Link to={localize("/contact")}>お問い合わせページ</Link>
          からご連絡ください。
        </p>
        <ul>
          <li>無料です。登録も要りません。</li>
          <li>割合には、できるだけ件数と期間を添えます。</li>
          <li>
            予想やデータは、結果を保証するものではありません。納得して予想するための材料です。
          </li>
        </ul>
      </section>

      <section className="profile-section">
        <h2>レース場に行きたくなるまで</h2>
        <p>
          気になる選手ができる。その新人の次の走りが待ち遠しくなる。そして、レース場に行ってみたくなる。数字を見ることが、そこまでつながるサイトにしたいと考えています。
        </p>
        <p>
          私にとっての若松の唐揚げのような思い出が、あなたにも一つできたらうれしいです。ボートレースを好きな人が増えて、業界が盛り上がる。その力になれたらと思っています。
        </p>
      </section>

      <section className="profile-section">
        <h2>データの出どころ</h2>
        <p>
          ボートレース公式サイトで公表の出走表・直前情報（展示）・オッズ・結果などをもとに、当サイトが集計しています。
        </p>
      </section>
    </>
  );
}

export function ProfileFeedbackSection() {
  const localize = useLocalizedPath();
  return (
    <section className="profile-section">
      <h2>ご意見・ご要望</h2>
      <p>
        ほしい機能、直してほしい所、気づいた誤りは、ご意見ボックスか X
        で聞かせてください。
      </p>
      <button type="button" className="profile-feedback" onClick={openFeedback}>
        ご意見ボックスを開く
      </button>
      <ul className="profile-links">
        <li>
          <a href={X_URL} target="_blank" rel="noopener noreferrer">
            X
          </a>
        </li>
        <li>
          <Link to={localize("/contact")}>お問い合わせ</Link>
        </li>
        <li>
          <Link to={localize("/about")}>
            <Name>龍神レーダー</Name>について
          </Link>
        </li>
        <li>
          <Link to={localize("/ai-prediction")}>AI予想の仕組みと成績</Link>
        </li>
        <li>
          <Link to={localize("/accuracy")}>イン崩れ注意度の実績</Link>
        </li>
      </ul>
    </section>
  );
}
