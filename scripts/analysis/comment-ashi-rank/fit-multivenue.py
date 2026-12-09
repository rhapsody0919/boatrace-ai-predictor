"""徳山・三国で、蒲郡の印・コメントの上乗せが再現するかを測る（段4 の再現の検証）

使い方（numpy が要る。scripts/ml/.venv で回せる）:
  <venv>/bin/python scripts/analysis/comment-ashi-rank/fit-multivenue.py <features-2v.csv> <prejoin.json> <out.json>

features-2v.csv は build-features-2v.js の出力（非公開の置き場）。計画と判定の線は
docs/design/comment-ashi-rank/analysis/tokuyama-mikuni-effect.md の「計画」（結合の前に固定）。出すのは集計の値だけ。
prejoin.json の r1_downgraded が true なら R1 を探索に移す（結合の前に決めた値）。
"""

import csv
import json
import subprocess
import sys
from collections import defaultdict
from datetime import datetime, timezone
from math import erfc, sqrt

import numpy as np

SPLIT_DATE = "2026-06-07"
ROLL_START = "2026-02"
EQUIV_PT = 2.0
N_BOOT = 2000
N_PERM = 2000
RNG = np.random.default_rng(20261210)
GRADES = ["A1", "A2", "B1"]
DROPPED = {}
GAMAGORI_SIGN = {"R1": 1, "R2": 1}  # 蒲郡の H1・H3 の向き（gamagori-effect.json）


def num(v):
    return float(v) if v not in ("", None) else None


def load(path):
    allrows = list(csv.DictReader(open(path, encoding="utf-8")))
    rows = [r for r in allrows if r["finish"]]
    DROPPED["finish_empty"] = len(allrows) - len(rows)
    races = defaultdict(list)
    for r in rows:
        races[(r["venue"], r["race_date"], r["race_number"])].append(r)
    for rs in races.values():
        for i, x in enumerate(sorted(rs, key=lambda x: -float(x["motor_2rate"] or 0))):
            x["motor_rank"] = i + 1
        wr = [num(x["win_rate"]) for x in rs if num(x["win_rate"]) is not None]
        ex = [num(x["exhibition_time"]) for x in rs if num(x["exhibition_time"]) is not None]
        mwr = sum(wr) / len(wr) if wr else 0.0
        mex = sum(ex) / len(ex) if ex else 0.0
        for x in rs:
            n = int(x["prior_n"])
            x["form"] = (int(x["prior_top2"]) + 0.66) / (n + 2)
            x["wr_c"] = (num(x["win_rate"]) if num(x["win_rate"]) is not None else mwr) - mwr
            e = num(x["exhibition_time"])
            x["ex_c"], x["ex_na"] = (e - mex, 0.0) if e is not None else (0.0, 1.0)
        mf = sum(x["form"] for x in rs) / len(rs)
        mr = sum(x["motor_rank"] for x in rs) / len(rs)
        for x in rs:
            x["form_c"], x["rank_c"] = x["form"] - mf, x["motor_rank"] - mr
    return rows


def base_matrix(rows, with_ex):
    out = []
    for r in rows:
        b = int(r["boat_number"])
        row = [1.0] + [1.0 if b == k else 0.0 for k in range(2, 7)]
        row += [r["rank_c"], r["wr_c"], r["form_c"], 1.0 if int(r["prior_n"]) == 0 else 0.0]
        row += [1.0 if r["grade"] == g else 0.0 for g in GRADES]
        if with_ex:
            row += [r["ex_c"], r["ex_na"]]
        out.append(row)
    return np.array(out)


def fit_logit(X, y, iters=30):
    beta = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-X @ beta))
        H = X.T @ (X * (p * (1 - p))[:, None]) + 1e-8 * np.eye(X.shape[1])
        step = np.linalg.solve(H, X.T @ (y - p))
        beta += step
        if np.max(np.abs(step)) < 1e-8:
            break
    return beta


def cluster_se(X, y, beta, groups):
    p = 1 / (1 + np.exp(-X @ beta))
    bread = np.linalg.inv(X.T @ (X * (p * (1 - p))[:, None]) + 1e-8 * np.eye(X.shape[1]))
    score = X * (y - p)[:, None]
    meat = sum(np.outer(score[idx].sum(axis=0), score[idx].sum(axis=0)) for idx in groups.values())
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


