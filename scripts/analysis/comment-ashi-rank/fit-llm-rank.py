"""コメント順位（AI）の再現性の関門・結合の前の集計・着順との関係（L1・L2）

使い方（numpy が要る。scripts/ml/.venv で回せる）:
  <venv>/bin/python scripts/analysis/comment-ashi-rank/fit-llm-rank.py gate <dir> <out.json>
  <venv>/bin/python scripts/analysis/comment-ashi-rank/fit-llm-rank.py prejoin <dir> <features-2v.csv> <out.json>
  <venv>/bin/python scripts/analysis/comment-ashi-rank/fit-llm-rank.py fit <dir> <features-2v.csv> <out.json>

<dir> は非公開の置き場（labels-run1.jsonl・rank-run1.jsonl・labels-run2.jsonl・rank-run2.jsonl・gate-keys.txt）。
gate と prejoin は着順を読まない。計画と判定の線は docs/design/comment-ashi-rank/analysis/llm-rank-effect.md（結合の前に固定）。
"""

import csv
import importlib.util
import json
import os
import subprocess
import sys
from itertools import combinations

import numpy as np

_spec = importlib.util.spec_from_file_location("mv", os.path.join(os.path.dirname(__file__), "fit-multivenue.py"))
mv = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mv)

GATE_TOP3 = 0.85  # 目安（根拠なし）
GATE_TAU = 0.7  # 目安（根拠なし）


def jsonl(path):
    return [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]


def ranks(d, run):
    """key → {艇番: 順位}。rank の行は key ごとに最後の行を使う。順位の無いレースは欠け"""
    labels = {x["key"]: x for x in jsonl(os.path.join(d, f"labels-{run}.jsonl"))}
    last = {x["key"]: x for x in jsonl(os.path.join(d, f"rank-{run}.jsonl"))}
    out = {}
    for k, lab in labels.items():
        r = last.get(k)
        if r and r.get("order"):
            out[k] = {"venue": lab["venue"], "n": lab["n"], "pos": {lab["map"][c]: i for i, c in enumerate(lab["map"])}, "rank": {lab["map"][c]: i + 1 for i, c in enumerate(r["order"])}}
    return labels, last, out


def kendall(a, b):
    ks = list(a)
    s = sum(np.sign(a[i] - a[j]) * np.sign(b[i] - b[j]) for i, j in combinations(ks, 2))
    return s / (len(ks) * (len(ks) - 1) / 2)


def gate(d, out):
    keys = [k for k in open(os.path.join(d, "gate-keys.txt"), encoding="utf-8").read().split() if k]
    _, last1, r1 = ranks(d, "run1")
    _, last2, r2 = ranks(d, "run2")
    res = {}
    for v in ["18", "10"]:
        ks = [k for k in keys if k.startswith(f"{v}_")]
        both = [k for k in ks if k in r1 and k in r2]
        top3 = [int(r1[k]["rank"][b] <= 3) == int(r2[k]["rank"][b] <= 3) for k in both for b in r1[k]["rank"]]
        first = [min(r1[k]["rank"], key=r1[k]["rank"].get) == min(r2[k]["rank"], key=r2[k]["rank"].get) for k in both]
        taus = [kendall(r1[k]["rank"], r2[k]["rank"]) for k in both]
        posbias = [np.corrcoef([r[k]["pos"][b] for b in r[k]["rank"]], [r[k]["rank"][b] for b in r[k]["rank"]])[0, 1] for r in (r1, r2) for k in both]
        res[v] = {
            "races": len(ks), "both_ranked": len(both),
            "top3_agree": round(float(np.mean(top3)), 3), "first_agree": round(float(np.mean(first)), 3),
            "tau_mean": round(float(np.mean(taus)), 3), "position_rank_corr_mean": round(float(np.nanmean(posbias)), 3),
        }
        res[v]["pass"] = res[v]["top3_agree"] >= GATE_TOP3 and res[v]["tau_mean"] >= GATE_TAU
    meta = [x for x in list(last1.values()) + list(last2.values())]
    res["runs"] = {"model": sorted({x["model"] for x in meta}), "prompt_sha": sorted({x["prompt_sha"] for x in meta}), "cli": sorted({x.get("cli", "") for x in meta}),
                   "input_tokens_median": float(np.median([x["input_tokens"] for x in meta if x.get("input_tokens")])) if meta else None}
    dump(res, out)


