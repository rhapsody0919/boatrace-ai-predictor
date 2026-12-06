"""1号艇の1着率の集合 S と F の差を、24会場×1号艇の級で測る（definition-unify inventory.md §7 の 8a・部品化 E-12）。

思考アシスト「堅い？荒れる？」の1着のバーと会場の特徴シートの型は S（展開シナリオの母集団 tab3_ok）で数え、
注意度・軸の箱は F で数える。S→F に寄せる前（E-13）に、差の大きさと型の判定が変わる会場の数を1回測る。

- F: 6艇・1着が1艇・1〜3着に返還艇なし・欠場なし。1号艇の F・L は「1着でない」に数える（inventory.md §3 の F）
- S: F に加え、返還艇が1艇も居ない・6艇の進入コースが分かる・2着3着あり（v16_pool.build_races の tab3_ok）
- 型の判定: 会場の率を同じ集合の全国の率と比べ、Wilson の95%が全国と重ならないときだけ high・low
  （src/pure/predictionAssistScope.js の baseVerdict と同じ式）

入力は export_pool.js の CSV（本番の読み取りなので人が回す。AGENTS 安全の2）。
  python scripts/ml/analogy/b1_win_s_vs_f.py --out data/analysis/definition-unify/b1-win-s-vs-f.json [--since 2025-12-03]
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import pandas as pd

import v16_pool as P

CLASSES = ("A1", "A2", "B1", "B2")
Z = 1.959963984540054


def wilson(k: int, n: int) -> tuple[float, float]:
    """Wilson の95%（src/pure/wilson.js と同じ式）"""
    p = k / n
    den = 1 + Z * Z / n
    mid = (p + Z * Z / (2 * n)) / den
    half = Z * math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n)) / den
    return mid - half, mid + half


def verdict(k: int, n: int, base: float) -> str | None:
    if n == 0:
        return None
    lo, hi = wilson(k, n)
    return "low" if base > hi else "high" if base < lo else "unclear"


def tag_sets(races: pd.DataFrame, b1_cls: pd.Series) -> pd.DataFrame:
    """build_races の行に F・S・1号艇の1着・1号艇の級を付ける"""
    r = races.set_index("race_id")
    f_ok = (r["n_boats"] == 6) & ~r["has_absent"] & ~r["returned_top3"] & (r["n_win"] == 1)
    return pd.DataFrame({
        "venue_code": r["venue_code"].astype(int),
        "cls": b1_cls.reindex(r.index),
        "b1_win": r["rank1"].eq(1).fillna(False).astype(bool),
        "F": f_ok.astype(bool),
        "S": r["tab3_ok"].astype(bool),
    })


def _cell(g: pd.DataFrame, set_name: str) -> tuple[int, int]:
    m = g[set_name]
    return int(g.loc[m, "b1_win"].sum()), int(m.sum())


def compare(t: pd.DataFrame) -> dict:
    """会場ごと（級を問わない）と会場×級ごとに、S と F の率・差・型の判定"""
    nat = {s: _cell(t, s) for s in ("F", "S")}
    nat_cls = {c: {s: _cell(t[t["cls"] == c], s) for s in ("F", "S")} for c in CLASSES}

    def row(g: pd.DataFrame, base: dict) -> dict:
        out = {}
        for s in ("F", "S"):
            k, n = _cell(g, s)
            bk, bn = base[s]
            out[s] = {"k": k, "n": n, "rate": k / n if n else None,
                      "verdict": verdict(k, n, bk / bn) if bn else None}
        f, s_ = out["F"]["rate"], out["S"]["rate"]
        out["diff_pt"] = round((s_ - f) * 100, 2) if f is not None and s_ is not None else None
        out["verdict_changed"] = out["F"]["verdict"] != out["S"]["verdict"]
        return out

    venues = {}
    for v, g in t.groupby("venue_code"):
        venues[int(v)] = {"all": row(g, nat),
                          **{c: row(g[g["cls"] == c], nat_cls[c]) for c in CLASSES}}
    diffs = [x["all"]["diff_pt"] for x in venues.values() if x["all"]["diff_pt"] is not None]
    return {
        "national": {s: {"k": k, "n": n, "rate": k / n if n else None} for s, (k, n) in nat.items()},
        "venues": venues,
        "summary": {
            "venues_verdict_changed_all": sum(x["all"]["verdict_changed"] for x in venues.values()),
            "cells_verdict_changed_by_class": sum(x[c]["verdict_changed"] for x in venues.values() for c in CLASSES),
            "diff_pt_min": min(diffs) if diffs else None,
            "diff_pt_max": max(diffs) if diffs else None,
        },
    }


def b1_class(boats: pd.DataFrame) -> pd.Series:
    b1 = boats[boats["boat_number"] == 1].drop_duplicates("race_id")
    return b1.set_index("race_id")["cls"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", type=Path, default=P.D)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--since", default=None, help="YYYY-MM-DD 以降のレースだけ（既定は全部）")
    a = ap.parse_args()
    parts = [P.load_kb_boats(a.src), P.load_main_boats(a.src)]
    boats = pd.concat([b for b, _ in parts], ignore_index=True)
    races = pd.concat([P.build_races(b, r) for b, r in parts], ignore_index=True)
    if a.since:
        races = races[pd.to_datetime(races["race_date"]) >= pd.Timestamp(a.since)]
    result = compare(tag_sets(races, b1_class(boats)))
    result["meta"] = {"since": a.since, "races": int(len(races))}
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps(result["summary"], ensure_ascii=False))


if __name__ == "__main__":
    main()
