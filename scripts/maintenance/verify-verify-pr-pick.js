/**
 * verify-verify-pr-pick.js - run-verify-pr.js が除く一覧の verify でも、差分に関わる物（import の閉包に触れる・差分のファイル名が本文に出る）は手元で回す。
 * verifyPrPick.js の touchedSkipped を、仮のファイルの木（io の差し替え。木と例は verifyData/verify-pr-pick-tree.js）で試す。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { touchedSkipped } from "./verifyPrPick.js";
import {
  DEEP_LIB,
  ROOT,
  SCRIPTS,
  SQL_IN_LIB_COMMENT,
  SQL_IN_VERIFY,
  TREE,
  UNRELATED,
  VERIFY_OTHER,
} from "./verifyData/verify-pr-pick-tree.js";

const io = {
  isFile: (p) => Object.hasOwn(TREE, path.relative(ROOT, p)),
  read: (p) => TREE[path.relative(ROOT, p)],
};
const pick = (changed) => touchedSkipped(SCRIPTS, changed, { root: ROOT, io });
const [A, OTHER] = SCRIPTS;

test("差分が閉包の奥のファイルに触れたら回す（ほかの verify は回さない）", () => {
  assert.deepEqual(pick([DEEP_LIB]), [{ script: A, why: DEEP_LIB }]);
});

test("verify 自身を変えたら回す", () => {
  assert.deepEqual(pick([VERIFY_OTHER]), [{ script: OTHER, why: VERIFY_OTHER }]);
});

test("import で辿れない SQL も、名が本文に出れば回す", () => {
  assert.deepEqual(pick([SQL_IN_VERIFY]), [
    { script: A, why: `${path.basename(SQL_IN_VERIFY)}（名が本文に出る）` },
  ]);
});

test("名の一致は verify の側の本文だけ（scripts/lib の注釈に出るだけでは回さない）", () => {
  assert.deepEqual(pick([SQL_IN_LIB_COMMENT]), []);
});

test("関わらない差分・空の差分・無い verify では回さない", () => {
  assert.deepEqual(pick(UNRELATED), []);
  assert.deepEqual(pick([]), []);
});
