/**
 * ZhTwGuide - 繁体字中国語圏（台湾・香港）の初心者向けボートレース入門ガイド（/zh-TW/guide）
 * EnglishGuide の繁体字版。スタイルは EnglishGuide.css を共用
 */
import { Link } from "react-router-dom";
import {
  GuidePage,
  GuideSection,
  GuideHero,
  GuideCta,
  ExampleEntriesTable,
  BetTypesTable,
  TechniqueList,
  DataPointModels,
  RaceTabsList,
} from "./GuideParts";
import "./EnglishGuide.css";

const TECHNIQUES = [
  {
    name: "逃走",
    kanji: "逃げ（Nige）",
    desc: "1號艇守住最內側航道，在第一轉彎標率先過彎。最常見的獲勝方式 — 這也是1號艇通常是大熱門的原因。",
  },
  {
    name: "切入",
    kanji: "差し（Sashi）",
    desc: "在第一轉彎從對手內側切入超越。當1號艇過彎偏大時，2號艇常用這招獲勝。",
  },
  {
    name: "外攻",
    kanji: "まくり（Makuri）",
    desc: "外側艇全速從領先艇外圍強行超越。3、4號艇的強力武器。",
  },
  {
    name: "外攻切入",
    kanji: "まくり差し（Makuri-zashi）",
    desc: "複合技：先從外側壓制部分對手，再切入其他艇的內側。4-6號艇的精彩絕技，往往帶來高派彩。",
  },
  {
    name: "超越",
    kanji: "抜き（Nuki）",
    desc: "在第一轉彎標之後的賽段中超越領先艇。",
  },
  {
    name: "幸運勝出",
    kanji: "恵まれ（Megumare）",
    desc: "因領先艇碰撞或違規出局而獲勝。",
  },
];

const BET_TYPES = [
  { name: "單勝", pick: "猜中第1名的艇", difficulty: "★" },
  { name: "複勝", pick: "猜中進入前2名的其中1艘艇", difficulty: "★" },
  { name: "2連單", pick: "按正確順序猜中第1、2名", difficulty: "★★" },
  { name: "2連複", pick: "猜中前2名（順序不限）", difficulty: "★★" },
  { name: "3連複", pick: "猜中前3名（順序不限）", difficulty: "★★★" },
  {
    name: "3連單",
    pick: "按正確順序猜中第1、2、3名 — 高派彩的主流玩法",
    difficulty: "★★★★",
  },
];

// 実データを使った実例（BOA-250）。英語版EnglishGuide.jsxと同じ実レースを使う
const EXAMPLE_RACE = {
  raceId: "2026-09-06-12-11",
  venue: "住之江",
  date: "2026年9月6日",
  raceNo: 11,
  payout: "¥1,010",
};

const DATA_POINTS = [
  { icon: "🏅", name: "級別與勝率", desc: "選手的實力等級與生涯勝率。" },
  { icon: "⚙️", name: "馬達性能", desc: "選手所配馬達的2連率。" },
  { icon: "📈", name: "近期調子", desc: "選手勝率最近是上升還是下滑。" },
  { icon: "⏱️", name: "起跑穩定度", desc: "選手起跑時機的穩定程度。" },
];

// レース詳細のタブ（並び順は PredictionPanelTabs.jsx の buildMainTabs が正本。結果は確定後だけ出る）
const RACE_TABS = [
  {
    key: "basic",
    desc: "勝率、2連對率、3連對率、平均ST，可依賽場（全國/當地）、等級、期間切換比較",
  },
  { key: "waku", desc: "選手在今日預想航道的成績、起跑分析與逃脫模擬" },
  { key: "motor", desc: "本賽場馬達的成績與調子" },
  {
    key: "meet",
    desc: "出賽6名選手在本梯次的得分率、梯次名次，以及晉級準優勝戰所需的得分",
  },
  {
    key: "venue",
    desc: "本賽場的特色：當天的水面、近90天的艇號別傾向、近1年的進場別成績與風・潮汐",
  },
  {
    key: "sonar",
    desc: "與今日條件相近的過去比賽（相似比賽）中，哪些艇是如何決出勝負的",
  },
  {
    key: "inCaution",
    desc: "顯示1號艇是否容易未拿下第1名的1號位失守注意度、過去實際發生的比例，以及1號艇奪冠時的開獎組合",
  },
  { key: "beforeInfo", desc: "展示時間、天氣與賽前報告" },
  { key: "oddsList", desc: "發售中的賠率" },
  { key: "result", desc: "比賽確定後的名次與派彩。確定前不會顯示此分頁" },
];

const RACE_TABS_INTRO =
  "比賽頁面依一天的流程分為以下分頁：展示前就能查看的5個、相似比賽與注意度的2個、展示後的臨場資訊、截止前的賠率，以及比賽確定後的結果。";

