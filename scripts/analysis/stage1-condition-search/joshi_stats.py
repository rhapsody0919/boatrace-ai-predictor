"""女子戦の読み物の統計（/holmes の女子のニッチ、窓口 12/6）: インの弱さを級と勝率の構成でそろえて測り、誰が崩すかの分布を比べる。

女子戦は「6人全員が女子」のレース（features.py の fg=female。女子＝そのレースの日より前に女子戦に出た選手）。節の種別（lady・venus）とは同じでない。
回収は見ない（女子戦の絞りは #4317 で3期とも100%未満）。区間は日×場を塊にした bootstrap。
  <venv>/bin/python scripts/analysis/stage1-condition-search/joshi_stats.py
出力: 標準出力と OUT_DIR/joshi-stats.json
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
RNG = np.random.default_rng(1206)  # 級は features.pkl の数（A1=4・A2=3・B1=2・B2=1）


def races() -> pd.DataFrame:
    f = pd.read_pickle(f"{OUT_DIR}/features.pkl")
    f = f[f["fg"].notna() & f["pos"].notna()]
    b1 = f[f["boat"] == 1].set_index("race_id")
    g = f.groupby("race_id")
    winner = f[f["pos"] == 1].groupby("race_id")["boat"].first()
    r = pd.DataFrame({
        "d": b1["d"], "v": b1["v"], "female": b1["fg"] == "female", "mixed": b1["fg"] == "mixed",
        "b1_cls": b1["cls"], "b1_nwr": b1["nwr"], "b1_gap": b1["nwr_minus_b1"],
        "others_max_nwr": f[f["boat"] != 1].groupby("race_id")["nwr"].max(),
        "n_a1": g["cls"].apply(lambda s: (s == 4).sum()), "winner": winner,
    }).dropna(subset=["winner", "b1_cls", "b1_nwr", "others_max_nwr"])
    r["b1_win"] = (r["winner"] == 1).astype(int)
    r["gap"] = r["b1_nwr"] - r["others_max_nwr"]  # 1号艇の勝率 − ほかの艇の最高
    r["block"] = r["d"].astype(str) + "-" + r["v"].astype(str)
    return r


def boot(fn, r: pd.DataFrame, n=300):
    ub = r["block"].unique()
    groups = r.groupby("block").indices
    out = []
    for _ in range(n):
        pick = RNG.choice(ub, len(ub))
        out.append(fn(r.iloc[np.concatenate([groups[b] for b in pick])]))
    return np.percentile(out, [2.5, 97.5])


def standardized_gap(r: pd.DataFrame) -> float:
    """女子戦の 1号艇の1着率 − 同じ構成（1号艇の級 × 勝率差の帯 × A1 の人数）の男子戦・混合の率を女子戦の構成で重みづけ"""
    cell = r["b1_cls"].astype(int).astype(str) + "|" + pd.cut(r["gap"], [-9, -2, -1, -0.5, 0, 0.5, 1, 2, 9]).astype(str) + "|" + r["n_a1"].clip(0, 3).astype(str)
    fem, oth = r[r["female"]], r[~r["female"]]
    rate_o = oth.groupby(cell[~r["female"]])["b1_win"].mean()
    exp = cell[r["female"]].map(rate_o)
    ok = exp.notna()
    return fem["b1_win"][ok].mean() - exp[ok].mean()


def main():
    r = races()
    fem = r["female"]
    out = dict(races=len(r), period=[str(r["d"].min().date()), str(r["d"].max().date())], female=int(fem.sum()), others=int((~fem).sum()))
    print(f"{len(r)}R（{r['d'].min().date()}〜{r['d'].max().date()}）女子戦 {fem.sum()}R 混合 {r['mixed'].sum()}R")
    raw = r.loc[fem, "b1_win"].mean() - r.loc[~fem, "b1_win"].mean()
    raw_ci = boot(lambda x: x.loc[x["female"], "b1_win"].mean() - x.loc[~x["female"], "b1_win"].mean(), r)
    print(f"1号艇の1着率 女子戦 {r.loc[fem, 'b1_win'].mean() * 100:.1f}% それ以外 {r.loc[~fem, 'b1_win'].mean() * 100:.1f}% 差 {raw * 100:+.1f}pt "
          f"［{', '.join(f'{x * 100:+.1f}' for x in raw_ci)}］")
    out["b1_win"] = dict(female=float(r.loc[fem, "b1_win"].mean()), others=float(r.loc[~fem, "b1_win"].mean()), diff=float(raw), diff_ci=[float(x) for x in raw_ci])
    sg = standardized_gap(r)
    sg_ci = boot(standardized_gap, r)
    out["standardized_diff"] = dict(diff=float(sg), ci=[float(x) for x in sg_ci])
    print(f"構成をそろえた差（1号艇の級×勝率差×A1の人数）{sg * 100:+.1f}pt ［{', '.join(f'{x * 100:+.1f}' for x in sg_ci)}］")
    print("構成の違い（女子戦／それ以外）: 1号艇 A1 の率", round((r.loc[fem, 'b1_cls'] == 4).mean() * 100, 1), "/", round((r.loc[~fem, 'b1_cls'] == 4).mean() * 100, 1),
          "勝率差の中央値", round(r.loc[fem, 'gap'].median(), 2), "/", round(r.loc[~fem, 'gap'].median(), 2))
    X = pd.get_dummies(r[["b1_cls"]].astype(str)).assign(gap=r["gap"], n_a1=r["n_a1"].clip(0, 3), female=fem.astype(int), mixed=r["mixed"].astype(int))
    X = X.join(pd.get_dummies(r["v"].astype(str), prefix="v", drop_first=True)).astype(float)
    lr = LogisticRegression(penalty=None, max_iter=2000).fit(X, r["b1_win"])
    print("ロジスティック回帰の女子戦の係数（対数オッズ）", round(lr.coef_[0][list(X.columns).index("female")], 3))
    # 誰が崩すか: 1号艇が負けたときの勝った艇の分布
    lost = r[r["b1_win"] == 0]
    tab = pd.crosstab(lost["female"].map({True: "女子戦", False: "それ以外"}), lost["winner"].astype(int), normalize="index").round(3) * 100
    print("1号艇が負けたレースの勝った艇（%）\n", tab.to_string())
    yr = r.assign(y=r["d"].dt.year).groupby(["y", "female"])["b1_win"].mean().unstack().round(3) * 100
    print("年ごとの1号艇の1着率（%）\n", yr.to_string())
    out["winner_when_b1_lost_pct"] = {k: {int(b): float(v) for b, v in row.items()} for k, row in tab.iterrows()}
    out["b1_win_by_year_pct"] = {int(y): {"female": float(row[True]), "others": float(row[False])} for y, row in yr.iterrows()}
    json.dump(out, open(f"{OUT_DIR}/joshi-stats.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
