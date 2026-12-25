"""result.json を表にして事前登録の線で判定する。使い方: python3 -I report.py result.json"""
import sys, json
r = json.load(open(sys.argv[1]))
print("races", r["races"], "rows", r["rows"], r["period"])
def verdict(c, ts):
    lo, hi = c["ci95"]; excl = lo > 0 or hi < 0
    same = all((v > 0) == (c["excess_pt"] > 0) for v in c["halves"].values())
    tsok = ts["ci95"][1] < 0
    if not excl: return "無い"
    return "ある" if abs(c["excess_pt"]) >= 2 and same and tsok else "小さい"
for MV in ["M", "MO", "B"]:
    print(f"\n== {MV}×展示 ==")
    raw = r[f"cells_raw_{MV}xE"]
    print("生の率 (n, 1着, 2着内, 3着内):", {k: (v["n"], v["win"], v["top2"], v["top3"]) for k, v in raw.items() if k in ["上上", "上下", "下上", "下下"]})
    for y, x in r[f"interaction_{MV}xE"].items():
        ts = x["timesplit"]
        for cell in ["上下", "下上"]:
            c = x["interaction_excess"][cell]; v = x["vs_controls_only"][cell]
            print(f"{y} {cell} n={c['n']} 率{c['rate']} 主効果の和の予測{c['expected']} 上乗せ{c['excess_pt']:+} {c['ci95']} 前後{c['halves']} | そろえた条件だけとの差{v['excess_pt']:+} {v['ci95']} → {verdict(c, ts)}")
        dd = x["mismatch_上下_minus_下上"]
        print(f"{y} 上下−下上（そろえた条件だけからの残差の差）{dd['diff_pt']:+} {dd['ci95']} 前後{dd['halves']}")
        print(f"{y} 時系列 対数損失(1Rあたり, 交互作用あり−なし) {ts['per_race_logloss_diff']:+.6f} {ts['ci95']} 試すR={ts['test_races']}")
        for cell, h in x["venue_heterogeneity"].items():
            print(f"{y} 会場差 {cell} Q={h['Q']} df={h['df']} p={h['p']:.3g}")
print("\n== 主効果（その指標を除いたモデルからの残差の 上位−下位, pt）==")
for k, v in r["main_top_minus_bottom_adjusted"].items():
    print(k, {y: (z["diff_pt"], z["ci95"], z["halves"]) for y, z in v.items()})
print("\n== 生の 上位/下位 の率 [上, 下, n上, n下] ==")
for k, v in r["raw_top_bottom"].items():
    print(k, v)