function QuickFactsSection() {
  return (
    <GuideSection heading={<>⚡ 快速認識</>}>
      <div className="eg-facts-grid">
        <div className="eg-fact">
          <strong>6 艘艇</strong>
          <span>每場比賽 1-6 號艇，顏色固定</span>
        </div>
        <div className="eg-fact">
          <strong>3 圈 / 1,800m</strong>
          <span>繞行 600 公尺水道</span>
        </div>
        <div className="eg-fact">
          <strong>約 1 分 50 秒</strong>
          <span>比賽短暫而激烈</span>
        </div>
        <div className="eg-fact">
          <strong>24 個賽場</strong>
          <span>從東邊的桐生到西邊的大村</span>
        </div>
        <div className="eg-fact">
          <strong>飛行式起跑</strong>
          <span>通過起跑線時艇已在高速行進中</span>
        </div>
        <div className="eg-fact">
          <strong>彩池分配制</strong>
          <span>賠率由投注總額決定，與賽馬相同</span>
        </div>
      </div>
    </GuideSection>
  );
}

function LaneOneSection() {
  return (
    <section className="eg-section eg-highlight">
      <h2>🔑 最重要的一件事：1號位的勝率約五成</h2>
      <p>
        和多數競速運動不同，賽艇的起跑位置優勢非常巨大。從
        <strong>
          1號位（最內側航道）出發的艇，全國平均約有 50% 的機率獲勝
        </strong>
        — 因為它在第一個轉彎標能走最短路線。
      </p>
      <p>
        賽艇預測幾乎都圍繞著同一個問題：
        <strong>1號位能守住嗎？還是會被誰擊敗？</strong>
        龍神雷達的「1號位失守注意度」會為每場比賽顯示：在勝率差差不多的過去比賽中，1號艇未拿下第1名的比例。
      </p>
    </section>
  );
}

function TechniquesSection() {
  return (
    <GuideSection heading={<>🥇 6 種獲勝方式（Kimarite）</>}>
      <p>
        每一場勝利都會依「如何獲勝」被官方分類。 記住這 6
        個詞，就能看懂日文賽事實況和龍神雷達的預測。
      </p>
      <TechniqueList items={TECHNIQUES} />
    </GuideSection>
  );
}

function RacerClassesSection() {
  return (
    <GuideSection heading={<>🏅 選手級別</>}>
      <p>
        全日本約 1,600 名職業選手分為四個級別，每半年重新評級一次。
        級別是預測表現的重要依據：
      </p>
      <ul className="eg-list">
        <li>
          <strong>A1</strong> — 頂尖菁英（前 20% 左右）。A1
          選手搭配1號位是最強熱門。
        </li>
        <li>
          <strong>A2</strong> — 實力堅強的資深選手。
        </li>
        <li>
          <strong>B1</strong> — 佔多數的中堅選手。
        </li>
        <li>
          <strong>B2</strong> — 新人與排名較後的選手。
        </li>
      </ul>
      <p className="eg-note">
        女子選手與男子選手同場競技 — 賽艇是少數男女直接對決的運動之一。
      </p>
    </GuideSection>
  );
}

function BetTypesSection() {
  return (
    <GuideSection heading={<>🎫 投注玩法</>}>
      <BetTypesTable head={<><th>玩法</th><th>投注內容</th><th>難度</th></>} items={BET_TYPES} />
      <p className="eg-note">
        3連單是最受歡迎的玩法 — 每注 ¥100 的平均派彩約
        ¥7,000，大爆冷時甚至超過 ¥100,000。
      </p>
    </GuideSection>
  );
}

function ReadingPredictionSection() {
  return (
    <GuideSection heading={<>🤖 如何看懂龍神雷達的預測</>}>
      <p>
        龍神雷達為每場比賽分析選手成績、馬達性能、賽場特性、起跑時機等數據，
        並清楚呈現每個選擇的
        <strong>理由</strong>。完全免費。
      </p>
      <ol className="eg-steps">
        <li>
          在<Link to="/zh-TW/">首頁</Link>
          <strong>選擇賽場和場次</strong>
          。每張賽事卡片都顯示投注截止時間與1號位失守注意度。
        </li>
        <li>
          <strong>查看6艇的客觀數據表</strong>。
          龍神雷達不會要你選擇預測模型 —
          所有人看到的都是同一份數據，自行判斷：
          <DataPointModels points={DATA_POINTS} />
        </li>
        <li>
          <strong>打開「龍神聲納」與「1號位失守」分頁</strong> —
          龍神聲納可查看與今日條件相近的過去比賽（相似比賽）的結果；1號位失守分頁以「容易爆冷／中等／穩健」三段顯示1號艇是否容易未拿下第1名。這是過去實績的比例，不保證比賽結果。
        </li>
      </ol>
      <RaceTabsList intro={RACE_TABS_INTRO} tabs={RACE_TABS} />
    </GuideSection>
  );
}

