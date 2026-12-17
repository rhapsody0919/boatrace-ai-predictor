"""直前の更新: 本番の C1 に、締切前に手に入る値（前のレースの時点の気象・展示・展示の時の気象・オリジナル展示）を足すと、1着と3連単の log loss がどれだけ下がるか。

事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-11/late-update-prereg.md（審査の反映を含む。数は repo に書かない）。
段: (a) C1 のまま／(b) C1＋展示の前の気象（締切60分前に載る前のレースの時点）／(c) C1＋展示＋展示の時の気象／(d) (c)＋オリジナル展示（記述）
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/stage1-condition-search/late_update.py dev    # 2021〜2023 で (a)(b)(c) を比べ、関門を通る段を選ぶ
  $PY scripts/analysis/stage1-condition-search/late_update.py fix    # 通った段を 2020〜2023 で学び直して sha を出す
  $PY scripts/analysis/stage1-condition-search/late_update.py main   # 本体の期を1回だけ（2回目は止める）
  $PY scripts/analysis/stage1-condition-search/late_update.py orig   # (d) オリジナル展示（本体の期の中の前半で学び後半で測る、記述）
  $PY scripts/analysis/stage1-condition-search/late_update.py dev2 / fix2 / main2   # (c') 本番で間に合う気象だけ・(c'') 展示だけ（12/12 の追記）
入力: stage1/wx-lag.json（fetch_wx_lag.js）・stage1/m2 の more_model.load の材料・cond の C1。出力: stage1/cond/late-*.txt・late-*.json
"""
import hashlib
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_model as cm  # noqa: E402  （M_DROP と OUT_DIR=m2 の既定をここで置く）
import lightgbm as lgb  # noqa: E402
from exh_model import EX, fit  # noqa: E402
from more_model import CANDS  # noqa: E402
from more_model import load as load_more  # noqa: E402
from train_eval import CUTOFF  # noqa: E402

say, mj = cm.say, cm.mj
STAGE1 = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
OUT = cm.OUT
MARK = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-11/late-update.MEASURED")
LAG_MIN = 15  # 結果ページの気象が直前情報に移るまで（漏れない側、目安、根拠なし。審査 P2-5）
WSEC = {"calm_cross": 0, "tail": 1, "tail_strong": 2, "head": 3, "head_strong": 4}
WB, WC = ["ws_b", "wh_b", "wsec_b"], ["ws_c", "wh_c", "wsec_c"]
BASE = list(cm.COLS)
STAGES = {"a": BASE, "b": BASE + WB, "c": BASE + EX + WC}
WCP = ["ws_cp", "wh_cp", "wsec_cp"]  # (c') R の計算の時点（締切の NEED_MIN 分前）までに R−1 の結果の取得が済んだときだけの obs(R−1)
STAGES2 = {"cp": BASE + EX + WCP, "cx": BASE + EX}
NEED_MIN = 4  # 計算の時点（締切の4分前、依頼元の目安、根拠なし）
SLOT_FROM = "2026-10-13"  # scrape_slots の result の枠がある最初の日（実物）。それより前は遅れの分布で近似
Z = 3.02  # 問い4つ（片側 0.005/4）


# ---------------------------------------------------------------- 気象の時点
def lag_pick(g, w, lag):
    """同じ場・日で「締切(k)+lag ≤ 締切(R)−60」の最後の k の obs（無ければ欠け）"""
    res = np.full((len(w), 3), np.nan)
    dl_all, ob_all = w["dlm"].to_numpy(float), w[["obs_ws", "obs_wh", "obs_wsec"]].to_numpy(float)
    for _, idx in g.indices.items():
        dl, ob = dl_all[idx], ob_all[idx]
        for i in range(len(idx)):
            ks = np.where(dl[:i] + lag <= dl[i] - 60)[0]
            if len(ks):
                res[idx[i]] = ob[ks[-1]]
    return res


