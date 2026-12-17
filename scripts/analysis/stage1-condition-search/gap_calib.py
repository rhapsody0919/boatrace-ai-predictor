"""市場とのずれが控除を越える所を探す（記述の集計2つ、事前登録 2026-12-10/market-calib-prereg.md。依頼: オーナー 12/10）。

集計1 ずれの較正表: r = p_C1 / q（q は −5 のオッズの逆数を控除の分だけ割り戻した市場の確率）の10段 × 券種（× オッズの帯・1号艇を含むか）
集計2 市場の癖: −5 のオッズの帯ごとの回収（C1 を使わない）。単勝は 2026-04〜09-15 も記述で
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/stage1-condition-search/gap_calib.py build   # gap-data.npz の行に単勝・2連単・2連複を足す（calib-data.npz）
  $PY scripts/analysis/stage1-condition-search/gap_calib.py front   # 前半: 全部の段・帯、後半で確かめる段（calib-fixed.json）
  $PY scripts/analysis/stage1-condition-search/gap_calib.py back    # 後半を1回だけ（calib-back.MEASURED）
  $PY scripts/analysis/stage1-condition-search/gap_calib.py early   # 単勝 2026-04〜09-15（記述）
払戻は race_payouts の実際の払戻。返還は 100。出力: stage1/cond/calib-*.txt
"""
import glob
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_model as cm  # noqa: E402
import gap_bet as gb  # noqa: E402
from evaluate_odds import TRI, odds_vec  # noqa: E402
from train_eval import PERMS  # noqa: E402

say = cm.say
DATA = f"{cm.OUT}/calib-data.npz"
FIXED = f"{cm.OUT}/calib-fixed.json"
BACK_MARK = f"{cm.OUT}/calib-back.MEASURED"
PREREG = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-10/market-calib-prereg.md")
EXACTA = list(itertools.permutations(range(6), 2))
EX_KEYS = [f"{a + 1}-{b + 1}" for a, b in EXACTA]
TYPES = ("win", "exacta", "quinella", "wide", "trio", "trifecta")
NAME = dict(win="単勝", exacta="2連単", quinella="2連複", wide="拡連複", trio="3連複", trifecta="3連単")
WINNERS = dict(win=1, exacta=1, quinella=1, wide=3, trio=1, trifecta=1)
EDGES = dict(win=[1.5, 2.0, 3.0, 5.0, 10.0, 20.0], exacta=[3, 5, 10, 20, 50, 100], quinella=[3, 5, 10, 20, 50, 100],
             wide=[1.5, 3, 5, 10, 20, 50], trio=[5, 10, 20, 50, 100, 200], trifecta=[10, 20, 50, 100, 200, 500])
NB = 2000


# ---------------------------------------------------------------- 材料
def combos(t):
    return dict(win=[(b,) for b in range(6)], exacta=EXACTA, quinella=gb.PAIRS, wide=gb.PAIRS, trio=gb.TRIOS, trifecta=[tuple(p) for p in PERMS])[t]


def probs(c1):
    """C1 の120組 → 券種ごとの確率 (R,K)"""
    p2, _, pp, ptr = gb.marg(c1)
    win = np.zeros((len(c1), 6))
    ex = np.zeros((len(c1), 30))
    for k, (a, b, _) in enumerate(PERMS):
        win[:, a] += c1[:, k]
        ex[:, EXACTA.index((a, b))] += c1[:, k]
    qu = np.stack([ex[:, EXACTA.index((a, b))] + ex[:, EXACTA.index((b, a))] for a, b in gb.PAIRS], 1)
    return dict(win=win, exacta=ex, quinella=qu, wide=pp, trio=ptr, trifecta=c1)


