/**
 * 蒲郡の選手コメント・モーター評価のデータ JS のパーサー（scripts/lib/gamagoriCommentParser.js）が、前日・当日・当日の新しいコメントと書き手・何R、パワーと出足・伸び・回り足の印を取り出し、想定外を unrecognized にすることを守る。
 *
 * 取得先・DB に接続しない。fixture は実物（2026-12-07・12-08 の蒲郡）の if の連なり・字下げ・else の枝の形を写し、
 * 選手の文は架空に置き換えた（公開の repo に他者のコメントの文を入れない）。実物の4日分での件数は PR 本文に書いた。
 *
 * 実行: node scripts/maintenance/verify-gamagori-comment-parser.js
 */
import assert from "node:assert/strict";

import {
  GAMAGORI_STATUSES,
  buildGamagoriJsUrls,
  parseGamagoriCommentJs,
  parseGamagoriMotorJs,
} from "../lib/gamagoriCommentParser.js";

// 当日の新しいコメントの1枠（実物の形。type 1＝文・2＝書き手・3＝何R）
const slot = (order, gate, text, author, race) => `		}else if( strOrder === '${order}'){
			if( intRaceNum >= ${gate}){
				if( strType === '1' ){
					strComment = '${text}';
				}else if( strType === '2' ){
					strComment = '${author}';
				}else if( strType === '3' ){
					strComment = '${race}';
				}else{
					strComment = '';
				}
			}else{
				strComment = '';
			}`;
const newRacer = (first, touban, slots) =>
  `	${first ? "if" : "}else if"}( strTouban === '${touban}'){\n` +
  slots.join("\n").replace(/^\t\t\}else if\( strOrder/, "\t\tif( strOrder") +
  `\n		}else{\n			strComment = '';\n		}`;

