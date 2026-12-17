"""M2（M から w・b2・b2_rank を外した物）を登録し、確認の期と本体の期の予測を作る（事前登録 2026-12-09/verify-m-prereg.md の V5・V6 の決まり）。

12/9 の群の抜きで、w は抜いても 2023 で悪くならない（差 > −0.001）ので外す。b2・b2_rank は 2023 で抜いた方が良い（点推定）ので外す。
確認の期の予測は帯の実績の記述にだけ使い、M2 と M の比べ（問い）には使わない。
OUT_DIR を別の置き場（例 stage1/m2）にし、M_DROP=w,b2,b2_rank で回す。入力の pkl・json は元の置き場から読む（SRC_DIR）
  OUT_DIR=.../stage1/m2 SRC_DIR=.../stage1 M_DROP=w,b2,b2_rank <venv>/bin/python scripts/analysis/stage1-condition-search/m2_build.py
その後に同じ環境で remeasure_m.py と verify_m_calib.py を回すと、M2 の線・帯・新人・補正が m2 の置き場にできる
"""
import hashlib
import json
import os
import sys

import lightgbm as lgb

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from exh_model import fit  # noqa: E402
from more_model import CANDS, OUT_DIR, PERIODS, load  # noqa: E402
from train_eval import CUTOFF  # noqa: E402

SRC = os.environ["SRC_DIR"]


def main():
    assert OUT_DIR != SRC, "M2 は別の置き場に書く"
    assert not {"w", "b2", "b2_rank"} & set(CANDS["M"]), "M_DROP が効いていない"
    df = load()
    bst = fit(df[df["d"] < CUTOFF], CANDS["M"], 7)
    path = f"{OUT_DIR}/more_model_M.txt"
    bst.save_model(path)
    sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
    json.dump({"M": dict(features=CANDS["M"], dropped=["w", "b2", "b2_rank"], seed=7, trained_through="2023-12-31", model_sha256=sha)},
              open(f"{OUT_DIR}/more_model.json", "w"), ensure_ascii=False, indent=1)
    print(f"登録 M2 sha256 {sha[:16]}、列 {len(CANDS['M'])}", flush=True)
    full = lgb.Booster(model_file=f"{SRC}/registered.txt")
    for key, (a, b) in PERIODS.items():
        te = df[(df["d"] >= a) & (df["d"] <= b)].copy()
        te["p_M"] = bst.predict(te[CANDS["M"]])
        te["p_FULL"] = full.predict(te[CANDS["FULL"]])
        te[["race_id", "d", "boat", "pos", "refund", "p_M", "p_FULL"]].to_pickle(f"{OUT_DIR}/more-preds-{key}.pkl")
        print(f"{key} 予測 済み", flush=True)


if __name__ == "__main__":
    main()