def build():
    z, _ = gb.load()
    ids = z["ids"]
    pos = {r: i for i, r in enumerate(ids)}
    n = len(ids)
    W = np.full((n, 6), np.nan)
    for f in sorted(glob.glob(f"{gb.OM}/odds-*.json")):
        for r in json.load(open(f)):
            if r["wm"] == -5 and r["race_id"] in pos:
                W[pos[r["race_id"]]] = [float(r[f"w{k}"]) if r[f"w{k}"] is not None else np.nan for k in range(1, 7)]
    EX, QU = np.full((n, 30), np.nan), np.full((n, 15), np.nan)
    for f in sorted(glob.glob(f"{gb.OM}/ex-*.json")):
        for r in json.load(open(f)):
            if r["race_id"] in pos:
                i = pos[r["race_id"]]
                EX[i] = odds_vec(r["e"], EX_KEYS, "-")
                QU[i] = odds_vec(r["q"], gb.PAIR_KEYS, "-")
    pr = gb.pay_rows()
    pay = {t: np.zeros((n, len(combos(t)))) for t in ("win", "exacta", "quinella")}
    hit = {t: np.zeros((n, len(combos(t))), bool) for t in TYPES}
    keys = dict(win=[str(b) for b in range(1, 7)], exacta=EX_KEYS, quinella=gb.PAIR_KEYS, wide=gb.PAIR_KEYS, trio=gb.TRIO_KEYS, trifecta=TRI)
    bt = dict(win="win", exacta="2tan", quinella="2fuku", wide="wide", trio="3fuku", trifecta="3tan")
    inv = {v: k for k, v in bt.items()}
    for i, rid in enumerate(ids):
        for r in pr.get(rid, []):
            t = inv.get(r["bt"])
            if t is None or r["c"] is None or r["p"] is None or r["s"] != "paid":
                continue
            key = r["c"].replace("=", "-")
            if t in ("quinella", "wide", "trio"):
                key = "-".join(sorted(key.split("-")))
            if key in keys[t]:
                j = keys[t].index(key)
                hit[t][i, j] = True
                if t in pay:
                    pay[t][i, j] = max(pay[t][i, j], r["p"])
    void = z["void"]
    rf = pd.DataFrame(json.load(open(f"{gb.cb.S1}/main-2025-12-03-2026-12-05.json"))).set_index("race_id").loc[ids, "rf"]
    for t in pay:
        for i, ref in enumerate(rf):
            for b in ref or []:
                pay[t][i, [k for k, c in enumerate(combos(t)) if b - 1 in c]] = 100
        pay[t][void] = 100
    np.savez(DATA, ids=ids, W=W, EX=EX, QU=QU, pwin=pay["win"], pexacta=pay["exacta"], pquinella=pay["quinella"],
             **{f"h{t}": hit[t] for t in TYPES})
    say(f"calib build: {n}R。−5 の欠け 単勝 {np.isnan(W).any(1).mean():.3f}・2連単 {np.isnan(EX).any(1).mean():.3f}・2連複 {np.isnan(QU).any(1).mean():.3f}")


def overlap(z, P):
    """後半で既に見た規則と重なる組（審査 P1-3）: 3連単は C1・混ぜの p×O5>1、拡連複・3連複はアラートの艇を含む組、3連複は5・6号艇の確率最大の組"""
    n = len(z["ids"])
    seen = {t: np.zeros((n, len(combos(t))), bool) for t in TYPES}
    fx = json.load(open(f"{cm.OUT}/bet-fixed.json"))
    O5 = z["T"][4]
    seen["trifecta"] = (np.nan_to_num(P["trifecta"] * O5) > 1) | (np.nan_to_num(gb.blend(z, fx["a"], fx["b"]) * O5) > 1)
    al = gb.alerts(z)
    for i, b, _ in al:
        for t in ("wide", "trio"):
            seen[t][i, [k for k, c in enumerate(combos(t)) if b in c]] = True
    for b in (4, 5):
        cand = np.array([b in c for c in gb.TRIOS])
        seen["trio"][np.arange(n), np.where(cand, P["trio"], -1).argmax(1)] = True
    return seen


