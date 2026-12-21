"""女子アラート（混合戦で3着内に絡みそうな女子の艇）が、艇番をそろえた普段の率と、全国勝率の単純な規則を上回るかを1回だけ測る。

事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-09/joshi-alert-prereg.md（「審査を反映した決まり」の節が優先）。
女子は racer_sex.sex=2（本番の field_gender と同じ元）。M2 の予測（2020〜2023 の期の外・確認の期・本体の期）の p3 で、混合戦の女子の艇の
2023 の上位10%（副5%）を線にし、確認の期（主）で (i) 艇番をそろえた普段の率との差、(ii) 全国勝率の上位10%（同じ件数）との差の95%の幅の下端が 0 を超えるかを見る。
本体の期は記述だけ。補正は順を保つ (a) なし (c) 混合戦の女子だけの isotonic (e) 同 Platt を 2020〜2022 で当て 2023 で選ぶ。
  <venv>/bin/python scripts/analysis/stage1-condition-search/joshi_alert.py
入力: m2/m-preds-explore.pkl・more-preds-confirm.pkl・more-preds-main.pkl・features-all.pkl と、本番の読み取り（racer_sex・race_facts.field_gender の欠け。ro-query.js のみ）。
出力: 標準出力と OUT_DIR/joshi-alert.txt・joshi-alert.json（数は repo に入れない）
"""
import json
import os
import subprocess
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.isotonic import IsotonicRegression

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitrate import auc, boot  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/m2"))
FEAT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/features-all.pkl")
ENV_FILE = os.environ["ENV_FILE"]  # .env.local の場所（必須。読むのは claude_ro の ro-query.js だけ）
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../.."))
EPS = 1e-6
PERIODS = {"確認の期": ("2024-01-01", "2025-12-02"), "本体の期": ("2025-12-03", "2026-12-05")}
LOG = []


def say(s=""):
    print(s, flush=True)
    LOG.append(s)


def ro(sql):
    r = subprocess.run(["node", f"--env-file={ENV_FILE}", "scripts/db/ro-query.js", "--json", "--limit", "5000", sql], cwd=ROOT, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"本番の読み取りに失敗: {r.stderr[-300:]}")
    d = json.loads(r.stdout)
    assert not d["truncated"], "5000行で切れた。SQL を区切る"
    return d["rows"]


def logit(p):
    p = np.clip(p, EPS, 1 - EPS)
    return np.log(p / (1 - p))


def ll(q, y):
    q = np.clip(q, EPS, 1 - EPS)
    return float(-(y * np.log(q) + (1 - y) * np.log(1 - q)).mean())


def fit_platt(x, y):
    z = logit(x)
    f = lambda th: ll(1 / (1 + np.exp(-(th[0] + th[1] * z))), y)  # noqa: E731
    th = minimize(f, np.array([0.0, 1.0]), method="BFGS").x
    return lambda q: 1 / (1 + np.exp(-(th[0] + th[1] * logit(q))))


def fit_cands(x, y):
    iso = IsotonicRegression(out_of_bounds="clip", y_min=EPS, y_max=1 - EPS).fit(x, y)
    return {"a": lambda q: np.asarray(q, float), "e": fit_platt(x, y), "c": lambda q: iso.predict(q)}


ORDER = ["a", "e", "c"]  # 単純な順（同点のとき前を選ぶ）
NAMES = {"a": "何もしない", "e": "混合戦の女子だけの Platt", "c": "混合戦の女子だけの isotonic"}


def p3_frame(pred):
    """予測 → 有効なレースの全艇の p3・着・日。全艇（5号艇・6号艇アラートとの重なり用）"""
    from remeasure_m import p3_long, valid_races
    t = pred[pred["race_id"].isin(valid_races(pred))]
    p = p3_long(t, "p_M").merge(t[["race_id", "boat", "pos", "d"]], on=["race_id", "boat"])
    p["in3"] = (p["pos"] <= 3).astype(int)
    return p


