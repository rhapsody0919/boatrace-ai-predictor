"""5号艇・6号艇アラートの朝の推論（plan §1 の手順3）。export.js の <dir>/input.json を読み、1レース1行の予測を <dir>/predictions.json に書く。

  python scripts/ml/outer_alert/predict.py --dir <dir> [--models scripts/ml/models/outer_alert/v1]
入出力の形は共有メモ outer-alert-io-contract（DB・朝のジョブのセッションと合わせた物）。日の関門で落ちたら races を空にして終了コード 1。
流れ: 関門 → 汎用モデル（M2）の1着 → Henery–Stern（λ manifest）→ 艇ごとの3着内 → 線・帯 → 新人は成長モデル → 6艇の3着内は艇ごとの isotonic。
線・帯・成長モデルの入力は補正の前の3着内。isotonic は順序を変えないので札は変わらない。値は manifest.json に固定（plan §3）。
"""
import argparse
import hashlib
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from features import GBM_COLS, M2_COLS, ROOKIE_DAYS, build, history  # noqa: E402

MANIFEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "manifest.json")
PERMS = np.array(list(itertools.permutations(range(6), 3)))  # 3連単 120 通り（艇の添字 0..5）
GATE_COLS = ("cls", "nwr", "m2", "age")  # 研究で欠けなかった列（stage は st の文字で見る）


def gate(race: dict) -> str | None:
    """書いてよいレースなら None、だめなら理由（plan §1 の関門）"""
    if sorted(race.get("bn") or []) != [1, 2, 3, 4, 5, 6] or len(race.get("rid") or []) != 6:
        return "6艇がそろわない"
    missing = [c for c in GATE_COLS if len(race.get(c) or []) != 6 or any(x is None for x in race[c])]
    if missing:
        return f"欠けた列 {','.join(missing)}"
    return None if race.get("st") else "段（stage）が無い"


def from_export(x: dict) -> dict:
    """input.json（export.js の形）→ features.build の形（研究の races.json と同じ配列の持ち方）"""
    races = [dict(race_id=r["race_id"], d=x["race_date"], v=r["v"], rn=r["rn"], g=r["grade"], sd=r["sd"], st=r["stage_raw"], fg=r["field_gender"],
                  **{k: [b[s] for b in r["boats"]] for k, s in (("bn", "boat"), ("rid", "rid"), ("cls", "cls"), ("nwr", "nwr"), ("lwr", "lwr"),
                                                                ("m2", "m2"), ("age", "age"), ("br", "branch"))}) for r in x["races"]]
    h = x["history"]
    first = {int(k): v for k, v in h["first"].items()}
    return dict(races=races, monthly=h["monthly"], course_monthly=h["course"], st_all=h["st_all"],
                first_run={k: v["run"] for k, v in first.items() if v.get("run")}, first_female={k: v["female"] for k, v in first.items() if v.get("female")},
                recent=[dict(rid=r["r"], v=r["v"], d=r["d"], pos=r["pos"]) for r in h["recent"]],
                rookie_runs=[dict(rid=r["r"], d=r["d"], rn=r["rn"], race_id=f"h-{r['r']}-{r['d']}-{r['rn']}", boat=0, pos=r["pos"]) for r in h["rookie_runs"]])


def day_gate(x: dict, races: list, man: dict) -> dict:
    """前日の結果の入り・今日の選手のコース別の集計の有無・支部の埋まり（plan §9）。止める線は manifest の day_gate（目安）"""
    prev = x["prev_day"]
    rids = {b["rid"] for r in races for b in r["boats"]}
    with_course = {c["r"] for c in x["history"]["course"]}
    boats = [b for r in races for b in r["boats"]]
    g = dict(prev_has_result_ratio=prev["has_result"] / prev["races"] if prev["races"] else 0.0,
             course_coverage=len(rids & with_course) / len(rids) if rids else 0.0,
             branch_non_nan=sum(b["branch"] is not None for b in boats) / len(boats) if boats else 0.0)
    lim = man["day_gate"]
    g["day_ok"] = bool(races) and g["prev_has_result_ratio"] >= lim["prev_has_result_ratio"] and g["course_coverage"] >= lim["course_coverage"]
    return g


def trifecta_probs(p: np.ndarray, l2: float, l3: float) -> np.ndarray:
    """(R,6) の1着 → (R,120) の3連単。Henery–Stern 型（2着 p^λ2、3着 p^λ3）"""
    q2, q3 = p ** l2, p ** l3
    i, j, k = PERMS[:, 0], PERMS[:, 1], PERMS[:, 2]
    s2 = q2.sum(axis=1, keepdims=True) - q2[:, i]
    s3 = q3.sum(axis=1, keepdims=True) - q3[:, i] - q3[:, j]
    return p[:, i] * q2[:, j] / s2 * q3[:, k] / s3


def top3_prob(t: np.ndarray, places: int = 3) -> np.ndarray:
    """(R,120) → 艇ごとの places 着内 (R,6)"""
    return np.stack([t[:, (PERMS[:, :places] == b).any(1)].sum(1) for b in range(6)], 1)


