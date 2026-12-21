"""2着・3着をモデルに直に学ばせる（1着の艇を条件にした2着の GBM と、1・2着を条件にした3着の GBM）。1着は M2 のまま、連鎖の式で120組を作る。

事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-09/cond-model-prereg.md（審査の反映を含む。数は repo に書かない）。
比べる相手: (i) M2＋Henery–Stern、(b) (iv)＋2着・3着の isotonic（marks_cond_calib.py）。
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/stage1-condition-search/cond_model.py prep    # M2 の列の表を作る（確認の期は除く）
  $PY scripts/analysis/stage1-condition-search/cond_model.py dev     # 伸ばす窓 2021〜2023 で候補と (b) を比べて1つ選ぶ
  $PY scripts/analysis/stage1-condition-search/cond_model.py fix     # 選んだ候補を 2020〜2023 で学び直して sha を出す
  $PY scripts/analysis/stage1-condition-search/cond_model.py main    # 本体の期を1回だけ測る（2回目は止める）
  $PY scripts/analysis/stage1-condition-search/cond_model.py prep_confirm && $PY … confirm  # 確認の期を1回だけ（オーナーの決定 12/9）
入力: stage1/m2 の m-preds-explore.pkl・more-preds-main.pkl・features-all.pkl ほか more_model.load の材料。出力: stage1/cond/
"""
import hashlib
import json
import os
import sys
import types
from math import erfc, sqrt

os.environ.setdefault("M_DROP", "w,b2,b2_rank")
M2DIR = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/m2")
os.environ.setdefault("OUT_DIR", M2DIR)

import lightgbm as lgb  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sklearn.isotonic import IsotonicRegression  # noqa: E402
from sklearn.metrics import roc_auc_score  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_stub = types.ModuleType("verify_m_calib")  # marks_run の import の連鎖で使わない物を空で差す（marks_cond_calib と同じ）
_stub.cat = _stub.fit_all = _stub.frame = None
sys.modules.setdefault("verify_m_calib", _stub)
import marks_cond_calib as cc  # noqa: E402
import marks_joint as mj  # noqa: E402
import marks_run as mr  # noqa: E402
import confirm as cf  # noqa: E402
from more_model import CANDS  # noqa: E402
from train_eval import PARAMS  # noqa: E402

OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/cond")
COLS = CANDS["M"]
REL = ["nwr", "lwr", "m2", "st6", "c_top3", "cls"]
CAT = ["v", "venue_boat"]
MAX_ROUNDS = 2000
SEEDS = (7, 8, 9)
Z = 3.02  # 問い4つ（片側 0.005/4）
SPARSE = (5, 7, 8)
MIN_EFFECT = -0.002  # 目安、根拠なし（round2 と同じ線）
CONF_A, CONF_B = pd.Timestamp("2024-01-01"), pd.Timestamp("2025-12-02")
MAIN_A, MAIN_B = pd.Timestamp("2025-12-03"), pd.Timestamp("2026-12-05")
YEARS = (2020, 2021, 2022, 2023)
CANDIDATES = {"C0": False, "C1": True}  # 名前 → p_M の列を使うか
I, J, K, IDX = mj.I, mj.J, mj.K, mj.IDX
say = mj.say
os.makedirs(OUT, exist_ok=True)


# ---------------------------------------------------------------- 材料
def prep():
    from more_model import load
    assert json.load(open(f"{M2DIR}/m-preds-explore.key.json")) == COLS, "M2 の列が m-preds-explore と違う"
    df = load()
    df = df[((df["d"] >= "2020-01-01") & (df["d"] < CONF_A)) | ((df["d"] >= MAIN_A) & (df["d"] <= MAIN_B))]
    assert not ((df["d"] >= CONF_A) & (df["d"] <= CONF_B)).any()
    df[["race_id", "d", *COLS]].sort_values(["race_id", "boat"]).to_pickle(f"{OUT}/feat.pkl")
    print(f"feat.pkl {df['race_id'].nunique()}R", flush=True)


