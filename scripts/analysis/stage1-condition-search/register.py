"""段2の登録: 2023 年までで改善のモデルを1つ学習して固定し、設定と台本の hash を書き残す。その後の期の予測はこの固定のモデルだけで出す。

確認の期（2024-01-01〜2025-12-02）は学習に使わない。確認の評価は登録の後に1回だけ回す。
  <venv>/bin/python scripts/analysis/stage1-condition-search/register.py train
  <venv>/bin/python scripts/analysis/stage1-condition-search/register.py predict 2026-09-16 2026-12-05
入力は features-all.pkl（features.py を MAIN 付きで）。出力は OUT_DIR の registered.txt・registered.json・preds-<from>-<to>.pkl
"""
import hashlib
import json
import os
import sys

import lightgbm as lgb
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from train_eval import CAT, CUTOFF, FULL, PARAMS, race_matrix  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
ROUNDS = 400
LAMBDA = (0.6, 0.5)  # 3連単の Henery・Stern。探索の期の 2023 で決めた（evaluate.py）
HERE = os.path.dirname(os.path.abspath(__file__))


def script_hashes() -> dict:
    return {f: hashlib.sha256(open(os.path.join(HERE, f), "rb").read()).hexdigest()[:16]
            for f in sorted(os.listdir(HERE)) if f.endswith((".py", ".js"))}


def train():
    df = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    tr = df[df["d"] < CUTOFF]
    model = lgb.train(PARAMS, lgb.Dataset(tr[FULL], (tr["pos"] == 1).astype(int), categorical_feature=CAT), ROUNDS)
    model.save_model(f"{OUT_DIR}/registered.txt")
    meta = dict(trained_through=str((CUTOFF - pd.Timedelta(days=1)).date()), races=int(tr["race_id"].nunique()), features=FULL,
                params=PARAMS, rounds=ROUNDS, lambda2=LAMBDA[0], lambda3=LAMBDA[1], scripts=script_hashes(),
                model_sha256=hashlib.sha256(open(f"{OUT_DIR}/registered.txt", "rb").read()).hexdigest())
    json.dump(meta, open(f"{OUT_DIR}/registered.json", "w"), ensure_ascii=False, indent=1)
    print(json.dumps({k: meta[k] for k in ("trained_through", "races", "model_sha256")}, ensure_ascii=False))


def predict(a: str, b: str):
    df = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    te = df[(df["d"] >= a) & (df["d"] <= b)].copy()
    if te.empty:
        raise ValueError(f"{a}〜{b} の行が無い")
    te["p"] = lgb.Booster(model_file=f"{OUT_DIR}/registered.txt").predict(te[FULL])
    ids = te.pivot(index="race_id", columns="boat", values="p").index
    out = pd.DataFrame({"race_id": ids, "p_full": list(race_matrix(te, "p"))})
    out.to_pickle(f"{OUT_DIR}/preds-{a}-{b}.pkl")
    print(f"{a}〜{b}: {len(out)}R → preds-{a}-{b}.pkl")


if __name__ == "__main__":
    {"train": lambda: train(), "predict": lambda: predict(sys.argv[2], sys.argv[3])}[sys.argv[1]]()
