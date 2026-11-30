import { attackDefenseColumn } from "../../utils/attackDefenseCells.js";

const TECH_LABEL_KEYS = {
  sashi: {
    defense: "attackDefense.sashiDefense",
    attack: "attackDefense.sashiAttack",
  },
  makuri: {
    defense: "attackDefense.makuriDefense",
    attack: "attackDefense.makuriAttack",
  },
  makurizashi: {
    defense: "attackDefense.makurizashiDefense",
    attack: "attackDefense.makurizashiAttack",
  },
};

const TECHS = ["sashi", "makuri", "makurizashi"];

// 表のセル（attackDefenseColumn）で最初に回数が1以上の技（表と同じ数を言う。全国の%・「-」は選ばない。なければ null）
function pickTech(stats) {
  const { cells, total } = attackDefenseColumn(stats);
  for (const tech of TECHS) {
    const v = cells[tech];
    const text =
      typeof v === "string" ? v : v?.type === "reference" ? v.value : "-";
    const count = Number(text.split("/")[0]);
    if (count > 0) return { tech, count, total };
  }
  return null;
}

// 1コースの防御例（差され/まくられ/捲差されで回数>0のもの）
function buildDefenseExample(c1, t) {
  const picked = c1.boatNumber === 1 ? pickTech(c1) : null;
  if (!picked) return null;
  const { tech, count, total } = picked;
  const label = t(TECH_LABEL_KEYS[tech].defense);
  return {
    title: t("attackDefense.exampleDefenseTitle", { label, count, total }),
    desc: t("attackDefense.exampleDefenseDesc", {
      count,
      total,
      attackLabel: t(TECH_LABEL_KEYS[tech].attack),
    }),
  };
}

// 2-6コースの攻撃例（差し/まくり/まくり差しで回数>0のもの）
function buildAttackExample(s, t) {
  const picked = pickTech(s);
  if (!picked) return null;
  const { tech, count, total } = picked;
  const label = t(TECH_LABEL_KEYS[tech].attack);
  const params = { waku: s.boatNumber, label, count, total };
  return {
    title: t("attackDefense.exampleAttackTitle", params),
    desc: t("attackDefense.exampleAttackDesc", params),
  };
}

// 実データから凡例の例文を生成
export function buildExamples(sorted, t) {
  const examples = [];
  const c1 = sorted[0];
  if (c1) {
    const def = buildDefenseExample(c1, t);
    if (def) examples.push(def);
  }
  for (let i = 1; i < sorted.length; i++) {
    const atk = buildAttackExample(sorted[i], t);
    if (atk) examples.push(atk);
    if (examples.length >= 2) break;
  }
  return examples;
}