def band(p3: float, line: float, edges) -> int | None:
    """線に届かなければ None、届けば帯 0〜2（境目は manifest）"""
    return None if p3 < line else int(np.digitize(p3, edges))


def is_rookie(rid: int, days, rid_over: int) -> bool:
    """画面の新人＝登録番号が線より大きく、初出から730日以内（成長モデルの定義、plan §2）"""
    return rid > rid_over and days is not None and not np.isnan(days) and days <= ROOKIE_DAYS


def isotonic(x: np.ndarray, xs, ys, eps: float) -> np.ndarray:
    """sklearn の IsotonicRegression(out_of_bounds="clip").predict と同じ線形の補間"""
    return np.clip(np.interp(x, xs, ys), eps, 1 - eps)


def trifecta_cond(p: np.ndarray, l2: float, l3: float, ratio, c2: dict, c3: dict, eps: float) -> tuple:
    """(R,6) → 3連単 (R,120)・条件つき2着 Q2[r,w,j]・条件つき3着 Q3[r,w,j,k]（研究の marks_cond_calib.py の (b)、依頼元 2026-12-09）。
    1着は p のまま。2着は p^λ2 に1着の艇ごとの経験の比 ratio[w,j] を掛けて w ごとに割り、3着は Henery–Stern（1着・2着を除いて割る）。
    2着・3着それぞれに全組まとめて当てた isotonic（manifest の trifecta.cond2・cond3）を要素ごとに掛け、残りの艇で和が1になるよう割り直す。
    6艇の表の p_top2・p_top3（艇ごとの isotonic）とは作りが違うので、畳んでも一致しない。畳んだ値はどこにも出さない"""
    eye = np.eye(6, dtype=bool)
    num = (p ** l2)[:, None, :] * np.asarray(ratio)[None, :, :]
    num[:, eye] = 0
    q2 = num / num.sum(2, keepdims=True)
    q2 = np.where(~eye, isotonic(q2, c2["x"], c2["y"], eps), 0.0)
    q2 = q2 / q2.sum(2, keepdims=True)
    q3 = np.zeros((len(p), 6, 6, 6))
    for w, j in itertools.permutations(range(6), 2):
        x = p ** l3
        x[:, [w, j]] = 0
        q3[:, w, j] = x / x.sum(1, keepdims=True)
    m3 = q3 > 0
    q3 = np.where(m3, isotonic(q3, c3["x"], c3["y"], eps), 0.0)
    q3 = q3 / np.where(m3.any(3, keepdims=True), q3.sum(3, keepdims=True), 1.0)
    i, j, k = PERMS[:, 0], PERMS[:, 1], PERMS[:, 2]
    return p[:, i] * q2[:, i, j] * q3[:, i, j, k], q2, q3


def cond_top(pw: np.ndarray, q2: np.ndarray, q3: np.ndarray, rookie: np.ndarray, n_first: int = 3, n_next: int = 2) -> list | None:
    """1レースの木（オーナーの決定 2026-12-09）。1着の見込み pw の上位 n_first 艇（新人は除く）ごとに、条件つき2着の上位 n_next 艇と、その各々に条件つき3着の上位 n_next 艇。
    p は条件つきの確率（2着 P(j|w)・3着 P(k|w,j)）。3着の % を出すかは画面が決める（較正が届かない、依頼元 2026-12-09）。候補が無ければ None"""
    out = []
    for w in [int(b) for b in np.argsort(-pw, kind="stable") if not rookie[b]][:n_first]:
        nxt = []
        for j in [int(b) for b in np.argsort(-q2[w], kind="stable") if b != w][:n_next]:
            th = [int(b) for b in np.argsort(-q3[w, j], kind="stable") if b not in (w, j)][:n_next]
            nxt.append(dict(second=j + 1, p=float(q2[w, j]), third=[dict(boat=b + 1, p=float(q3[w, j, b])) for b in th]))
        out.append(dict(first=w + 1, next=nxt))
    return out or None