def long_rows():
    """券種ごとの組の行: 期・塊・O・q・p・払戻・当たり・1号艇を含むか"""
    z, _ = gb.load()
    c = dict(np.load(DATA, allow_pickle=True))
    assert (c["ids"] == z["ids"]).all()
    P = probs(z["c1"])
    O = dict(win=c["W"], exacta=c["EX"], quinella=c["QU"], wide=z["WD"][4], trio=z["R3"][4], trifecta=z["T"][4])
    PAY = dict(win=c["pwin"], exacta=c["pexacta"], quinella=c["pquinella"], wide=z["pwide"], trio=z["p3fuku"], trifecta=z["p3tan"])
    seen = overlap(z, P)
    out = {}
    for t in TYPES:
        o = O[t]
        ok = ~(np.isnan(o) | (o <= 0)).any(1)  # 欠けのあるレースはその券種を外す
        inv = 1 / np.maximum(o[ok] - 1, 0.05) if t == "wide" else 1 / o[ok]  # 拡連複は払戻の式の +1 を除く（審査 P2-1）
        q = inv / inv.sum(1, keepdims=True) * WINNERS[t]
        q_alt = (1 / o[ok]) / (1 / o[ok]).sum(1, keepdims=True) * WINNERS[t]
        has1 = np.array([0 in cc for cc in combos(t)])
        R, K = q.shape
        ri = np.repeat(np.where(ok)[0], K)
        out[t] = pd.DataFrame(dict(ri=ri, d=z["d"][ri], blk=z["blocks"][ri], O=o[ok].ravel(), q=q.ravel(), p=P[t][ok].ravel(),
                                   pay=np.nan_to_num(PAY[t][ok]).ravel(), hit=c[f"h{t}"][ok].ravel(), has1=np.tile(has1, R),
                                   seen=seen[t][ok].ravel(), r_alt=(P[t][ok] / q_alt).ravel()))
        out[t]["r"] = out[t]["p"] / out[t]["q"]
        out[t]["refund"] = (out[t]["pay"] == 100) & ~out[t]["hit"]
        out[t].attrs["dropped"] = int((~ok).sum())
    return out


# ---------------------------------------------------------------- 集計
def cells(df, by):
    """by の列で段に分け、段ごとの件数・当たり・回収・最大の1本と最大の塊を除いた回収・元返しの割合・重なり"""
    df = df.assign(nr=~df["refund"], hq=np.where(df["refund"], 0.0, df["q"]), hh=df["hit"] & ~df["refund"],
                   par=df["hit"] & (df["pay"] == 100), ppar=np.where(df["hit"] & (df["pay"] == 100), 0.0, df["pay"]),
                   pp2=df["pay"] ** 2)
    g = df.groupby(by, observed=True)
    s = g.agg(n=("pay", "size"), hits=("hit", "sum"), pay=("pay", "sum"), top=("pay", "max"), q=("q", "mean"), p=("p", "mean"),
              nr=("nr", "sum"), hq=("hq", "sum"), hh=("hh", "sum"), par=("par", "sum"), ppar=("ppar", "sum"), pp2=("pp2", "sum"), seen=("seen", "mean"))
    s["roi"] = s["pay"] / (100 * s["n"])
    s["exmax"] = (s["pay"] - s["top"]) / (100 * (s["n"] - 1))
    bb = df.groupby(by + ["blk"], observed=True).agg(bp=("pay", "sum"), bn=("pay", "size")).reset_index()
    mx = bb.loc[bb.groupby(by, observed=True)["bp"].idxmax()].set_index(by)
    s["exblk"] = (s["pay"] - mx["bp"]) / (100 * (s["n"] - mx["bn"]))
    s["calib"] = s["hh"] / s["hq"]  # 返還の組を分母から外す（審査 P2-6）
    s["pq"] = s["p"] / s["q"]
    s["parshare"] = s["par"] / s["hits"].clip(lower=1)
    s["roi_nopar"] = s["ppar"] / (100 * s["n"])
    s["sd"] = np.sqrt(np.maximum(s["pp2"] / s["n"] / 1e4 - s["roi"] ** 2, 0))
    return s


