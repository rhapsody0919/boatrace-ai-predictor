"""族4（行動の偏り）の材料づくり: races.json（探索期 2019-04〜2023）と本体の期を配列にして置く。確認期は読まない（捨てる）。
  <venv>/bin/python scripts/analysis/zero-base/behavior_prep.py
"""
import json, os, pickle
import numpy as np
import pandas as pd

OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
DST = os.path.expanduser("~/.config/ryujin/private/ai-prediction/zero-base/behavior")
CLS = {"A1": 4, "A2": 3, "B1": 2, "B2": 1}


def load(path, lo, hi):
    out = []
    for x in json.load(open(path)):
        if lo <= x["d"] <= hi:
            out.append(x)
    return out


def table(rs):
    n = len(rs)
    fo = np.full((n, 6), 0)
    for i, x in enumerate(rs):
        f = x["fo"] or []
        f = [0 if a is None else a for a in f]
        fo[i, :len(f)] = f
    df = pd.DataFrame({
        "race_id": [x["race_id"] for x in rs], "d": pd.to_datetime([x["d"] for x in rs]),
        "v": [x["v"] for x in rs], "rn": [x["rn"] for x in rs], "g": [x["g"] for x in rs],
        "sd": [x["sd"] for x in rs], "fd": [bool(x["fd"]) for x in rs], "fg": [x["fg"] for x in rs],
        "dh": [bool(x["dh"]) for x in rs], "rf": [bool(x["rf"]) for x in rs],
        "pw": [x["pw"] for x in rs], "p3": [x["p3"] for x in rs], "p3f": [x["p3f"] for x in rs], "c3": [x["c3"] for x in rs],
    })
    for k in range(6):
        df[f"fo{k}"] = fo[:, k]
    nwr = np.array([[0 if a is None else a for a in x["nwr"]] for x in rs], dtype=float)
    rid = np.array([[0 if a is None else a for a in x["rid"]] for x in rs])
    return df, nwr, rid


def main():
    fem = set()
    for y in range(2019, 2027):
        for r in json.load(open(f"{OUT}/racers-{y}.json"))["rows"]:
            if r["in_female"]:
                fem.add(int(r["racer_id"]))
    expl = load(f"{OUT}/races.json", "2019-04-01", "2023-12-31")  # 探索の期だけ。2024-01 以降は捨てる
    df, nwr, rid = table(expl)
    pickle.dump({"df": df, "nwr": nwr, "rid": rid, "fem": fem}, open(f"{DST}/explore.pkl", "wb"))
    print("探索", len(df), df["d"].min(), df["d"].max())
    main_ = load(f"{OUT}/main-2025-12-03-2026-12-05.json", "2025-12-03", "2026-12-05")
    df2, nwr2, rid2 = table(main_)
    pickle.dump({"df": df2, "nwr": nwr2, "rid": rid2, "fem": fem}, open(f"{DST}/main.pkl", "wb"))
    print("本体", len(df2))


main()
