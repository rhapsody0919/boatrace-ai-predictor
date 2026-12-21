"""金の枠の効き目（scripts/analysis/gold-best-of-six-extra/analyze_valued.py）: 期待を「値のある艇の艇番の率」に替えた測り直し（in-db-result.md の ci1v と同じ考え方）。
入力: rows_extra.pkl。出力: <out>/result_valued.json
- e0_all: 全艇の艇番の率（学習の期間）= analyze.py の base0 と同じ
- e0_v:   値のある艇だけの艇番の率（学習の期間）  <- 判定に使う
- e0_vte: 値のある艇だけの艇番の率（試す期間。in-db-summary.sql の e1v と同じ作り）  <- 感度
"""
import sys, os, json
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import gold_flags, excess  # noqa: E402
from indicators import INDICATORS  # noqa: E402

rows = pd.read_pickle(sys.argv[1])
OUT = sys.argv[2]
SPLITS = [
    ["main", ["2024-10-01", "2025-09-30"], ["2025-10-01", "2026-09-30"]],
    ["replicate", ["2023-10-01", "2024-09-30"], ["2024-10-01", "2025-09-30"]],
]


def period(a, b):
    df = rows[(rows.race_date >= a) & (rows.race_date <= b)]
    ok = df.win_rate.notna().groupby(df.race_id).transform("all")
    return df[ok]


res = dict()
for split, trp, tep in SPLITS:
    tr, te = period(*trp), period(*tep)
    for ind in INDICATORS:
        col = ind["col"]
        dg = list(ind.values())[4]
        flag = gold_flags(te, col, ind["dir"], dg).values
        has_tr, has_te = tr[col].notna(), te[col].notna()
        r = dict(valued_share_test=round(float(has_te.mean()), 4), n_gold=int(flag.sum()),
                 boat1_share=round(float((te.boat_number.values[flag] == 1).mean()), 4))
        for t in ["win", "top3"]:
            e_all = te.boat_number.map(tr.groupby("boat_number")[t].mean()).values
            e_v = te.boat_number.map(tr[has_tr].groupby("boat_number")[t].mean()).values
            e_vte = te.boat_number.map(te[has_te].groupby("boat_number")[t].mean()).values
            r[t] = dict(e0_all=excess(te, flag, e_all, t), e0_v=excess(te, flag, e_v, t),
                        e0_vte=excess(te, flag, e_vte, t),
                        valued_boat_rate_test=[round(x, 4) for x in te[has_te].groupby("boat_number")[t].mean().tolist()],
                        all_boat_rate_test=[round(x, 4) for x in te.groupby("boat_number")[t].mean().tolist()])
        res.setdefault(ind["key"], dict(label=ind["label"]))[split] = r
        print(split, ind["key"], r["win"]["e0_all"]["excess"], r["win"]["e0_v"]["excess"], r["win"]["e0_v"]["ci95"], flush=True)
json.dump(dict(splits=SPLITS, indicators=res), open(OUT + "/result_valued.json", "w"), ensure_ascii=False, separators=(",", ":"))
