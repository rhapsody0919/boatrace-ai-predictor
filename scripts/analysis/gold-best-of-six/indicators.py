"""金の枠（6艇の最良）の効き目の検証: 検証する指標の定義（scripts/analysis/gold-best-of-six/indicators.py）。
画面の定義は 2026-12-07 の棚卸し（origin/master の src を読んだ物）。hidden は画面で比べるが金を付けない艇（src/pure/bestOf.js の hidden）
K・B ファイルから作れない指標（展示ST・ST安定度・前検タイム・モーターの優出数・オリジナル展示ほか）はここに無い。読み物の「本番が要る物」を見る
"""

INDICATORS = [
    {"key": "win_rate", "label": "全国勝率", "col": "win_rate", "dir": "max", "digits": 2, "hidden": None,
     "definition": "出走表の全国勝率（公式・最新の期）", "screens": "データ出走表・ミニ出走表・基本情報の棒（既定）・思考アシスト"},
    {"key": "local_win_rate", "label": "当地勝率", "col": "local_win_rate", "dir": "max", "digits": 2, "hidden": None,
     "definition": "出走表の当地勝率（公式）。0 も比べる（データ出走表と同じ。アシストは 0 を外す）", "screens": "データ出走表・ミニ出走表・思考アシスト"},
    {"key": "global_2rate", "label": "全国2連率", "col": "global_2rate", "dir": "max", "digits": 1, "hidden": None,
     "definition": "出走表の全国2連率（公式）", "screens": "データ出走表・ミニ出走表（開く）"},
    {"key": "motor_2rate", "label": "モーター2連率（公式）", "col": "motor_2rate", "dir": "max", "digits": 1, "hidden": None,
     "definition": "出走表のモーター2連率（公式。入れ替えからの累計）", "screens": "データ出走表（過去のレース）・ミニ出走表・思考アシスト"},
    {"key": "motor_recalc", "label": "モーター2連率（直近90日）", "col": "motor_recalc", "dir": "max", "digits": 1, "hidden": None,
     "definition": "同じ会場・同じモーター番号の前日までの90日の2連対率（近似: 自社の再計算はモーターの世代で窓を切る。ここでは切らない）",
     "screens": "データ出走表（当日以降のレース）"},
    {"key": "wr_delta", "label": "勝率の変化（約90日前との差）", "col": "wr_delta", "dir": "max", "digits": 2, "hidden": "le0",
     "definition": "出走表の全国勝率 − レース日の90〜104日前で一番新しい出走表の全国勝率。差が0以下の艇は金なし", "screens": "データ出走表・選手調子"},
    {"key": "st_m30", "label": "平均ST（直近30走）", "col": "st_m30", "dir": "min", "digits": 3, "hidden": None,
     "definition": "前日までの30走の ST の平均（F・L は平均から除き窓に数える。最低3走）。公式の期別の平均ST（データ出走表）の代わりも兼ねる",
     "screens": "データ出走表・ソナー・思考アシスト"},
    {"key": "st_course", "label": "平均ST（このコース）", "col": "st_course", "dir": "min", "digits": 3, "hidden": "st_course_n<6",
     "definition": "選手×枠番の直近30走のうち枠なりの走の ST の平均（5走未満は直近30走で埋める）。6走未満は金なし", "screens": "ソナー・思考アシスト（展開の図）"},
    {"key": "st_venue", "label": "平均ST（この会場）", "col": "st_venue", "dir": "min", "digits": 3, "hidden": "st_venue_n<10",
     "definition": "この会場での直近30走の ST の平均。10走未満は金なし", "screens": "ソナー"},
    {"key": "ret180", "label": "単勝回収率（同じ艇番・180日）", "col": "ret180", "dir": "max", "digits": 0, "hidden": None,
     "definition": "同じ艇番で出た前日までの180日の単勝の払戻 ÷ 購入（100円×走）。走0は値なし", "screens": "データ出走表"},
    {"key": "course_rate", "label": "想定コース1着率", "col": "course_rate", "dir": "max", "digits": 0, "hidden": "course_rate_not_ok",
     "definition": "艇番と同じコースに実際に入った走の1着÷進入（公式の期別の直近3期の近似として前日までの540日）。注意の線（1〜6コースで10/30/30/30/42/67走）未満は金なし",
     "screens": "データ出走表"},
    {"key": "boat_rate", "label": "艇番1着率（直近1年）", "col": "boat_rate", "dir": "max", "digits": 0, "hidden": None,
     "definition": "同じ枠番での1着÷出走（前日までの365日、実進入でない）。走数の下限なし", "screens": "ミニ出走表（V-42）"},
    {"key": "exhibition_time", "label": "展示タイム", "col": "exhibition_time", "dir": "min", "digits": 2, "hidden": None,
     "definition": "このレースの展示タイム", "screens": "直前情報・ミニ出走表・思考アシスト"},
    {"key": "fx_rate", "label": "展示タイム1位のときの1着率", "col": "fx_rate", "dir": "max", "digits": 0, "hidden": "fx_n<6",
     "definition": "前日までの730日で、展示タイムが単独最速だった走の1着率。6走未満は金なし", "screens": "直前情報"},
    {"key": "meet_prev_ex", "label": "今節の前走の展示タイム", "col": "meet_prev_ex", "dir": "min", "digits": 2, "hidden": None,
     "definition": "同じ節・同じモーターの一つ前の走の展示タイム。節の最初の走は値なし", "screens": "直前情報"},
    {"key": "meet_score", "label": "今節の得点率", "col": "meet_score", "dir": "max", "digits": 2, "hidden": "meet_score_n<3",
     "definition": "同じ節のこの走より前の走の着順点（10-8-6-4-2-1、F・L・失格は0）の平均（近似: 加点・事故の減点なし）。走数3未満は金なし。節内順位の金も同じ艇に付く",
     "screens": "今節タブ（得点率・節内順位）"},
    {"key": "meet_avg_pts", "label": "今節の平均着順点（前日まで）", "col": "meet_avg_pts", "dir": "max", "digits": 2, "hidden": None,
     "definition": "同じ節の前日までの走の着順点の平均。優勝戦・準優勝戦は金なし", "screens": "思考アシスト（6艇比較）"},
    {"key": "win90", "label": "1着率（自社・直近90日）", "col": "win90", "dir": "max", "digits": 1, "hidden": "n90<6",
     "definition": "前日までの90日の全国の1着率。6走未満は金なし", "screens": "基本情報の棒（期間を3ヶ月に切り替えたとき）"},
    {"key": "top3_90", "label": "3連対率（自社・直近90日）", "col": "top3_90", "dir": "max", "digits": 1, "hidden": "n90<6",
     "definition": "前日までの90日の全国の3連対率。6走未満は金なし", "screens": "基本情報の棒（期間を3ヶ月に切り替えたとき）"},
]


def hidden_mask(df, rule):
    """画面で金を付けない艇（比べはする）"""
    if rule is None:
        return df.index.to_series(index=df.index).astype(bool) & False
    if rule == "le0":
        return df.wr_delta <= 0
    if rule == "course_rate_not_ok":
        return ~df.course_rate_ok.astype(bool)
    col, n = rule.split("<")
    return df[col] < float(n)
