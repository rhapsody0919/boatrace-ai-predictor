/**
 * オリジナル展示の過去分（段1）の verify（verify-oriten-backfill-*.js）が使う公式の写し。verify ではない。
 * boatcast-job-fixtures.js は製品のファイル（boatcastClient・oritenSchema 等）を読み込むので、guard-weakening の
 * 「見ていない製品のファイル」にならないよう、写しの .txt だけを読む。
 */
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../../lib/__fixtures__/boatcast/${name}`, import.meta.url), "utf8");

export const THREE = read("oriten-3items-tamagawa-r01.txt"); // 05 多摩川（一周・まわり足・直線）
export const HALF = read("oriten-halflap-kiryu-r01.txt"); // 01 桐生（半周ラップ・まわり足・直線）
export const UNMEASURABLE = read("oriten-unmeasurable-shimonoseki-r06.txt"); // 19 下関（計測不可）