def load_sets(confirm=False):
    """confirm=True のときだけ確認の期も読む（オーナーの決定 12/9 の1回の判定）。年（2020〜2023）と本体の期の組。各組は ids・d・v・W・S2・S3・P（M2 の1着の見込み、レースで和1）・X（R,6,列）・blk・nb"""
    f = pd.read_pickle(f"{M2DIR}/features-all.pkl")[["race_id", "d", "v", "boat", "pos", "refund"]]
    f = f[((f["d"] >= "2020-01-01") & (f["d"] < CONF_A)) | ((f["d"] >= MAIN_A) & (f["d"] <= MAIN_B))
          | (confirm & (f["d"] >= CONF_A) & (f["d"] <= CONF_B))]
    f = f.sort_values(["race_id", "boat"], kind="stable")
    f = f[f.groupby("race_id")["boat"].transform("size") == 6]
    assert (f["boat"].to_numpy().reshape(-1, 6) == np.arange(1, 7)).all()
    pos = f["pos"].to_numpy().reshape(-1, 6)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (f["refund"].to_numpy().reshape(-1, 6).sum(1) == 0)
    base = dict(ids=f["race_id"].to_numpy()[::6], d=f["d"].to_numpy()[::6], v=f["v"].to_numpy()[::6].astype(int),
                W=(pos == 1).argmax(1), S2=(pos == 2).argmax(1), S3=(pos == 3).argmax(1))
    base = {k: v[ok] for k, v in base.items()}
    feat = pd.read_pickle(f"{OUT}/feat.pkl")
    if confirm:
        feat = pd.concat([feat, pd.read_pickle(f"{OUT}/feat-confirm.pkl")]).sort_values(["race_id", "boat"], kind="stable")
    feat = feat[feat.groupby("race_id")["boat"].transform("size") == 6]
    fid = feat["race_id"].to_numpy()[::6]
    X = feat[COLS].to_numpy(float).reshape(-1, 6, len(COLS))
    xi = {r: i for i, r in enumerate(fid)}
    files = ["m-preds-explore.pkl", "more-preds-main.pkl"] + (["more-preds-confirm.pkl"] if confirm else [])
    preds = pd.concat([pd.read_pickle(f"{M2DIR}/{x}")[["race_id", "boat", "p_M"]] for x in files])
    piv = preds.pivot(index="race_id", columns="boat", values="p_M").reindex(columns=range(1, 7)).dropna()
    pi = {r: i for i, r in enumerate(piv.index)}
    Pall = piv.to_numpy()
    keep = np.array([r in xi and r in pi for r in base["ids"]])
    base = {k: v[keep] for k, v in base.items()}
    base["X"] = X[[xi[r] for r in base["ids"]]]
    P = Pall[[pi[r] for r in base["ids"]]]
    base["P"] = P / P.sum(1, keepdims=True)
    sets = {}
    for y in YEARS:
        m = (base["d"] >= np.datetime64(f"{y}-01-01")) & (base["d"] < np.datetime64(f"{y + 1}-01-01"))
        sets[y] = {k: v[m] for k, v in base.items()}
    m = base["d"] >= MAIN_A.to_datetime64()
    sets["main"] = {k: v[m] for k, v in base.items()}
    if confirm:
        m = (base["d"] >= CONF_A.to_datetime64()) & (base["d"] <= CONF_B.to_datetime64())
        sets["confirm"] = {k: v[m] for k, v in base.items()}
    for s in sets.values():
        s["blk"], s["nb"] = mr.blocks_of(s["ids"])
    return sets


def join(sets, keys):
    out = {k: np.concatenate([sets[y][k] for y in keys]) for k in ("ids", "d", "v", "W", "S2", "S3", "X", "P")}
    out["blk"], out["nb"] = mr.blocks_of(out["ids"])
    return out


