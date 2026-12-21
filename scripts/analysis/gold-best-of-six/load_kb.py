"""金の枠（6艇の最良）の効き目の検証: 公式の K（成績）・B（番組表）ファイルの写しを選手×走の表にする（scripts/analysis/gold-best-of-six/load_kb.py）。
入力: ~/boatrace-archive-backup/kb-archive/parsed/*/kb-*.json.gz（kb-day/v1。k-course-st-rest-days/load_kb.py と同じ置き場。手元の写しで、本番 DB には繋がない）
出力: <out>/runs.pkl
使い方: python3 -I load_kb.py <kb-archive の場所> <出力の場所>
k-course-st-rest-days/load_kb.py に、出走表の当地勝率・当地2連率・ボート2連率・体重・今節の成績（B）と展示タイム・単勝の払戻・モーター番号（K）を足した物
"""
import sys, os, gzip, json, glob
import pandas as pd

ROOT = os.path.expanduser(sys.argv[1])
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)
recs = []
for f in sorted(glob.glob(f"{ROOT}/parsed/*/kb-*.json.gz")):
    j = json.load(gzip.open(f))
    date = j["date"]
    bmap = {}
    for v in (j.get("b") or {}).get("venues", []):
        for r in v["races"]:
            for e in r.get("entries", []):
                bmap[(v["venue_code"], r["race_number"], e["boat_number"])] = e
    for v in (j.get("k") or {}).get("venues", []):
        for r in v["races"]:
            # 単勝の払戻（同着なら艇ごと）。100円あたりの円
            win_pay = {}
            for pz in r.get("payouts") or []:
                if pz.get("kind") == "win" and str(pz.get("combo") or "").isdigit():
                    win_pay[int(pz["combo"])] = pz.get("amount")
            for x in r["rows"]:
                fr = x.get("finish_raw") or ""
                if fr.startswith("K"):  # 欠場（走っていない）は外す
                    continue
                e = bmap.get((v["venue_code"], r["race_number"], x["boat_number"]), {})
                recs.append((
                    date, v["venue_code"], r["race_number"], v.get("series_day"), r.get("stage"),
                    x["boat_number"], x.get("racer_id"), x.get("course"), x.get("start_timing"),
                    bool(x.get("is_flying")), bool(x.get("is_late_start")), x.get("rank"), fr,
                    x.get("exhibition_time"),
                    e.get("class"), e.get("weight"), e.get("national_win_rate"), e.get("national_2rate"),
                    e.get("local_win_rate"), e.get("local_2rate"), e.get("motor_2rate"), e.get("boat_2rate"),
                    e.get("series_results_raw"), win_pay.get(x["boat_number"]), x.get("motor_number"),
                ))
cols = ["race_date", "venue_code", "race_number", "series_day", "stage", "boat_number", "racer_id", "course",
        "start_timing", "is_flying", "is_late_start", "rank", "finish_raw", "exhibition_time", "grade", "weight",
        "win_rate", "global_2rate", "local_win_rate", "local_2rate", "motor_2rate", "boat_2rate", "series_raw", "win_payout", "motor_number"]
d = pd.DataFrame(recs, columns=cols)
d.to_pickle(f"{OUT}/runs.pkl")
print("runs", len(d), d.race_date.min(), d.race_date.max(),
      "B matched", round(d.win_rate.notna().mean(), 4), "exhibition", round(d.exhibition_time.notna().mean(), 4))
