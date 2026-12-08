"""登録のモデル × 締切前のオッズ（9/16〜）: 均等払戻の買い方と、モデルとオッズのずれで選ぶ買い方の回収を記述で測る（確認の K に数えない）。

配分と選びは締切5分前のオッズ（race_odds window -5）、払戻は締切時のオッズ（race_odds_final）。締切時のオッズで配分した値は上限の参考。
締切時のオッズの無いレースは結果の払戻（kb と同じ race_facts）が当たりの組だけあるので、当たりの組はそれで払う。
  <venv>/bin/python scripts/analysis/stage1-condition-search/evaluate_odds.py 2026-09-16 2026-12-05
"""
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from evaluate import block_ci  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
MAIN = os.environ.get("MAIN", "2025-12-03-2026-12-05")
TRI = ["-".join(str(b + 1) for b in t) for t in PERMS]
TRIO = ["=".join(map(str, c)) for c in itertools.combinations(range(1, 7), 3)]


def odds_vec(d: dict | None, keys, sep) -> np.ndarray:
    """{"1-2-3": 19.7} → keys の順の配列（無い組は NaN）。3連複は区切りが - でも = でも受ける"""
    if not d:
        return np.full(len(keys), np.nan)
    norm = {k.replace("-", sep) if sep == "=" else k: v for k, v in d.items()}
    return np.array([float(norm[k]) if norm.get(k) else np.nan for k in keys])


def load(a, b):
    preds = pd.read_pickle(f"{OUT_DIR}/preds-{a}-{b}.pkl").set_index("race_id")
    races = pd.DataFrame(json.load(open(f"{OUT_DIR}/main-{MAIN}.json"))).set_index("race_id")
    odds = pd.DataFrame(json.load(open(f"{OUT_DIR}/odds-{a}-{b}.json"))).set_index("race_id")
    df = preds.join(races, how="inner").join(odds.rename(columns={"rf": "trio_f"}), how="inner")
    df = df[df["fo"].map(lambda f: f is not None and len(f) >= 3 and all(x is not None for x in f[:3]))]
    return df


def equal_payout(stake_total, o_alloc):
    """均等払戻の配分（連続、100円単位への丸めは別）"""
    w = 1 / o_alloc
    return stake_total * w / w.sum()


def round100(s):
    return np.maximum(100, np.round(s / 100) * 100)