# ---------------------------------------------------------------- 条件つきの列
def stage_feats(X, P, cond, use_pm):
    """cond: 条件の艇の添字（(R,) の配列の list。2着は [w]、3着は [w, j]）。返り値 (R,nc,G) の列・候補の添字 (R,nc)・列名"""
    R = len(X)
    n = np.arange(R)
    excl = np.zeros((R, 6), bool)
    for c in cond:
        excl[n, c] = True
    assert (excl.sum(1) == len(cond)).all(), "条件の艇が重なっている"
    cand = np.argsort(excl, axis=1, kind="stable")[:, :6 - len(cond)]
    nc = cand.shape[1]
    Xc = np.take_along_axis(X, cand[:, :, None], 1)
    parts, names = [Xc], list(COLS)
    ri = [COLS.index(c) for c in REL]
    for t, c in enumerate(cond):
        tag = "w" if t == 0 else "j"
        parts.append(np.broadcast_to((c + 1)[:, None, None], (R, nc, 1)).astype(float))
        parts.append(((cand + 1) - (c + 1)[:, None])[:, :, None].astype(float))
        parts.append(Xc[:, :, ri] - X[n, c][:, None, ri])
        names += [f"boat_{tag}", f"dboat_{tag}"] + [f"rel_{x}_{tag}" for x in REL]
    if use_pm:
        pc = np.take_along_axis(P, cand, 1)
        rest = 1 - sum(P[n, c] for c in cond)
        rank_rest = (-pc).argsort(1).argsort(1) + 1
        rank6 = (-P).argsort(1).argsort(1) + 1
        cols = [pc, pc / np.maximum(rest, 1e-9)[:, None], rank_rest]
        names += ["pm", "pm_rest", "pm_rank_rest"]
        for t, c in enumerate(cond):
            tag = "w" if t == 0 else "j"
            cols += [np.broadcast_to(P[n, c][:, None], (R, nc)), np.broadcast_to(rank6[n, c][:, None], (R, nc))]
            names += [f"pm_{tag}", f"pm_rank6_{tag}"]
        parts.append(np.stack(cols, 2).astype(float))
    return np.concatenate(parts, 2), cand, names


def fit_stage(s, stage, use_pm, seed):
    """学びの期の日付の最後の 20% で早止めして回数を決め、その回数で全部を学び直す（事前登録の審査の反映）"""
    cond = [s["W"]] if stage == 2 else [s["W"], s["S2"]]
    y_act = s["S2"] if stage == 2 else s["S3"]
    F, cand, names = stage_feats(s["X"], s["P"], cond, use_pm)
    y = (cand == y_act[:, None]).reshape(-1).astype(int)
    df = pd.DataFrame(F.reshape(-1, F.shape[2]), columns=names)
    va = np.repeat(s["d"] >= np.sort(s["d"])[int(len(s["d"]) * 0.8)], cand.shape[1])
    prm = {**PARAMS, "seed": seed}
    tr_ds = lgb.Dataset(df[~va], y[~va], categorical_feature=CAT)
    va_ds = lgb.Dataset(df[va], y[va], categorical_feature=CAT, reference=tr_ds)
    es = lgb.train(prm, tr_ds, num_boost_round=MAX_ROUNDS, valid_sets=[va_ds], callbacks=[lgb.early_stopping(50, verbose=False)])
    rounds = int(es.best_iteration)
    return lgb.train(prm, lgb.Dataset(df, y, categorical_feature=CAT), num_boost_round=rounds)


def stage_probs(bsts, X, P, cond, use_pm):
    """条件の下の候補の確率 (R,6)。seed ごとに割り直してから平均。条件の艇の列は0、和は1"""
    F, cand, names = stage_feats(X, P, cond, use_pm)
    df = pd.DataFrame(F.reshape(-1, F.shape[2]), columns=names)
    ps = []
    for b in bsts:
        p = b.predict(df).reshape(cand.shape)
        ps.append(p / p.sum(1, keepdims=True))
    p = np.mean(ps, 0)
    out = np.zeros((len(X), 6))
    np.put_along_axis(out, cand, p, 1)
    return out


