// 道具の組（#3258 の #4）。1024px 以上は組ごとの段に、1023px 以下は全画面の一覧に組の見出しつきで並べる（AnalysisTabs.jsx）。
// どの幅でも21個のボタンを DOM に置く（?tab= のリンクと既存の E2E がどの道具も直接押せるように）
export const TAB_GROUPS = [
  { key: "venue", tabs: ["outcome", "technique", "losing", "nige", "venueranking", "venuegrade", "weather", "allvenues"] },
  { key: "motor", tabs: ["motor", "motorranking"] },
  { key: "racer", tabs: ["racer", "formranking", "techprofile", "returnrate"] },
  { key: "start", tabs: ["st", "topstart", "extime", "extrend"] },
  { key: "race", tabs: ["attackdefense", "racecard", "volatility"] },
];