def boot(df, by, keys, pct, blocks_all, nb=NB):
    """keys の段の回収の幅。日×場の塊を共通の重みで引き直す"""
    bi = pd.Index(blocks_all)
    rng = np.random.default_rng(0)
    Wt = rng.multinomial(len(bi), np.full(len(bi), 1 / len(bi)), nb).astype(float)  # (NB, 塊)
    out = {}
    for key in keys:
        sub = df[(df[by] == pd.Series(key, index=by)).all(1)] if isinstance(key, tuple) else df[df[by[0]] == key]
        pb = np.bincount(bi.get_indexer(sub["blk"]), sub["pay"], len(bi))
        sb = np.bincount(bi.get_indexer(sub["blk"]), np.full(len(sub), 100.0), len(bi))
        r = (Wt @ pb) / np.maximum(Wt @ sb, 1)
        out[key] = np.percentile(r, pct)
    return out


def label_cols(df, t, qe, oe):
    df = df.copy()
    df["rd"] = np.clip(np.searchsorted(qe, df["r"], side="right"), 0, 9) + 1
    df["ob"] = np.searchsorted(oe, df["O"], side="right") + 1
    df["band"] = np.searchsorted(EDGES[t], df["O"], side="right") + 1
    df["one"] = np.where(df["has1"], "1号艇あり", "1号艇なし")
    return df


def table(s, title, ci=None):
    say(f"\n  {title}")
    for k, v in s.iterrows():
        c = f"［{ci[k][0] * 100:.1f}, {ci[k][1] * 100:.1f}］" if ci is not None and k in ci else ""
        extra = f"  元返し {v['parshare'] * 100:.0f}%・除くと {v['roi_nopar'] * 100:.1f}%" if v["parshare"] > 0.05 else ""
        say(f"    {k}: 組 {int(v['n']):,}・当たり {int(v['hits']):,}  実際÷市場 {v['calib']:.3f}・C1÷市場 {v['pq']:.3f}  回収 {v['roi'] * 100:.1f}%{c}"
            f"  1本除く {v['exmax'] * 100:.1f}%・塊除く {v['exblk'] * 100:.1f}%  重なり {v['seen'] * 100:.0f}%{extra}")


SPECS = (("A", ["rd"]), ("B", ["rd", "ob"]), ("C", ["rd", "one"]), ("2", ["band"]))


def run(period, fixed=None):
    rows = long_rows()
    z, _ = gb.load()
    fr, bk = gb.periods(z)
    m = fr if period == "front" else bk
    blocks_all = np.unique(z["blocks"][m])
    sel, edges, allc = [], {}, []
    for t in TYPES:
        df = rows[t]
        f = df[fr[df["ri"]]]
        qe = fixed["qe"][t] if fixed else list(np.quantile(f["r"], np.linspace(0.1, 0.9, 9)))
        oe = fixed["oe"][t] if fixed else list(np.quantile(f["O"], [1 / 3, 2 / 3]))
        edges[t] = dict(qe=qe, oe=oe)
        d = label_cols(df[m[df["ri"]]], t, qe, oe)
        say(f"\n== {NAME[t]}（{'前半' if period == 'front' else '後半'}、欠けで外したレース {df.attrs['dropped']}）r の区切り " + " ".join(f"{x:.2f}" for x in qe)
            + f"｜オッズの3分位 {oe[0]:.1f}・{oe[1]:.1f}")
        if t == "wide" and period == "front":
            qa = np.quantile(f["r_alt"], np.linspace(0.1, 0.9, 9))
            ra = np.clip(np.searchsorted(qa, d["r_alt"], side="right"), 0, 9) + 1
            say(f"  拡連複の r の段の入れ替わり（1/(O−1) と 1/O）: {(ra != d['rd']).mean() * 100:.1f}%")
        for name, by in SPECS:
            s = cells(d, by)
            if period == "front":
                table(s, f"({name}) {'・'.join(by)}", boot(d, by, list(s.index), (2.5, 97.5), blocks_all))
                allc.extend(s["roi"].tolist())
                for k, v in s.iterrows():
                    if v["roi"] > 1 and v["hits"] >= 30 and v["exmax"] > 1 and v["exblk"] > 1:
                        sel.append(dict(t=t, spec=name, key=[int(x) if isinstance(x, (np.integer, int)) else x for x in (k if isinstance(k, tuple) else [k])],
                                        roi=v["roi"], sd=v["sd"], n=int(v["n"]), seen=v["seen"], judge=bool(v["seen"] < 0.2)))
            else:
                table(s, f"({name}) {'・'.join(by)}（記述）", boot(d, by, list(s.index), (2.5, 97.5), blocks_all))
    if period == "front":
        a = np.array(allc)
        say(f"\n== 前半の {len(a)} の段・帯の回収の分布: 中央 {np.median(a) * 100:.1f}%・90%点 {np.quantile(a, 0.9) * 100:.1f}%・100%超 {(a > 1).sum()}")
    return sel, edges, rows, m, blocks_all