class Cond:
    def __init__(self, s, use_pm):
        self.use_pm = use_pm
        self.b2 = [fit_stage(s, 2, use_pm, sd) for sd in SEEDS]
        self.b3 = [fit_stage(s, 3, use_pm, sd) for sd in SEEDS]

    def save(self, prefix):
        files = []
        for st, bs in (("s2", self.b2), ("s3", self.b3)):
            for sd, b in zip(SEEDS, bs):
                f = f"{prefix}_{st}_seed{sd}.txt"
                b.save_model(f)
                files.append(f)
        return files

    @classmethod
    def load(cls, prefix, use_pm):
        o = cls.__new__(cls)
        o.use_pm = use_pm
        o.b2 = [lgb.Booster(model_file=f"{prefix}_s2_seed{sd}.txt") for sd in SEEDS]
        o.b3 = [lgb.Booster(model_file=f"{prefix}_s3_seed{sd}.txt") for sd in SEEDS]
        return o

    def ll_actual(self, s):
        n = np.arange(len(s["W"]))
        q2 = stage_probs(self.b2, s["X"], s["P"], [s["W"]], self.use_pm)[n, s["S2"]]
        q3 = stage_probs(self.b3, s["X"], s["P"], [s["W"], s["S2"]], self.use_pm)[n, s["S3"]]
        return -np.log(np.clip(s["P"][n, s["W"]] * q2 * q3, 1e-12, 1))

    def full(self, s):
        R = len(s["P"])
        Q2, Q3 = np.zeros((R, 6, 6)), np.zeros((R, 6, 6, 6))
        for w in range(6):
            wa = np.full(R, w)
            Q2[:, w] = stage_probs(self.b2, s["X"], s["P"], [wa], self.use_pm)
            for j in range(6):
                if j != w:
                    Q3[:, w, j] = stage_probs(self.b3, s["X"], s["P"], [wa, np.full(R, j)], self.use_pm)
        Pj = s["P"][:, I] * Q2[:, I, J] * Q3[:, I, J, K]
        assert np.allclose(Pj.sum(1), 1.0, atol=1e-9)
        return Pj, Q2, Q3


def b_fit(L):
    ratio = mr.ratio_table(L["P"], L["W"], L["S2"])
    f2, f3 = cc.fit_cand("b", L, ratio)
    return ratio, f2, f3


# ---------------------------------------------------------------- dev
def sharpness(sets):
    for y in (*YEARS, "main"):
        s = sets[y]
        n = np.arange(len(s["W"]))
        say(f"  p_M の鋭さ {y}: 1位の平均の確率 {s['P'].max(1).mean():.4f}  1着 log loss {-np.log(s['P'][n, s['W']]).mean():.4f}  {len(n)}R")