def rolling_logloss(sub, X, y, j):
    """月ごとに、それまでの全データで当て直して、その月を測る（足す側 − 基準。負が改善）"""
    months = sorted({r["race_date"][:7] for r in sub if r["race_date"][:7] >= ROLL_START})
    diffs, days = [], []
    for m in months:
        train = np.array([r["race_date"][:7] < m for r in sub])
        test = np.array([r["race_date"][:7] == m for r in sub])
        if train.sum() < 500 or test.sum() == 0:
            continue
        bf, bb = fit_logit(X[train], y[train]), fit_logit(X[train][:, :j], y[train])
        diffs.append(logloss(X[test], y[test], bf) - logloss(X[test][:, :j], y[test], bb))
        days += [r["race_date"] for r, t in zip(sub, test) if t]
    if not diffs:
        return None
    d = np.concatenate(diffs)
    by_day = defaultdict(list)
    for k, day in enumerate(days):
        by_day[day].append(k)
    keys = list(by_day)
    boot = [float(np.mean(d[np.concatenate([by_day[k] for k in RNG.choice(keys, size=len(keys))])])) for _ in range(N_BOOT)]
    return {"mean": round(float(d.mean()), 6), "ci95": [round(float(x), 6) for x in np.percentile(boot, [2.5, 97.5])], "starts": int(len(d))}


def evaluate(rows, indicator, with_ex):
    sub = [r for r in rows if indicator(r) is not None]
    X = np.column_stack([base_matrix(sub, with_ex), [indicator(r) for r in sub]])
    y = np.array([1.0 if int(r["finish"]) <= 2 else 0.0 for r in sub])
    j = X.shape[1] - 1
    beta = fit_logit(X, y)
    series_idx = defaultdict(list)
    race_idx = defaultdict(list)
    for i, r in enumerate(sub):
        series_idx[(r["venue"], r["series"])].append(i)
        race_idx[(r["venue"], r["race_date"], r["race_number"])].append(i)
    se = cluster_se(X, y, beta, series_idx)
    keys = list(series_idx)
    boots = []
    for _ in range(N_BOOT):
        idx = np.concatenate([series_idx[keys[k]] for k in RNG.choice(len(keys), size=len(keys))])
        boots.append(ame(X[idx], fit_logit(X[idx], y[idx]), j))
    lo, hi = np.percentile(boots, [2.5, 97.5])
    xj, hits = X[:, j].copy(), 0
    for _ in range(N_PERM):
        Xp = X.copy()
        for idx in race_idx.values():
            Xp[idx, j] = RNG.permutation(xj[idx])
        hits += abs(fit_logit(Xp, y)[j]) >= abs(beta[j])
    half = {}
    for name, keep in [("first", lambda r: r["race_date"] <= SPLIT_DATE), ("second", lambda r: r["race_date"] > SPLIT_DATE)]:
        m = np.array([keep(r) for r in sub])
        half[name] = round(ame(X[m], fit_logit(X[m], y[m]), j) * 100, 2) if m.sum() > 500 else None
    return {
        "starts": len(sub),
        "races": len(race_idx),
        "series_clusters": len(series_idx),
        "treated_share": round(float(X[:, j].mean()), 3),
        "ame_pt": round(ame(X, beta, j) * 100, 2),
        "ame_ci95_pt": [round(float(lo) * 100, 2), round(float(hi) * 100, 2)],
        "p_wald_cluster_series": erfc(abs(beta[j] / se[j]) / sqrt(2)),
        "p_permutation": (hits + 1) / (N_PERM + 1),
        "ame_pt_by_half": half,
        "rolling_logloss": rolling_logloss(sub, X, y, j),
    }


def verdict(res, p_holm, want_sign):
    lo, hi = res["ame_ci95_pt"]
    sign_ok = want_sign is None or (res["ame_pt"] > 0) == (want_sign > 0)
    if p_holm < 0.05 and (lo > 0 or hi < 0) and sign_ok:
        return "関係が見えた（蒲郡と同じ向きで再現）" if want_sign else "関係が見えた"
    if -EQUIV_PT <= lo and hi <= EQUIV_PT:
        return "差は小さい（±2pt の内）"
    return "まだ分からない"


def meta(parts):
    """場ごとの差の逆分散の合わせ（区間の半幅から SE を戻す）"""
    ws, es = [], []
    for p in parts:
        lo, hi = p["ame_ci95_pt"]
        se = (hi - lo) / (2 * 1.96)
        ws.append(1 / se**2)
        es.append(p["ame_pt"])
    w, e = np.array(ws), np.array(es)
    pooled = float((w * e).sum() / w.sum())
    se = float(sqrt(1 / w.sum()))
    q = float((w * (e - pooled) ** 2).sum())
    i2 = max(0.0, (q - (len(e) - 1)) / q) if q > 0 else 0.0
    return {"ame_pt": round(pooled, 2), "ci95_pt": [round(pooled - 1.96 * se, 2), round(pooled + 1.96 * se, 2)], "p": erfc(abs(pooled / se) / sqrt(2)), "Q": round(q, 3), "I2": round(i2, 3)}