def front():
    sel, edges, *_ = run("front")
    from scipy.stats import norm
    judged = [x for x in sel if x["judge"]]
    k = max(len(judged), 1)
    zz = norm.ppf(1 - 0.025 / k)
    z, _ = gb.load()
    fr, bk = gb.periods(z)
    say(f"\n== 選びを通った段（点>100%・当たり30以上・1本除く>100%・塊除く>100%）: {len(sel)}。重なり<20% で後半で判定する数 k={len(judged)}（z={zz:.2f}）")
    for x in sel:
        nb = int(x["n"] * bk.sum() / fr.sum())
        need = [int((zz * x["sd"] / (r - 1)) ** 2) for r in (1.05, 1.10, 1.20)]
        need80 = [int(((zz + 0.84) * x["sd"] / (r - 1)) ** 2) for r in (1.05, 1.10, 1.20)]
        x["power_ok"] = bool(x["roi"] > 1 and nb >= int((zz * x["sd"] / (x["roi"] - 1)) ** 2))
        say(f"  {NAME[x['t']]} ({x['spec']}) {x['key']}: 前半 {x['roi'] * 100:.1f}%・組 {x['n']:,}・sd {x['sd']:.2f}・重なり {x['seen'] * 100:.0f}%"
            f"｜要る組 50%: 105% {need[0]:,}・110% {need[1]:,}・120% {need[2]:,}／80%: {need80[0]:,}・{need80[1]:,}・{need80[2]:,}｜後半の見込み 約{nb:,}"
            f" → {'後半で判定' if x['judge'] and x['power_ok'] else '後半は記述、判定は前向き'}")
    sel = [{k: (float(v) if isinstance(v, (np.floating,)) else v) for k, v in x.items()} for x in sel]
    json.dump(dict(sel=sel, qe={t: edges[t]["qe"] for t in TYPES}, oe={t: edges[t]["oe"] for t in TYPES}), open(FIXED, "w"), ensure_ascii=False, indent=1)


