"""金の枠（6艇の最良）の効き目の検証: 指標ごとに「6艇の中の1位（金）の艇は、偶然の幅を超えて1着・3連対が多いか」を見る（scripts/analysis/gold-best-of-six-extra/analyze.py。gold-best-of-six/analyze.py と同じ中身の写し）。
入力: <work>/rows.pkl（prep.py）。出力: <out>/result.json
問いの形（取りまとめ 2026-12-07）: 金が示す「6艇の中の1位」に意味があるか。値が効くかでなく、1位の印を見る
- 基準0: 艇番だけ。金の艇の実際の率 − 艇番から期待される率（ファンが艇番から既に分かる分を引く）
- 基準1: 艇番＋全国勝率（出走表で一番使われる事実）。これで0なら、その金は全国勝率の金の言い換え
- 基準2: 艇番＋その指標の値そのもの。これで0なら、1位の印は値の大小以上のことを言っていない（値を出せば足りる）
審査（data-scientist、2026-12-07）の後に、基準0の感度（試す期間の艇番の率）・全国勝率の順位のダミーを足した基準1b・金の艇の艇番の分け方・全国勝率の金と重なる割合を足した
基準のモデルは学習の期間で当て、試す期間の金の艇で (実際 − 期待) を測る。区間は日ごとに引き直すブートストラップ 1,000回
"""
import sys, os, json
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import gold_flags, fit_logit, predict_logit, design, excess  # noqa: E402
from indicators import INDICATORS, hidden_mask  # noqa: E402

rows = pd.read_pickle(sys.argv[1])
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)

SPLITS = {
    "main": {"train": ("2024-10-01", "2025-09-30"), "test": ("2025-10-01", "2026-09-30")},
    "replicate": {"train": ("2023-10-01", "2024-09-30"), "test": ("2024-10-01", "2025-09-30")},
}
TARGETS = ["win", "top3"]


def period(df, a, b):
    return df[(df.race_date >= a) & (df.race_date <= b)]


def run_indicator(ind, split):
    col = ind["col"]
    tr = period(rows, *SPLITS[split]["train"])
    te = period(rows, *SPLITS[split]["test"])
    # 出走表の全国勝率が6艇ともそろうレースだけ（基準1のため）。指標の値の無い艇は比べない（画面と同じ）
    def full(df):
        ok = df.win_rate.notna().groupby(df.race_id).transform("all")
        return df[ok].copy()
    tr_f, te_f = full(tr), full(te)
    out = {"races_test": int(te_f.race_id.nunique()), "races_test_all": int(te.race_id.nunique())}
    flag = gold_flags(te_f, col, ind["dir"], ind["digits"], hidden_mask(te_f, ind["hidden"])).values
    out["races_with_gold"] = int(te_f.race_id[flag].nunique())
    out["gold_per_race_with_gold"] = round(flag.sum() / max(out["races_with_gold"], 1), 3)
    # 審査（2026-12-07）で足した読み: 金の艇の艇番の分け方、全国勝率の金と重なる割合
    bn = te_f.boat_number.values[flag]
    out["gold_boat_share"] = [round(x, 4) for x in (np.bincount(bn, minlength=7)[1:] / max(len(bn), 1))]
    wr_gold = gold_flags(te_f, "win_rate", "max", 2).values
    out["overlap_with_winrate_gold"] = round((flag & wr_gold).sum() / max(flag.sum(), 1), 4)
    # 全国勝率のレース内の順位（1〜6、同値は小さい方）のダミー。基準1を直線の全国勝率だけに頼らないための感度
    for df in (tr_f, te_f):
        rk = df.groupby("race_id").win_rate.rank(ascending=False, method="min")
        for k in range(2, 7):
            df[f"wr_rank{k}"] = (rk == k).astype(float)
    rank_feats = [f"wr_rank{k}" for k in range(2, 7)]
    for t in TARGETS:
        res = {"raw": {"gold": round(te_f[t].values[flag].mean(), 4), "other": round(te_f[t].values[~flag].mean(), 4)}}
        # 基準0の感度: 艇番の率を試す期間そのもので引く（学習と試すの間で艇番の率が動く分を除く）
        p_te = te_f.groupby("boat_number")[t].mean()
        res["base0_boat_testrate"] = excess(te_f, flag, te_f.boat_number.map(p_te).values, t)
        # 全国勝率の金と重ならない金の艇だけ（試す期間の艇番の率で引く）
        nw = flag & ~wr_gold
        res["base0_testrate_not_winrate_gold"] = excess(te_f, nw, te_f.boat_number.map(p_te).values, t) if nw.sum() > 0 else None
        if col != "win_rate":
            b = fit_logit(np.column_stack([design(tr_f, ["win_rate"]), tr_f[rank_feats].values]), tr_f[t].values)
            e = predict_logit(b, np.column_stack([design(te_f, ["win_rate"]), te_f[rank_feats].values]))
            res["base1b_boat_winrate_rank"] = excess(te_f, flag, e, t)
        if col == "wr_delta":
            # 平均への回帰の確かめ: 90日前の勝率も基準に足して、差が0に寄るか
            b = fit_logit(design(tr_f, ["win_rate", "wr_prev"]), tr_f[t].values)
            res["base3_boat_winrate_wrprev"] = excess(te_f, flag, predict_logit(b, design(te_f, ["win_rate", "wr_prev"])), t)
        for name, feats in [("base0_boat", []), ("base1_boat_winrate", ["win_rate"]), ("base2_boat_value", [col])]:
            if name == "base1_boat_winrate" and col == "win_rate":
                res[name] = None  # 全国勝率そのものは基準2と同じ
                continue
            b = fit_logit(design(tr_f, feats), tr_f[t].values)
            e = predict_logit(b, design(te_f, feats))
            res[name] = excess(te_f, flag, e, t)
        out[t] = res
    return out


result = {"splits": SPLITS, "indicators": {}}
for ind in INDICATORS:
    r = {k: ind[k] for k in ["label", "definition", "screens", "dir", "digits", "hidden"]}
    for s in SPLITS:
        r[s] = run_indicator(ind, s)
    result["indicators"][ind["key"]] = r
    m = r["main"]
    print(ind["key"], m["races_test"], "win", m["win"]["base0_boat"]["excess"], m["win"]["base0_boat"]["ci95"],
          "b1", (m["win"]["base1_boat_winrate"] or {}).get("excess"), "b2", m["win"]["base2_boat_value"]["excess"], flush=True)
with open(f"{OUT}/result.json", "w") as f:
    json.dump(result, f, ensure_ascii=False, separators=(",", ":"))  # 1行に詰める（PR の行数を抑える）