def meta_random(parts):
    """結果を見た後に足した感度（DerSimonian–Laird の変量効果）。判定に使わない"""
    e = np.array([p["ame_pt"] for p in parts])
    v = np.array([((p["ame_ci95_pt"][1] - p["ame_ci95_pt"][0]) / (2 * 1.96)) ** 2 for p in parts])
    w = 1 / v
    fe = (w * e).sum() / w.sum()
    q = (w * (e - fe) ** 2).sum()
    tau2 = max(0.0, (q - (len(e) - 1)) / (w.sum() - (w**2).sum() / w.sum()))
    wr = 1 / (v + tau2)
    m, se = float((wr * e).sum() / wr.sum()), float(sqrt(1 / wr.sum()))
    return {"ame_pt": round(m, 2), "ci95_pt": [round(m - 1.96 * se, 2), round(m + 1.96 * se, 2)], "p": erfc(abs(m / se) / sqrt(2)), "tau2": round(float(tau2), 3)}


def main(features, prejoin_path, out):
    rows = load(features)
    prejoin = json.load(open(prejoin_path, encoding="utf-8"))
    tok = [r for r in rows if r["venue"] == "18"]
    mik = [r for r in rows if r["venue"] == "10"]
    r1 = lambda r: None if r["mark_sum_prev"] == "" else (1.0 if float(r["mark_sum_prev"]) >= 4 else 0.0)
    r2 = lambda r: None if r["comment_pol"] == "" else (1.0 if r["comment_pol"] == "1" else 0.0)
    r3 = lambda r: None if r["evaluation"] == "" else (1.0 if r["evaluation"] in ("◎", "〇") else 0.0)  # "-" は空欄の評価
    doc = {"plan": "docs/design/comment-ashi-rank/analysis/tokuyama-mikuni-effect.md", "prejoin": prejoin_path.split("/")[-1], "equivalence_pt": EQUIV_PT}
    for base, with_ex in [("B1", False), ("B2_with_exhibition", True)]:
        res = {
            "R1_tokuyama_mark_sum_ge4": evaluate(tok, r1, with_ex),
            "R2_tokuyama_comment_good": evaluate(tok, r2, with_ex),
            "R2_mikuni_comment_good": evaluate(mik, r2, with_ex),
            "R3_mikuni_evaluation_top2": evaluate(mik, r3, with_ex),
        }
        res["R2_pooled"] = meta([res["R2_tokuyama_comment_good"], res["R2_mikuni_comment_good"]])
        family = {"R2": res["R2_pooled"]["p"], "R3": res["R3_mikuni_evaluation_top2"]["p_wald_cluster_series"]}
        if not prejoin.get("r1_downgraded"):
            family["R1"] = res["R1_tokuyama_mark_sum_ge4"]["p_wald_cluster_series"]
        adj = dict(zip(family, holm(list(family.values()))))
        verdicts = {}
        for k, pa in adj.items():
            target = {"R1": res["R1_tokuyama_mark_sum_ge4"], "R2": {"ame_pt": res["R2_pooled"]["ame_pt"], "ame_ci95_pt": res["R2_pooled"]["ci95_pt"]}, "R3": res["R3_mikuni_evaluation_top2"]}[k]
            verdicts[k] = {"p_holm": pa, "verdict": verdict(target, pa, GAMAGORI_SIGN.get(k))}
        res["family"] = verdicts
        # 報告だけ（Holm に入れない）: 場ごとの R2 の言葉、結果を見た後に足した変量効果の合わせ
        res["R2_by_venue_unadjusted"] = {k: verdict(res[k], res[k]["p_wald_cluster_series"], 1) for k in ("R2_tokuyama_comment_good", "R2_mikuni_comment_good")}
        res["posthoc_R2_random_effects"] = meta_random([res["R2_tokuyama_comment_good"], res["R2_mikuni_comment_good"]])
        doc[base] = res
    period = lambda rs: [min(r["race_date"] for r in rs), max(r["race_date"] for r in rs)]
    doc["run"] = {
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "period": {"18": period(tok), "10": period(mik)},
        "dropped": DROPPED,
        "R3_status": "暫定（前日夜の版と当夜の版の一致を確かめる前）" if "未確認" in str(prejoin.get("forward_check", {}).get("10", "")) else "前向きの確かめ済み",
        "parser": "scripts/lib/venueYosouPageParser.js（master b7bf9f1a8、#4628）",
    }
    doc["code_commit"] = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    json.dump(doc, open(out, "w", encoding="utf-8"), ensure_ascii=False)
    print(json.dumps(doc, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:])
