"""段1c: 選びの期（〜2022）の条件の水準ごとのレース数と、型 × 形の組の数（結果は読まない）。"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from stage1c_common import *

T = load_race_table(True)
top, p1 = model_top(T)
cuts = make_cuts(T, p1)
A = make_axes(T, p1, cuts)
print("レース", len(T), "年", T["year"].value_counts().sort_index().to_dict(), "モデルあり", int((top[:, 0] >= 0).sum()))
print("cuts", {k: [round(x, 3) for x in v] for k, v in cuts.items()})
for ax in GATE_AXES + DESC_AXES[:2]:
    codes, labs = A[ax]
    print(ax, {labs[i]: int((codes == i).sum()) for i in range(len(labs))}, "欠け", int((codes < 0).sum()))
for t in ("M5", "M10", "M20"):
    N = int(t[1:])
    print(t, {s: round(float(np.mean([SHAPES[s][top[i, :N]].sum() > 0 for i in range(0, len(T), 50) if top[i, 0] >= 0])), 3) for s in SHAPES})