def attach(p, feat, sexmap):
    f = feat[["race_id", "boat", "rid", "fg", "nwr", "female", "v"]]
    p = p.merge(f, on=["race_id", "boat"], how="left")
    p["sex"] = p["rid"].map(sexmap)
    p["mf"] = (p["fg"] == "mixed") & (p["sex"] == 2)
    p["block"] = p["d"].dt.strftime("%Y-%m-%d") + "-" + p["v"].astype(str)
    p["nwr"] = p["nwr"].fillna(-1.0)
    return p


def aligned_diff(boat, y, a):
    """アラート艇の3着内率 − 同じ艇番の混合戦の女子の普段の率を、アラートの艇番の構成で重ねた物"""
    n = np.bincount(boat, minlength=7).astype(float)
    base = np.bincount(boat, weights=y, minlength=7) / np.maximum(n, 1)
    k = a.sum()
    if k == 0:
        return np.nan
    return y[a].mean() - (np.bincount(boat[a], minlength=7) * base).sum() / k


def rule_rate(nwr, y, k):
    """全国勝率の上位 k 艇の3着内率。同点は同点の数で割る"""
    if k <= 0:
        return np.nan
    v = np.sort(nwr)[::-1][k - 1]
    above = nwr > v
    tie = nwr == v
    w = above + tie * (k - above.sum()) / tie.sum()
    return float((w * y).sum() / k)


def two_sided(fn, blocks, n=1000):
    lo, hi = boot(fn, blocks, n)
    return float(lo), float(hi)