def dev():
    sets = load_sets()
    say("-- 学びの年ごとの p_M（期の外の M2）の鋭さ（本体の期は 2023 年までの M2）")
    sharpness(sets)
    res = {}
    for y in (2021, 2022, 2023):
        L, T = join(sets, [x for x in YEARS if x < y]), sets[y]
        assert L["d"].max() < np.datetime64(f"{y}-01-01")
        row = {"(i)": cc.ll_actual(T, np.ones((6, 6)), None, None).mean()}
        ratio, f2, f3 = b_fit(L)
        row["(b)"] = cc.ll_actual(T, ratio, f2, f3).mean()
        for name, use_pm in CANDIDATES.items():
            m = Cond(L, use_pm)
            row[name] = m.ll_actual(T).mean()
            say(f"    {y} {name} 回数 2着 {[b.current_iteration() for b in m.b2]} 3着 {[b.current_iteration() for b in m.b3]}")
            if y == 2023:
                m.save(f"{OUT}/dev2023_{name}")
        res[y] = row
        say(f"{y}（学び {len(L['W'])}R → 測る {len(T['W'])}R）3連単 log loss: " + "  ".join(f"{k} {v:.4f}" for k, v in row.items()))
    best = None
    for name in CANDIDATES:
        diffs = [res[y][name] - res[y]["(b)"] for y in res]
        ok = np.mean(diffs) < 0 and sum(d < 0 for d in diffs) >= 2
        mean = float(np.mean([res[y][name] for y in res]))
        say(f"  {name} − (b) 年ごと {[round(d, 4) for d in diffs]} 平均 {np.mean(diffs):+.4f} → {'条件を満たす' if ok else '満たさない'}")
        if ok and (best is None or mean < best[1]):
            best = (name, mean)
    chosen = best[0] if best else None
    say(f"選んだ: {chosen}" if chosen else "選べる候補なし。事前登録どおり本体の期は測らない")
    json.dump(dict(years={str(k): v for k, v in res.items()}, chosen=chosen), open(f"{OUT}/dev.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/dev.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- fix
def fix():
    chosen = json.load(open(f"{OUT}/dev.json"))["chosen"]
    if not chosen:
        sys.exit("dev で選べた候補が無い")
    sets = load_sets()
    LF = join(sets, YEARS)
    assert LF["d"].max() < CONF_A.to_datetime64()
    m = Cond(LF, CANDIDATES[chosen])
    files = m.save(f"{OUT}/model")
    meta = dict(chosen=chosen, use_pm=CANDIDATES[chosen], seeds=list(SEEDS), trained="2020-01-01〜2023-12-31", races=int(len(LF["W"])),
                rounds=dict(s2=[b.current_iteration() for b in m.b2], s3=[b.current_iteration() for b in m.b3]),
                sha256={os.path.basename(f): hashlib.sha256(open(f, "rb").read()).hexdigest() for f in files})
    json.dump(meta, open(f"{OUT}/registered.json", "w"), ensure_ascii=False, indent=1)
    print(json.dumps(meta, ensure_ascii=False, indent=1))
    # 本体の期を開く前の、木の帯の件数と幅の見込み（2023 の dev の形で。事前登録の審査の反映）
    D = sets[2023]
    Cd = Cond.load(f"{OUT}/dev2023_{chosen}", CANDIDATES[chosen])
    _, Q2, Q3 = Cd.full(D)
    say(f"-- 見込み: 2023 の dev の形（{chosen}、学び 2020〜2022）で木の9種類の帯の件数と95%の幅。本体の期は件数がほぼ同じ")
    for r in range(3):
        tree_rank(D, Q2, Q3, r, f"2023 dev {chosen}")
    open(f"{OUT}/fix.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- 評価の表
def bins5(p, y, blk, nb, label):
    """5分位の帯の予測と実際。返り値 (点の最大|差|, 塊の95%の幅の0から遠い端の最大|値|)"""
    d = p - y
    ci = mr.bci(d, blk, nb)
    say(f"  {label}: n={len(p)} 予測 {p.mean() * 100:.2f}% 実際 {y.mean() * 100:.2f}% 差 {d.mean() * 100:+.2f}pt [{ci[0] * 100:+.2f},{ci[1] * 100:+.2f}]")
    g = np.digitize(p, np.quantile(p, np.linspace(0, 1, 6)[1:-1]))
    pt = far = 0.0
    for q in range(5):
        m = g == q
        c = mr.bci_sel(d[m], blk, nb, m)
        say(f"     帯{q + 1} n={int(m.sum()):5d} 予測/実際 {p[m].mean() * 100:5.1f}/{y[m].mean() * 100:5.1f} {d[m].mean() * 100:+5.2f}[{c[0] * 100:+5.2f},{c[1] * 100:+5.2f}]")
        pt, far = max(pt, abs(d[m].mean()) * 100), max(far, abs(c[0]) * 100, abs(c[1]) * 100)
    say(f"     点の最大|差| {pt:.2f}pt  幅の端の最大 {far:.2f}pt")
    return pt, far, abs(d.mean()) * 100, max(abs(ci[0]), abs(ci[1])) * 100


def tree_rank(s, Q2, Q3, r, label):
    """画面の木: 1着の見込みの r 位（0 始まり、同点は艇番の小さい方）の艇 w → その前提の2着の最有力 j → その前提の3着の最有力 k。3段の (点, 端)"""
    n = np.arange(len(s["W"]))
    P, W, S2, S3, blk, nb = s["P"], s["W"], s["S2"], s["S3"], s["blk"], s["nb"]
    fw = np.argsort(-P, 1, kind="stable")[:, r]
    say(f"\n-- {label}: 木の枝（1着の見込み {r + 1} 位の艇を条件に）")
    out = [bins5(P[n, fw], (W == fw).astype(float), blk, nb, f"1着 {r + 1}位の艇が1着")]
    m = W == fw
    j = Q2[n, fw].argmax(1)
    out.append(bins5(Q2[n, fw, j][m], (S2 == j)[m].astype(float), blk[m], nb, "2着 その艇が勝ったときの2着の最有力"))
    m2 = m & (S2 == j)
    k = Q3[n, fw, j].argmax(1)
    out.append(bins5(Q3[n, fw, j, k][m2], (S3 == k)[m2].astype(float), blk[m2], nb, "3着 さらにその2着が来たときの3着の最有力"))
    return out


def topk_lines(Pj, act, blk, nb, label):
    say(f"\n-- {label}: 各レースの見込み上位k組の予測の和と実際（全体と5分位の帯）")
    order = np.argsort(-Pj, axis=1, kind="stable")
    res = []
    for k in (1, 3, 5):
        top = order[:, :k]
        pred = np.take_along_axis(Pj, top, 1).sum(1)
        hit = (top == act[:, None]).any(1).astype(float)
        ci = mr.bci(pred - hit, blk, nb)
        whole = (abs((pred - hit).mean()) * 100, max(abs(ci[0]), abs(ci[1])) * 100)
        pt, far = bins5(pred, hit, blk, nb, f"上位{k}組")[:2]
        res.append((max(pt, whole[0]), max(far, whole[1])))
    return res


def all120(Pj, act, label):
    say(f"\n-- {label}: 120組の全体の較正（予測の帯ごと、全レース×120組の行）")
    y = np.zeros_like(Pj)
    y[np.arange(len(act)), act] = 1
    edges = [0, 0.005, 0.01, 0.02, 0.05, 0.10, 1.01]
    for a, b in zip(edges[:-1], edges[1:]):
        m = (Pj >= a) & (Pj < b)
        p, h = Pj[m].mean(), y[m].mean()
        say(f"  {a * 100:4.1f}〜{min(b, 1) * 100:5.1f}%: 行 {int(m.sum()):8d}  予測 {p * 100:6.3f}% 実際 {h * 100:6.3f}%  差 {(p - h) * 100:+.3f}pt  比(予測/実際) {p / max(h, 1e-12):.3f}")


def boat_marg(Pj, places):
    return mj.top3(Pj) if places == 3 else np.stack([Pj[:, (I == b) | (J == b)].sum(1) for b in range(6)], 1)


def iso_fit(p, y):
    return [IsotonicRegression(out_of_bounds="clip", y_min=1e-4, y_max=1 - 1e-4).fit(p[:, b], y[:, b]) for b in range(6)]


def iso_apply(isos, p):
    return np.stack([isos[b].predict(p[:, b]) for b in range(6)], 1)


def outcome(s, places):
    y = np.eye(6)[s["W"]] + np.eye(6)[s["S2"]]
    return y + np.eye(6)[s["S3"]] if places == 3 else y


def alert(p3_main, y_main, p3_dev, ref_flag, label):
    say(f"\n-- {label}: 5号艇・6号艇の3着内をこの形の周辺に替えたら（そのまま。線は 2023 の dev の予測の上位5%。記述）")
    for b in (4, 5):
        p, y = p3_main[:, b], y_main[:, b]
        pc = np.clip(p, 1e-6, 1 - 1e-6)
        ll = -(y * np.log(pc) + (1 - y) * np.log(1 - pc)).mean()
        line = np.quantile(p3_dev[:, b], 0.95)
        f = p >= line
        ov = (f & ref_flag[b]).sum() / max(ref_flag[b].sum(), 1) * 100
        say(f"  {b + 1}号艇 log loss {ll:.4f}  AUC {roc_auc_score(y, p):.4f}  線 {line:.4f} 以上 {f.mean() * 100:.2f}%（1日約{f.sum() / 368:.1f}件）"
            f" 予測 {p[f].mean() * 100:.1f}% 実際 {y[f].mean() * 100:.1f}%  (i) の旗との重なり {ov:.0f}%")


def gains(bsts, label):
    imp = np.mean([b.feature_importance("gain") for b in bsts], 0)
    top = np.argsort(-imp)[:12]
    names = bsts[0].feature_name()
    say(f"  {label} gain の上位: " + "・".join(f"{names[i]} {imp[i] / imp.sum() * 100:.1f}%" for i in top))


def tbl(p, y, s):
    worst = 0.0
    for b in range(6):
        g = np.digitize(p[:, b], np.quantile(p[:, b], np.linspace(0, 1, 11)[1:-1]))
        d = p[:, b] - y[:, b]
        mx = max(abs(d[g == q].mean()) for q in range(10)) * 100
        worst = max(worst, mx)
        say(f"  {b + 1}号艇 予測 {p[:, b].mean() * 100:.2f}% 実際 {y[:, b].mean() * 100:.2f}% 差 {d.mean() * 100:+.2f}pt 10分位の最大|差| {mx:.2f}")
    say(f"  10分位の最大|差|（6艇） {worst:.2f}pt")


def judge(diff, blocks, z):
    cf.Z, cf.Q_LO, cf.Q_HI = z, 100 * 0.5 * erfc(z / sqrt(2)), 100 - 100 * 0.5 * erfc(z / sqrt(2))
    pt, nrm, bs = cf.block_stats(diff, blocks)
    return pt, nrm, bs


# ---------------------------------------------------------------- main（1回だけ）
def prep_confirm():
    """確認の期の M2 の列（オーナーの決定 12/9 で1回だけ使う）"""
    from more_model import load
    df = load()
    df = df[(df["d"] >= CONF_A) & (df["d"] <= CONF_B)]
    df[["race_id", "d", *COLS]].sort_values(["race_id", "boat"]).to_pickle(f"{OUT}/feat-confirm.pkl")
    print(f"feat-confirm.pkl {df['race_id'].nunique()}R", flush=True)


def main(period="main"):
    mark = f"{OUT}/{period}.MEASURED"
    if os.path.exists(mark):
        sys.exit(f"測り済み（{mark}）。2回目は回さない")
    meta = json.load(open(f"{OUT}/registered.json"))
    prereg = open(os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-09/cond-model-prereg.md")).read()
    for f, h in meta["sha256"].items():
        assert hashlib.sha256(open(f"{OUT}/{f}", "rb").read()).hexdigest() == h, f
        assert h in prereg, f"{f} の sha を事前登録に書いてから開く"
    if period == "confirm":
        assert "確認の期を主の判定に1回使う" in prereg, "確認の期を使うことを事前登録に書いてから開く"
    open(mark, "w").write(f"measured {meta['chosen']}\n")
    name, use_pm = meta["chosen"], meta["use_pm"]
    sets = load_sets(confirm=period == "confirm")
    LF, M, D = join(sets, YEARS), sets[period], sets[2023]
    lo, hi = (CONF_A, CONF_B) if period == "confirm" else (MAIN_A, MAIN_B)
    assert M["d"].min() >= lo.to_datetime64() and M["d"].max() <= hi.to_datetime64()
    say(f"{'確認の期' if period == 'confirm' else '本体の期'} {pd.Timestamp(M['d'].min()).date()}〜{pd.Timestamp(M['d'].max()).date()}: {len(M['W'])}R。選んだ {name}（2020〜2023 の {len(LF['W'])}R で学び、seed {list(SEEDS)} の平均）")
    C = Cond.load(f"{OUT}/model", use_pm)
    ratio, f2, f3 = b_fit(LF)
    forms = {"(i)": cc.full_cal(M, np.ones((6, 6)), None, None), "(b)": cc.full_cal(M, ratio, f2, f3), name: C.full(M)}
    r3, g2, g3 = b_fit(join(sets, (2020, 2021, 2022)))
    Cd = Cond.load(f"{OUT}/dev2023_{name}", use_pm)
    devf = {"(i)": cc.full_cal(D, np.ones((6, 6)), None, None)[0], "(b)": cc.full_cal(D, r3, g2, g3)[0], name: Cd.full(D)[0]}

    W, S2, S3 = M["W"], M["S2"], M["S3"]
    act = IDX[W, S2, S3]
    n = np.arange(len(act))
    ll = {k: -np.log(np.clip(f[0][n, act], 1e-12, 1)) for k, f in forms.items()}
    l2 = {k: -np.log(np.clip(f[1][n, W, S2], 1e-12, 1)) for k, f in forms.items()}
    l3 = {k: -np.log(np.clip(f[2][n, W, S2, S3], 1e-12, 1)) for k, f in forms.items()}
    say("\n== 3連単 log loss（1レース平均）: " + "  ".join(f"{k} {v.mean():.4f}（2着の段 {l2[k].mean():.4f}・3着の段 {l3[k].mean():.4f}）" for k, v in ll.items()))
    blocks = np.array([i[:13] for i in M["ids"]])
    for a, b, tag in ((name, "(b)", "主の判定"), (name, "(i)", "副"), ("(b)", "(i)", "副")):
        for z in ((2.94, Z) if period == "confirm" else (Z,)):
            pt, nrm, bs = judge(ll[a] - ll[b], blocks, z)
            ok = max(nrm[1], bs[1]) < 0 and pt <= MIN_EFFECT
            say(f"  {tag} {a} − {b}: {pt:+.4f} 正規［{nrm[0]:+.4f}, {nrm[1]:+.4f}］ 塊［{bs[0]:+.4f}, {bs[1]:+.4f}］（z={z}）"
                f" 2着の段 {(l2[a] - l2[b]).mean():+.4f}・3着の段 {(l3[a] - l3[b]).mean():+.4f} → {'良い' if ok else '良いとは言えない'}（線: 上端<0 かつ点 ≤ {MIN_EFFECT}）")

    worst = {}
    ref_flag = {b: mj.top3(forms["(i)"][0])[:, b] >= np.quantile(mj.top3(devf["(i)"])[:, b], 0.95) for b in (4, 5)}
    for k, (Pj, Q2, Q3) in forms.items():
        say(f"\n======== {k} ========")
        tree = [x for r in range(3) for x in tree_rank(M, Q2, Q3, r, k)]
        tk = topk_lines(Pj, act, M["blk"], M["nb"], k)
        # 開く前に決めた: 帯あたり 1,500R 未満の見込みの3種類（2位の艇の3着・3位の艇の2着・3着、添字 5・7・8）は種類の全体で見る
        cells = [(t[2], t[3]) if i in SPARSE else (t[0], t[1]) for i, t in enumerate(tree)]
        worst[k] = dict(tree_pt=max(c[0] for c in cells), tree_far=max(c[1] for c in cells), top_pt=max(t[0] for t in tk), top_far=max(t[1] for t in tk))
        all120(Pj, act, k)
        say("  （記述）条件つきの全体の10分位")
        cc.cond_tables(M, Q2, Q3, k)
        for places, nm in ((2, "2着内"), (3, "3着内")):
            pm_, ym = boat_marg(Pj, places), outcome(M, places)
            isos = iso_fit(boat_marg(devf[k], places), outcome(D, places))
            for lab, pp in (("そのまま", pm_), ("艇ごとの isotonic（2023 で当て）", iso_apply(isos, pm_))):
                say(f"\n-- {k} {nm} {lab}（記述）")
                tbl(pp, ym, M)
        alert(mj.top3(Pj), outcome(M, 3), mj.top3(devf[k]), ref_flag, k)
    # 木の周辺と表の p_top3（HS＋艇ごとの isotonic）の食い違い
    iso_i = iso_fit(mj.top3(devf["(i)"]), outcome(D, 3))
    tab3 = iso_apply(iso_i, mj.top3(forms["(i)"][0]))
    gap = np.abs(mj.top3(forms[name][0]) - tab3) * 100
    say(f"\n-- 同じ画面の食い違い: {name} の3着内の周辺 と 表の p_top3（(i)＋艇ごとの isotonic）の|差| 平均 {gap.mean():.2f}pt・95%点 {np.quantile(gap, 0.95):.2f}pt・最大 {gap.max():.2f}pt")
    say("\n-- 1着（どの形も M2 のまま）")
    tbl(M["P"], np.eye(6)[W], M)
    say(f"\n-- 付録: {name} の効いた列（seed の平均）")
    gains(C.b2, "2着モデル")
    gains(C.b3, "3着モデル")

    say("\n== 画面の線（目安・根拠なし。各帯の点の|差| ≤ 3pt かつ塊の95%の幅の端 ≤ 4.5pt）")
    for k, w in worst.items():
        t_ok = w["tree_pt"] <= 3 and w["tree_far"] <= 4.5
        c_ok = w["top_pt"] <= 3 and w["top_far"] <= 4.5
        say(f"  {k}: 木の9種類 点 {w['tree_pt']:.2f}・端 {w['tree_far']:.2f} → 木の%: {'出せる' if t_ok else '出せない'}"
            f"｜上位1・3・5組 点 {w['top_pt']:.2f}・端 {w['top_far']:.2f} → 120組の%: {'出せる' if c_ok else '出せない'}")
    open(f"{OUT}/{period}.txt", "w").write("\n".join(mj.LOG) + "\n")


if __name__ == "__main__":
    {"prep": prep, "dev": dev, "fix": fix, "main": main, "prep_confirm": prep_confirm, "confirm": lambda: main("confirm")}[sys.argv[1]]()