def main(a, b):
    df = load(a, b)
    P = np.stack(df["p_full"])
    T = trifecta_probs(P, *LAMBDA)
    O5 = np.stack([odds_vec(x, TRI, "-") for x in df["t5"]])
    OF = np.stack([odds_vec(x, TRI, "-") for x in df["tf"]])
    R5 = np.stack([odds_vec(x, TRIO, "=") for x in df["r5"]])
    RF = np.stack([odds_vec(x, TRIO, "=") for x in df["trio_f"]])
    refund = df["rf"].map(lambda x: set(x or [])).to_numpy()
    win_tri = np.array([TRI.index("-".join(map(str, f[:3]))) for f in df["fo"]])
    win_trio = np.array([TRIO.index("=".join(map(str, sorted(f[:3])))) for f in df["fo"]])
    p3, p3f = df["p3"].to_numpy(float), df["p3f"].to_numpy(float)
    blocks = (df["d"] + "-" + df["v"].astype(str)).to_numpy()
    n = len(df)
    ok5 = ~np.isnan(O5).any(1) & ~np.isnan(R5).any(1)
    print(f"races={n} 5分前の全部の組がある {ok5.sum()} 締切時のオッズがある {(~np.isnan(OF).all(1)).sum()}")
    # 締切時のオッズと結果の払戻の照合（当たりの組）
    hit_of = OF[np.arange(n), win_tri]
    m = ~np.isnan(hit_of) & ~np.isnan(p3)
    print(f"照合 3連単: 締切時オッズ×100 と払戻が一致 {np.mean(np.abs(hit_of[m] * 100 - p3[m]) < 1) * 100:.1f}%（{m.sum()}R）")

    # 市場の確率（5分前のオッズの逆数を正規化）とモデルの 3連単の log loss
    Q = 1 / O5[ok5]
    Q = Q / Q.sum(1, keepdims=True)
    ll_m = -np.log(T[ok5][np.arange(ok5.sum()), win_tri[ok5]] + 1e-12)
    ll_q = -np.log(Q[np.arange(ok5.sum()), win_tri[ok5]] + 1e-12)
    print("3連単 log loss モデル", round(ll_m.mean(), 4), "市場（5分前）", round(ll_q.mean(), 4),
          "差（モデル−市場）", [round(x, 4) for x in block_ci(ll_m - ll_q, blocks[ok5])])

    def pay_tri(i, combos, stakes, use_final=True):
        """3連単の組と賭け金 → 払戻。返還の艇を含む組は賭け金を返す"""
        out = 0.0
        for k, s in zip(combos, stakes):
            if any(x + 1 in refund[i] for x in PERMS[k]):
                out += s
            elif k == win_tri[i]:
                o = OF[i, k] if use_final and not np.isnan(OF[i, k]) else p3[i] / 100
                out += s * o
        return out

    def pay_trio(i, combos, stakes):
        out = 0.0
        for k, s in zip(combos, stakes):
            boats = [int(x) for x in TRIO[k].split("=")]
            if any(x in refund[i] for x in boats):
                out += s
            elif k == win_trio[i]:
                o = RF[i, k] if not np.isnan(RF[i, k]) else p3f[i] / 100
                out += s * o
        return out

    res = {}
    idx = np.where(ok5)[0]
    order = np.argsort(-T, axis=1)
    # 3連複の4艇ボックス: 3着内の確率の上位4艇
    top3 = np.zeros_like(P)
    for c in range(3):
        np.add.at(top3, (np.arange(n)[:, None].repeat(120, 1), PERMS[None, :, c].repeat(n, 0)), T)
    box = np.argsort(-top3, axis=1)[:, :4] + 1
    TRIO_P = np.zeros((n, 20))
    for k, name in enumerate(TRIO):
        bs = [int(x) - 1 for x in name.split("=")]
        for perm in itertools.permutations(bs):
            TRIO_P[:, k] += T[:, TRI.index("-".join(str(x + 1) for x in perm))]

    for budget_name, rnd in (("連続", False), ("100円単位", True)):
        for N in (8, 10, 12):
            st, py, ev_ok = np.zeros(n), np.zeros(n), np.zeros(n, bool)
            for i in idx:
                ks = order[i, :N]
                s = equal_payout(N * 100 * 3, O5[i, ks])  # 1レース N×300 円
                s = round100(s) if rnd else s
                st[i], py[i] = s.sum(), pay_tri(i, ks, s)
                ev_ok[i] = T[i, ks].sum() / (1 / O5[i, ks]).sum() > 1  # モデルで見た期待が 1 を越える
            res[f"3連単上位{N} 均等払戻（{budget_name}）"] = (st, py)
            res[f"3連単上位{N} 均等払戻・期待>1だけ（{budget_name}）"] = (np.where(ev_ok, st, 0), np.where(ev_ok, py, 0))
        st, py, ev_ok = np.zeros(n), np.zeros(n), np.zeros(n, bool)
        for i in idx:
            ks = [TRIO.index("=".join(map(str, c))) for c in itertools.combinations(sorted(box[i]), 3)]
            s = equal_payout(1200, R5[i, ks])
            s = round100(s) if rnd else s
            st[i], py[i] = s.sum(), pay_trio(i, ks, s)
            ev_ok[i] = TRIO_P[i, ks].sum() / (1 / R5[i, ks]).sum() > 1
        res[f"3連複4艇ボックス 均等払戻（{budget_name}）"] = (st, py)
        res[f"3連複4艇ボックス 均等払戻・期待>1だけ（{budget_name}）"] = (np.where(ev_ok, st, 0), np.where(ev_ok, py, 0))
    # 比べ: 4艇ボックスを各100円（均等に買う）
    st, py = np.zeros(n), np.zeros(n)
    for i in idx:
        ks = [TRIO.index("=".join(map(str, c))) for c in itertools.combinations(sorted(box[i]), 3)]
        st[i], py[i] = 400, pay_trio(i, ks, np.full(4, 100.0))
    res["3連複4艇ボックス 各100円（均等に買う）"] = (st, py)
    # ずれで選ぶ: モデルの確率 × 5分前のオッズ > t の組を各100円
    for t in (1.0, 1.2, 1.5, 2.0):
        st, py = np.zeros(n), np.zeros(n)
        for i in idx:
            ks = np.where(T[i] * O5[i] > t)[0]
            if len(ks):
                st[i], py[i] = 100 * len(ks), pay_tri(i, ks, np.full(len(ks), 100.0))
        res[f"3連単 モデル×オッズ>{t} 各100円"] = (st, py)
    # 上限の参考: 締切時のオッズで配分（実際には買えない）
    st, py = np.zeros(n), np.zeros(n)
    for i in idx:
        ks = order[i, :10]
        if np.isnan(OF[i, ks]).any():
            continue
        s = equal_payout(3000, OF[i, ks])
        st[i], py[i] = s.sum(), pay_tri(i, ks, s)
    res["参考 3連単上位10 締切時のオッズで配分"] = (st, py)

    for k, (st, py) in res.items():
        m = st > 0
        if not m.any():
            print(f"{k}: 買うレースなし")
            continue
        roi, lo, hi = block_ci(py[m], blocks[m], st[m])
        hit = (py[m] > st[m]).mean()
        print(f"{k}: {m.sum()}R 回収 {roi * 100:.1f}［{lo * 100:.1f}, {hi * 100:.1f}］ 賭け金を越えたレース {hit * 100:.1f}%")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