def wx_lag() -> pd.DataFrame:
    """レースごとの (b)(c) の気象。obs(k) は K ファイル（kb）か結果ページ（race_result）の行だけ。直前情報の行は時点が不明なので使わない（審査 P1-1）"""
    w = pd.DataFrame(json.load(open(f"{STAGE1}/wx-lag.json")))
    w["day"], w["vn"], w["rn"] = w["id"].str[:10], w["id"].str[11:13], w["id"].str[14:16].astype(int)
    hm = w["dl"].fillna("").str.split(":")
    w["dlm"] = [int(x[0]) * 60 + int(x[1]) if len(x) >= 2 and x[0] else np.nan for x in hm]
    V = ["ws", "wh", "wsec"]
    w["ws"], w["wh"], w["wsec"] = pd.to_numeric(w["ws"], errors="coerce"), pd.to_numeric(w["wh"], errors="coerce"), w["wsec"].map(WSEC)
    w = w.sort_values(["day", "vn", "rn"]).reset_index(drop=True)
    own = w["csrc"].isin(["k_file", "race_result"]).to_numpy()
    for c in V:
        w[f"obs_{c}"] = np.where(own, w[c].to_numpy(float), np.nan)
    g = w.groupby(["day", "vn"])
    prev = g[[f"obs_{c}" for c in V]].shift(1)
    for c, o in zip(WC, V):
        w[c] = prev[f"obs_{o}"]
    w[WB] = lag_pick(g, w, LAG_MIN)
    r2 = g["obs_ws"].shift(2)
    k = w["obs_ws"].notna() & g["obs_ws"].shift(1).notna()
    say(f"参考: 隣のレースの風速の相関 obs(k)・obs(k−1) {np.corrcoef(w.loc[k, 'obs_ws'], g['obs_ws'].shift(1)[k])[0, 1]:.3f}"
        f"・同じ値の割合 {(w.loc[k, 'obs_ws'] == g['obs_ws'].shift(1)[k]).mean():.1%}")
    for lag in (5, 10, 20):
        alt = lag_pick(g, w, lag)[:, 0]
        both = ~np.isnan(alt) & w["ws_b"].notna().to_numpy()
        say(f"参考: (b) の遅れ {lag}分の版 欠け {np.isnan(alt).mean():.1%}（主 {LAG_MIN}分 {w['ws_b'].isna().mean():.1%}）・両方あるとき風速が同じ {(alt[both] == w['ws_b'].to_numpy()[both]).mean():.1%}")
    both = r2.notna() & w["ws_b"].notna()
    say(f"参考: (b) と obs(R−2) の風速が同じ {(r2[both] == w.loc[both, 'ws_b']).mean():.1%}（両方あるレース {both.mean():.1%}）")
    av, src = avail(w, g)
    for c, o in zip(WCP, WC):
        w[c] = np.where(av, w[o], np.nan)
    w["av"], w["av_src"] = av, src
    return w.rename(columns={"id": "race_id"})[["race_id", "rn", *WB, *WC, *WCP, "av", "av_src"]]


def avail(w, g):
    """R−1 の結果の取得が 締切(R)−NEED_MIN 分 までに済んだか。実物は scrape_slots の done_at、無い期は遅れ D の実測の分布から seed 7 で引く（事前登録 12/12 の追記）"""
    sl = pd.DataFrame(json.load(open(f"{STAGE1}/result-slots.json")))
    t = pd.to_datetime(sl["t"], utc=True).dt.tz_convert("Asia/Tokyo")
    day = pd.to_datetime(sl["id"].str[:10]).dt.tz_localize("Asia/Tokyo")
    sl["tm"] = (t - day).dt.total_seconds() / 60
    sl["ok"] = (sl["st"] == "done") & (sl["oc"] == "ok") & sl["tm"].notna()
    sl = sl.set_index("id")
    prev_id, prev_dl = g["id"].shift(1), g["dlm"].shift(1)
    need = w["dlm"] - NEED_MIN
    D = (sl.loc[sl["ok"], "tm"] - w.set_index("id")["dlm"].reindex(sl.index[sl["ok"]])).dropna().to_numpy()
    say(f"参考: 結果の取得の遅れ D＝済んだ時刻−締切 {len(D)}件 中央 {np.median(D):.1f}分・90% {np.percentile(D, 90):.1f}分・99% {np.percentile(D, 99):.1f}分")
    rng = np.random.default_rng(7)
    approx = (prev_dl + rng.choice(D, size=len(w)) <= need).to_numpy() & prev_id.notna().to_numpy()
    real_rows = (w["day"] >= SLOT_FROM).to_numpy()  # 1R は R−1 が無いので実物の期でも欠け
    ok = sl["ok"].reindex(prev_id).fillna(False).to_numpy(bool)
    tm = sl["tm"].reindex(prev_id).to_numpy(float)
    real = ok & (tm <= need.to_numpy())
    av = np.where(real_rows, real, approx)
    src = np.where(real_rows, "real", "approx")
    both = real_rows & (w["day"] <= str(cm.MAIN_B.date())).to_numpy()
    n1 = both & (w["rn"] > 1).to_numpy()
    say(f"参考: 間に合う割合 {SLOT_FROM}〜{cm.MAIN_B.date()} 1R以外 {n1.sum()}R 実物 {real[n1].mean():.1%}・近似 {approx[n1].mean():.1%}（同じレースで両方）")
    return av, src


def material() -> pd.DataFrame:
    df = load_more().drop(columns=["ws", "wh", "wsec"], errors="ignore")
    w = wx_lag()
    df = df.merge(w.drop(columns=["rn"]), on="race_id", how="left")
    y = df["d"].dt.year
    say("年ごとの欠け（展示・(b) 風速・(c) 風速）: " + "  ".join(f"{k} " + "/".join(f"{v:.1%}" for v in row) for k, row in
        df[df["boat"] == 1].assign(y=y).groupby("y")[["ex", "ws_b", "ws_c"]].agg(lambda c: c.isna().mean()).iterrows()))
    return df


