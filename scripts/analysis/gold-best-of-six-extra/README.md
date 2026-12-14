# 金の枠の効き目: 35指標の外の測り直し（2026-12-13〜14）

読み物は `docs/design/gold-best-of-six/extra-result.md`。元の検証は `../gold-best-of-six/`（K・B の19指標、本番 SQL の16指標）。

- `common.py`・`analyze.py`・`summarize.py`・`analyze_valued.py`: 別の PR で入る。前の3つは `../gold-best-of-six/` の同名と同じ中身の写し
- `indicators.py`: 27指標を足す。項目の形は元の `../gold-best-of-six/indicators.py` を読んで合わせる
- `prep_extra.py`: 自社集計（全国・当地 × 今期・直近3ヶ月・直近1ヶ月 × 1着率・2連対率・3連対率・平均ST の24）・過去の平均展示（90日）・直近30走の1着率・当地2連率（公式）を、K・B の写しから近似して作る
- `gold-unverified.sql`: 本番 DB の読み取り用 SQL（当地3連率と、級で絞った自社集計16指標）。本番に繋ぐ人が流す物で、作り手は流さない
- 入力の pkl（`runs.pkl`・`rows.pkl`・`rows_extra.pkl`）は置かない。下で作り直す。`<kb>` は K・B の写しの場所、`<work>` と `<out>` は作業場所（リポジトリの外）

```bash
python3 ../gold-best-of-six/load_kb.py <kb> <work>
python3 ../gold-best-of-six/prep.py <work>/runs.pkl <work>/rows.pkl
python3 prep_extra.py <work>/rows.pkl <work>/rows_extra.pkl
python3 analyze.py <work>/rows_extra.pkl <out>
python3 analyze_valued.py <work>/rows_extra.pkl <out>
python3 summarize.py <out>/result.json
```

スクリプトは同じ場所の `common`・`indicators` を import するので `-I` を付けず、このフォルダで回す。引数と出力名は各ファイルの先頭の注釈が正。
