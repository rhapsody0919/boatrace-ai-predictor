#!/usr/bin/env node
/**
 * E2E の組の分け方（e2e/shards.json）を読み、検査し、Playwright の引数に直す（BOA-929・BOA-769、ADR-0100）。
 *
 * 以前は e2e-smoke-test.yml・e2e-rerecord.yml の matrix に同じ分け方を2回書き、最後の組は
 * --grep-invert の正規表現も手で書いていた。分け方を1つの JSON にし、両方のワークフローと
 * check-e2e-shard-coverage.js がここを通して読む。
 *
 * spread: true のときは、名指しの無い spec をパスのハッシュで各組に散らす（新しい spec を足しても、1つの組に
 * 溜まらない）。最後の組が rest: true で残り全部を拾う形も読める。
 *
 * 使い方（CI）:
 *   node scripts/maintenance/e2e-shards.js --matrix   → matrix={"include":[{"shard":1,"args":"..."}...]} を1行出す
 *   node scripts/maintenance/e2e-shards.js --matrix --specs <spec の JSON 配列のファイル>
 *     → 選んだ spec だけの組（selectedShardArgs）。範囲 selected 用（docs/design/e2e-selected-scope/design.md 2章、段 B）
 *
 * 検証: scripts/maintenance/verify-e2e-shards.js
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const SHARDS_PATH = path.join(repoRoot, "e2e/shards.json");

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** e2e/ 以下の spec のパス（e2e/ からの相対、/ 区切り）。 */
export function listSpecFiles(dir = path.join(repoRoot, "e2e")) {
  return readdirSync(dir, { recursive: true })
    .map((f) => String(f).split(path.sep).join("/"))
    .filter((f) => f.endsWith(".spec.js"));
}

/** 名指しの無い spec が入る組（0始まり）。パスだけで決まり、ほかの spec の増減で動かない。 */
export const hashedShard = (spec, count) =>
  createHash("sha256").update(spec).digest().readUInt32BE(0) % count;

const namedSpecs = (config) => [
  ...new Set(config.shards.flatMap((s) => s.specs ?? [])),
];

/** spread の各組の spec: 名指し＋ハッシュで当たった名指しの無い物（純関数） */
function spreadSpecs(config, specs) {
  const named = new Set(namedSpecs(config));
  const count = config.shards.length;
  return config.shards.map((s, i) => [
    ...(s.specs ?? []).filter((f) => specs.includes(f)),
    ...specs.filter((f) => !named.has(f) && hashedShard(f, count) === i).sort(),
  ]);
}

/** spread の分け方の誤り。rest・projects は書けない（散った spec が一部のプロジェクトでしか走らなくなる） */
function validateSpread(shards, specFiles) {
  const problems = [];
  const seen = new Set();
  shards.forEach((s, i) => {
    if (s.rest !== undefined || s.projects !== undefined)
      problems.push(`${i + 1}組目: spread では rest・projects を書きません`);
    for (const spec of s.specs ?? []) {
      if (!specFiles.includes(spec))
        problems.push(`${i + 1}組目: ${spec} が e2e/ にありません`);
      if (seen.has(spec)) problems.push(`${spec} を2回名指ししています`);
      seen.add(spec);
    }
  });
  return problems;
}

/**
 * 分け方の誤りを文で返す（純関数。空なら問題なし）。
 * 見るもの: 最後だけが rest、spec が実在する、projects の形。
 * 同じ spec を2つの組に書いてよいのは、projects で当たるテストが分かれるとき（layout の幅を分ける等）。
 * どのプロジェクトがどの spec に当たるかは playwright.config.js の testMatch・testIgnore で決まり、ここでは
 * 分からないので、二重・漏れは実行の後に check-e2e-shard-coverage.js が全テストで見る。
 */
export function validateShards(config, specFiles) {
  const problems = [];
  const shards = config?.shards;
  if (!Array.isArray(shards) || shards.length < 2) {
    return ["shards が2組以上の配列ではありません"];
  }
  if (config.spread) return validateSpread(shards, specFiles);
  shards.forEach((s, i) => {
    const last = i === shards.length - 1;
    if (Boolean(s.rest) !== last) {
      problems.push(
        `${i + 1}組目: rest: true は最後の組だけに1つ置きます（残り全部を拾う組）`,
      );
    }
    if (last) {
      if (s.specs !== undefined || s.projects !== undefined) {
        problems.push(
          `${i + 1}組目: rest の組には specs・projects を書きません（残り全部を拾う）`,
        );
      }
      return;
    }
    const dup = s.specs?.filter?.((f, k) => s.specs.indexOf(f) !== k) ?? [];
    for (const f of new Set(dup)) {
      problems.push(`${i + 1}組目: ${f} を同じ組に2回書いています`);
    }
    if (!Array.isArray(s.specs) || s.specs.length === 0) {
      problems.push(`${i + 1}組目: specs が空です`);
      return;
    }
    for (const spec of s.specs) {
      if (!specFiles.includes(spec))
        problems.push(`${i + 1}組目: ${spec} が e2e/ にありません`);
    }
    if (
      s.projects !== undefined &&
      !(Array.isArray(s.projects) && s.projects.length > 0)
    ) {
      problems.push(`${i + 1}組目: projects は1つ以上の配列で書きます`);
    }
  });
  // projects の無い組は全プロジェクトを走らせるので、同じ spec を別の組にも書けば必ず二重になる。
  // 両方に projects があるときは playwright.config.js の当たり方次第なので、実行後の網羅の検査に任せる
  const owners = new Map();
  shards.forEach((s, i) => {
    for (const spec of new Set(s.specs ?? [])) {
      for (const j of owners.get(spec) ?? []) {
        if (!s.projects || !shards[j].projects) {
          problems.push(`${spec} が ${j + 1}組目と${i + 1}組目で2回走ります`);
        }
      }
      owners.set(spec, [...(owners.get(spec) ?? []), i]);
    }
  });
  return problems;
}