# ---------------------------------------------------------------- 組
def sets_of(df, P_long, cols, periods):
    """cond_model.load_sets と同じ絞り（6艇・1〜3着がそろい返還なし）。P_long は race_id・boat・p"""
    f = df.sort_values(["race_id", "boat"], kind="stable")
    f = f[f.groupby("race_id")["boat"].transform("size") == 6]
    pos = f["pos"].to_numpy().reshape(-1, 6)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (f["refund"].to_numpy().reshape(-1, 6).sum(1) == 0)
    ids = f["race_id"].to_numpy()[::6]
    piv = P_long.pivot(index="race_id", columns="boat", values="p").reindex(index=ids, columns=range(1, 7)).to_numpy()
    ok &= ~np.isnan(piv).any(1)
    base = dict(ids=ids, d=f["d"].to_numpy()[::6], v=f["v"].to_numpy()[::6].astype(int),
                W=(pos == 1).argmax(1), S2=(pos == 2).argmax(1), S3=(pos == 3).argmax(1),
                X=f[cols].to_numpy(float).reshape(-1, 6, len(cols)), P=piv)
    base = {k: v[ok] for k, v in base.items()}
    base["P"] = base["P"] / base["P"].sum(1, keepdims=True)
    out = {}
    for key, (a, b) in periods.items():
        m = (base["d"] >= np.datetime64(a)) & (base["d"] <= np.datetime64(b))
        out[key] = {k: v[m] for k, v in base.items()}
        out[key]["blk"], out[key]["nb"] = cm.mr.blocks_of(out[key]["ids"])
    return out


YEARS_P = {y: (f"{y}-01-01", f"{y}-12-31") for y in cm.YEARS}
MAIN_P = {"main": ("2026-09-23", str(cm.MAIN_B.date()))}  # 気象の時点が確かな窓（審査の反映）


def rolling_p(df, cols, stage):
    """1着の伸ばす窓（y 年は y−1 年まで、seed 7・400回）の 2020〜2023 の期の外の予測。(a) は M2 の既存の物"""
    if stage == "a":
        p = pd.read_pickle(f"{cm.M2DIR}/m-preds-explore.pkl")[["race_id", "boat", "p_M"]].rename(columns={"p_M": "p"})
        return p
    cache = f"{OUT}/late-roll-{stage}.pkl"
    if os.path.exists(cache):
        return pd.read_pickle(cache)
    out = []
    for y in cm.YEARS:
        tr = df[df["d"] < f"{y}-01-01"]
        te = df[(df["d"] >= f"{y}-01-01") & (df["d"] < f"{y + 1}-01-01")].copy()
        te["p"] = fit(tr, cols, 7).predict(te[cols])
        out.append(te[["race_id", "boat", "p"]])
        say(f"  ({stage}) 1着の伸ばす窓 {y} 済み")
    p = pd.concat(out)
    p.to_pickle(cache)
    return p


REL0 = list(cm.REL)


def use_cols(cols):
    """stage_feats の列名と REL の位置はこの表から取る。展示の段は ex の条件の艇との差も作る（審査 P1-4）"""
    cm.COLS = list(cols)
    cm.REL = REL0 + (["ex"] if "ex" in cols else [])


def ll_parts(m, s):
    """レースごとの 1着・2着の段・3着の段の log loss と、3連単（3つの和）"""
    n = np.arange(len(s["W"]))
    l1 = -np.log(np.clip(s["P"][n, s["W"]], 1e-12, 1))
    l2 = -np.log(np.clip(cm.stage_probs(m.b2, s["X"], s["P"], [s["W"]], True)[n, s["S2"]], 1e-12, 1))
    l3 = -np.log(np.clip(cm.stage_probs(m.b3, s["X"], s["P"], [s["W"], s["S2"]], True)[n, s["S3"]], 1e-12, 1))
    return l1, l1 + l2 + l3, l2, l3