const simple = (name, rows) => `function ${name}( argTouban )
{
	var strComment = '';
	var strTouban = argTouban;
${rows.map(([t, c], i) => `	${i === 0 ? "if" : "}else if"}( strTouban === '${t}'){\n			strComment = '${c}';`).join("\n")}
	}else{
	//例外
		strComment = '';
	}
	return strComment;
}`;

const NEW_FN = (racers) => `//選手コメント当日New取得
function funcToDayNewComment( argTouban , argOrder , argRacenum , argType )
{
	var strComment = '';
	var strTouban = argTouban;
	var strOrder = argOrder;
	var intRaceNum = argRacenum;
	var strType = argType;
${racers.join("\n")}
	}else{
	//例外
		strComment = '';
	}
	return strComment;
}`;

const COMMENT_JS = [
  "//選手コメント前日取得(引数 登番",
  simple("funcBeforeComment", [["1001", "前日の架空の文A。"], ["1002", ""], ["1003", "架空の文に\\'引用符\\'。"]]),
  "//選手コメント取得 引数 登番(当日コメント)",
  simple("funcToDayComment", [["1001", "当日の架空の文A。"], ["1002", "当日の架空の文B。"]]),
  NEW_FN([
    newRacer(true, "1001", [slot(1, 10, "新しい架空の文A。", "2", "10"), slot(2, 0, "", "", "0"), slot(3, 0, "", "", "0"), slot(4, 0, "", "", "0")]),
    newRacer(false, "1002", [slot(1, 3, "新しい架空の文B。", "1", "3"), slot(2, 7, "新しい架空の文C。", "", "7"), slot(3, 0, "", "", "0"), slot(4, 0, "", "", "0")]),
  ]),
].join("\n");

const motorFn = (name, varName, init, rows) => `function ${name}( argMotor )
{
var strMotor = argMotor;
var ${varName} = "${init}";
${rows.map(([m, v], i) => `        ${i === 0 ? "if" : "}else if"}( strMotor === "${m}"){\n    \n        ${varName} = "${v}"\n    `).join("\n")}
        }
return ${varName};
}`;
const MOTOR_JS = [
  motorFn("funcSujo", "strSujo", "10", [["01", "新"], ["11", "6"], ["32", "10"]]),
  "//モーター評価取得(引数 モーター番号",
  motorFn("funcHyoka", "strHyoka", "000", [["11", "122"], ["32", "345"], ["40", "000"]]),
].join("\n");

const NOT_FOUND = `<!DOCTYPE HTML>\n<html><head><title>Not Found｜BOAT RACE蒲郡@404@</title></head></html>`;

// (a) コメント
const c = parseGamagoriCommentJs(COMMENT_JS);
assert.equal(c.status, GAMAGORI_STATUSES.ok, JSON.stringify(c.anomalies));
assert.deepEqual(c.before, [
  { racerId: "1001", text: "前日の架空の文A。" },
  { racerId: "1003", text: "架空の文に'引用符'。" },
]);
assert.deepEqual(c.today.map((x) => x.racerId), ["1001", "1002"]);
assert.deepEqual(c.todayNew, [
  { racerId: "1001", order: 1, text: "新しい架空の文A。", author: "jlc", afterRace: 10 },
  { racerId: "1002", order: 1, text: "新しい架空の文B。", author: "reporter", afterRace: 3 },
  { racerId: "1002", order: 2, text: "新しい架空の文C。", author: null, afterRace: 7 },
]);
console.log("✅ コメント: 前日・当日・当日の新しいコメント（書き手・何R）を読み、空の枠は落とす");

// (b) 前日の関数が無い日は ok、当日の関数が無ければ unrecognized
const noBefore = parseGamagoriCommentJs(COMMENT_JS.replace(/^\/\/選手コメント前日[\s\S]*?\n}\n/, ""));
assert.equal(noBefore.status, GAMAGORI_STATUSES.ok, JSON.stringify(noBefore.anomalies));
assert.deepEqual(noBefore.before, []);
const noToday = parseGamagoriCommentJs(COMMENT_JS.replace("function funcToDayComment", "function funcRenamed"));
assert.equal(noToday.status, GAMAGORI_STATUSES.unrecognized);
const badAuthor = parseGamagoriCommentJs(COMMENT_JS.replace("strComment = '1';", "strComment = '7';"));
assert.equal(badAuthor.status, GAMAGORI_STATUSES.unrecognized);
const badRace = parseGamagoriCommentJs(COMMENT_JS.replace("strComment = '10';", "strComment = '13';"));
assert.equal(badRace.status, GAMAGORI_STATUSES.unrecognized);
console.log("✅ コメント: 前日の関数の欠けは通し、当日の関数の欠け・未知の書き手・範囲外の何R は unrecognized");

// (c) モーター
const m = parseGamagoriMotorJs(MOTOR_JS);
assert.equal(m.status, GAMAGORI_STATUSES.ok, JSON.stringify(m.anomalies));
assert.deepEqual(m.motors, [
  { motorNumber: 1, power: null, isNew: true, marks: null },
  { motorNumber: 11, power: 6, isNew: false, marks: { start: "◎", stretch: "○", turn: "○" } },
  { motorNumber: 32, power: 10, isNew: false, marks: { start: "△", stretch: "●", turn: "×" } },
  { motorNumber: 40, power: null, isNew: false, marks: null },
]);
assert.equal(parseGamagoriMotorJs(MOTOR_JS.replace('"6"', '"11"')).status, GAMAGORI_STATUSES.unrecognized);
assert.equal(parseGamagoriMotorJs(MOTOR_JS.replace('"122"', '"162"')).status, GAMAGORI_STATUSES.unrecognized);
assert.equal(parseGamagoriMotorJs(MOTOR_JS.replace("function funcHyoka", "function funcX")).status, GAMAGORI_STATUSES.unrecognized);
console.log("✅ モーター: パワー（新・1〜10）と出足・伸び・回り足の印を読み、未知の値・関数の欠けは unrecognized");

// (d) 開催の無い日（404 の HTML）と URL
assert.equal(parseGamagoriCommentJs(NOT_FOUND).status, GAMAGORI_STATUSES.noData);
assert.equal(parseGamagoriMotorJs(NOT_FOUND).status, GAMAGORI_STATUSES.noData);
assert.deepEqual(buildGamagoriJsUrls("2026-12-08"), {
  comment: "https://www.gamagori-kyotei.com/asp/gamagori/kyogi/kyogihtml/js/comment2026120807.js",
  motor: "https://www.gamagori-kyotei.com/asp/gamagori/kyogi/kyogihtml/js/motor2026120807.js",
});
assert.throws(() => buildGamagoriJsUrls("20261208"));
console.log("✅ 404 の HTML は no_data、URL は日付から作る");