/**
 * 各組の Playwright の引数（シェルに埋める文字列）（純関数）。
 * spread は specFiles から各組の spec を名指しする（acceptance/ は PR ゲートの設定では走らないので除く）。
 * 空の組は例外（引数の無い playwright は全件を走らせる）。それ以外は、最後の組が上に書いた spec を除く残り全部。
 * @param {string[]} [specFiles] 今ある spec。spread のときに要る
 */
export function shardArgs(config, specFiles) {
  if (config.spread) {
    const run = specFiles.filter((f) => !f.startsWith("acceptance/"));
    return spreadSpecs(config, run).map((specs, i) => {
      if (specs.length === 0) throw new Error(`${i + 1}組目の spec が無い`);
      return { shard: i + 1, args: specs.map((f) => `e2e/${f}`).join(" ") };
    });
  }
  const named = [
    ...new Set(config.shards.flatMap((s) => (s.rest ? [] : s.specs))),
  ];
  return config.shards.map((s, i) => {
    if (s.rest) {
      const names = named.map((f) =>
        escapeRegExp(f.replace(/\.spec\.js$/, "")),
      );
      return {
        shard: i + 1,
        args: `--grep-invert "(^|[ /])(${names.join("|")})\\.spec\\.js( |$)"`,
      };
    }
    const projects = (s.projects ?? []).map((p) => `--project=${p}`);
    return {
      shard: i + 1,
      args: [...projects, ...s.specs.map((f) => `e2e/${f}`)].join(" "),
    };
  });
}

/**
 * 選んだ spec だけを流す組の引数（純関数）。組の分け方は shards.json のまま、各組を選んだ spec に絞る。
 * 残り全部の組（rest）は --grep-invert を使わず、どの組にも名の無い選んだ spec を名指しする
 * （全件の --list に頼らないので、選んだ spec だけの --list と1回ずつの網羅の検査が合う）。
 * 空になった組は出さない。組の番号は全件のときの番号のまま（ジョブ名と所要の比べのため）。
 * @param {string[]} selected e2e/ からの相対の spec
 * @param {string[]} [specFiles] 今ある spec。渡せば、無い spec を選んでいたら例外（黙って0件の組にしない）
 */
export function selectedShardArgs(config, selected, specFiles) {
  const unknown = specFiles
    ? selected.filter((f) => !specFiles.includes(f))
    : [];
  if (unknown.length > 0)
    throw new Error(`e2e/ に無い spec: ${unknown.join(", ")}`);
  const want = new Set(selected);
  const named = new Set(namedSpecs(config));
  const spread = config.spread && spreadSpecs(config, [...want]);
  const out = config.shards.flatMap((s, i) => {
    const specs = spread
      ? spread[i]
      : s.rest
        ? [...want].filter((f) => !named.has(f)).sort()
        : s.specs.filter((f) => want.has(f));
    if (specs.length === 0) return [];
    const projects = (s.projects ?? []).map((p) => `--project=${p}`);
    return [
      {
        shard: i + 1,
        args: [...projects, ...specs.map((f) => `e2e/${f}`)].join(" "),
      },
    ];
  });
  if (out.length === 0) throw new Error("選んだ spec が1つも無い");
  return out;
}

/** 読んで検査する。誤りがあれば例外。 */
export function loadShards(file = SHARDS_PATH) {
  const config = JSON.parse(readFileSync(file, "utf8"));
  const problems = validateShards(config, listSpecFiles());
  if (problems.length > 0) {
    throw new Error(`e2e/shards.json の誤り:\n  ${problems.join("\n  ")}`);
  }
  return config;
}

function main() {
  if (!process.argv.includes("--matrix")) {
    console.error("使い方: node scripts/maintenance/e2e-shards.js --matrix");
    process.exit(1);
  }
  let config;
  try {
    config = loadShards();
  } catch (error) {
    console.error(`NG: ${error.message}`);
    process.exit(1);
  }
  const i = process.argv.indexOf("--specs");
  let include;
  try {
    include =
      i < 0
        ? shardArgs(config, listSpecFiles())
        : selectedShardArgs(
            config,
            JSON.parse(readFileSync(process.argv[i + 1], "utf8")),
            listSpecFiles(),
          );
  } catch (error) {
    console.error(`NG: 選んだ spec の組を作れない: ${error.message}`);
    process.exit(1);
  }
  console.log(`matrix=${JSON.stringify({ include })}`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
