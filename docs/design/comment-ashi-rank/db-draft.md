# DB の案: コメント順位（AI）の毎日の保存

> **未審査の案。適用の根拠にしない。** 設計は [daily-llm-rank.md](daily-llm-rank.md)。マイグレーションの番号は PR を作るときに `origin/master` の最大＋1。適用はオーナーの db-apply（関数・GRANT・ON CONFLICT を含むので heavy）。表を足すだけ（expand）で、出ている古い版のコードと両立する。
> 審査: system-architect（2026-12-13）の P1 3件（SECURITY DEFINER を anon へ GRANT・upsert と順位の UNIQUE・`/api` の関門）を直した版。匿名の読みは 212（`docs/db-migration/212_race_facts.sql`）と同じ SECURITY INVOKER と RLS の組み。

## 段1（原文の表と同じマイグレーション）: 場の可否

```sql
create table if not exists public.comment_rank_venue_flags (
  venue_code smallint primary key check (venue_code between 1 and 24), -- races.venue_code と同じ SMALLINT（001）
  show_raw boolean not null default false, -- 原文を出す
  show_rank boolean not null default false,-- 上位3 の印を出す（徳山 18・三国 10 だけ true）
  updated_at timestamptz not null default now()
);
alter table public.comment_rank_venue_flags enable row level security;
create policy comment_rank_venue_flags_read on public.comment_rank_venue_flags
  for select to anon, authenticated using (true);
revoke all on public.comment_rank_venue_flags from anon, authenticated;
grant select on public.comment_rank_venue_flags to anon, authenticated;

insert into public.comment_rank_venue_flags (venue_code, show_raw, show_rank)
values (18, true, true), (10, true, true)
on conflict (venue_code) do nothing;
do $$ begin
  if (select count(*) from public.comment_rank_venue_flags where venue_code in (18, 10)) <> 2 then
    raise exception 'comment_rank_venue_flags: 徳山・三国の2行がそろわない';
  end if;
end $$;
```

場の可否の表はマイグレーション 234 で徳山・三国を true で入れる。そのため**公開の関門は、この表を EXISTS で見る原文の表のマイグレーションが当たった時点へ移る**（234 の審査 P2-2、2026-12-13）。原文の表のマイグレーションは公開として審査し、PGlite の試験に (a) `show_raw=false` の場は匿名で0行 (b) 三国の記者の印（◎〇△×）が匿名から読めない、を入れる。止めるのは UPDATE で、DELETE は使わない（再適用で true に戻る）

原文の表（段1の db-draft で決める）の条件: 版を積む（締切の後の取得で前の版を上書きしない）。キーに文の sha256、初めて見た時刻と最後に見た時刻を持つ（A→B→A と戻ったときに締切の前の最新を誤らない）。匿名の SELECT のポリシーは `exists (select 1 from comment_rank_venue_flags f where f.venue_code = … and f.show_raw)`。受け口の読みは走ごとに最新の1件を返す（DISTINCT ON の RPC か `.range()` の輪。1000行で黙って切らない）。

## 段3: 実行の記録と順位

```sql
create table if not exists public.comment_llm_rank_runs (
  run_id uuid primary key,
  race_date date not null,
  started_at timestamptz not null,
  finished_at timestamptz not null,
  status text not null check (status in ('ok', 'partial', 'failed')),
  auth_kind text not null check (auth_kind in ('subscription', 'api_key')),
  expected_races int not null,             -- 受け口が DB から数えた6艇そろいのレースの数
  ok_races int not null,
  failures jsonb not null default '[]'::jsonb,  -- [{race_key, reason}]
  model text not null, prompt_sha text not null, cli_version text not null
);
-- 実行の終わりに1回だけ書く。見張りはこの表に書かない（失敗は cron の実行の失敗として scrape-monitor へ）

create table if not exists public.comment_llm_ranks (
  venue_code smallint not null,
  race_date date not null,
  race_number smallint not null check (race_number between 1 and 12),
  boat_number smallint not null check (boat_number between 1 and 6),
  rank smallint not null check (rank between 1 and 6),
  is_top3 boolean generated always as (rank <= 3) stored,
  input_sha text not null,                 -- 順位に使った文の sha256。画面はこの版の原文を開く
  run_id uuid not null references public.comment_llm_rank_runs (run_id),
  ranked_at timestamptz not null,
  primary key (venue_code, race_date, race_number, boat_number)
);
-- (レース, rank) の UNIQUE は置かない（6艇が並べ替えであることは受け口の純関数で検める）
-- 書き込みは先に書いた方を勝ちにする: on_conflict ＋ Prefer: resolution=ignore-duplicates、
-- 1レースの6行を1回の要求で送る。付け直しは人が DELETE してから流す

alter table public.comment_llm_rank_runs enable row level security;
alter table public.comment_llm_ranks enable row level security;

-- 実行の記録: 画面が「止めた」と「付けられなかった」を分けるため、状態の列だけ匿名に
create policy comment_llm_rank_runs_read on public.comment_llm_rank_runs
  for select to anon, authenticated using (true);
revoke all on public.comment_llm_rank_runs from anon, authenticated;
grant select (race_date, status, finished_at) on public.comment_llm_rank_runs to anon, authenticated;

-- 順位: 匿名は場の可否が true の場だけ、上位3 の印だけ（rank の列は渡さない）
create policy comment_llm_ranks_read on public.comment_llm_ranks
  for select to anon, authenticated
  using (exists (select 1 from public.comment_rank_venue_flags f
                 where f.venue_code = comment_llm_ranks.venue_code and f.show_rank));
revoke all on public.comment_llm_ranks from anon, authenticated;
grant select (venue_code, race_date, race_number, boat_number, is_top3, input_sha, ranked_at)
  on public.comment_llm_ranks to anon, authenticated;

grant select, insert, update, delete on public.comment_llm_ranks, public.comment_llm_rank_runs to service_role;
```

- SECURITY DEFINER の関数は作らない（114番以降の `verify-migration-rls` の規則7）。画面は表を直に読み、場の可否も `comment_rank_venue_flags` を読んで「止めた」を分ける
- `input_sha` を匿名に出すのは、画面が順位に使った版の原文を開くため（原文の表の匿名の読みは段1の規則による）

## 試験（PGlite）

- 匿名で `comment_llm_ranks.rank` を選ぶと権限エラー、`is_top3` は読める
- `show_rank=false` の場は0行、`show_raw=false` の場の原文も0行
- 同じキーの2回目の書き込み（ignore-duplicates）で1回目の順位が残る
- 受け口の検め（並べ替え・モデル・ハッシュ・取得時刻）は `scripts/maintenance/verify-*.js` で純関数を呼ぶ

## 事後の確かめ（claude_ro）

`pg_class.relrowsecurity`（3表）、`pg_policies`、`has_column_privilege('anon','public.comment_llm_ranks','rank','SELECT')` が false・`is_top3` が true、advisor の security に新しい警告が無いこと。事前に同じ名前の表が無いこと（`to_regclass`）。

## 戻し

```sql
drop table if exists public.comment_llm_ranks;
drop table if exists public.comment_llm_rank_runs;
drop table if exists public.comment_rank_venue_flags;  -- 段1の原文の表より後に
```

止めるだけなら `update public.comment_rank_venue_flags set show_rank = false where venue_code = <場の番号>;`（デプロイを待たない）。
