"""M の検証の学び直しの2つ目（事前登録 ~/.config/ryujin/private/ai-prediction/2026-12-09/verify-m-prereg.md の V5・V7・V8）。

V5 列の群を1つずつ抜いた M: 2023（2022 年までで学ぶ）と本体の期（2023 年までで学ぶ）。本体の期の w・b2・home は verify_m_train.py が作った
V7 学習を 2020-01 以降の行に絞った M′（2019 年は足した列の欠けの意味が違う）: 2023 と本体の期
V8 2025-12-02 までで学んだ M と FULL（本番を定期に学び直すときの形）: 本体の期
出力: OUT_DIR/verify2-preds-2023.pkl・verify2-preds-main.pkl（列 p_<名>）
  <venv>/bin/python scripts/analysis/stage1-condition-search/verify_m_train2.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from exh_model import fit  # noqa: E402
from more_model import CANDS, load  # noqa: E402
from train_eval import CUTOFF  # noqa: E402
from verify_m_train import KEEP, OUT_DIR  # noqa: E402

M = CANDS["M"]
GROUPS = {"b2": ["b2", "b2_rank"], "w": ["w"], "home": ["home"], "course": ["c_n", "c_win", "c_top3"], "f6": ["f6"], "st6": ["st6"], "sr": ["sr_pts", "sr_n"]}
MAIN_DONE = {"b2", "w", "home"}  # verify_m_train.py の M_no_*


def drop(g):
    return [c for c in M if c not in GROUPS[g]]


def save(te, name):
    te[[c for c in KEEP if c in te] + [c for c in te if c.startswith("p_")]].to_pickle(f"{OUT_DIR}/{name}")


def main():
    df = load()
    tr22, t23 = df[df["d"] < "2023-01-01"], df[(df["d"] >= "2023-01-01") & (df["d"] < "2024-01-01")].copy()
    for g in GROUPS:
        t23[f"p_M_no_{g}"] = fit(tr22, drop(g), 7).predict(t23[drop(g)])
        print(f"2023 M_no_{g} 済み", flush=True)
    t23["p_Mprime"] = fit(tr22[tr22["d"] >= "2020-01-01"], M, 7).predict(t23[M])
    t23["p_FULL"] = fit(tr22, CANDS["FULL"], 7).predict(t23[CANDS["FULL"]])
    print("2023 M′・FULL 済み", flush=True)
    save(t23, "verify2-preds-2023.pkl")

    tr, mn = df[df["d"] < CUTOFF], df[(df["d"] >= "2025-12-03") & (df["d"] <= "2026-12-05")].copy()
    for g in GROUPS:
        if g not in MAIN_DONE:
            mn[f"p_M_no_{g}"] = fit(tr, drop(g), 7).predict(mn[drop(g)])
            print(f"本体の期 M_no_{g} 済み", flush=True)
    mn["p_Mprime"] = fit(tr[tr["d"] >= "2020-01-01"], M, 7).predict(mn[M])
    tr25 = df[df["d"] <= "2025-12-02"]
    mn["p_M_upd"] = fit(tr25, M, 7).predict(mn[M])
    mn["p_FULL_upd"] = fit(tr25, CANDS["FULL"], 7).predict(mn[CANDS["FULL"]])
    print("本体の期 M′・学び直し 済み", flush=True)
    save(mn, "verify2-preds-main.pkl")


if __name__ == "__main__":
    main()
