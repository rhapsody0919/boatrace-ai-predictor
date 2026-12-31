"""
2〜6コースの1着の割合を、展示タイムがレースで1位の艇とほかの艇で数える（全国、素の値）。
入力は手元の書き出し data/ml/analogy/（K ファイル由来の kb_boats.csv・kb_races.csv、git には入らない）。
条件: 6艇そろい、展示タイム（6.0〜8.0秒）・進入・着順があり、F と L の無いレース。同タイムの1位は全部1位。
使い方: python3 -I scripts/analysis/exhibition-rank-first-place.py [書き出しのフォルダ]
"""
import collections
import csv
import json
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "data", "ml", "analogy")
OUT = os.path.join(ROOT, "data", "analysis", "exhibition-rank-first-place.json")


def rows(name):
    with open(os.path.join(SRC, name), newline="", encoding="utf-8") as f:
        yield from csv.DictReader(f)


def main():
    date = {r["race_id"]: r["race_date"] for r in rows("kb_races.csv")}
    races = collections.defaultdict(list)
    for r in rows("kb_boats.csv"):
        races[r["race_id"]].append(r)

    count = collections.Counter()
    days = []
    for race_id, boats in races.items():
        if len(boats) != 6:
            continue
        try:
            times = [float(b["exhibition_time"]) for b in boats]
            course = [int(float(b["course"])) for b in boats]
            finish = [int(float(b["finish_rank"])) for b in boats]
        except ValueError:
            continue
        flagged = any(b[k].lower() in ("1", "true", "t") for b in boats for k in ("is_flying", "is_late_start"))
        if sorted(finish) != [1, 2, 3, 4, 5, 6] or flagged or any(not 6.0 <= t <= 8.0 for t in times):
            continue
        count["races"] += 1
        days.append(date[race_id])
        best = min(times)
        for t, c, f in zip(times, course, finish):
            if c >= 2:
                group = "first" if t == best else "rest"
                count[group + "_n"] += 1
                count[group + "_win"] += f == 1

    result = {
        "period": {"from": min(days), "to": max(days)},
        "races": count["races"],
        "courses": "2-6",
        "exhibitionFirst": {"n": count["first_n"], "win": count["first_win"]},
        "others": {"n": count["rest_n"], "win": count["rest_win"]},
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for key in ("exhibitionFirst", "others"):
        print(key, result[key], round(100 * result[key]["win"] / result[key]["n"], 2))


main()
