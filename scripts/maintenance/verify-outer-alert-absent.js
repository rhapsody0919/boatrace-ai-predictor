#!/usr/bin/env node
/**
 * 5・6号艇アラート: 直前情報で欠場と分かった艇は、結果の前でもその艇だけ一覧から外し、件数を数える（中止のレースは数えない）
 */
import assert from "node:assert/strict";
import { droppedAlerts, listAlerts } from "../../src/pure/outerAlert.js";

const pred = (race_id) => ({ race_id, racer_ids: [1, 2, 3, 4, 5, 6], alert5_band: 0, alert6_band: 0 });
const race = (cancelled) => ({ venue_code: 3, race_number: 5, start_time: "12:14:00", cancelled });
const predictions = [pred("2026-12-10-03-05"), pred("2026-12-10-06-03")];
const races = new Map([
  ["2026-12-10-03-05", race(false)],
  ["2026-12-10-06-03", race(true)],
]);
const absentBoats = new Set(["2026-12-10-03-05:5", "2026-12-10-06-03:5"]);

const items = listAlerts({ predictions, races, absentRaceIds: new Set(), absentBoats });
assert.deepEqual(items.map((i) => [i.race_id, i.boat]), [["2026-12-10-03-05", 6]], "欠場の艇だけを外し、同じレースのほかの艇は残す");
const at = (boat) => ({ venue_code: 3, race_number: 5, boat });
assert.deepEqual(droppedAlerts({ predictions, races, absentBoats }), { own: [at(5)], race: [], total: 1 });
assert.equal(droppedAlerts({ predictions, races }).total, 0);
// 結果の「欠」でレースごと外した分（欠場の艇そのものは own、残りは race。中止は数えない）
const absentRaceIds = new Set(predictions.map((p) => p.race_id));
assert.deepEqual(droppedAlerts({ predictions, races, absentRaceIds, absentBoats }), { own: [at(5)], race: [at(6)], total: 2 });

console.log("verify-outer-alert-absent: OK");