function ExampleRaceSection() {
  return (
    <GuideSection heading={<>📋 實際案例：解讀數據並填寫投注單</>}>
      <p>
        許多新手指南只用虛構的數字說明。這裡用一場真實比賽 —{" "}
        {EXAMPLE_RACE.date} {EXAMPLE_RACE.venue} 第{EXAMPLE_RACE.raceNo}場 —
        帶你看真實的出走表數據、真實的買法，以及真實的配當。
      </p>
      <ExampleEntriesTable head={<><th>艇號</th><th>選手</th><th>級別</th><th>勝率</th><th>當地勝率</th><th>馬達2連率</th></>} />
      <p>
        <strong>怎麼解讀：</strong>{" "}
        1號艇是A1級別，且本場當地勝率全場最高（6.59）——是典型的「1號位逃走（Nige）」熱門。3號艇雖然只是A2級別，但馬達2連率（38.0%）明顯優於其他艇——這是很多人不單看級別、而多考慮馬達表現來選2着的常見理由。
      </p>
      <p>
        <strong>投注方式：</strong> 3連單，依序選擇
        <strong>1 → 3 → 4</strong>
        ——在投注單對應這場的欄位中，1着欄填「1」、2着欄填「3」、3着欄填「4」。
      </p>
      <p className="eg-note">
        <strong>結果：</strong>{" "}
        1號艇以逃走（Nige）獲勝，3號艇第2、4號艇第3——與預測完全一致。每投注¥100，配當為{" "}
        <strong>{EXAMPLE_RACE.payout}</strong>。
      </p>
      <p>
        <Link to={`/zh-TW/race/${EXAMPLE_RACE.raceId}`}>
          → 查看龍神雷達對這場比賽的完整數據分析
        </Link>
      </p>
    </GuideSection>
  );
}

function VenueGuideSection() {
  return (
    <GuideSection heading={<>🏟️ 親臨賽場體驗</>}>
      <p>
        現場觀看賽艇既便宜（入場費 ¥100）又難忘。
        我們為旅客最容易抵達的賽場準備了繁體中文賽場指南 —
        包括羽田機場附近的平和島，以及大阪住之江的夜間賽。
      </p>
      <p>
        <Link to="/zh-TW/venues">→ 瀏覽賽場指南</Link>
      </p>
    </GuideSection>
  );
}

function DisclaimerSection() {
  return (
    <section className="eg-section eg-disclaimer">
      <h2>⚖️ 重要：投注資格</h2>
      <ul className="eg-list">
        <li>
          投注日本賽艇僅限透過日本官方管道（賽場及官方 TELEBOAT
          服務），且必須<strong>人在日本境內</strong>並
          <strong>年滿 20 歲</strong>。
        </li>
        <li>
          龍神雷達僅提供<strong>資訊與 AI 分析</strong>
          。本站不受理投注，預測也不保證任何結果。
        </li>
        <li>
          請理性投注。詳見
          <Link to="/zh-TW/responsible-gambling">負責任博彩</Link>頁面。
        </li>
      </ul>
    </section>
  );
}

export default function ZhTwGuide() {
  return (
    <GuidePage
      title="什麼是日本賽艇（Kyotei）？規則與投注入門指南 | 龍神雷達"
      description="日本賽艇（BOAT RACE / Kyotei）新手完全指南：比賽規則、獲勝方式、投注玩法，以及如何看懂龍神雷達的免費 AI 預測。"
      canonical="https://www.boat-ai.jp/zh-TW/guide"
    >
      <GuideHero heading={<>🚤 什麼是日本賽艇（Kyotei）？</>}>
        日本賽艇（BOAT RACE，日文稱 Kyotei）是日本四大公營競技之一， 全國 24
        個賽場幾乎每天都有比賽。6 艘水上滑行艇繞行 600 公尺水道 3
        圈一決勝負，觀眾可以合法投注比賽結果。
        這份指南帶你從零開始，一路學到像行家一樣看懂 AI 預測。
      </GuideHero>
      <QuickFactsSection />
      <LaneOneSection />
      <TechniquesSection />
      <RacerClassesSection />
      <BetTypesSection />
      <ReadingPredictionSection />
      <ExampleRaceSection />
      <VenueGuideSection />
      <DisclaimerSection />
      <GuideCta to="/zh-TW/" heading={<>準備好見識 AI 的實力了嗎？</>}>
        🏁 查看今日免費預測
      </GuideCta>
    </GuidePage>
  );
}