def lp3(p3: np.ndarray) -> np.ndarray:
    p = np.clip(p3, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def load_booster(path: str, sha256: str):
    import lightgbm as lgb
    got = hashlib.sha256(open(path, "rb").read()).hexdigest()
    if got != sha256:
        raise RuntimeError(f"{os.path.basename(path)} の sha256 が manifest と違う（{got[:12]} ≠ {sha256[:12]}）")
    return lgb.Booster(model_file=path)


def predict(inp: dict, man: dict, model, growth) -> tuple[list, list, dict]:
    """(書く行, 関門で外したレース, 抑えた艇の数)。model・growth は predict(DataFrame) を持つ物"""
    skipped = [dict(race_id=r["race_id"], reason=why) for r in inp["races"] if (why := gate(r))]
    races = [r for r in inp["races"] if not gate(r)]
    if not races:
        return [], skipped, {}
    df = build({**inp, "races": races}).sort_values(["race_id", "boat"]).reset_index(drop=True)
    df["p"] = model.predict(df[M2_COLS])
    pw = df["p"].to_numpy().reshape(-1, 6)
    pw = pw / pw.sum(1, keepdims=True)
    tri = trifecta_probs(pw, *man["lambda"])
    p3, p2 = top3_prob(tri), top3_prob(tri, 2)
    df["p3"] = p3.reshape(-1)
    rookie = np.array([is_rookie(r, d, man["rookie_rid_over"]) for r, d in zip(df["rid"], df["days_since_debut"])])
    df["p3_rookie"] = np.nan
    if rookie.any():
        runs = pd.DataFrame(inp["rookie_runs"], columns=["rid", "d", "rn", "race_id", "boat", "pos"])
        today = df.loc[rookie, ["rid", "d", "rn", "race_id", "boat"]].assign(pos=np.nan)
        h = history(pd.concat([runs.assign(d=pd.to_datetime(runs["d"])), today], ignore_index=True))
        x = today.join(h, on=["race_id", "boat"]).assign(lp3=lp3(df.loc[rookie, "p3"].to_numpy()), days=df.loc[rookie, "days_since_debut"].to_numpy())
        for c in ("nwr", "lwr", "cls", "m2"):
            x[c] = df.loc[rookie, c].to_numpy()
        df.loc[rookie, "p3_rookie"] = growth.predict(x[GBM_COLS])
    iso = man["isotonic"]  # 艇ごと。2着内も 3着内と同じ作り（画面の表の列、2026-12-09）
    p3c, p2c = (np.stack([isotonic(p[:, b], iso[k][str(b + 1)]["x"], iso[k][str(b + 1)]["y"], iso["eps"]) for b in range(6)], 1)
                for p, k in ((p3, "top3"), (p2, "top2")))
    # 別々に補正するので順が逆になりうる。艇ごとに 1着 ≤ 2着内 ≤ 3着内 に抑えて書く（画面と較正の集計が同じ値を見る、画面のセッション 2026-12-09）
    p2o, pwo = np.minimum(p2c, p3c), np.minimum(pw, np.minimum(p2c, p3c))
    tc = man["trifecta"]  # 木と120組（6艇の表とは作りが違う、上の trifecta_cond）
    p_tri, q2, q3 = trifecta_cond(pw, *man["lambda"], tc["ratio2"], tc["cond2"], tc["cond3"], iso["eps"])
    adult = ~rookie.reshape(-1, 6)
    clamps = dict(top2=int(((p2o < p2c) & adult).sum()), win=int(((pwo < pw) & adult).sum()))
    rows = []
    for k, (race_id, g) in enumerate(df.groupby("race_id", sort=True)):
        rk = rookie[g.index]
        bands = {b: None if rk[b - 1] else band(p3[k, b - 1], man["line"][str(b)], man["band_edges"][str(b)]) for b in (5, 6)}
        rows.append(dict(race_id=race_id, racer_ids=[int(x) for x in g["rid"]],
                         p_win=[float(x) for x in pwo[k]], p_top2=[float(x) for x in p2o[k]], p_top3=[float(x) for x in p3c[k]],
                         p_top3_rookie=[float(x) if r else None for x, r in zip(g["p3_rookie"], rk)],
                         is_female_race=bool(g["fg"].iloc[0] == "female"), alert5_band=bands[5], alert6_band=bands[6],
                         p_trifecta=[float(x) for x in p_tri[k]], cond_top=cond_top(pw[k], q2[k], q3[k], rk)))
    return rows, skipped, clamps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--models", default=os.path.join(os.path.dirname(MANIFEST), "..", "models", "outer_alert", "v1"))
    a = ap.parse_args()
    man = json.load(open(MANIFEST))
    x = json.load(open(os.path.join(a.dir, "input.json")))
    gate_day = day_gate(x, x["races"], man)
    rows, skipped = [], []
    if gate_day["day_ok"]:
        model = load_booster(os.path.join(a.models, man["win_model"]), man["models"][man["win_model"]]["sha256"])
        growth = load_booster(os.path.join(a.models, man["growth_model"]), man["models"][man["growth_model"]]["sha256"])
        if model.feature_name() != M2_COLS or growth.feature_name() != GBM_COLS:
            raise RuntimeError("モデルの列が features.py の M2_COLS・GBM_COLS と違う")
        rows, skipped, gate_day["clamped"] = predict(from_export(x), man, model, growth)
    out = dict(race_date=x["race_date"], model_version=man["model_version"], races=rows, skipped=skipped, gate=gate_day)
    json.dump(out, open(os.path.join(a.dir, "predictions.json"), "w"), ensure_ascii=False)
    print(f"関門 {gate_day}｜書く {len(rows)}R・外す {len(skipped)}R" + "".join(f"\n  {s['race_id']}: {s['reason']}" for s in skipped))
    if not gate_day["day_ok"]:
        sys.exit("日の関門で止めた（前日の結果か、コース別の集計が足りない）。08:10 の回へ回す")


if __name__ == "__main__":
    main()
