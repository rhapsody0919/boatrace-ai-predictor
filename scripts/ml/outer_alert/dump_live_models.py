"""締切前の出し直し（Vercel cron の JS）が評価する木を、LightGBM の dump_model() の JSON にし、sha256 の manifest を出す（手元で1回。Storage に上げるのはオーナー）。

  python scripts/ml/outer_alert/dump_live_models.py --src ~/.config/ryujin/private/ai-prediction/stage1/cond --out ~/.config/ryujin/private/ai-prediction/stage1/cond/live
入力は研究の (c') のモデル 7本（1着 late_cp_win・2着 late_cp_s2_seed{7,8,9}・3着 late_cp_s3_seed{7,8,9}）。モデルの実物も JSON も repo に入れない。
manifest.json（出力先）は scripts/ml/outer_alert/manifest.json と同じ形（version・models: {ファイル名: {sha256}}）。download.js と同じく sha256 を照らして使う。
"""
import argparse
import hashlib
import json
import os

import lightgbm as lgb

STAGES = {"win": ["late_cp_win.txt"], "s2": [f"late_cp_s2_seed{s}.txt" for s in (7, 8, 9)], "s3": [f"late_cp_s3_seed{s}.txt" for s in (7, 8, 9)]}


def sha256_of(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def dump_one(src_path: str) -> tuple[bytes, dict]:
    """(JSON のバイト列, manifest の1件)。JSON は並び・空白を固定して決定的にする"""
    raw = open(src_path, "rb").read()
    b = lgb.Booster(model_file=src_path)
    body = json.dumps(b.dump_model(), ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False).encode()
    return body, dict(sha256=sha256_of(body), source_sha256=sha256_of(raw), num_trees=b.num_trees(), feature_names=b.feature_name())


def build(src: str, out: str, version: str = "live1") -> dict:
    os.makedirs(out, exist_ok=True)
    models = {}
    for stage, files in STAGES.items():
        for f in files:
            body, meta = dump_one(os.path.join(src, f))
            name = f.replace(".txt", ".json")
            open(os.path.join(out, name), "wb").write(body)
            models[name] = dict(stage=stage, **meta)
    man = dict(version=version, lightgbm=lgb.__version__, note="LightGBM dump_model() の JSON。source_sha256 は元の .txt（研究の late2-registered.json と照らす）", models=models,
               cond_models={s: [f.replace(".txt", ".json") for f in fs] for s, fs in STAGES.items() if s != "win"}, win_model="late_cp_win.json")
    json.dump(man, open(os.path.join(out, "manifest.json"), "w"), ensure_ascii=False, indent=1)
    return man


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    man = build(os.path.expanduser(a.src), os.path.expanduser(a.out))
    for n, m in man["models"].items():
        print(f"{n}: 木 {m['num_trees']}本・列 {len(m['feature_names'])}・sha256 {m['sha256'][:12]}… （元 {m['source_sha256'][:12]}…）")
