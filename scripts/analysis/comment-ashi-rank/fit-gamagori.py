"""蒲郡の選手コメント・モーター評価の印が、実力・今節の成績・モーター順位に上乗せして2連対に効くかを測る（段4 の効き目の検証）

使い方（numpy が要る。scripts/ml/.venv で回せる）:
  <venv>/bin/python scripts/analysis/comment-ashi-rank/fit-gamagori.py <features.csv> <out.json>

features.csv は build-features.js の出力（非公開の置き場）。出すのは集計の値だけ（他者の文・選手ごとの値は出さない）。
計画と判定の線は docs/design/comment-ashi-rank/analysis/gamagori-effect.md の「計画」（結合の前に固定）。
"""

import csv
import json
import subprocess
import sys
from collections import defaultdict

import numpy as np

SPLIT_DATE = "2026-06-07"
EQUIV_PT = 2.0
N_BOOT = 1000
N_PERM = 1000
RNG = np.random.default_rng(20261209)
GRADES = ["A1", "A2", "B1"]  # B2 を基準


def num(v):
    return float(v) if v not in ("", None) else None


def load(path):
    rows = [r for r in csv.DictReader(open(path, encoding="utf-8")) if r["finish"]]
    races = defaultdict(list)
    for r in rows:
        races[(r["race_date"], r["race_number"])].append(r)
    for rs in races.values():
        order = sorted(rs, key=lambda x: -float(x["motor_2rate"]))
        for i, x in enumerate(order):
            x["motor_rank"] = i + 1
        wr = [num(x["win_rate"]) for x in rs if num(x["win_rate"]) is not None]
        mean_wr = sum(wr) / len(wr) if wr else 0.0
        for x in rs:
            n = int(x["prior_n"])
            x["form"] = (int(x["prior_top2"]) + 0.66) / (n + 2)  # 今節のここまでの2連対率（2走分の事前で縮める）
            x["wr_c"] = (num(x["win_rate"]) or mean_wr) - mean_wr
        mean_form = sum(x["form"] for x in rs) / len(rs)
        mean_rank = sum(x["motor_rank"] for x in rs) / len(rs)
        for x in rs:
            x["form_c"] = x["form"] - mean_form
            x["rank_c"] = x["motor_rank"] - mean_rank
    return rows


def base_matrix(rows):
    cols = []
    for r in rows:
        b = int(r["boat_number"])
        cols.append(
            [1.0]
            + [1.0 if b == k else 0.0 for k in range(2, 7)]
            + [r["rank_c"], r["wr_c"], r["form_c"], 1.0 if int(r["prior_n"]) == 0 else 0.0]
            + [1.0 if r["grade"] == g else 0.0 for g in GRADES]
        )
    return np.array(cols)


def fit_logit(X, y, iters=25):
    beta = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-X @ beta))
        W = p * (1 - p)
        H = X.T @ (X * W[:, None]) + 1e-8 * np.eye(X.shape[1])
        step = np.linalg.solve(H, X.T @ (y - p))
        beta += step
        if np.max(np.abs(step)) < 1e-8:
            break
    return beta


def cluster_se(X, y, beta, groups):
    p = 1 / (1 + np.exp(-X @ beta))
    bread = np.linalg.inv(X.T @ (X * (p * (1 - p))[:, None]))
    score = X * (y - p)[:, None]
    meat = np.zeros((X.shape[1], X.shape[1]))
    for idx in groups.values():
        s = score[idx].sum(axis=0)
        meat += np.outer(s, s)
    return np.sqrt(np.diag(bread @ meat @ bread))


def ame(X, beta, j):
    X1, X0 = X.copy(), X.copy()
    X1[:, j], X0[:, j] = 1.0, 0.0
    return float(np.mean(1 / (1 + np.exp(-X1 @ beta)) - 1 / (1 + np.exp(-X0 @ beta))))


def logloss(X, y, beta):
    p = np.clip(1 / (1 + np.exp(-X @ beta)), 1e-12, 1 - 1e-12)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def holm(ps):
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj, running = [0.0] * len(ps), 0.0
    for k, i in enumerate(order):
        running = max(running, min(1.0, (len(ps) - k) * ps[i]))
        adj[i] = running
    return adj


