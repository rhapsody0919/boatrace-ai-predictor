#!/usr/bin/env node
/**
 * 節の見出しの優勝者が、SG と G2 の併催の節で SG の優勝戦の1着になることを守る（G3 の点検の残4）。
 *
 * 決勝は race_id の昇順で 11R（G2）が先に来る。先頭を取ると G2 の優勝者が見出しに出ていた。
 * pickMeetWinner（src/pure/meetWinner.js）を呼んで、併催・通常の節・終わっていない節を確かめる。
 */
import { pickMeetWinner } from "../../src/pure/meetWinner.js";

const failures = [];
const check = (label, ok) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};
const race = (ids, winnerIdx) => ({
  boats: ids.map((racerId, i) => ({ racerId, boatNumber: i + 1, finish: i === winnerIdx ? 1 : i + 2 })),
});
const g2Final = race([201, 202, 203, 204, 205, 206], 2); // 11R（G2）
const sgFinal = race([101, 102, 103, 104, 105, 106], 4); // 12R（SG）
const joint = {
  state: "finished",
  qualifiers: { finals: [g2Final, sgFinal] },
  board: {
    seriesBoards: [
      { racerIds: [101, 102, 103, 104, 105, 106, 107] },
      { racerIds: [201, 202, 203, 204, 205, 206, 207] },
    ],
  },
};
check("併催の節は、先に並ぶ G2 の優勝戦でなく SG の優勝戦の1着", pickMeetWinner(joint)?.racerId === 105);
check(
  "併催でない節は、ただ1つの決勝の1着",
  pickMeetWinner({ state: "finished", qualifiers: { finals: [sgFinal] }, board: { seriesBoards: null } })?.racerId === 105,
);
check("節が終わっていなければ null", pickMeetWinner({ ...joint, state: "finalDay" }) === null);
check("決勝の結果が無ければ null", pickMeetWinner({ state: "finished", qualifiers: { finals: [] } }) === null);

if (failures.length) {
  console.log(`\n${failures.length}件失敗`);
  process.exit(1);
}
console.log("\nすべて成功");