def evaluate(mf, line, edges, label, res, key, q):
    """mf: 混合戦の女子の艇。line: p3 の線。res[key] に書く"""
    boat, y, nwr = mf["boat"].to_numpy(), mf["in3"].to_numpy().astype(float), mf["nwr"].to_numpy()
    blocks, rblocks = mf["block"].to_numpy(), mf["rid"].to_numpy()
    p3 = mf["p3"].to_numpy()
    a = p3 >= line
    days = int(mf["alldays"].iloc[0]) if "alldays" in mf else None
    r = dict(line=float(line), boats=int(len(mf)), alerts=int(a.sum()), base=float(y.mean()), rate=float(y[a].mean()), pred=float(p3[a].mean()))
    r["per_day"] = float(a.sum() / days)
    r["rate_ci"] = two_sided(lambda i: y[i][a[i]].mean() if a[i].any() else np.nan, blocks)
    r["auc"] = float(auc(p3, y.astype(bool)))
    r["auc_ci"] = two_sided(lambda i: auc(p3[i], y[i].astype(bool)), blocks, 300)
    # 艇番の内訳
    bb = {}
    for b in range(1, 7):
        s = boat == b
        sa = s & a
        bb[b] = dict(boats=int(s.sum()), base=float(y[s].mean()) if s.any() else None, alerts=int(sa.sum()), rate=float(y[sa].mean()) if sa.any() else None)
    r["by_boat"] = bb
    # (i) 艇番をそろえた差
    r["aligned"] = float(aligned_diff(boat, y, a))
    r["aligned_ci"] = two_sided(lambda i: aligned_diff(boat[i], y[i], a[i]), blocks)
    r["aligned_ci_racer"] = two_sided(lambda i: aligned_diff(boat[i], y[i], a[i]), rblocks)
    # (ii) 全国勝率の上位（同じ件数）
    k = int(a.sum())
    r["rule_rate"] = rule_rate(nwr, y, k)
    r["alert_minus_rule"] = float(y[a].mean() - r["rule_rate"])
    r["alert_minus_rule_ci"] = two_sided(lambda i: y[i][a[i]].mean() - rule_rate(nwr[i], y[i], int(a[i].sum())), blocks)
    r["alert_minus_rule_ci_racer"] = two_sided(lambda i: y[i][a[i]].mean() - rule_rate(nwr[i], y[i], int(a[i].sum())), rblocks)
    # 帯（2023 の3分位）
    band = np.digitize(p3, edges)
    r["bands"] = []
    for g in range(3):
        s = a & (band == g)
        r["bands"].append(dict(n=int(s.sum()), rate=float(y[s].mean()) if s.any() else None,
                               ci=two_sided(lambda i: y[i][s[i]].mean() if s[i].any() else np.nan, blocks)))
    r["band_diff"] = {}
    for lo_, hi_ in ((0, 1), (1, 2), (0, 2)):
        sl, sh = a & (band == lo_), a & (band == hi_)
        f = lambda i: (y[i][sh[i]].mean() if sh[i].any() else np.nan) - (y[i][sl[i]].mean() if sl[i].any() else np.nan)  # noqa: E731
        r["band_diff"][f"帯{hi_}-帯{lo_}"] = (float(y[sh].mean() - y[sl].mean()), *two_sided(f, blocks))
    # 1号艇を外した版（線は同じ。外した艇を除くだけ）
    a2 = a & (boat != 1)
    k2 = int(a2.sum())
    s2 = boat != 1
    r["no_boat1"] = dict(alerts=k2, rate=float(y[a2].mean()), base_boats_2to6=float(y[s2].mean()),
                         aligned=float(aligned_diff(boat, y, a2)), aligned_ci=two_sided(lambda i: aligned_diff(boat[i], y[i], a2[i]), blocks))
    nb, yb, nwb = boat[s2], y[s2], nwr[s2]
    r["no_boat1"]["rule_rate"] = rule_rate(nwb, yb, k2)
    r["no_boat1"]["alert_minus_rule_ci"] = two_sided(
        lambda i: y[i][a2[i]].mean() - rule_rate(nwr[i][boat[i] != 1], y[i][boat[i] != 1], int(a2[i].sum())), blocks)
    r["no_boat1"]["alert_minus_rule"] = float(y[a2].mean() - r["no_boat1"]["rule_rate"])
    # 上位10人の割合
    vc = mf[a]["rid"].value_counts()
    r["top10_racers_share"] = float(vc.head(10).sum() / vc.sum())
    r["alert_racers"] = int(len(vc))
    r["pass_i"] = bool(r["aligned_ci"][0] > 0)
    r["pass_ii"] = bool(r["alert_minus_rule_ci"][0] > 0)
    res.setdefault(key, {})[label] = r
    say(f" [{key}・{label}・{q}] 艇{len(mf)}・アラート {k}（1日 {r['per_day']:.2f}）｜3着内 {r['rate']:.3f} [{r['rate_ci'][0]:.3f}, {r['rate_ci'][1]:.3f}]"
        f"｜普段 {r['base']:.3f}｜AUC {r['auc']:.3f} [{r['auc_ci'][0]:.3f}, {r['auc_ci'][1]:.3f}]｜予測 {r['pred']:.3f}")
    say("   艇番: " + "　".join(f"{b}号艇 {v['alerts']}/{v['boats']}艇 率 " + (f"{v['rate']:.3f}" if v["rate"] is not None else "-") + f"（普段 {v['base']:.3f}）" for b, v in bb.items() if v["base"] is not None))
    say(f"   (i) 艇番をそろえた差 {r['aligned']:+.3f} 日×場 [{r['aligned_ci'][0]:+.3f}, {r['aligned_ci'][1]:+.3f}]｜選手 [{r['aligned_ci_racer'][0]:+.3f}, {r['aligned_ci_racer'][1]:+.3f}] → {'通る' if r['pass_i'] else '通らない'}")
    say(f"   (ii) 全国勝率の上位（同数）{r['rule_rate']:.3f} に対し 差 {r['alert_minus_rule']:+.3f} 日×場 [{r['alert_minus_rule_ci'][0]:+.3f}, {r['alert_minus_rule_ci'][1]:+.3f}]"
        f"｜選手 [{r['alert_minus_rule_ci_racer'][0]:+.3f}, {r['alert_minus_rule_ci_racer'][1]:+.3f}] → {'通る' if r['pass_ii'] else '通らない'}")
    say("   帯: " + "　".join(f"帯{g} {b['n']}艇 {b['rate']:.3f} [{b['ci'][0]:.3f}, {b['ci'][1]:.3f}]" for g, b in enumerate(r["bands"]) if b["rate"] is not None)
        + "｜" + "　".join(f"{k_} {v[0]:+.3f} [{v[1]:+.3f}, {v[2]:+.3f}]" for k_, v in r["band_diff"].items()))
    nb1 = r["no_boat1"]
    say(f"   1号艇を外す: {nb1['alerts']}艇 率 {nb1['rate']:.3f}（2〜6号艇の普段 {nb1['base_boats_2to6']:.3f}）｜艇番をそろえた差 {nb1['aligned']:+.3f} [{nb1['aligned_ci'][0]:+.3f}, {nb1['aligned_ci'][1]:+.3f}]"
        f"｜勝率規則 {nb1['rule_rate']:.3f} 差 {nb1['alert_minus_rule']:+.3f} [{nb1['alert_minus_rule_ci'][0]:+.3f}, {nb1['alert_minus_rule_ci'][1]:+.3f}]")
    say(f"   上位10人がアラートに占める割合 {r['top10_racers_share']:.1%}（{r['alert_racers']}人）")
    return r


