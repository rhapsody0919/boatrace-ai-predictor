"""段1c の 2023 の関門（選んだ物に1回だけ）と並べる指標。select.json の chosen が空なら 2023 を読まずに終わる。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1c_gate.py
出力: RES_DIR/gate_2023.json・uncond_2023.csv
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from stage1c_common import *  # noqa: E402,F401,F403

LOOKUP = np.array([[any((m >> (b - 1)) & 1 for b in p) for p in PERMS] for m in range(64)])


def refund_matrix(T):
    """返還の上限: fo に無い艇（features の pos=7）を含む組を全部返還100円"""
    f = pd.read_pickle(f"{OUT_DIR}/features.pkl")[["race_id", "boat", "pos"]]
    assert f.shape[0] > 0
    f = f[f["pos"] == 7]
    bits = f.assign(b=np.left_shift(1, f["boat"].to_numpy().astype(int) - 1)).groupby("race_id")["b"].sum()
    return LOOKUP[bits.reindex(T["race_id"]).fillna(0).astype(int).to_numpy()]


def metrics(ret, k, kF):
    """ret（円）・k（組の数）・kF（F の組の数）のレースごとの配列"""
    bet = k > 0
    nraces = int((kF > 0).sum())
    out = {"races": nraces, "roi": ret.sum() / max(k.sum(), 1)}
    kk = np.where(bet, k, 1)
    out["roi_realloc"] = (ret * np.where(bet, kF / kk, 0)).sum() / max(kF[bet].sum(), 1)
    out["dropped_ticket_share"] = 1 - k.sum() / max(kF.sum(), 1)
    out["skipped_race_share"] = float(((~bet) & (kF > 0)).sum() / max(nraces, 1))
    hit = bet & (ret > 0)
    out["hit_rate"] = float(hit.sum() / max(bet.sum(), 1))
    out["torigami_in_hits"] = float((hit & (ret < 100 * k)).sum() / max(hit.sum(), 1))
    out["loss_per_race_yen"] = float(((100 * k - ret)[kF > 0]).sum() / max(nraces, 1))
    out["roi_ex1pct"], out["roi_ex_max"] = drop_top(ret[bet], k[bet]) if bet.sum() else (np.nan, np.nan)
    return {a: float(b) for a, b in out.items()}


def variants(A, B, Ks, Kns, m, sel):
    nm = (~m).astype(float)
    kF = Ks + Kns
    P, F2, F3, F0 = cell_parts(A, B, Ks, Kns, m, sel)
    return {"F": (A + B, kF), "F′": P, "F″": F2, "F‴": F3}, kF


def main():
    S = json.load(open(f"{RES_DIR}/select.json"))
    chosen = S["chosen"]
    if not chosen:
        json.dump({"chosen": [], "note": "選びを通った物が0本。2023 は読まない"}, open(f"{RES_DIR}/gate_2023.json", "w"), ensure_ascii=False)
        print("関門は空（選びを通った物が0本）。2023 は読まない")
        return
    T = load_race_table(False)
    top, p1 = model_top(T)
    AX = make_axes(T, p1, S["cuts"])
    RM = refund_matrix(T)
    year, bl = T["year"].to_numpy(), Blocks(T["block"].to_numpy())
    has_model = top[:, 0] >= 0
    out = []
    for r in chosen:
        t, s, ax, lev = r["t"], r["s"], r["axis"], r["level"]
        codes, labs = AX[ax]
        is_m, model_ax = t in MODEL_TYPES, ax == "モデル1号艇確率"
        ys = [int(y) for y in r["years"].split(",")]
        need_model = is_m or model_ax
        ok = (has_model & (codes >= 0)) if need_model else np.ones(len(T), bool)
        m_all = (codes == labs.index(lev)) & ok
        A, B, Ks, Kns = type_shape_arrays(T, top, t, s)
        Ar, Br, _, _ = type_shape_arrays(T, top, t, s, refund_mask=RM)
        res = {"t": t, "s": s, "axis": ax, "level": lev, "select": {k: r[k] for k in ("I", "seI", "z", "J")}}
        for name, base in (("sel", np.isin(year, ys) & ok), ("2023", (year == 2023) & ok)):
            V, kF = variants(A, B, Ks, Kns, m_all, base)
            Vr, _ = variants(Ar, Br, Ks, Kns, m_all, base)
            res[name] = {"n_races": int(base.sum()), "cell_races": int((m_all & base).sum())}
            for v in ("F", "F′", "F″"):
                ret, k = (x[base] for x in V[v])
                res[name][v] = metrics(ret, k, kF[base])
                retr, _ = (x[base] for x in Vr[v])
                res[name][v]["roi_refund_upper"] = float(retr.sum() / max(k.sum(), 1))
            P, F2, F3, F0 = cell_parts(A, B, Ks, Kns, m_all, base)
            res[name]["I"], res[name]["seI"] = diff_stat(bl, base, *P, *F2)
            res[name]["J"], res[name]["seJ"] = diff_stat(bl, base, *P, *F3)
            res[name]["F′−F"], res[name]["se_F′−F"] = diff_stat(bl, base, *P, *F0)
            res[name]["F″−F"], res[name]["se_F″−F"] = diff_stat(bl, base, *F2, *F0)
            if name == "2023":
                bt = boot_diff(bl, base, *P, *F2)
                res["boot_I"] = dict(zip(["point", "lo196", "hi196", "lo294", "hi294"], map(float, bt)))
                btJ = boot_diff(bl, base, *P, *F3)
                res["boot_J"] = dict(zip(["point", "lo196", "hi196", "lo294", "hi294"], map(float, btJ)))
        n_sel = res["sel"]["n_races"]
        res["hw_conf"] = 2.94 * r["seI"] * float(np.sqrt(n_sel / CONFIRM_RACES))
        chk = {"I点>0": res["boot_I"]["point"] > 0, "I下限z1.96>0": res["boot_I"]["lo196"] > 0, "半分の幅<I点": res["hw_conf"] < res["boot_I"]["point"], "J点>0": res["boot_J"]["point"] > 0}
        res["checks"] = {k: bool(v) for k, v in chk.items()}
        res["pass"] = bool(all(chk.values()))
        out.append(res)
        print(t, s, ax, lev, "I2023", round(res["boot_I"]["point"], 2), "下限", round(res["boot_I"]["lo196"], 2), "hw", round(res["hw_conf"], 2), "J", round(res["boot_J"]["point"], 2), res["pass"], flush=True)
    json.dump({"chosen": out}, open(f"{RES_DIR}/gate_2023.json", "w"), ensure_ascii=False, indent=1, default=float)
    # 記述: 条件なしの外し（F″−F）を 2023 でも（関門の後）
    rows = []
    for t, s in FAMILY_TS + DESC_TS:
        A, B, Ks, Kns = type_shape_arrays(T, top, t, s)
        for y in (2023,):
            base = (year == y) & (has_model if t in MODEL_TYPES else True)
            d, se = diff_stat(bl, base, B, Kns, A + B, Ks + Kns)
            rows.append((t, s, y, int(base.sum()), d, se))
    pd.DataFrame(rows, columns=["type", "shape", "year", "n", "F2_minus_F", "se"]).to_csv(f"{RES_DIR}/uncond_2023.csv", index=False)


if __name__ == "__main__":
    main()
