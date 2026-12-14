"""金の枠（6艇の最良）の効き目の検証: result.json に判定の線（docs/design/gold-best-of-six/prereg.md）を当てて表にする（scripts/analysis/gold-best-of-six-extra/summarize.py。gold-best-of-six/summarize.py と同じ中身の写し）。
入力: result.json（analyze.py）。出力: 標準出力に Markdown の表2つ、verdict.json
- 主の線（事前に決めた）: 1着か3連対で、基準0の差が z ≥ 3.21（Bonferroni、38検定）かつ再現で同じ向き・区間が0を外す
- 副の線（結果を見た後に足した。prereg.md の追記）: 1着で基準0の差の 95% 区間の下端が 2pt 以上（主・再現とも）、かつ金の艇の1号艇が8割未満
"""
import sys, json

R = json.load(open(sys.argv[1]))
OUT = sys.argv[2]
Z_LINE = 3.21
HALF_LINE = 0.02  # 目安（根拠なし）
LOW_LINE = 0.02  # 目安（根拠なし）。prereg の 2pt をそのまま使う
BOAT1_LINE = 0.8  # 目安（根拠なし）


def pt(x):
    return "—" if x is None else f"{x * 100:+.1f}"


def ci(c):
    return f"[{c[0] * 100:+.1f}, {c[1] * 100:+.1f}]"


def primary(ind):
    hits = []
    for t, name in [("win", "1着"), ("top3", "3連対")]:
        m, r = ind["main"][t]["base0_boat"], ind["replicate"][t]["base0_boat"]
        z = m["excess"] / m["boot_sd"] if m["boot_sd"] else 0
        if z >= Z_LINE and m["excess"] > 0 and r["ci95"][0] > 0:
            hits.append(name)
    if hits:
        return "効く（" + "・".join(hits) + "）"
    m = ind["main"]
    half = max((m[t]["base0_boat"]["ci95"][1] - m[t]["base0_boat"]["ci95"][0]) / 2 for t in ["win", "top3"])
    return "効かない" if half <= HALF_LINE else "母数不足"


def secondary(ind):
    lows = [ind[s]["win"]["base0_boat"]["ci95"][0] for s in ["main", "replicate"]]
    boat1 = ind["main"]["gold_boat_share"][0]
    if boat1 >= BOAT1_LINE:
        return "外す（1号艇の言い換え）"
    if min(lows) >= LOW_LINE:
        return "金を付ける"
    return "外す（差の下端 2pt 未満）"


def reading(ind):
    m = ind["main"]
    notes = []
    b1w, b1t = m["win"]["base1_boat_winrate"], m["top3"]["base1_boat_winrate"]
    if b1w is not None:
        if b1w["ci95"][1] < 0:
            notes.append("全国勝率が同じなら金の艇の方が1着が少ない")
        elif b1w["ci95"][0] <= 0 or (b1t and b1t["ci95"][0] <= 0):
            notes.append("1着か3連対で、全国勝率の金を見れば足りる")
    b2w = m["win"]["base2_boat_value"]
    if b2w["ci95"][0] <= 0 <= b2w["ci95"][1]:
        notes.append("金は値の大小を正しく指す（1位であること自体の上積みは無い）")
    return notes


verdicts = {}
rows = []
for key, ind in R["indicators"].items():
    m = ind["main"]
    v1, v2, notes = primary(ind), secondary(ind), reading(ind)
    verdicts[key] = {"label": ind["label"], "primary": v1, "secondary": v2, "notes": notes,
                     "boat1_share": m["gold_boat_share"][0], "overlap_with_winrate_gold": m["overlap_with_winrate_gold"]}
    w, t3 = m["win"], m["top3"]
    rows.append(
        f"| {ind['label']} | {v1} | **{v2}** | {w['base0_boat']['actual'] * 100:.1f}% / {w['base0_boat']['expected'] * 100:.1f}%（{w['base0_boat']['n_gold']:,}艇） "
        f"| {pt(w['base0_boat']['excess'])} {ci(w['base0_boat']['ci95'])} | {pt(ind['replicate']['win']['base0_boat']['excess'])} {ci(ind['replicate']['win']['base0_boat']['ci95'])} "
        f"| {pt(w['base0_boat_testrate']['excess'])} | {pt((w['base1_boat_winrate'] or {}).get('excess'))} / {pt((w.get('base1b_boat_winrate_rank') or {}).get('excess'))} "
        f"| {pt(t3['base0_boat']['excess'])} / {pt((t3['base1_boat_winrate'] or {}).get('excess'))} "
        f"| {m['gold_boat_share'][0] * 100:.0f}% | {m['overlap_with_winrate_gold'] * 100:.0f}% | {'、'.join(notes) or '—'} |")
print("| 指標 | 主の線（事前） | 副の線（結果の後） | 1着: 金の艇の実際 / 艇番の期待（主） | 1着の差 艇番（主） | 同（再現） | 同（試す期間の艇番の率で） | 1着の差 +全国勝率 / +全国勝率の順位 | 3連対の差 艇番 / +全国勝率 | 金の1号艇 | 全国勝率の金と重なる | 添える読み |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|")
print("\n".join(rows))
json.dump(verdicts, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
