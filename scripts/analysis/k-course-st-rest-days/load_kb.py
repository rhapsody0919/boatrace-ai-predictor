"""進入コース別の平均ST・前走からの日数の検証: 公式の K（成績）・B（番組表）ファイルの写しを選手×走の表にする（scripts/analysis/k-course-st-rest-days/load_kb.py）。
入力: ~/boatrace-archive-backup/kb-archive/parsed/*/kb-*.json.gz（kb-day/v1。scripts/analysis/roughWaterTraitRuns.js と同じ置き場。手元の写しで、本番 DB には繋がない）
出力: data/analysis/k-course-st-rest-days/work/runs.pkl
使い方: python -I load_kb.py <kb-archive の場所> <runs.pkl の出力先>
なぜ data/ml/dataset.csv でないか: 2026-09-14 の書き出しは BOA-631 の直しの前で、actual_course が全て艇番の写し（実進入でない）。K ファイルは実進入（course）と ST を持つ
"""
import sys, os, gzip, json, glob, pandas as pd
ROOT = os.path.expanduser(sys.argv[1]); OUT = sys.argv[2]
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
                fr = x.get("finish_raw") or ""
                if fr.startswith("K"):  # 欠場（走っていない）は外す
                    continue
                e = bmap.get((v["venue_code"], r["race_number"], x["boat_number"]), {})
                recs.append((date, v["venue_code"], r["race_number"], v.get("series_day"), r.get("stage"), x["boat_number"], x.get("racer_id"), x.get("course"),
                             x.get("start_timing"), bool(x.get("is_flying")), bool(x.get("is_late_start")), x.get("rank"), fr,
                             e.get("class"), e.get("national_win_rate"), e.get("national_2rate"), e.get("motor_2rate")))
d = pd.DataFrame(recs, columns=["race_date", "venue_code", "race_number", "series_day", "stage", "boat_number", "racer_id", "course", "start_timing", "is_flying", "is_late_start",
                                "rank", "finish_raw", "grade", "win_rate", "global_2rate", "motor_2rate"])
d.to_pickle(OUT)
print("runs", len(d), d.race_date.min(), d.race_date.max(), "racer_id", round(d.racer_id.notna().mean(), 4), "course", round(d.course.notna().mean(), 4),
      "B matched", round(d.win_rate.notna().mean(), 4), "notWakunari", round((d.course != d.boat_number).mean(), 4))
