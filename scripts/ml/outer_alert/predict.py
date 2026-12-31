"""5号艇・6号艇アラートの朝の推論（plan §1 の手順3）。export.js の <dir>/input.json を読み、1レース1行の予測を <dir>/predictions.json に書く。

  python scripts/ml/outer_alert/predict.py --dir <dir> [--models scripts/ml/models/outer_alert/v1]
入出力の形は共有メモ outer-alert-io-contract（DB・朝のジョブのセッションと合わせた物）。日の関門で落ちたら races を空にして終了コード 1。
流れ: 関門 → 汎用モデル（M2）の1着 → 2着・3着を直に学んだ C1（1着を条件に2着、1・2着を条件に3着）→ 3連単120組・木・6艇の2着内・3着内 → 5・6号艇の線・帯（C1 の3着内）。
新人の成長モデルの入力だけは、Henery–Stern（λ manifest）の3着内（成長モデルがその値で学んだため。依頼元 2026-12-09）。
値は manifest.json に固定（plan §3）。C1 の作りは研究の cond_model.py（stage_feats・stage_probs）と同じ。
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
from features import GBM_COLS, M2_COLS, OWN_COLS, OWN_FACTS, OWN_MONTHS, ROOKIE_DAYS, build, history, own_course  # noqa: E402

MANIFEST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "manifest.json")
PERMS = np.array(list(itertools.permutations(range(6), 3)))  # 3連単 120 通り（艇の添字 0..5）
PI, PJ, PK = PERMS[:, 0], PERMS[:, 1], PERMS[:, 2]
REL = ["nwr", "lwr", "m2", "st6", "c_top3", "cls"]  # C1 の条件の艇との差の列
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


def stage_feats(X: np.ndarray, P: np.ndarray, cond: list) -> tuple:
    """C1 の列（研究の cond_model.stage_feats の use_pm=True と同じ）。X (R,6,M2_COLS)・P (R,6) の1着・cond は条件の艇の添字 (R,) の list（2着は [w]、3着は [w, j]）。
    返り値 (R,候補,列)・候補の添字 (R,候補)・列名"""
    R, n = len(X), np.arange(len(X))
    excl = np.zeros((R, 6), bool)
    for c in cond:
        excl[n, c] = True
    if not (excl.sum(1) == len(cond)).all():
        raise ValueError("条件の艇が重なっている")
    cand = np.argsort(excl, axis=1, kind="stable")[:, :6 - len(cond)]
    nc = cand.shape[1]
    Xc = np.take_along_axis(X, cand[:, :, None], 1)
    parts, names, ri = [Xc], list(M2_COLS), [M2_COLS.index(c) for c in REL]
    pc = np.take_along_axis(P, cand, 1)
    rank6 = (-P).argsort(1).argsort(1) + 1
    pm = [pc, pc / np.maximum(1 - sum(P[n, c] for c in cond), 1e-9)[:, None], (-pc).argsort(1).argsort(1) + 1]
    pm_names = ["pm", "pm_rest", "pm_rank_rest"]
    for tag, c in zip("wj", cond):
        parts += [np.broadcast_to((c + 1)[:, None, None], (R, nc, 1)).astype(float), ((cand + 1) - (c + 1)[:, None])[:, :, None].astype(float),
                  Xc[:, :, ri] - X[n, c][:, None, ri]]
        names += [f"boat_{tag}", f"dboat_{tag}"] + [f"rel_{x}_{tag}" for x in REL]
        pm += [np.broadcast_to(P[n, c][:, None], (R, nc)), np.broadcast_to(rank6[n, c][:, None], (R, nc))]
        pm_names += [f"pm_{tag}", f"pm_rank6_{tag}"]
    return np.concatenate(parts + [np.stack(pm, 2).astype(float)], 2), cand, names + pm_names


def stage_probs(bsts: list, X: np.ndarray, P: np.ndarray, cond: list) -> np.ndarray:
    """条件の下の候補の確率 (R,6)。seed ごとに割り直してから平均。条件の艇は0、和は1"""
    F, cand, names = stage_feats(X, P, cond)
    df = pd.DataFrame(F.reshape(-1, F.shape[2]), columns=names)
    p = np.mean([(q := b.predict(df).reshape(cand.shape)) / q.sum(1, keepdims=True) for b in bsts], 0)
    out = np.zeros((len(X), 6))
    np.put_along_axis(out, cand, p, 1)
    return out


def cond_probs(b2: list, b3: list, X: np.ndarray, P: np.ndarray) -> tuple:
    """条件つき2着 Q2[r,w,j] = P(j|w) と3着 Q3[r,w,j,k] = P(k|w,j)、120組 P(w)·Q2·Q3（研究の Cond.full と同じ）"""
    R = len(P)
    Q2, Q3 = np.zeros((R, 6, 6)), np.zeros((R, 6, 6, 6))
    for w in range(6):
        Q2[:, w] = stage_probs(b2, X, P, [np.full(R, w)])
        for j in (j for j in range(6) if j != w):
            Q3[:, w, j] = stage_probs(b3, X, P, [np.full(R, w), np.full(R, j)])
    return P[:, PI] * Q2[:, PI, PJ] * Q3[:, PI, PJ, PK], Q2, Q3


def cond_top(pw: np.ndarray, q2: np.ndarray, q3: np.ndarray, rookie: np.ndarray, n_first: int = 3, n_next: int = 2) -> list | None:
    """1レースの木（オーナーの決定 2026-12-09）。1着の見込み pw の上位 n_first 艇（新人は除く）ごとに、条件つき2着の上位 n_next 艇と、その各々に条件つき3着の上位 n_next 艇。
    p は条件つきの確率（2着 P(j|w)・3着 P(k|w,j)）。同点は艇番の小さい方。候補が無ければ None"""
    out = []
    for w in [int(b) for b in np.argsort(-pw, kind="stable") if not rookie[b]][:n_first]:
        nxt = []
        for j in [int(b) for b in np.argsort(-q2[w], kind="stable") if b != w][:n_next]:
            th = [int(b) for b in np.argsort(-q3[w, j], kind="stable") if b not in (w, j)][:n_next]
            nxt.append(dict(second=j + 1, p=float(q2[w, j]), third=[dict(boat=b + 1, p=float(q3[w, j, b])) for b in th]))
        out.append(dict(first=w + 1, next=nxt))
    return out or None


def x_rows(X: np.ndarray) -> list:
    """(6,列) の特徴量 → 6行の list。NaN は None（JSON の null）。締切前の出し直し（Vercel cron の JS）が木を評価する入力"""
    return [[None if np.isnan(v) else float(v) for v in row] for row in X]


def lp3(p3: np.ndarray) -> np.ndarray:
    p = np.clip(p3, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def win_probs(models: list, X) -> np.ndarray:
    """1着の確率 (R,6)。木ごとに6艇で割り直してから平均する（stage_probs の seed の平均と同じ順。1本ならその木の値そのもの）。X は艇番の順の (R*6, 列)"""
    if not models:
        raise ValueError("1着の木が無い")
    return np.mean([(q := np.asarray(m.predict(X), float).reshape(-1, 6)) / q.sum(1, keepdims=True) for m in models], 0)


def own_rows(own: tuple | None, k: int, race_date) -> dict | None:
    """k 番目のレースの own_morning。rows は木に入れた値そのまま（丸めない。後で木を当て直して照らす）、facts は画面が使う回数"""
    if own is None:
        return None
    s, d = slice(k * 6, k * 6 + 6), pd.Timestamp(race_date)
    return dict(cols=OWN_COLS, rows=own[0][s].tolist(),
                facts=dict(cols=OWN_FACTS, rows=own[1][s].tolist(), **{"from": str((d.to_period("M") - OWN_MONTHS).start_time.date()), "to": str((d - pd.Timedelta(days=1)).date())}))


def load_booster(path: str, sha256: str):
    import lightgbm as lgb
    got = hashlib.sha256(open(path, "rb").read()).hexdigest()
    if got != sha256:
        raise RuntimeError(f"{os.path.basename(path)} の sha256 が manifest と違う（{got[:12]} ≠ {sha256[:12]}）")
    return lgb.Booster(model_file=path)


def own_or_none(df: pd.DataFrame, st_all: list, man: dict):
    """本人のコース別の成績。1着の木が使わない版（win_own が無い）では残すだけの値なので、計算が落ちても警告して None にし、朝の全行を落とさない。使う版では投げる"""
    if "own" not in man:
        return None
    try:
        return own_course(df, st_all, man["own"]["table"], man["own"]["weight"])
    except (KeyError, ValueError, TypeError) as e:  # 表に無い級・数でない回数。ほかの例外は作りの誤りなので投げる
        if man.get("win_own"):
            raise
        print(f"⚠️ 本人のコース別の成績を作れない（own は null で続ける）: {type(e).__name__}: {e}", file=sys.stderr)
        return None


def predict(inp: dict, man: dict, win: list, growth, b2: list, b3: list) -> tuple[list, list]:
    """(書く行, 関門で外したレース)。win（1着の木。種の平均）・b2・b3（C1 の2着・3着、seed ごと）の要素と growth は predict(DataFrame) を持つ物"""
    skipped = [dict(race_id=r["race_id"], reason=why) for r in inp["races"] if (why := gate(r))]
    races = [r for r in inp["races"] if not gate(r)]
    if not races:
        return [], skipped
    df = build({**inp, "races": races}).sort_values(["race_id", "boat"]).reset_index(drop=True)
    own = own_or_none(df, inp["st_all"], man)
    if man.get("win_own") and own is None:
        raise RuntimeError("1着の木は本人のコース別の成績を使うが、RPC の返りに回数（fin_n・w1・t3）が無い")
    pw = win_probs(win, df[M2_COLS].assign(**dict(zip(OWN_COLS, own[0].T))) if man.get("win_own") else df[M2_COLS])
    p3 = top3_prob(trifecta_probs(pw, *man["lambda"]))  # 新人の成長モデルの入力（HS）
    df["p3"] = p3.reshape(-1)
    X = df[M2_COLS].to_numpy(float).reshape(-1, 6, len(M2_COLS))
    p_tri, q2, q3 = cond_probs(b2, b3, X, pw)
    p2c, p3c = top3_prob(p_tri, 2), top3_prob(p_tri)  # 6艇の表の2着内・3着内（C1 の周辺。1着 ≤ 2着内 ≤ 3着内 は自然に成り立つ）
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
    rows = []
    for k, (race_id, g) in enumerate(df.groupby("race_id", sort=True)):
        rk = rookie[g.index]
        bands = {b: None if rk[b - 1] else band(p3c[k, b - 1], man["line"][str(b)], man["band_edges"][str(b)]) for b in (5, 6)}
        rows.append(dict(race_id=race_id, racer_ids=[int(x) for x in g["rid"]],
                         p_win=[float(x) for x in pw[k]], p_top2=[float(x) for x in p2c[k]], p_top3=[float(x) for x in p3c[k]],
                         p_top3_rookie=[float(x) if r else None for x, r in zip(g["p3_rookie"], rk)],
                         is_female_race=bool(g["fg"].iloc[0] == "female"), alert5_band=bands[5], alert6_band=bands[6],
                         p_trifecta=[float(x) for x in p_tri[k]], cond_top=cond_top(pw[k], q2[k], q3[k], rk), x=x_rows(X[k]), own=own_rows(own, k, g["d"].iloc[0])))
    return rows, skipped


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--models", help="既定は download.js の置き場 scripts/ml/models/outer_alert/<manifest の version>")
    a = ap.parse_args()
    man = json.load(open(MANIFEST))
    a.models = a.models or os.path.join(os.path.dirname(MANIFEST), "..", "models", "outer_alert", man["version"])
    x = json.load(open(os.path.join(a.dir, "input.json")))
    gate_day = day_gate(x, x["races"], man)
    rows, skipped = [], []
    if gate_day["day_ok"]:
        win = [load_booster(os.path.join(a.models, f), man["models"][f]["sha256"]) for f in man["win_models"]]
        growth = load_booster(os.path.join(a.models, man["growth_model"]), man["models"][man["growth_model"]]["sha256"])
        b2, b3 = ([load_booster(os.path.join(a.models, f), man["models"][f]["sha256"]) for f in man["cond_models"][s]] for s in ("s2", "s3"))
        if any(m.feature_name() != M2_COLS + (OWN_COLS if man.get("win_own") else []) for m in win) or growth.feature_name() != GBM_COLS or any(b.feature_name()[:len(M2_COLS)] != M2_COLS for b in b2 + b3):
            raise RuntimeError("モデルの列が features.py の M2_COLS・GBM_COLS と違う")
        rows, skipped = predict(from_export(x), man, win, growth, b2, b3)
    out = dict(race_date=x["race_date"], model_version=man["model_version"], m2_cols=M2_COLS, races=rows, skipped=skipped, gate=gate_day)
    json.dump(out, open(os.path.join(a.dir, "predictions.json"), "w"), ensure_ascii=False, allow_nan=False)  # NaN は JSON.parse も jsonb も通らない（x は x_rows で null にする）
    print(f"関門 {gate_day}｜書く {len(rows)}R・外す {len(skipped)}R" + "".join(f"\n  {s['race_id']}: {s['reason']}" for s in skipped))
    if not gate_day["day_ok"]:
        sys.exit("日の関門で止めた（前日の結果か、コース別の集計が足りない）。08:10 の回へ回す")


if __name__ == "__main__":
    main()
