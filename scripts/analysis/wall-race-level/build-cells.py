#!/usr/bin/env python3
"""展開の材料「外からのまくり系の1着」の静的な表 src/data/tenkaiRaceCells.json を作り、最後の1年を除いた表で最後の1年を測る関門の結果を出す。
設計: docs/design/race-tenkai-materials/race-row.md（PR B の関門）。手順: docs/operation/race-row-table-refresh.md

  python3 -I scripts/analysis/wall-race-level/build-cells.py <work_dir（runs.pkl）> <cells_json> <gate_json>

本番 DB には繋がない。セルの定義は analyze.py の E2（枠2の級 × 枠1の級 × 枠3〜6の A1 数 0/1/2+）と同じ。
E3（うち4〜6コース）は同じ E2 のセルの中で数える（k3 ≤ k2 がセルごとに成り立つ）。レースの選び方（race_ok・6艇・級が A1〜B2）も analyze.py と同じ。
"""
import sys, os, json
import numpy as np, pandas as pd

W, OUT_CELLS, OUT_GATE = sys.argv[1], sys.argv[2], sys.argv[3]
CLS = ["A1", "A2", "B1", "B2"]
MK = {"まくり", "まくり差し"}
MIN_N = 300
WINDOW_DAYS = 3 * 365
R = pd.read_pickle(os.path.join(W, "runs.pkl"))
R = R[R.race_ok & R.course.notna() & R.cls.isin(CLS)].copy()
R["g"] = R.cls.map({c: i for i, c in enumerate(CLS)})
R["course"] = R.course.astype(int)
cnt = R.groupby("race_key").size()
R = R[R.race_key.isin(cnt[cnt == 6].index)].sort_values(["race_key", "boat"])
G = R.g.values.reshape(-1, 6)
meta = R.groupby("race_key", sort=True).agg(d=("d", "first"), tech=("technique", "first")).join(R[R["rank"] == 1].groupby("race_key").agg(wc=("course", "min"))).loc[R.race_key.values[::6]]
assert meta.wc.notna().all()
d = meta.d.values
wc = meta.wc.values.astype(int)
mk = np.isin(meta.tech.values, list(MK))
E2, E3 = (wc >= 3) & mk, (wc >= 4) & mk
key = (G[:, 1] * 4 + G[:, 0]) * 3 + np.minimum((G[:, 2:] == 0).sum(1), 2)   # 枠2の級・枠1の級・枠3〜6の A1 数


def cell_name(k):
    return f"{CLS[k // 12]}|{CLS[(k // 3) % 4]}|{k % 3}"


def table(mask):
    n = np.bincount(key[mask], minlength=48)
    return n, np.bincount(key[mask & E2], minlength=48), np.bincount(key[mask & E3], minlength=48)


def slope(y, p):
    x = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))
    X = np.column_stack([np.ones(len(x)), x]); w = np.array([0.0, 1.0])
    for _ in range(25):
        q = 1 / (1 + np.exp(-X @ w)); s = np.linalg.solve((X * (q * (1 - q))[:, None]).T @ X + 1e-9 * np.eye(2), X.T @ (y - q)); w += s
        if np.abs(s).max() < 1e-8: break
    return float(w[1])


def measure(tab, mask):
    """tab で mask のレースを測る。N<300 のセルは画面に出さないので外す（外した割合も書く）"""
    n, k2, k3 = tab
    ok = mask & (n[key] >= MIN_N)
    out = dict(races=int(mask.sum()), shown_share=float(ok.sum() / mask.sum()))
    for name, y_all, kk in (("E2", E2, k2), ("E3", E3, k3)):
        y = y_all[ok].astype(float); p = (kk[key] / np.maximum(n[key], 1))[ok]
        o = np.argsort(p, kind="stable"); gs = np.array_split(o, 10)
        out[name] = dict(pred_mean=float(p.mean()), actual=float(y.mean()), diff_pt=float((p.mean() - y.mean()) * 100),
                         ece_pt=float(np.mean([abs(p[g].mean() - y[g].mean()) for g in gs]) * 100), slope=slope(y, p),
                         deciles=[[float(p[g].mean()), float(y[g].mean())] for g in gs])
    return out


def spread(tab, mask):
    """全体の率と比べて差が出るレースの割合（画面で差が無い段をどう扱うかの材料）。表示するレース（N≥300）の中で。"""
    n, k2, k3 = tab
    ok = mask & (n[key] >= MIN_N)
    out = {}
    for name, kk in (("E2", k2), ("E3", k3)):
        base = kk.sum() / n.sum(); N = n[key][ok]; p = (kk[key] / np.maximum(n[key], 1))[ok]
        se = np.sqrt(base * (1 - base) / N)   # 全体の率を真とした二項の標準誤差（セルの n が大きいので近似で足りる）
        gap = np.abs(p - base) * 100
        out[name] = dict(base_pct=float(base * 100), p_cell_min=float(p.min() * 100), p_cell_max=float(p.max() * 100),
                         share_gap_ge_1pt=float((gap >= 1).mean()), share_gap_ge_2pt=float((gap >= 2).mean()), share_gap_ge_5pt=float((gap >= 5).mean()),
                         share_outside_2se=float((np.abs(p - base) > 2 * se).mean()))
    return out


last = d.max(); cut = last - np.timedelta64(365, "D")
past_all = d < cut
past_3y = (d < cut) & (d >= cut - np.timedelta64(3 * 365, "D"))
win = d >= last - np.timedelta64(WINDOW_DAYS, "D")   # 画面の表の窓。関門で全期間と直近3年を比べ、較正の良い直近3年を採った
final = table(win)
gate = dict(note="最後の1年を除いた表で最後の1年を測る（race-row.md PR B の関門）", asOf=str(pd.Timestamp(last).date()), table_from=str(pd.Timestamp(d[win].min()).date()), cut=str(pd.Timestamp(cut).date()), min_n=MIN_N,
            holdout_all_period=measure(table(past_all), ~past_all), holdout_last3y=measure(table(past_3y), ~past_all),
            spread_final_table_last_year=spread(final, ~past_all), spread_final_table_window=spread(final, win),
            cells_below_min_n=dict(E2=int((final[0] < MIN_N).sum()), total=48), k3_le_k2_all_cells=bool((final[2] <= final[1]).all()))
open(OUT_GATE, "w").write("{\n" + ",\n".join(f'"{k}": {json.dumps(v, ensure_ascii=False)}' for k, v in gate.items()) + "\n}\n")   # 項目ごとに1行（差分を小さくする）
n, k2, k3 = final
lines = [f'  "{cell_name(k)}": [{n[k]}, {k2[k]}, {k3[k]}]' for k in range(48)]
head = f'"asOf": "{pd.Timestamp(last).date()}", "from": "{pd.Timestamp(d[win].min()).date()}", "minN": {MIN_N}, "total": [{int(n.sum())}, {int(k2.sum())}, {int(k3.sum())}]'
open(OUT_CELLS, "w").write("{\n" + head + ',\n"cells": {\n' + ",\n".join(lines) + "\n}\n}\n")
print(head)
for name in ("holdout_all_period", "holdout_last3y"):
    for e in ("E2", "E3"):
        m = gate[name][e]; print(name, e, f'pred {m["pred_mean"]*100:.2f} actual {m["actual"]*100:.2f} diff {m["diff_pt"]:+.2f}pt ece {m["ece_pt"]:.2f}pt slope {m["slope"]:.2f} shown {gate[name]["shown_share"]*100:.1f}%')
print(json.dumps(gate["spread_final_table_last_year"], ensure_ascii=False))