def deciles(q, y):
    e = np.quantile(q, np.linspace(0.1, 0.9, 9))
    g = np.digitize(q, e)
    return [[float(q[g == i].mean()), float(y[g == i].mean()), int((g == i).sum())] for i in range(10)]


def main():
    out = {}
    feat = pd.read_pickle(FEAT)
    # --- 女子の判定（本番の性別）
    sx = ro("select racer_id, sex from racer_sex")
    sexmap = {int(r["racer_id"]): int(r["sex"]) for r in sx}
    nulls = ro("select extract(year from race_date)::int y, count(*) n from race_facts where field_gender is null group by 1 order by 1")
    say(f"racer_sex: {len(sexmap)}人（女子 {sum(v == 2 for v in sexmap.values())}）｜race_facts で field_gender が NULL のレース: " + "・".join(f"{r['y']}年 {r['n']}" for r in nulls))
    feat = feat.copy()
    feat["sex"] = feat["rid"].map(sexmap)
    feat["yr"] = feat["d"].dt.year
    chk = {}
    miss = feat[feat["sex"].isna()]
    chk["rows_without_sex_by_year"] = {int(y): int(n) for y, n in miss.groupby("yr").size().items()}
    chk["racers_without_sex_by_year"] = {int(y): int(g["rid"].nunique()) for y, g in miss.groupby("yr")}
    chk["all_racers_by_year"] = {int(y): int(g["rid"].nunique()) for y, g in feat.groupby("yr")}
    fn = feat[feat["fg"].isna()]
    chk["features_null_fg_races_by_year"] = {int(y): int(g["race_id"].nunique()) for y, g in fn.groupby("yr")}
    fem = feat[feat["sex"] == 2]
    chk["female0_share_rows_by_year"] = {int(y): float((g["female"] == 0).mean()) for y, g in fem.groupby("yr")}
    mx = fem[fem["fg"] == "mixed"]
    chk["female0_share_mixed_rows_by_year"] = {int(y): float((g["female"] == 0).mean()) for y, g in mx.groupby("yr")}
    chk["female0_mixed_rows_by_year_n"] = {int(y): [int((g["female"] == 0).sum()), int(len(g))] for y, g in mx.groupby("yr")}
    # 期ごと
    for nm, (a, b) in {"2023": ("2023-01-01", "2023-12-31"), **PERIODS}.items():
        g = mx[(mx["d"] >= a) & (mx["d"] <= b)]
        chk[f"female0_mixed_{nm}"] = [int((g["female"] == 0).sum()), int(len(g)), float((g["female"] == 0).mean())]
        gr = g.groupby("rid")["female"].min()
        chk[f"female0_racers_mixed_{nm}"] = [int((gr == 0).sum()), int(len(gr))]
    chk["sex1_but_female1_rows"] = int(((feat["sex"] == 1) & (feat["female"] == 1)).sum())
    chk["mixed_rows_without_sex"] = int(((feat["fg"] == "mixed") & feat["sex"].isna()).sum())
    chk["sex2_rows_in_male_races"] = int(((feat["sex"] == 2) & (feat["fg"] == "male")).sum())
    chk["sex1_rows_in_female_races"] = int(((feat["sex"] == 1) & (feat["fg"] == "female")).sum())
    out["female_check"] = chk
    say("女子の判定の確かめ:")
    say("  racer_sex に無い選手（行・人）年別: " + "　".join(f"{y} {chk['rows_without_sex_by_year'].get(y, 0)}行/{chk['racers_without_sex_by_year'].get(y, 0)}人（全{chk['all_racers_by_year'][y]}人）" for y in sorted(chk["all_racers_by_year"])))
    say("  features の fg が NULL のレース年別: " + str(chk["features_null_fg_races_by_year"]) + f"｜混合戦で性別の無い艇 {chk['mixed_rows_without_sex']}｜sex=2 が男子戦 {chk['sex2_rows_in_male_races']}・sex=1 が女子戦 {chk['sex1_rows_in_female_races']}｜sex=1 なのに female=1 {chk['sex1_but_female1_rows']}")
    say("  racer_sex の女子のうち female=0 の割合（混合戦の艇）年別: " + "　".join(f"{y} {v:.1%}" for y, v in chk["female0_share_mixed_rows_by_year"].items()))
    for nm in ("2023", *PERIODS):
        n0, n, s = chk[f"female0_mixed_{nm}"]
        r0, rn = chk[f"female0_racers_mixed_{nm}"]
        say(f"  {nm}: 混合戦の女子の艇 {n} のうち female=0 {n0}（{s:.1%}）｜選手 {rn}人のうち一度でも female=0 の選手 {r0}人")

    # --- 予測
    ex = pd.read_pickle(f"{OUT_DIR}/m-preds-explore.pkl")
    px = attach(p3_frame(ex), feat, sexmap)
    pc = attach(p3_frame(pd.read_pickle(f"{OUT_DIR}/more-preds-confirm.pkl")), feat, sexmap)
    pm = attach(p3_frame(pd.read_pickle(f"{OUT_DIR}/more-preds-main.pkl")), feat, sexmap)
    yr = lambda p, y: p[(p["d"] >= f"{y}-01-01") & (p["d"] <= f"{y}-12-31")]  # noqa: E731
    mfx = px[px["mf"]]
    m23 = yr(mfx, 2023)
    # 線（補正の前の p3、混合戦の女子を混ぜた上位10%・5%）。帯の境目は 2023 のアラートの3分位
    lines = {q: float(np.quantile(m23["p3"], 1 - q)) for q in (0.10, 0.05)}
    edges = {q: [float(x) for x in np.quantile(m23[m23["p3"] >= lines[q]]["p3"], [1 / 3, 2 / 3])] for q in lines}
    out["line"], out["edges"] = {str(q): v for q, v in lines.items()}, {str(q): v for q, v in edges.items()}
    say(f"\n線（2023 の M2、混合戦の女子の艇 {len(m23)}・3着内 {m23['in3'].mean():.3f}）: 上位10% {lines[0.10]:.4f}・上位5% {lines[0.05]:.4f}｜帯の境目（10%）{edges[0.10][0]:.4f}・{edges[0.10][1]:.4f}")
    # 5号艇・6号艇アラートの線（remeasure_m と同じ: 2023 の艇ごとの上位5%）
    l56 = {b: float(np.quantile(yr(px, 2023).query("boat == @b")["p3"], 0.95)) for b in (5, 6)}
    out["line56"] = l56
    say(f"5号艇・6号艇アラートの線（2023 の上位5%）: {l56[5]:.4f}・{l56[6]:.4f}")

    # --- 補正（2020〜2022 で当て 2023 で選ぶ）
    tr = mfx[mfx["d"] < "2023-01-01"]
    fits = fit_cands(tr["p3"].to_numpy(), tr["in3"].to_numpy().astype(float))
    y23, x23 = m23["in3"].to_numpy().astype(float), m23["p3"].to_numpy()
    sel = {k: ll(f(x23), y23) for k, f in fits.items()}
    best = min(ORDER, key=lambda k: (round(sel[k], 4), ORDER.index(k)))
    say(f"\n補正の選び（2020〜2022 で当て、2023 の混合戦の女子 {len(m23)}艇の3着内 log loss）: " + "・".join(f"{k}（{NAMES[k]}）{sel[k]:.4f}" for k in ORDER) + f" → 選ぶ {best}（{NAMES[best]}）")
    out["calib"] = dict(select_2023=sel, chosen=best, n_train=int(len(tr)), n_2023=int(len(m23)))
    fin = fit_cands(mfx["p3"].to_numpy(), mfx["in3"].to_numpy().astype(float))  # 2020〜2023 で当て直し
    out["calib"]["direction"] = {}
    for nm, d in (("2023", m23), ("確認の期", pc[pc["mf"]]), ("本体の期", pm[pm["mf"]])):
        x, yy = d["p3"].to_numpy(), d["in3"].to_numpy().astype(float)
        z = x >= lines[0.10]
        dr = dict(mean_pred=float(x.mean()), mean_actual=float(yy.mean()), alert_pred=float(x[z].mean()), alert_actual=float(yy[z].mean()), ll_a=ll(x, yy))
        for k in ("e", "c"):
            dr[f"ll_{k}"] = ll((fits if nm == "2023" else fin)[k](x), yy)
        dr["alert_pred_chosen"] = float((fits if nm == "2023" else fin)[best](x)[z].mean())
        out["calib"]["direction"][nm] = dr
        say(f"  {nm}: 全体 予測 {dr['mean_pred']:.3f} 対 実際 {dr['mean_actual']:.3f}（{'過大' if dr['mean_pred'] > dr['mean_actual'] else '過小'} {abs(dr['mean_pred'] - dr['mean_actual']) * 100:.1f}pt）"
            f"｜アラート圏 予測 {dr['alert_pred']:.3f} 対 実際 {dr['alert_actual']:.3f}（{'過大' if dr['alert_pred'] > dr['alert_actual'] else '過小'} {abs(dr['alert_pred'] - dr['alert_actual']) * 100:.1f}pt）"
            f"｜選んだ補正後のアラート圏 {dr['alert_pred_chosen']:.3f}｜log loss a {dr['ll_a']:.4f}・e {dr['ll_e']:.4f}・c {dr['ll_c']:.4f}")
    mm = pm[pm["mf"]]
    out["calib"]["main_deciles"] = {k: deciles(fin[k](mm["p3"].to_numpy()), mm["in3"].to_numpy().astype(float)) for k in ("a", best) if k in fin}
    for k, dd in out["calib"]["main_deciles"].items():
        say(f"  本体の期 10分位（補正 {k}）予測/実際: " + "　".join(f"{p:.3f}/{a_:.3f}" for p, a_, _ in dd))
    say("  （補正を選んでも、線と帯は補正の前の p3 のまま。補正は画面に%を出すときの値）")

    # --- アラートの測定
    res = {}
    for nm, p in (("確認の期", pc), ("本体の期", pm), ("参考 2023（線を引いた期）", yr(px, 2023))):
        mf = p[p["mf"]].copy()
        mf["alldays"] = p["d"].nunique()
        say(f"\n== {nm}（有効なレース {p['race_id'].nunique()}、混合戦の女子の艇 {len(mf)}、日数 {p['d'].nunique()}）")
        for q in (0.10, 0.05):
            evaluate(mf, lines[q], edges[q], f"{'主' if q == 0.10 else '副'}{int(q * 100)}%", res, nm, f"上位{int(q * 100)}%")
    out["measure"] = res

    # --- 5号艇・6号艇アラートとの重なり
    ov = {}
    for nm, p in (("確認の期", pc), ("本体の期", pm)):
        mf = p[p["mf"] & (p["p3"] >= lines[0.10])]
        a56 = p[p["boat"].isin([5, 6]) & (p["p3"] >= p["boat"].map(l56))]
        both = mf[mf["boat"].isin([5, 6]) & (mf["p3"] >= mf["boat"].map(l56))]
        nd = p["d"].nunique()
        ov[nm] = dict(joshi=int(len(mf)), joshi_56=int(mf["boat"].isin([5, 6]).sum()), both=int(len(both)), alerts56=int(len(a56)),
                      alerts56_mixed_female=int((a56["mf"]).sum()), both_rate=float(both["in3"].mean()) if len(both) else None,
                      joshi_only_rate=float(mf[~mf.index.isin(both.index)]["in3"].mean()), days=int(nd))
        o = ov[nm]
        say(f"\n重なり（{nm}）: 女子アラート {o['joshi']}艇（うち5・6号艇 {o['joshi_56']}）のうち5号艇・6号艇アラートにも入る {o['both']}艇（{o['both'] / o['joshi']:.1%}）"
            f"｜5・6号艇アラート {o['alerts56']}艇のうち混合戦の女子 {o['alerts56_mixed_female']}（{o['alerts56_mixed_female'] / o['alerts56']:.1%}）、うち女子アラートにも入る {o['both']}"
            f"｜両方の艇の3着内率 {o['both_rate']}｜女子アラートだけの艇 {o['joshi_only_rate']:.3f}")
    out["overlap"] = ov

    # --- 2023 年に登録した M2 で数え直した線（登録の M2 は 2023 年までで学ぶので 2023 は学習内。線の差の注記）
    try:
        os.environ.setdefault("M_DROP", "w,b2,b2_rank")
        import lightgbm as lgb
        from more_model import CANDS, load
        df = load()
        bst = lgb.Booster(model_file=f"{OUT_DIR}/more_model_M.txt")
        t23 = df[(df["d"] >= "2023-01-01") & (df["d"] <= "2023-12-31")].copy()
        t23["p_M"] = bst.predict(t23[CANDS["M"]])
        pr = attach(p3_frame(t23[["race_id", "boat", "pos", "refund", "d", "p_M"]]), feat, sexmap)
        mr = pr[pr["mf"]]
        l2 = {q: float(np.quantile(mr["p3"], 1 - q)) for q in (0.10, 0.05)}
        z = mr["p3"] >= lines[0.10]
        out["line_registered_2023"] = dict(line=l2, share_over_explore_line=float(z.mean()))
        say(f"\n注記: 2023 年までで学んだ登録の M2 で 2023 を数え直した線（学習内）: 10% {l2[0.10]:.4f}・5% {l2[0.05]:.4f}（期の外の線 {lines[0.10]:.4f}・{lines[0.05]:.4f}）｜期の外の線を超える割合 {z.mean():.1%}")
    except Exception as e:  # noqa: BLE001
        out["line_registered_2023"] = f"未実施: {e}"
        say(f"\n注記: 登録の M2 での数え直しは未実施（{e}）")

    json.dump(out, open(f"{OUT_DIR}/joshi-alert.json", "w"), ensure_ascii=False, indent=1, default=float)
    open(f"{OUT_DIR}/joshi-alert.txt", "w").write("\n".join(LOG) + "\n")


if __name__ == "__main__":
    main()
