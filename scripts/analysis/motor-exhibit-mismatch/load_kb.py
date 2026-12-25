"""K・B の写しを艇×走の表にする（モーター×展示の食い違いの検証）。
使い方: python -I load_kb.py <kb-archive の場所> <出力 pkl>"""
import sys, os, gzip, json, glob
import pandas as pd
ROOT, OUT = os.path.expanduser(sys.argv[1]), sys.argv[2]
recs = []
for f in sorted(glob.glob(f"{ROOT}/parsed/*/kb-*.json.gz")):
    j = json.load(gzip.open(f)); date = j["date"]
    bmap = {}
    for v in (j.get("b") or {}).get("venues", []):
        for r in v["races"]:
            for e in r.get("entries", []):
                bmap[(v["venue_code"], r["race_number"], e["boat_number"])] = e
    for v in (j.get("k") or {}).get("venues", []):
        for r in v["races"]:
            for x in r["rows"]:
                e = bmap.get((v["venue_code"], r["race_number"], x["boat_number"]), {})
                recs.append((date, v["venue_code"], r["race_number"], r.get("stage"), x["boat_number"], x.get("racer_id"),
                    x.get("course"), x.get("rank"), x.get("finish_raw") or "", x.get("exhibition_time"),
                    x.get("motor_number"), x.get("boat_id"), e.get("class"), e.get("national_win_rate"),
                    e.get("motor_2rate"), e.get("boat_2rate"), e.get("motor_number"), e.get("boat_id")))
cols = ["race_date","venue_code","race_number","stage","boat_number","racer_id","course","rank","finish_raw","ex_time",
        "motor_number","boat_id","grade","win_rate","motor_2rate","boat_2rate","b_motor_number","b_boat_id"]
d = pd.DataFrame(recs, columns=cols)
d.to_pickle(OUT)
print("rows", len(d), d.race_date.min(), d.race_date.max())