# ---------------------------------------------------------------- dev
def dev():
    df = material()
    res = {}
    for st, cols in STAGES.items():
        use_cols(cols)
        sets = sets_of(df, rolling_p(df, cols, st), cols, YEARS_P)
        for y in (2021, 2022, 2023):
            L = cm.join(sets, [x for x in cm.YEARS if x < y])
            m = cm.Cond(L, True)
            l1, l3, _, _ = ll_parts(m, sets[y])
            res.setdefault(y, {})[st] = dict(ll1=float(l1.mean()), ll3=float(l3.mean()), n=int(len(l1)))
            say(f"  {y} ({st}) {len(l1)}R 1着 {l1.mean():.4f}・3連単 {l3.mean():.4f}  回数 2着 {[b.current_iteration() for b in m.b2]} 3着 {[b.current_iteration() for b in m.b3]}")
    # seed の揺れ（審査 P2-9）: 2023 の1着を seed 8・9 でも作り、1着 log loss を記述
    for st in ("b", "c"):
        cols = STAGES[st]
        tr, te = df[df["d"] < "2023-01-01"], df[(df["d"] >= "2023-01-01") & (df["d"] < "2024-01-01")]
        ids23 = set(sets_of(df, rolling_p(df, cols, st), cols, YEARS_P)[2023]["ids"])
        te = te[te["race_id"].isin(ids23)].copy()
        vals = []
        for sd in (8, 9):
            te["p"] = fit(tr, cols, sd).predict(te[cols])
            pv = te.pivot(index="race_id", columns="boat", values="p").to_numpy()
            pos = te.pivot(index="race_id", columns="boat", values="pos").to_numpy()
            pv = pv / pv.sum(1, keepdims=True)
            vals.append(float(-np.log(pv[pos == 1]).mean()))
        say(f"  seed の揺れ 2023 ({st}) 1着 log loss seed 7 {res[2023][st]['ll1']:.4f}・seed 8 {vals[0]:.4f}・seed 9 {vals[1]:.4f}")
    passed = []
    for st in ("b", "c"):
        d3 = [res[y][st]["ll3"] - res[y]["a"]["ll3"] for y in res]
        d1 = [res[y][st]["ll1"] - res[y]["a"]["ll1"] for y in res]
        ok = np.mean(d3) < 0 and sum(x < 0 for x in d3) >= 2
        say(f"  ({st})−(a) 3連単 {[round(x, 4) for x in d3]} 平均 {np.mean(d3):+.4f}｜1着 {[round(x, 4) for x in d1]} 平均 {np.mean(d1):+.4f} → {'通る' if ok else '通らない'}")
        if ok:
            passed.append(st)
    json.dump(dict(years={str(k): v for k, v in res.items()}, passed=passed), open(f"{OUT}/late-dev.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late-dev.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- fix
def fix():
    passed = json.load(open(f"{OUT}/late-dev.json"))["passed"]
    if not passed:
        sys.exit("dev で通った段が無い。事前登録どおり本体の期は測らない")
    df = material()
    meta = {}
    for st in passed:
        cols = STAGES[st]
        use_cols(cols)
        b1 = fit(df[df["d"] < CUTOFF], cols, 7)
        f1 = f"{OUT}/late_{st}_win.txt"
        b1.save_model(f1)
        sets = sets_of(df, rolling_p(df, cols, st), cols, YEARS_P)
        m = cm.Cond(cm.join(sets, cm.YEARS), True)
        files = [f1, *m.save(f"{OUT}/late_{st}")]
        meta[st] = dict(cols=cols, trained="〜2023-12-31", sha256={os.path.basename(f): hashlib.sha256(open(f, "rb").read()).hexdigest() for f in files})
        say(f"固定 ({st}) " + " ".join(f"{k} {v[:12]}" for k, v in meta[st]["sha256"].items()))
    import subprocess
    meta["_inputs"] = {f: hashlib.sha256(open(f"{d}/{f}", "rb").read()).hexdigest() for d, f in ((STAGE1, "wx-lag.json"), (cm.M2DIR, "exh.json"))}
    meta["_commit"] = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, cwd=os.path.dirname(os.path.abspath(__file__))).stdout.strip()
    json.dump(meta, open(f"{OUT}/late-registered.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late-fix.txt", "w").write("\n".join(mj.LOG) + "\n")


def verify_sha(meta):
    meta = {k: v for k, v in meta.items() if not k.startswith("_")}
    for st, m in meta.items():
        for f, h in m["sha256"].items():
            assert hashlib.sha256(open(f"{OUT}/{f}", "rb").read()).hexdigest() == h, f"{st} {f} の sha が違う"
    reg = json.load(open(f"{OUT}/registered.json"))
    for f, h in reg["sha256"].items():
        assert hashlib.sha256(open(f"{OUT}/{f}", "rb").read()).hexdigest() == h, f"C1 {f} の sha が違う"


def main_preds(df, meta):
    """本体の期の各段の (組, Cond)。(a) は登録済みの M2 の予測と C1"""
    te = df[(df["d"] >= cm.MAIN_A) & (df["d"] <= cm.MAIN_B)].copy()
    out = {}
    pa = pd.read_pickle(f"{cm.M2DIR}/more-preds-main.pkl")[["race_id", "boat", "p_M"]].rename(columns={"p_M": "p"})
    use_cols(BASE)
    out["a"] = (sets_of(te, pa, BASE, MAIN_P)["main"], cm.Cond.load(f"{OUT}/model", True), BASE)
    for st, m in meta.items():
        cols = STAGES[st]
        te["p"] = lgb.Booster(model_file=f"{OUT}/late_{st}_win.txt").predict(te[cols])
        use_cols(cols)
        out[st] = (sets_of(te, te[["race_id", "boat", "p"]], cols, MAIN_P)["main"], cm.Cond.load(f"{OUT}/late_{st}", True), cols)
    common = set.intersection(*[set(s["ids"]) for s, _, _ in out.values()])
    for st, (s, c, cols) in out.items():
        k = np.isin(s["ids"], list(common))
        s2 = {kk: (v[k] if isinstance(v, np.ndarray) and len(v) == len(k) else v) for kk, v in s.items()}
        s2["blk"], s2["nb"] = cm.mr.blocks_of(s2["ids"])
        out[st] = (s2, c, cols)
    return out


# ---------------------------------------------------------------- main（1回だけ）
def diff_line(label, d, blocks, judged, z=Z):
    pt, nrm, bs = cm.judge(d, blocks, z)
    ok = bool(max(nrm[1], bs[1]) < 0)
    tail = (" → 改善" + ("（最小の差 −0.002 に届かない）" if pt > cm.MIN_EFFECT else "") if ok else " → 改善とは言えない") if judged else "（記述）"
    say(f"  {label} 差 {pt:+.4f} 正規［{nrm[0]:+.4f}, {nrm[1]:+.4f}］ 塊［{bs[0]:+.4f}, {bs[1]:+.4f}］{tail}")
    return dict(diff=float(pt), ci_normal=[float(x) for x in nrm], ci_block=[float(x) for x in bs], improved=ok if judged else None)


def main():
    if os.path.exists(MARK):
        sys.exit(f"測り済み（{MARK}）。2回目は回さない")
    meta = json.load(open(f"{OUT}/late-registered.json"))
    verify_sha(meta)
    meta = {k: v for k, v in meta.items() if not k.startswith("_")}
    open(MARK, "w").write(f"measured {sorted(meta)}\n")
    df = material()
    pr = main_preds(df, meta)
    ll = {}
    for st, (s, c, cols) in pr.items():
        use_cols(cols)
        l1, l3, l2s, l3s = ll_parts(c, s)
        ll[st] = dict(l1=l1, l3=l3, s2=l2s, s3=l3s)
        say(f"({st}) {len(l1)}R 1着 log loss {l1.mean():.4f}・3連単 {l3.mean():.4f}（2着の段 {l2s.mean():.4f}・3着の段 {l3s.mean():.4f}）・1着の的中 {(s['P'].argmax(1) == s['W']).mean():.1%}")
    s = pr["a"][0]
    blocks = np.array([i[:13] for i in s["ids"]])
    rn = np.array([int(i[14:16]) for i in s["ids"]])
    tm = df[df["boat"] == 1].set_index("race_id").reindex(s["ids"])
    out = {}
    for st, base in (("b", "a"), ("c", "a"), ("c", "b")):
        if st not in ll or base not in ll:
            continue
        judged = base == "a"
        for key, name in (("l1", "1着"), ("l3", "3連単")):
            out[f"({st})−({base}) {name}"] = diff_line(f"({st})−({base}) {name}", ll[st][key] - ll[base][key], blocks, judged)
        for key, name in (("s2", "3連単のうち2着の段"), ("s3", "3連単のうち3着の段")):
            out[f"({st})−({base}) {name}"] = diff_line(f"({st})−({base}) {name}", ll[st][key] - ll[base][key], blocks, False)
        if judged:
            wcol = "ws_b" if st == "b" else "ws_c"
            for nm, m in (("1R", rn == 1), ("2〜3R", (rn >= 2) & (rn <= 3)), ("4R〜", rn >= 4), ("気象あり", tm[wcol].notna().to_numpy()), ("気象なし", tm[wcol].isna().to_numpy())):
                if m.sum() >= 200:
                    d = ll[st]["l3"][m] - ll[base]["l3"][m]
                    d1 = ll[st]["l1"][m] - ll[base]["l1"][m]
                    say(f"    ({st})−(a) {nm} {int(m.sum())}R 1着 {d1.mean():+.4f}・3連単 {d.mean():+.4f}（記述）")
    # (e) 直前の1着だけ出し直し、3連単は朝の120組 × p'(w)/p(w)（2着・3着の段は朝の C1 のまま）。依頼元 12/11 の追加、記述
    for st in ("b", "c"):
        if st not in ll:
            continue
        e3 = ll[st]["l1"] + ll["a"]["s2"] + ll["a"]["s3"]
        say(f"(e{st}) 1着は ({st})・2着と3着の段は朝 3連単 log loss {e3.mean():.4f}")
        out[f"(e{st})−(a) 3連単"] = diff_line(f"(e{st})−(a) 3連単", e3 - ll["a"]["l3"], blocks, False)
        out[f"({st})−(e{st}) 3連単"] = diff_line(f"({st})−(e{st}) 3連単（木も直前で出す得）", ll[st]["l3"] - e3, blocks, False)
    json.dump(out, open(f"{OUT}/late-main.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late-main.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- (d) オリジナル展示（記述）
OK_KINDS = {"一周": "o_lap", "まわり足": "o_turn", "直線": "o_str"}
D_TRAIN, D_TEST = ("2026-09-23", "2026-10-28"), ("2026-10-29", "2026-12-05")


def orig_frame() -> pd.DataFrame:
    o = pd.DataFrame(json.load(open(f"{STAGE1}/orig-ex.json")))
    o["x"] = pd.to_numeric(o["x"], errors="coerce")
    o = o.pivot_table(index=["id", "b"], columns="k", values="x").rename(columns=OK_KINDS).reset_index().rename(columns={"id": "race_id", "b": "boat"})
    o["boat"] = o["boat"].astype(int)
    for c in OK_KINDS.values():
        if c not in o:
            o[c] = np.nan
        g = o.groupby("race_id")[c]
        o[f"{c}_rank"] = g.rank(method="min")
        o[f"{c}_mmin"] = o[c] - g.transform("min")
    return o


def orig():
    """(c) の1着の logit とオリジナル展示の列だけの小さい 1着の LightGBM を前半で学び、後半で (c) と比べる。条件つきの木は (c) のまま（1着だけの寄与の近似）"""
    meta = json.load(open(f"{OUT}/late-registered.json"))
    assert "c" in meta, "(c) が固定されていない。事前登録どおり (d) はやらない"
    verify_sha(meta)
    df = material()
    te = df[(df["d"] >= D_TRAIN[0]) & (df["d"] <= D_TEST[1])].copy()
    cols = STAGES["c"]
    te["p"] = lgb.Booster(model_file=f"{OUT}/late_c_win.txt").predict(te[cols])
    te["p"] = te["p"] / te.groupby("race_id")["p"].transform("sum")
    te["lg_c"] = np.log(np.clip(te["p"], 1e-6, 1 - 1e-6) / (1 - np.clip(te["p"], 1e-6, 1 - 1e-6)))
    o = orig_frame()
    te = te.merge(o, on=["race_id", "boat"], how="left")
    oc = [c for c in o.columns if c.startswith("o_")]
    has = te.groupby("race_id")["o_lap"].transform(lambda c: c.notna().any())
    vm = te[te["boat"] == 1].assign(h=has[te["boat"] == 1]).groupby("v")["h"].mean()
    say("(d) 場ごとのオリジナル展示のあるレースの割合: " + " ".join(f"{int(k):02d}:{v:.0%}" for k, v in vm.items()))
    te = te[has]
    F = ["lg_c", "boat", *oc]
    tr = te[(te["d"] >= D_TRAIN[0]) & (te["d"] <= D_TRAIN[1])]
    ts = te[(te["d"] >= D_TEST[0]) & (te["d"] <= D_TEST[1])].copy()
    cut = np.sort(tr["d"].unique())[int(tr["d"].nunique() * 0.8)]
    prm = {**cm.PARAMS, "seed": 7}
    y = (tr["pos"] == 1).astype(int)
    a_ds = lgb.Dataset(tr[tr["d"] < cut][F], y[tr["d"] < cut])
    v_ds = lgb.Dataset(tr[tr["d"] >= cut][F], y[tr["d"] >= cut], reference=a_ds)
    es = lgb.train(prm, a_ds, num_boost_round=2000, valid_sets=[v_ds], callbacks=[lgb.early_stopping(50, verbose=False)])
    rounds = max(int(es.best_iteration), 1)
    bst = lgb.train(prm, lgb.Dataset(tr[F], y), num_boost_round=rounds)
    ts["pd"] = bst.predict(ts[F])
    say(f"(d) 学び {tr['race_id'].nunique()}R（{D_TRAIN[0]}〜{D_TRAIN[1]}）回数 {rounds}・測る {ts['race_id'].nunique()}R（{D_TEST[0]}〜{D_TEST[1]}）")
    use_cols(cols)
    sc = sets_of(ts, ts[["race_id", "boat", "p"]], cols, {"t": D_TEST})["t"]
    sd = sets_of(ts, ts[["race_id", "boat", "pd"]].rename(columns={"pd": "p"}), cols, {"t": D_TEST})["t"]
    assert (sc["ids"] == sd["ids"]).all()
    m = cm.Cond.load(f"{OUT}/late_c", True)
    l1c, l3c, _, _ = ll_parts(m, sc)
    l1d, l3d, _, _ = ll_parts(m, sd)
    blocks = np.array([i[:13] for i in sc["ids"]])
    say(f"(c) {len(l1c)}R 1着 {l1c.mean():.4f}・3連単 {l3c.mean():.4f}・1着の的中 {(sc['P'].argmax(1) == sc['W']).mean():.1%}")
    say(f"(d) {len(l1d)}R 1着 {l1d.mean():.4f}・3連単 {l3d.mean():.4f}・1着の的中 {(sd['P'].argmax(1) == sd['W']).mean():.1%}")
    out = {"(d)−(c) 1着": diff_line("(d)−(c) 1着（95%）", l1d - l1c, blocks, False, 1.96),
           "(d)−(c) 3連単": diff_line("(d)−(c) 3連単（95%、木は学び直さない近似）", l3d - l3c, blocks, False, 1.96)}
    imp = bst.feature_importance("gain")
    say("(d) gain: " + "・".join(f"{F[i]} {imp[i] / imp.sum() * 100:.1f}%" for i in np.argsort(-imp)[:8]))
    json.dump(out, open(f"{OUT}/late-orig.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late-orig.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- (c')(c'') 本番で間に合う条件（12/12 の追記）
MARK2 = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-11/late-update-avail.MEASURED")


def dev2():
    df = material()
    prev = json.load(open(f"{OUT}/late-dev.json"))["years"]
    res = {}
    for st, cols in STAGES2.items():
        use_cols(cols)
        sets = sets_of(df, rolling_p(df, cols, st), cols, YEARS_P)
        for y in (2021, 2022, 2023):
            m = cm.Cond(cm.join(sets, [x for x in cm.YEARS if x < y]), True)
            l1, l3, _, _ = ll_parts(m, sets[y])
            res.setdefault(y, {})[st] = dict(ll1=float(l1.mean()), ll3=float(l3.mean()), n=int(len(l1)))
            say(f"  {y} ({st}) {len(l1)}R 1着 {l1.mean():.4f}・3連単 {l3.mean():.4f}（前の dev の (a) {prev[str(y)]['a']['n']}R・(c) {prev[str(y)]['c']['n']}R）")
    passed = []
    for st in STAGES2:
        d3 = [res[y][st]["ll3"] - prev[str(y)]["a"]["ll3"] for y in res]
        d1 = [res[y][st]["ll1"] - prev[str(y)]["a"]["ll1"] for y in res]
        dc = [res[y][st]["ll3"] - prev[str(y)]["c"]["ll3"] for y in res]
        ok = np.mean(d3) < 0 and sum(x < 0 for x in d3) >= 2
        say(f"  ({st})−(a) 3連単 {[round(x, 4) for x in d3]} 平均 {np.mean(d3):+.4f}｜1着 平均 {np.mean(d1):+.4f}｜({st})−(c) 3連単 平均 {np.mean(dc):+.4f} → {'通る' if ok else '通らない'}")
        if ok:
            passed.append(st)
    json.dump(dict(years={str(k): v for k, v in res.items()}, passed=passed), open(f"{OUT}/late2-dev.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late2-dev.txt", "w").write("\n".join(mj.LOG) + "\n")


def fix2():
    passed = json.load(open(f"{OUT}/late2-dev.json"))["passed"]
    if not passed:
        sys.exit("dev2 で通った段が無い。事前登録どおり本体の期は測らない")
    df = material()
    meta = {}
    for st in passed:
        cols = STAGES2[st]
        use_cols(cols)
        b1 = fit(df[df["d"] < CUTOFF], cols, 7)
        f1 = f"{OUT}/late_{st}_win.txt"
        b1.save_model(f1)
        sets = sets_of(df, rolling_p(df, cols, st), cols, YEARS_P)
        m = cm.Cond(cm.join(sets, cm.YEARS), True)
        files = [f1, *m.save(f"{OUT}/late_{st}")]
        meta[st] = dict(cols=cols, trained="〜2023-12-31", sha256={os.path.basename(f): hashlib.sha256(open(f, "rb").read()).hexdigest() for f in files})
        say(f"固定 ({st}) " + " ".join(f"{k} {v[:12]}" for k, v in meta[st]["sha256"].items()))
    import subprocess
    meta["_inputs"] = {f: hashlib.sha256(open(f"{d}/{f}", "rb").read()).hexdigest() for d, f in ((STAGE1, "wx-lag.json"), (STAGE1, "result-slots.json"), (cm.M2DIR, "exh.json"))}
    meta["_commit"] = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, cwd=os.path.dirname(os.path.abspath(__file__))).stdout.strip()
    json.dump(meta, open(f"{OUT}/late2-registered.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late2-fix.txt", "w").write("\n".join(mj.LOG) + "\n")


def main2():
    if os.path.exists(MARK2):
        sys.exit(f"測り済み（{MARK2}）。2回目は回さない")
    m1 = json.load(open(f"{OUT}/late-registered.json"))
    m2 = json.load(open(f"{OUT}/late2-registered.json"))
    verify_sha(m1)
    verify_sha(m2)
    meta = {k: v for k, v in m1.items() if k == "c"} | {k: v for k, v in m2.items() if not k.startswith("_")}
    open(MARK2, "w").write(f"measured {sorted(meta)}\n")
    df = material()
    saved = dict(STAGES)
    STAGES.update(STAGES2)
    pr = main_preds(df, meta)
    STAGES.clear()
    STAGES.update(saved)
    ll = {}
    for st, (s, c, cols) in pr.items():
        use_cols(cols)
        l1, l3, _, _ = ll_parts(c, s)
        ll[st] = dict(l1=l1, l3=l3)
        say(f"({st}) {len(l1)}R 1着 log loss {l1.mean():.4f}・3連単 {l3.mean():.4f}・1着の的中 {(s['P'].argmax(1) == s['W']).mean():.1%}")
    ids = pr["a"][0]["ids"]
    blocks = np.array([i[:13] for i in ids])
    rn = np.array([int(i[14:16]) for i in ids])
    tm = df[df["boat"] == 1].set_index("race_id").reindex(ids)
    av, real = tm["av"].fillna(False).to_numpy(bool), (tm["av_src"] == "real").to_numpy()
    for nm, m in (("全体", np.ones(len(ids), bool)), ("1R以外", rn > 1), ("1R以外・実物の期", (rn > 1) & real), ("1R以外・近似の期", (rn > 1) & ~real)):
        say(f"間に合った割合 {nm} {int(m.sum())}R {av[m].mean():.1%}")
    out = {}
    for st, base in (("cp", "a"), ("cx", "a"), ("cp", "c"), ("cx", "c"), ("cp", "cx")):
        if st not in ll:
            continue
        judged = base == "a"
        for key, name in (("l1", "1着"), ("l3", "3連単")):
            out[f"({st})−({base}) {name}"] = diff_line(f"({st})−({base}) {name}", ll[st][key] - ll[base][key], blocks, judged)
        if judged:
            for nm, m in (("1R", rn == 1), ("2R〜", rn >= 2), ("間に合った", av), ("間に合わない（1R以外）", ~av & (rn > 1))):
                if m.sum() >= 200:
                    say(f"    ({st})−(a) {nm} {int(m.sum())}R 1着 {(ll[st]['l1'][m] - ll['a']['l1'][m]).mean():+.4f}・3連単 {(ll[st]['l3'][m] - ll['a']['l3'][m]).mean():+.4f}（記述）")
    json.dump(out, open(f"{OUT}/late2-main.json", "w"), ensure_ascii=False, indent=1)
    open(f"{OUT}/late2-main.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- 本番の実装と照らす固定データ（12/12、依頼元）
def fixture():
    """(c') の固定のモデルで、数レースの X・1着の生スコアと確率・2着／3着の段の列と seed ごとの生スコア・120組を private の late-cp-fixture.json へ。
    1R・気象が間に合わない・展示の欠けのあるレースを必ず含める。NaN は null"""
    df = material()
    te = df[(df["d"] >= "2026-11-01") & (df["d"] <= "2026-11-30")]
    te = te[te.groupby("race_id")["boat"].transform("size") == 6]
    b1r = te[te["boat"] == 1].set_index("race_id")
    has_ex_nan = te.groupby("race_id")["ex"].apply(lambda c: c.isna().any() and c.notna().any())
    rng = np.random.default_rng(7)
    pick = [b1r.index[b1r["rn"] == 1][0], *b1r.index[(~b1r["av"].astype(bool)) & (b1r["rn"] > 1)][:2], *has_ex_nan.index[has_ex_nan][:2]]
    rest = [i for i in b1r.index if i not in pick]
    pick += list(rng.choice(rest, 3, replace=False))
    cols = STAGES2["cp"]
    use_cols(cols)
    sub = te[te["race_id"].isin(pick)].sort_values(["race_id", "boat"])
    b1 = lgb.Booster(model_file=f"{OUT}/late_cp_win.txt")
    raw1, p1 = b1.predict(sub[cols], raw_score=True), b1.predict(sub[cols])
    X = sub[cols].to_numpy(float).reshape(-1, 6, len(cols))
    P = p1.reshape(-1, 6) / p1.reshape(-1, 6).sum(1, keepdims=True)
    m = cm.Cond.load(f"{OUT}/late_cp", True)
    R = len(X)
    q2 = {w: cm.stage_probs(m.b2, X, P, [np.full(R, w)], True) for w in range(6)}
    q3 = {(w, j): cm.stage_probs(m.b3, X, P, [np.full(R, w), np.full(R, j)], True) for w in range(6) for j in range(6) if j != w}
    tri = {f"{w + 1}-{j + 1}-{k + 1}": P[:, w] * q2[w][:, j] * q3[(w, j)][:, k] for (w, j) in q3 for k in range(6) if k not in (w, j)}
    F2, c2, n2 = cm.stage_feats(X, P, [np.zeros(R, int)], True)
    F3, c3, n3 = cm.stage_feats(X, P, [np.zeros(R, int), np.ones(R, int)], True)
    raw2 = [b.predict(pd.DataFrame(F2.reshape(-1, F2.shape[2]), columns=n2), raw_score=True).reshape(c2.shape) for b in m.b2]
    raw3 = [b.predict(pd.DataFrame(F3.reshape(-1, F3.shape[2]), columns=n3), raw_score=True).reshape(c3.shape) for b in m.b3]
    nul = lambda a: [[None if np.isnan(x) else float(x) for x in row] for row in a]  # noqa: E731
    ids = sub["race_id"].to_numpy()[::6]
    races = []
    for r in range(R):
        races.append(dict(race_id=ids[r], rn=int(b1r.loc[ids[r], "rn"]), weather_in_time=bool(b1r.loc[ids[r], "av"]),
                          X=nul(X[r]), win_raw=[float(x) for x in raw1.reshape(-1, 6)[r]], win_p=[float(x) for x in P[r]],
                          s2_cond_w1=dict(cand=[int(x) + 1 for x in c2[r]], F=nul(F2[r]), raw_by_seed=[[float(x) for x in a[r]] for a in raw2]),
                          s3_cond_w1_j2=dict(cand=[int(x) + 1 for x in c3[r]], F=nul(F3[r]), raw_by_seed=[[float(x) for x in a[r]] for a in raw3]),
                          q2={str(w + 1): [float(x) for x in q2[w][r]] for w in range(6)},
                          trifecta={k: float(v[r]) for k, v in tri.items()}))
    meta = dict(models=json.load(open(f"{OUT}/late2-registered.json"))["cp"], cols=cols, s2_names=n2, s3_names=n3, wsec_codes=WSEC,
                note="win_p は1着の確率をレースで和1に割った物。q2・3着の段は seed 7/8/9 ごとに候補で割り直してから平均（cond_model.stage_probs）")
    json.dump(dict(meta=meta, races=races), open(f"{OUT}/late-cp-fixture.json", "w"), ensure_ascii=False)
    say(f"固定データ {len(races)}R: " + " ".join(f"{x['race_id']}(rn{x['rn']}{'' if x['weather_in_time'] else '・気象なし'})" for x in races))


if __name__ == "__main__":
    {"dev": dev, "fix": fix, "main": main, "orig": orig, "dev2": dev2, "fix2": fix2, "main2": main2, "fixture": fixture}[sys.argv[1]]()
