#!/usr/bin/env python3
"""K・B の写しから1艇1行の表を作る（事前登録 docs/design/course-grid-six-boats/analysis/wall-course23-prereg.md。x-axes-sashi-makuri の写し）。本番 DB には繋がない。

  python3 -I scripts/analysis/wall-course23/extract-runs.py <写し parsed/> <work_dir>

出力 work_dir/runs.pkl: date・venue・rn・race_key・boat・racer_id・course・rank・st・technique・cls・nwr・motor2・ex_rank・race_ok
race_ok: 6艇の K の行がそろい、F・出遅れの艇が無く、1着の艇がいる（事前登録の「外すレース」）
"""
import sys, os, gzip, json
import numpy as np, pandas as pd

SRC, W = sys.argv[1], sys.argv[2]
FROM = "2020-02-01"
os.makedirs(W, exist_ok=True)
rows = []
for m in sorted(os.listdir(SRC)):
    d = os.path.join(SRC, m)
    if not os.path.isdir(d): continue
    for f in sorted(os.listdir(d)):
        if not f.endswith(".json.gz"): continue
        day = json.load(gzip.open(os.path.join(d, f)))
        if day["date"] < FROM: continue
        bmap = {}
        for v in (day.get("b") or {}).get("venues", []):
            for r in v.get("races", []):
                for e in r.get("entries", []):
                    bmap[(v["venue_code"], r["race_number"], e["boat_number"])] = e
        for v in (day.get("k") or {}).get("venues", []):
            for r in v.get("races", []):
                ks = r.get("rows") or []
                ok = (len(ks) == 6 and all(x.get("course") in range(1, 7) for x in ks) and len({x["course"] for x in ks}) == 6
                      and not any(x.get("is_flying") or x.get("is_late_start") for x in ks) and any(x.get("rank") == 1 for x in ks)
                      and all(x.get("start_timing") is not None for x in ks))
                ex = [(x.get("exhibition_time"), x["boat_number"]) for x in ks if x.get("exhibition_time")]
                ex_rank = {bn: i + 1 for i, (_, bn) in enumerate(sorted(ex))}
                key = f'{day["date"]}-{v["venue_code"]:02d}-{r["race_number"]:02d}'
                for x in ks:
                    b = bmap.get((v["venue_code"], r["race_number"], x["boat_number"]), {})
                    rows.append((day["date"], v["venue_code"], r["race_number"], key, x["boat_number"], x.get("racer_id"), x.get("course"),
                                 x.get("rank"), x.get("start_timing"), r.get("technique"), b.get("class"), b.get("national_win_rate"),
                                 b.get("motor_2rate"), ex_rank.get(x["boat_number"]), ok))
R = pd.DataFrame(rows, columns=["date", "venue", "rn", "race_key", "boat", "racer_id", "course", "rank", "st", "technique", "cls", "nwr", "motor2", "ex_rank", "race_ok"])
R["d"] = pd.to_datetime(R.date)
R.to_pickle(os.path.join(W, "runs.pkl"))
print(len(R), R.race_key.nunique(), R[R.race_ok].race_key.nunique(), R.date.min(), R.date.max())