def back():
    if os.path.exists(BACK_MARK):
        raise SystemExit("後半は測った。2回目は回さない")
    if "固定の値（前半の結果" not in open(PREREG).read():
        raise SystemExit("前半の結果と固定の値を事前登録に書いてから")
    fx = json.load(open(FIXED))
    open(BACK_MARK, "w").write("measured\n")
    judged = [x for x in fx["sel"] if x["judge"]]
    k = len(judged)
    pct = (2.5 / max(k, 1), 100 - 2.5 / max(k, 1))
    say(f"後半（1回）。確かめる段 {k}、区間は百分位 [{pct[0]:.3f}, {pct[1]:.3f}]")
    _, _, rows, m, blocks_all = run("back", fx)
    if not k:
        say("前半で越えた段が無いので判定なし（記述だけ）")
        return
    say("\n== 判定（前半で越えた段だけ）")
    for s in fx["sel"]:
        if not s["judge"]:
            say(f"  {NAME[s['t']]} ({s['spec']}) {s['key']}: 重なり {s['seen'] * 100:.0f}% で後半は判定しない（記述は上の表）")
            continue
        t = s["t"]
        by = dict(SPECS)[s["spec"]]
        d = label_cols(rows[t][m[rows[t]["ri"]]], t, fx["qe"][t], fx["oe"][t])
        key = tuple(s["key"]) if len(by) > 1 else s["key"][0]
        st = cells(d, by)
        if key not in st.index:
            say(f"  {NAME[t]} ({s['spec']}) {s['key']}: 後半に組なし")
            continue
        v = st.loc[key]
        lo, hi = boot(d, by, [key], pct, blocks_all, NB * max(k, 1))[key]
        word = "判定不能（当たり30本未満）" if v["hits"] < 30 else "控除を越える候補" if lo > 1 else "越えない" if hi < 1 else "判定不能"
        if not s.get("power_ok"):
            word += "（検出力が足りないので記述、判定は前向き）"
        say(f"  {NAME[t]} ({s['spec']}) {s['key']}: 組 {int(v['n']):,}・当たり {int(v['hits'])}  回収 {v['roi'] * 100:.1f}%［{lo * 100:.1f}, {hi * 100:.1f}］"
            f"  1本除く {v['exmax'] * 100:.1f}% → {word}")


def early():
    rows = []
    for f in sorted(glob.glob(f"{gb.OM}/winearly-*.json")):
        rows += json.load(open(f))
    df = pd.DataFrame(rows)
    ndh = int(df["dh"].fillna(False).astype(bool).sum())
    df = df[~df["dh"].fillna(False).astype(bool)]
    O = df[[f"w{k}" for k in range(1, 7)]].astype(float).to_numpy()
    ok = ~(np.isnan(O) | (O <= 0)).any(1)
    df, O = df[ok], O[ok]
    pay = np.zeros_like(O)
    hit = np.zeros_like(O, bool)
    for i, (fo, pw, rf) in enumerate(zip(df["fo"], df["pw"], df["rf"])):
        if isinstance(fo, list) and fo and fo[0] is not None and pw == pw and pw is not None:
            pay[i, fo[0] - 1] = pw
            hit[i, fo[0] - 1] = True
        for b in rf or []:
            pay[i, b - 1] = 100
    blk = np.repeat((df["d"] + "-" + df["v"].astype(str)).to_numpy(), 6)
    q = (1 / O) / (1 / O).sum(1, keepdims=True)
    d = pd.DataFrame(dict(blk=blk, O=O.ravel(), q=q.ravel(), p=q.ravel(), pay=pay.ravel(), hit=hit.ravel(), seen=False))
    d["refund"] = (d["pay"] == 100) & ~d["hit"]
    mb = df["mb"].astype(float)
    say(f"  時点 mb（締切の何分前）: 中央 {mb.median():.2f}・四分位 {mb.quantile(0.25):.2f}〜{mb.quantile(0.75):.2f}。同着で外した {ndh}R")
    say("  月ごとのレース: " + "・".join(f"{k} {v}" for k, v in df["d"].str[:7].value_counts().sort_index().items()))
    d["band"] = np.searchsorted(EDGES["win"], d["O"], side="right") + 1
    say(f"== 単勝 2026-04-01〜09-15（window_min が NULL、締切の 2.5〜7 分前の最も近い時点。中央 {df['mb'].astype(float).median():.2f} 分前）{len(df)}R（同着・欠けを外した）")
    s = cells(d, ["band"])
    table(s, "帯（〜1.4・1.5〜1.9・2.0〜2.9・3〜4.9・5〜9.9・10〜19.9・20〜）", boot(d, ["band"], list(s.index), (2.5, 97.5), np.unique(blk)))


if __name__ == "__main__":
    {"build": build, "front": front, "back": back, "early": early}[sys.argv[1]]()
