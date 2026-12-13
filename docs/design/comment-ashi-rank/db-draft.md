# DB の案: コメント順位（AI）の毎日の保存

> **未審査の案。適用の根拠にしない。** 設計は [daily-llm-rank.md](daily-llm-rank.md)。マイグレーションの番号は PR を作るときに `origin/master` の最大＋1。適用はオーナーの db-apply。

## 表（段3の前）

```sql
-- 場ごとの公開の可否（ADR-0067 の追記の案「止め方」。止めるのは UPDATE の1行）
create table public.comment_rank_venue_flags (
  venue_code text primary key,
  show_rank boolean not null default false,   -- 上位3 の印を出す（徳山 18・三国 10 だけ true）
  updated_at timestamptz not null default now()
);

-- 実行の記録（Mac の1回ごと。見張りの cron は「実行なし」を書く）
create table public.comment_llm_rank_runs (
  run_id uuid primary key,
  race_date date not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  status text not null check (status in ('ok', 'partial', 'failed', 'no_run', 'no_target')),
  auth_kind text check (auth_kind in ('subscription', 'api_key')),
  target_races int not null default 0,
  ok_races int not null default 0,
  failures jsonb not null default '[]'::jsonb,   -- [{race_key, reason}]
  model text, prompt_sha text, cli_version text
);

-- 順位（1〜6 を保存する。匿名に返すのは上位3 の印だけ）
create table public.comment_llm_ranks (
  venue_code text not null,
  race_date date not null,
  race_number smallint not null check (race_number between 1 and 12),
  boat_number smallint not null check (boat_number between 1 and 6),
  rank smallint not null check (rank between 1 and 6),
  run_id uuid not null references public.comment_llm_rank_runs (run_id),
  model text not null,
  prompt_sha text not null,
  input_fetched_at timestamptz not null,   -- 使った文の取得時刻のうち最も新しい物（締切の前であること）
  ranked_at timestamptz not null,
  primary key (venue_code, race_date, race_number, boat_number),
  unique (venue_code, race_date, race_number, rank)
);

alter table public.comment_rank_venue_flags enable row level security;
alter table public.comment_llm_rank_runs enable row level security;
alter table public.comment_llm_ranks enable row level security;
-- 匿名・ログインの直の SELECT のポリシーは作らない（3表とも）。書くのはサービスキーの受け口 API だけ

-- 画面の読み: 上位3 か否かだけ。場の可否を関数の中で見る（SECURITY DEFINER は GRANT を外しても素通りするため）
create function public.get_comment_rank_top3(p_venue text, p_date date)
returns table (race_number smallint, boat_number smallint, is_top3 boolean, ranked_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.race_number, r.boat_number, r.rank <= 3, r.ranked_at
  from public.comment_llm_ranks r
  join public.comment_rank_venue_flags f on f.venue_code = r.venue_code and f.show_rank
  where r.venue_code = p_venue and r.race_date = p_date
$$;
revoke all on function public.get_comment_rank_top3(text, date) from public;
grant execute on function public.get_comment_rank_top3(text, date) to anon, authenticated;

-- 画面が「付けられなかった」を分けるための読み（その日の実行の状態だけ）
create function public.get_comment_rank_run_status(p_date date)
returns table (status text, finished_at timestamptz)
language sql stable security definer set search_path = public as $$
  select status, finished_at from public.comment_llm_rank_runs
  where race_date = p_date order by started_at desc limit 1
$$;
revoke all on function public.get_comment_rank_run_status(date) from public;
grant execute on function public.get_comment_rank_run_status(date) to anon, authenticated;

insert into public.comment_rank_venue_flags (venue_code, show_rank) values ('18', true), ('10', true);
```

## 原文の表（段1の PR の db-draft で決める）

段1で決める。この設計からの条件だけ書く。
- 版を積む（締切の後の取得で前の版を上書きしない）。キーに文の sha256 を入れ、初めて見た時刻を持つ。ADR-0108 の追記の「締切の前の版」
- 受け口の入力は、徳山は D−1 の版、三国は D の版の履歴のうち D−1 以前の最も新しい文（評価の時点の規則）

## 試験

- PGlite で: 3表の作成、`get_comment_rank_top3` が `show_rank=false` の場で0行、`rank` の重複が unique で落ちる、匿名で3表の直の SELECT が0行（RLS）
- 受け口の検め（並べ替え・版・ハッシュ・取得時刻）は `scripts/maintenance/verify-*.js` で純関数を呼ぶ

## 戻し

```sql
drop function if exists public.get_comment_rank_run_status(date);
drop function if exists public.get_comment_rank_top3(text, date);
drop table if exists public.comment_llm_ranks;
drop table if exists public.comment_llm_rank_runs;
drop table if exists public.comment_rank_venue_flags;
```

止めるだけなら `update public.comment_rank_venue_flags set show_rank = false where venue_code = '<場>';`（デプロイを待たない）。