def top3_of(r, k, b):
    x = r.get(k)
    return None if x is None or b not in x["rank"] else (1.0 if x["rank"][b] <= 3 else 0.0)


def prejoin(d, features, out):
    labels, last, r1 = ranks(d, "run1")
    rows = [{k: v for k, v in x.items() if k != "finish"} for x in csv.DictReader(open(features, encoding="utf-8"))]
    res = {}
    for v in ["18", "10"]:
        lab = [x for x in labels.values() if x["venue"] == v]
        tries = [last[x["key"]].get("attempt", 1) for x in lab if x["key"] in last]
        cross = {}
        for x in rows:
            if x["venue"] != v or x["comment_pol"] == "":
                continue
            t = top3_of(r1, f"{v}_{x['race_date']}_{int(x['race_number'])}", int(x["boat_number"]))
            if t is not None:
                key = f"top3={int(t)}/pol={x['comment_pol']}"
                cross[key] = cross.get(key, 0) + 1
        res[v] = {"races": len(lab), "races6": sum(x["n"] == 6 for x in lab), "ranked": sum(x["key"] in r1 for x in lab),
                  "missing": sum(x["key"] not in r1 for x in lab), "attempts_max": max(tries) if tries else None, "top3_x_dictionary": cross}
    dump(res, out)


def fit(d, features, out):
    _, _, r1 = ranks(d, "run1")
    rows = mv.load(features)
    for x in rows:
        k = f"{x['venue']}_{x['race_date']}_{int(x['race_number'])}"
        x["llm_top3"] = top3_of(r1, k, int(x["boat_number"])) if r1.get(k, {}).get("n") == 6 else None
        x["llm_first"] = None if x["llm_top3"] is None else (1.0 if r1[k]["rank"].get(int(x["boat_number"])) == 1 else 0.0)
    l1 = lambda r: r["llm_top3"]
    l2 = lambda r: None if r["comment_pol"] == "" else r["llm_top3"]
    orig = mv.base_matrix

    def with_pol(sub, with_ex):
        return np.column_stack([orig(sub, with_ex), [1.0 if r["comment_pol"] == "1" else 0.0 for r in sub]])

    doc = {"plan": "docs/design/comment-ashi-rank/analysis/llm-rank-effect.md", "equivalence_pt": mv.EQUIV_PT, "dropped": mv.DROPPED}
    for base, with_ex in [("B1", False), ("B2_with_exhibition", True)]:
        res = {}
        for v, name in [("18", "tokuyama"), ("10", "mikuni")]:
            sub = [r for r in rows if r["venue"] == v]
            res[f"L1_{name}_top3"] = mv.evaluate(sub, l1, with_ex)
            mv.base_matrix = with_pol
            res[f"L2_{name}_top3_over_dictionary"] = mv.evaluate(sub, l2, with_ex)
            mv.base_matrix = orig
            res[f"explore_{name}_first"] = mv.evaluate(sub, lambda r: r["llm_first"], with_ex)
        if base == "B1":  # 族は B1 の4本で1つ（Holm）。B2 は報告だけ
            fam = [k for k in res if k.startswith("L")]
            adj = dict(zip(fam, mv.holm([res[k]["p_wald_cluster_series"] for k in fam])))
            res["family"] = {k: {"p_holm": p, "verdict": mv.verdict(res[k], p, None)} for k, p in adj.items()}
        doc[base] = res
    doc["code_commit"] = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    dump(doc, out)


def dump(doc, out):
    json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(doc, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    {"gate": lambda a: gate(*a), "prejoin": lambda a: prejoin(*a), "fit": lambda a: fit(*a)}[sys.argv[1]](sys.argv[2:])