def evaluate(rows, indicator):
    """indicator(r) -> 0/1/None。None の走は除く"""
    sub = [r for r in rows if indicator(r) is not None]
    X = np.column_stack([base_matrix(sub), [indicator(r) for r in sub]])
    y = np.array([1.0 if int(r["finish"]) <= 2 else 0.0 for r in sub])
    j = X.shape[1] - 1
    beta = fit_logit(X, y)
    clusters = defaultdict(list)
    series_idx = defaultdict(list)
    for i, r in enumerate(sub):
        clusters[(r["series"], r["motor_number"])].append(i)
        series_idx[r["series"]].append(i)
    se = cluster_se(X, y, beta, clusters)
    z = beta[j] / se[j]
    from math import erfc, sqrt

    p_wald = erfc(abs(z) / sqrt(2))
    effect = ame(X, beta, j)
    # 節の塊のブートストラップで AME の区間
    keys = list(series_idx)
    boots = []
    for _ in range(N_BOOT):
        idx = np.concatenate([series_idx[k] for k in RNG.choice(keys, size=len(keys))])
        b = fit_logit(X[idx], y[idx])
        boots.append(ame(X[idx], b, j))
    lo, hi = np.percentile(boots, [2.5, 97.5])
    # レースの中で入れ替える置換の検定
    race_idx = defaultdict(list)
    for i, r in enumerate(sub):
        race_idx[(r["race_date"], r["race_number"])].append(i)
    perm_hits = 0
    xj = X[:, j].copy()
    for _ in range(N_PERM):
        Xp = X.copy()
        for idx in race_idx.values():
            Xp[idx, j] = RNG.permutation(xj[idx])
        if abs(fit_logit(Xp, y)[j]) >= abs(beta[j]):
            perm_hits += 1
    # 時系列: 前半で当て、後半の対数損失の差（足す側 − 基準。負が改善）
    train = np.array([r["race_date"] <= SPLIT_DATE for r in sub])
    test = ~train
    b_full = fit_logit(X[train], y[train])
    b_base = fit_logit(X[train][:, :j], y[train])
    diff = logloss(X[test], y[test], b_full) - logloss(X[test][:, :j], y[test], b_base)
    test_days = defaultdict(list)
    for k, i in enumerate(np.where(test)[0]):
        test_days[sub[i]["race_date"]].append(k)
    dkeys = list(test_days)
    dboot = [
        float(np.mean(diff[np.concatenate([test_days[d] for d in RNG.choice(dkeys, size=len(dkeys))])]))
        for _ in range(N_BOOT)
    ]
    return {
        "starts": len(sub),
        "races": len(race_idx),
        "treated_share": round(float(X[:, j].mean()), 3),
        "top2_rate_treated": round(float(y[X[:, j] == 1].mean()), 3),
        "top2_rate_other": round(float(y[X[:, j] == 0].mean()), 3),
        "ame_pt": round(effect * 100, 2),
        "ame_ci95_pt": [round(float(lo) * 100, 2), round(float(hi) * 100, 2)],
        "p_wald_cluster": p_wald,
        "p_permutation": (perm_hits + 1) / (N_PERM + 1),
        "test_logloss_diff": round(float(diff.mean()), 5),
        "test_logloss_diff_ci95": [round(float(x), 5) for x in np.percentile(dboot, [2.5, 97.5])],
        "test_starts": int(test.sum()),
    }


def top_quintile(values):
    vs = sorted(v for v in values if v is not None)
    cut = vs[int(len(vs) * 0.8)] if vs else None
    return lambda v: None if v is None else (1.0 if v >= cut else 0.0)


def verdict(res, p_holm):
    lo, hi = res["ame_ci95_pt"]
    ll_hi = res["test_logloss_diff_ci95"][1]
    if p_holm < 0.05 and ll_hi < 0:
        return "関係あり"
    if -EQUIV_PT <= lo and hi <= EQUIV_PT and res["test_logloss_diff"] >= 0:
        return "関係無し（±2pt の内）"
    return "判定不能"


def main(features, out):
    rows = load(features)
    mark_q = top_quintile([num(r["mark_sum_prev"]) for r in rows])
    power_q = top_quintile([num(r["power_prev"]) for r in rows])
    same_q = top_quintile([num(r["mark_sum_same"]) for r in rows])
    pol = lambda key: lambda r: None if r[key] == "" else (1.0 if r[key] == "1" else 0.0)
    primary = {
        "H1_mark_sum_prev_top20": lambda r: mark_q(num(r["mark_sum_prev"])),
        "H2_power_prev_top20": lambda r: power_q(num(r["power_prev"])),
        "H3_comment_good": pol("comment_pol"),
    }
    explore = {
        "E_comment_good_afterRace_le_R-2": pol("comment_pol_r2"),
        "E_before_only_good": pol("before_pol"),
        "E_today_new_only_good": pol("new_pol"),
        "E_mark_sum_same_day_top20（後出しの参照）": lambda r: same_q(num(r["mark_sum_same"])),
    }
    res = {k: evaluate(rows, f) for k, f in primary.items()}
    adj = holm([res[k]["p_wald_cluster"] for k in primary])
    for k, a in zip(primary, adj):
        res[k]["p_holm"] = a
        res[k]["verdict"] = verdict(res[k], a)
    ex = {k: evaluate(rows, f) for k, f in explore.items()}
    coverage = {
        k: round(sum(1 for r in rows if r[k] != "") / len(rows), 3)
        for k in ["mark_sum_prev", "power_prev", "before_pol", "new_pol", "comment_pol"]
    }
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    doc = {
        "venue": "蒲郡",
        "period": [min(r["race_date"] for r in rows), max(r["race_date"] for r in rows)],
        "days": len({r["race_date"] for r in rows}),
        "starts": len(rows),
        "coverage": coverage,
        "split_date": SPLIT_DATE,
        "equivalence_pt": EQUIV_PT,
        "dictionary_version": json.load(open("scripts/analysis/comment-ashi-rank/dictionary.json", encoding="utf-8"))["version"],
        "code_commit": commit,
        "primary": res,
        "exploratory": ex,
    }
    json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(json.dumps(doc, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main(*sys.argv[1:])
