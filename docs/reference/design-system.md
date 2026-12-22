# 🎨 龍神レーダー デザインシステム

このドキュメントは、龍神レーダープロジェクトで使用するデザイントークンの使用方法とガイドラインをまとめたものです。

## 📖 目次

1. [概要](#概要)
2. [デザイントークンの使い方](#デザイントークンの使い方)
3. [色 (Colors)](#色-colors)
4. [タイポグラフィ (Typography)](#タイポグラフィ-typography)
5. [スペーシング (Spacing)](#スペーシング-spacing)
6. [ボーダー・シャドウ](#ボーダーシャドウ)
7. [新しいトークンの追加ルール](#新しいトークンの追加ルール)
8. [PC（1200px 以上）](#pc1200px-以上)

---

## 概要

デザイントークンは、プロジェクト全体で一貫したデザインを保つための**共通の変数**です。

### メリット
- ✅ デザインの一貫性が保たれる
- ✅ 色やサイズの変更が一箇所で済む
- ✅ メンテナンスが容易になる
- ✅ デザインの意図が明確になる

### ファイル
- **定義**: `src/styles/design-tokens.css`
- **ドキュメント**: `docs/design-system.md` (このファイル)

---

## デザイントークンの使い方

### 基本的な使用方法

```css
/* ❌ 悪い例: ハードコードされた値 */
.button {
  background-color: #0ea5e9;
  padding: 16px;
  border-radius: 12px;
}

/* ✅ 良い例: デザイントークンを使用 */
.button {
  background-color: var(--color-primary-500);
  padding: var(--spacing-4);
  border-radius: var(--radius-lg);
}
```

### CSS変数のインポート

`src/styles/design-tokens.css` を各CSSファイルまたはメインのCSSファイルでインポートします:

```css
/* App.css や index.css など */
@import './styles/design-tokens.css';
```

または、HTMLの`<head>`内で:

```html
<link rel="stylesheet" href="/src/styles/design-tokens.css">
```

---

## ダークモード対応: 意味トークンを使う（必須）

龍神レーダーはライト/ダークのテーマ切り替えに対応している（`[data-theme="dark"]`をルート要素に付与、ユーザーの明示選択が無い場合は`prefers-color-scheme`に従う）。design-tokens.cssには2層のトークンがあり、**どちらを使うかで見た目がテーマに追従するかどうかが決まる**。

- **Layer 1（生パレット値）**: `--color-gray-900`・`--color-gray-700`等。テーマに関わらず**固定値**
- **Layer 2（意味トークン）**: `--text-primary`・`--text-secondary`・`--surface-page`・`--surface-card`等。`[data-theme="dark"]`で自動的に値が反転する

```css
/* ❌ 悪い例: ページ背景に直接乗る見出しに生パレット値を使う */
.hero h1 {
  color: var(--color-gray-900); /* ダークモードで暗背景×暗文字になり不可視化する */
}

/* ✅ 良い例: 意味トークンを使う（ダークモードで自動的に明るい文字色に反転） */
.hero h1 {
  color: var(--text-primary);
}
```

**判断基準**: その要素が自分専用の固定背景（カード等）を持っているか？
- Yes（例: 常に明るいカード背景 `--color-gray-50` の上に `--color-gray-700` の文字を乗せる、という固定ペアで完結している） → 生パレット値のままで安全
- No（ページ背景がそのまま透けて見える見出し・パンくず・本文・空状態メッセージ等） → **`--text-primary`/`--text-secondary`を使う**

新しいページ・コンポーネントを作ったら、ライトモードだけでなくダークモードもPlaywright等で目視確認する（`document.documentElement.setAttribute('data-theme', 'dark')`で切り替え可能）。`scripts/maintenance/check-token-contrast.js`はトークン定義自体のコントラストは検証できるが、コンポーネント側が意味トークンの代わりに生パレット値を誤用しているケースまでは検知できないため、実機確認を省略しない。

（2026-08-25、選手ページ実装でこの誤用によりダークモードで見出しが不可視になる不具合が発生し、本セクションを追記した）

---

## 色 (Colors)

### プライマリーカラー - ブランドの主要色

プライマリーカラーは、龍神レーダーのブランドカラー（青系）です。

```css
--color-primary-400: #38bdf8  /* より明るい青 */
--color-primary-500: #0ea5e9  /* メイン (最も使用) */
--color-primary-600: #0284c7  /* ダーク */
--color-primary-700: #0369a1  /* さらにダーク */
```

**使用例:**
```css
/* ボタンの背景 */
.primary-button {
  background: var(--color-primary-500);
}

/* ホバー時 */
.primary-button:hover {
  background: var(--color-primary-600);
}

/* リンクやアイコン */
.link {
  color: var(--color-primary-500);
}
```

### セマンティックカラー - 意味を持つ色

状態や意味を表す色です。

```css
/* Success - 成功、的中 */
--color-success: #10b981
--color-success-light: #4caf50
--color-success-dark: #059669

/* Warning - 警告、注意 */
--color-warning: #f59e0b
--color-warning-light: #ff9800
--color-warning-dark: #f57c00

/* Error - エラー、失敗 */
--color-error: #ef4444
--color-error-light: #f87171
--color-error-dark: #dc2626

/* Info - 情報 */
--color-info: #2196f3
--color-info-light: #60a5fa
```

**使用例:**
```css
/* 的中表示 */
.hit-message {
  background: var(--color-success);
  color: white;
}

/* 外れ表示 */
.miss-message {
  background: var(--color-error);
  color: white;
}

/* 警告メッセージ */
.warning-banner {
  background: rgba(245, 158, 11, 0.1);
  border-left: 4px solid var(--color-warning);
}
```

### グレースケール - 背景、テキスト、ボーダー

```css
--color-gray-50: #f8fafc   /* 最も明るい背景 */
--color-gray-100: #f1f5f9  /* 薄い背景 */
--color-gray-200: #e2e8f0  /* ボーダー、区切り線 */
--color-gray-500: #64748b  /* 補助テキスト */
--color-gray-600: #475569  /* セカンダリテキスト */
--color-gray-800: #1e293b  /* メインテキスト (最も使用) */
--color-gray-900: #0f172a  /* 最も暗いテキスト */
```

**使用例（要注意）:**

⚠️ ページ背景やカード背景の上に乗る文字色は、下記の生パレット値ではなく前述の「[ダークモード対応: 意味トークンを使う](#ダークモード対応-意味トークンを使う必須)」の`--text-primary`/`--text-secondary`を使うこと。以下は生パレット値そのものの用途例（固定背景に固定文字色を組み合わせる場合のみ安全）。

```css
/* カードの背景（カード自体が明るい固定背景を持つ場合、生パレット値のペアで安全） */
.card {
  background: var(--color-white);
  border: 1px solid var(--color-gray-200);
  color: var(--color-gray-800);
}

/* 補助テキスト（同上、固定背景の中でのみ） */
.caption {
  color: var(--color-gray-500);
}
```

### 透明度付き色

```css
/* プライマリーカラーの透明度バリエーション */
--color-primary-alpha-10: rgba(14, 165, 233, 0.1)  /* 10% */
--color-primary-alpha-20: rgba(14, 165, 233, 0.2)  /* 20% */
--color-primary-alpha-30: rgba(14, 165, 233, 0.3)  /* 30% */
--color-primary-alpha-40: rgba(14, 165, 233, 0.4)  /* 40% */
--color-primary-alpha-50: rgba(14, 165, 233, 0.5)  /* 50% */

/* ブラックの透明度バリエーション */
--color-black-alpha-10: rgba(0, 0, 0, 0.1)
--color-black-alpha-15: rgba(0, 0, 0, 0.15)
--color-black-alpha-20: rgba(0, 0, 0, 0.2)
```

**使用例:**
```css
/* 薄い背景 */
.overlay {
  background: var(--color-primary-alpha-10);
}

/* ホバー効果 */
.button:hover {
  background: var(--color-primary-alpha-20);
}
```

### グラデーション

```css
--gradient-primary: linear-gradient(135deg, var(--color-primary-500) 0%, var(--color-primary-600) 100%)
--gradient-success: linear-gradient(135deg, var(--color-success) 0%, var(--color-success-dark) 100%)
--gradient-warning: linear-gradient(135deg, var(--color-warning) 0%, var(--color-warning-dark) 100%)
```

**使用例:**
```css
.hero-section {
  background: var(--gradient-primary);
}
```

---

## タイポグラフィ (Typography)

### フォントサイズ

16px = 1rem を基準とした相対サイズです。

```css
--font-size-2xs: 0.65rem   /* 10.4px - 極小ラベル */
--font-size-xs: 0.75rem    /* 12px - キャプション */
--font-size-sm: 0.85rem    /* 13.6px - 小さいテキスト */
--font-size-base: 0.9rem   /* 14.4px - 標準テキスト (最頻) */
--font-size-md: 0.95rem    /* 15.2px - やや大きめ */
--font-size-lg: 1rem       /* 16px - 大きめテキスト */
--font-size-xl: 1.1rem     /* 17.6px - 小見出し */
--font-size-2xl: 1.2rem    /* 19.2px - 見出し */
--font-size-3xl: 1.3rem    /* 20.8px - 中見出し */
--font-size-4xl: 1.5rem    /* 24px - 大見出し */
--font-size-5xl: 1.75rem   /* 28px - 大きな見出し */
--font-size-6xl: 2rem      /* 32px - 特大見出し */
--font-size-7xl: 2.5rem    /* 40px - ヒーロー */
--font-size-8xl: 3rem      /* 48px - 超大見出し */
```

**使用ガイドライン:**

| サイズ | 用途 | 例 |
|--------|------|-----|
| `2xs` ~ `sm` | キャプション、補足テキスト | ラベル、注釈 |
| `base` ~ `lg` | 本文テキスト | 段落、説明文 |
| `xl` ~ `3xl` | 小〜中見出し | サブセクション |
| `4xl` ~ `6xl` | 大見出し | ページタイトル |
| `7xl` ~ `8xl` | ヒーロー、特大表示 | トップページ |

**使用例:**
```css
/* ページタイトル */
h1 {
  font-size: var(--font-size-6xl);
  font-weight: var(--font-weight-bold);
}

/* セクション見出し */
h2 {
  font-size: var(--font-size-4xl);
}

/* 本文 */
p {
  font-size: var(--font-size-base);
  line-height: var(--line-height-relaxed);
}

/* キャプション */
.caption {
  font-size: var(--font-size-sm);
  color: var(--color-gray-500);
}
```

### フォントウェイト

```css
--font-weight-normal: 400     /* 標準 */
--font-weight-medium: 500     /* やや太字 */
--font-weight-semibold: 600   /* 太字 */
--font-weight-bold: 700       /* より太字 */
--font-weight-extrabold: 800  /* 極太 */
```

### 行間

```css
--line-height-tight: 1.25      /* タイトル、見出し用 */
--line-height-snug: 1.375      /* 見出し用 */
--line-height-normal: 1.5      /* 標準 */
--line-height-relaxed: 1.625   /* 本文用 */
--line-height-loose: 1.8       /* 読みやすい本文用 */
```

---

## スペーシング (Spacing)

0.25rem (4px) 刻みのスケールです。

```css
--spacing-0: 0
--spacing-1: 0.25rem    /* 4px */
--spacing-2: 0.5rem     /* 8px */
--spacing-3: 0.75rem    /* 12px */
--spacing-4: 1rem       /* 16px - 最も使用 */
--spacing-5: 1.25rem    /* 20px */
--spacing-6: 1.5rem     /* 24px */
--spacing-8: 2rem       /* 32px */
--spacing-10: 2.5rem    /* 40px */
--spacing-12: 3rem      /* 48px */
--spacing-16: 4rem      /* 64px */
```

**使用ガイドライン:**

| スペーシング | 用途 |
|--------------|------|
| `1` ~ `2` | アイコンとテキストの間隔、ボーダー内余白 |
| `3` ~ `4` | ボタンやカードの内側余白 |
| `6` ~ `8` | セクション間の余白、カード間の間隔 |
| `12` ~ `16` | 大きなセクション間の余白 |

**使用例:**
```css
/* ボタンのパディング */
.button {
  padding: var(--spacing-3) var(--spacing-6);
}

/* カードのパディング */
.card {
  padding: var(--spacing-6);
  margin-bottom: var(--spacing-4);
}

/* セクション間の余白 */
section {
  margin-bottom: var(--spacing-12);
}

/* Flexbox/Gridのgap */
.flex-container {
  display: flex;
  gap: var(--spacing-4);
}
```

---

## ボーダー・シャドウ

### ボーダー半径

```css
--radius-sm: 6px
--radius-md: 8px      /* 標準 */
--radius-lg: 12px     /* 最も使用 */
--radius-xl: 16px
--radius-2xl: 20px
--radius-full: 9999px /* 完全な円形 */
--radius-circle: 50%  /* 完全な円形(%) */
```

**使用例:**
```css
/* カード */
.card {
  border-radius: var(--radius-lg);
}

/* ボタン */
.button {
  border-radius: var(--radius-md);
}

/* 丸いアイコン */
.avatar {
  border-radius: var(--radius-circle);
}
```

### ボックスシャドウ

```css
--shadow-base: 0 2px 8px var(--color-black-alpha-10)      /* 最も使用 */
--shadow-md: 0 4px 12px var(--color-black-alpha-10)
--shadow-lg: 0 4px 20px var(--color-black-alpha-15)
--shadow-xl: 0 8px 24px var(--color-black-alpha-15)

/* プライマリーカラーのシャドウ */
--shadow-primary-md: 0 4px 12px var(--color-primary-alpha-30)
--shadow-primary-lg: 0 4px 15px var(--color-primary-alpha-40)
```

**使用例:**
```css
/* カード */
.card {
  box-shadow: var(--shadow-base);
}

/* ホバー時に強調 */
.card:hover {
  box-shadow: var(--shadow-lg);
}

/* プライマリーボタン */
.primary-button {
  box-shadow: var(--shadow-primary-md);
}
```

---

## 表とグラフ（データの見せ方）

2026-11-23 オーナー承認（`docs/design/data-display/approved.md`、モックは同じ置き場の `mock/`）。正はレース詳細の出走表（`DataRaceTable`）。新しく作る表・グラフと、直すときの表・グラフはこの決まりに従う。

1. **形は1つ**: どの情報も「題・副題 → 本体（表かグラフ）→ 💡注記（期間・母数・強調の意味）」のカード1枚。ユーザーが組むダッシュボードの部品の単位もこのカード
2. **6艇を比べる表は、艇を列・指標を行**。艇番の見出しは `BOAT_COLORS` で塗り、見出し（艇番・名前の2段）と左のラベルの列を固定する。選んだ艇（`?boat=`）の列を強調できるようにする
3. **金の強調は「効き目を確かめた指標の行の中の最良」だけ**（`--ind-best-bg`＋太字＋`--ind-best-ring` の内枠、判定は `bestOf`）。6艇を比べる表だけに使い、1人・1艇の一覧の表には使わない。太字をほかの意味（母数が足りる等）に使わない
   - 付ける行は、金の艇が艇番からの期待より1着が多いと確かめた指標だけ（2026-12-07 オーナー「金の枠もそれでよい」、検証は `docs/design/gold-best-of-six/result.md`、#4394〜#4396）。付ける14: 全国勝率・当地勝率・全国2連率・モーター2連率（直近90日）・平均ST（直近30走・このコース・この会場）・展示タイム・展示タイム1位のときの1着率・今節の前走の展示タイム・今節の得点率・今節の平均着順点・自社の1着率と3連対率（直近90日）。外す5: モーター2連率（公式）・勝率の変化・単勝回収率（同じ艇番・180日）・想定コース1着率・艇番1着率（後の2つは金の9割以上が1号艇で、艇番の言い換えになる）
   - K・B ファイルで測れない8（展示ST・ST安定度・全国3連率・公式の期別の平均ST・前検タイム・モーターの優出数と優勝数・オリジナル展示・ST考察の安定率の差）は、本番で測るまで今の金のまま。新しい指標に金を付けるときは同じ物差しで測ってから
   - 派生の値（平均との差など）の最良は、その値だけを小さな札で囲む。セル全体は囲まない（ST考察の安定率の差、2026-12-02 オーナーのまとめC の承認、束12）。母数が行ごとに違う率の最大（モーターの1着率など）には付けず、付けるのは事実の最大（優出数・優勝数など）だけ（束18）
   - 回数と母数の書き方: 「N走中n走」「N件中n件」、率に母数だけを添えるときは「率（N走中）」、狭い表では率の下の行に「N走中」。「n/N」は使わない（「7/23」が日付に読める）。今の画面の食い違い: 出走表の艇番1着率（`raceIndicatorsRowDefsBefore.jsx` の `courseRate`）は率の下に `{wins}/{total}` を出している。直すのは別の PR。日付（4/16〜）はこの決まりの外。母数が境（決まり6）未満の値は灰の字（number-wording.md、2026-12-02）
   - 選んだ艇（`?boat=`）の印は金を使わず、`--text-primary` の線と薄い地（`color-mix(in srgb, var(--text-primary) 6%, …)`）。艇番の見出しの下線は `currentColor`（艇の色の上で消えないため）。最良と選んだ艇が重なったセルで意味を読めるようにする（2026-11-23 visual-designer の判定 B、窓口）
4. **艇の色は艇にだけ**。決まり手・段などの系列は茶の濃淡と灰で塗る（艇の白・黒・赤・青・黄・緑と取り違えないため）。艇ごとの棒は艇の色で塗る
5. **数字の書き方**: 勝率は小数2桁、率は小数1桁＋小さな `%`（見出しと値で % を二重にしない）、件数は桁区切り、空は「—」。数字の列は等幅（`tabular-nums`）。1人・1艇の一覧の表は右揃え
6. **母数**: 値の下か注記に必ず書く。少ない母数は灰にし、強調の対象から外す。灰にする境は、その率の選手差の信頼性が 0.5 に届く走数（n₀.₅ = p(1−p) ÷ 真の差の分散）。測った指標は表の値（コース別の1着率は 1コース10・2〜4コース30・5コース42・6コース67走、被まくられ14・被差し24・逃がし171走）、測っていない指標は30走。率を出さず走数だけにする下限は10走。値の正本は `src/pure/minRunsFor.js`、根拠は `docs/design/course-grid-six-boats/analysis/nigashi-makurare.md` と `docs/design/racer-period-stats/analysis/display-scope.md`（2026-12-22 data-scientist の審査。「6件未満」は BOA-306 の表記に合わせただけで根拠が無かった）。上下の向きは ▲▼・↑↓ と色で出さず、基準との差を符号つきの数字で出す（+0.8・−0.5。向きを色だけで伝えない）。色は基準との差が偶然の幅を超えた所だけに付ける。上位・下位の印も色でなく文字の順位（「6艇中2位」）にする（`docs/design/indicator-parts/plan.md` §14、オーナー 2026-11-28）
   - 移行中（2026-12-22 時点）: 画面の置き換えは枠別情報タブのコース別1着率から。基本情報・直前情報・条件別・ST 考察・進入の分布・モーター・会場の決まり手・回収率などは、まだ `SMALL_SAMPLE_THRESHOLD`（6走）で灰にしている。測っていない指標（ST・モーター・回収率・進入の分布）は、測るまで6走のまま（`minRunsFor` の既定30走には替えない）
7. **グラフ**: 推移の軸は0から始めず値の幅に合わせる。線は1人なら茶1色、6艇なら艇の色。最後の点を強調し、単位は軸に1回だけ。艇番（枠）は無色の数字にせず艇の札（`BoatBadge`）で出す。**進入コースには艇の色を付けない**（1コース＝1号艇とは限らず、前付けで入れ替わるため。色の無い枠の数字で出す。2026-11-23 会場ページの刷新で見つけて直した、`docs/knowledge/number-wording.md` と同じ）

部品（作る順）: 6艇を比べる表・1人の一覧の表・構成の棒・推移のグラフ・数字の書式の関数。直す順は `docs/design/data-display/approved.md`。

## PC（1200px 以上）

2026-12-16 オーナー「今後も新機能作成時に綺麗な美しい UIUX を実現するハーネスを」。12/13 に公開した2節（トップと /today の「外枠が絡みやすいレース」「今日走る新人」）が、スマホの縦並びを伸ばしただけで、1440px で右に約 450px・カードの下に画面1枚ぶんの空きを残した（#4867 で直した）。新しい節・ページは、スマホと同じ PR で PC の形も決める。

1. **骨組み**（2026-12-05 オーナー承認、取りまとめ経由）: 本文は 1088〜1200px で画面の中央。外枠は min(画面幅−80, 1472)、1800px 以上は 1816。1440px 以上のレース詳細・会場・選手は左に 248px の面（6艇・12R・今日の出走）、1800px 以上のレース詳細は右に 320px の面（レースの今）。面と本文の間は 24px
2. **型を1つ選ぶ**。どれにも当たらないなら、CSS の頭の注釈に PC を変えない理由を書く

| 型 | 使う所 | 書き方 | 実例 |
|---|---|---|---|
| 1本の列 | 読み物・長い表 | 本文の上限 1200px・中央。数字の列が4つ以下の表は 720 を上限にし、右に注記 | レース詳細（`.race-split`、docs/knowledge/ui-layout.md） |
| 対の2列 | 主の中身と相方（注記・図・別のカード） | `minmax(0, 主) minmax(320px, 1fr)`、上端をそろえる（`align-items: start`） | /grandprix の賞金と優勝、会場のモーターの表と図、トップと /today の外枠の2枚 |
| 同じカードの並び | 件数で変わる一覧 | `repeat(auto-fit, minmax(calc((100% - gap * (N-1)) / N), 1fr))`。固定の列数・auto-fill にしない（件数が少ない日に右が空く） | `src/components/digest/DigestCardGrid.css`、会場のレースカード2列 |
| 3列 | 比べる一覧が2つと表 | 1280px 以上だけ。それ未満は2段 | /today のイン崩れ注意度 |

3. **字**: `design-tokens.css` の段（注 14・本文 16・表の数字 18px）を使う。13px 未満を使わない。字の大きさを px・rem で直に書かない（1200px 以上の差し替えに乗らない）。今ある直書きは、触るときに段へ移す
4. **空きを残さない**: カード・一覧の右に1列ぶんの空き、カードの下に大きな空きを残さない（`e2e/layout/all-pages-layout.spec.js` の「グリッドに使われていない幅が無い」が空トラック・使い残しを見る）。2列に固定した節は、片方が読み込み中でも見出しだけのカードで列を取る（#4896）。読み込みの場所取り（CLS）は、画面の高さでなく PC の中身の高さに近い値にする（#4867）
5. **確かめ方**: 375px と 1440px のライトとダークを撮り（必須。1280・1920 は割り付けが幅で変わるときだけ）、`visual-designer` とファン評価（`boatrace-fan-reviewer`）に渡す。承認を頼むときもスマホと 1440 の両方を見せる。並びは `e2e/layout/<面>-layout.spec.js` に 1200px 以上の試験を置く（例: `e2e/layout/outer-alert-pc-two-columns-layout.spec.js`）

---

## 新しいトークンの追加ルール

### ❌ 追加してはいけない場合

- 既存のトークンで表現できる場合
- 1箇所でしか使わない特殊な値
- プロジェクト全体で統一する必要がない値

### ✅ 追加すべき場合

- 複数の場所で同じ値を使う場合
- デザインの一貫性を保つために必要な値
- 将来的に変更する可能性がある値

### 追加手順

1. **`src/styles/design-tokens.css` に追加**
   ```css
   /* 適切なカテゴリに追加 */
   --color-my-new-color: #abc123;
   ```

2. **このドキュメントを更新**
   - 使用例を追加
   - どのような場面で使うべきかを記載

3. **既存コードで使用**
   - 新しいトークンを実際に使用
   - 少なくとも2箇所以上で使われることを確認

### 命名規則

```
--{category}-{name}-{variant}: value;
```

例:
```css
--color-primary-500: #0ea5e9;
--font-size-2xl: 1.2rem;
--spacing-4: 1rem;
--shadow-primary-lg: 0 4px 15px rgba(14, 165, 233, 0.4);
```

---

## よくある質問

### Q: 既存のハードコードされた色を全て置き換える必要がありますか？

A: いいえ。段階的に移行してください。新しいコードでは必ずデザイントークンを使用し、既存コードは修正のタイミングで置き換えていきます。

### Q: インラインスタイルでもデザイントークンは使えますか？

A: はい、React/JSXのインラインスタイルでも使用できます:

```jsx
<div style={{
  color: 'var(--color-primary-500)',
  padding: 'var(--spacing-4)',
  borderRadius: 'var(--radius-lg)'
}}>
  コンテンツ
</div>
```

### Q: カスタムの色が必要な場合は？

A: まず既存のトークンで表現できないか検討してください。本当に必要な場合のみ、新しいトークンを追加します。

---

## 参考リンク

- [CSS カスタムプロパティ (MDN)](https://developer.mozilla.org/ja/docs/Web/CSS/--*)
- [Tailwind CSS - Design Tokens](https://tailwindcss.com/docs/customizing-colors)
- [デザイントークンファイル](../src/styles/design-tokens.css)
