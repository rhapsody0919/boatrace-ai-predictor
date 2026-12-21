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

## 段1: 原文の表（2026-12-14 の案。system-architect の審査の P1 1・P2 5 を直した版）

234 は適用済み（2026-12-14、claude_ro で表・列・2行・権限を確かめた）。この表のマイグレーションが公開の関門になる（上の段落）。マイグレーションの PR にするにはオーナーの例外の承認が別に要る（AGENTS 安全の3）。

徳山・三国の出走表のページ（`scripts/lib/venueYosouPageParser.js`）から、選手ごとの**コメントの文だけ**を版で積む。

- **入れない物**: 徳山のモーター評価の印と三国の記者の評価（◎〇△×）。ADR-0067 の追記（12-13）の「出すもの」に無く、三国の記者の印は権利を書面で確かめるまで出さない。列を持たなければ匿名から読めない（P2-2 の (b)）。パーサーの印は本文の col10 と別の td にある
- **1行の単位**: 場・選手・文の日付・文の sha256。徳山は、そのページの日を文の日付にする（1日の全レースのページで同じ文のはず。違うときは評価の `makeDayReader` と同じく若い R のページを採る）。三国は、日付つきの履歴の1件ずつを1行にする
- **sha256**: パーサーの decode の後の文（空白を1つにまとめた形）の UTF-8 の sha256。DB の check で本文との一致を保証する
- **版の積み方**: 書き手の専用の純関数が、既存の版と取ってきた文から {挿入, 戻り} を作る（`unchangedRows.js` は行ごとの差分しか見ず、戻り（A→B→A）を検知できないので使わない）。新しい sha256 は挿入（`first_seen_at`・`became_latest_at` を入れず既定の now()、全行の鍵の集合をそろえて ignore-duplicates）。前に見た sha256 が最新でなくなった後に戻ってきたときだけ、主キーで絞った UPDATE で `became_latest_at` を書き換える。最新のまま変わらない行は書かない。既存の版の読みに失敗したら throw（全行を書かない）
- **今の最新**: 鍵（場・選手・文の日付）ごとに `became_latest_at` が最大の行。1要求の中の now() は同じ値なので、書き手が鍵ごとに1件へまとめ、DB は `unique (venue_code, racer_id, comment_date, became_latest_at)` で同時刻を弾く（この索引は最新を引く索引も兼ねる）
- **三国の範囲**: 表はどのページで見た履歴かを持たない。受け口は三国について、原文の取得のジョブがその D を済ませた後だけ答え、候補を今節（文の日付 ≥ 節の初日の前日、節の初日は races から引く）に絞る。過去分 198日・8,714人で、D の版の履歴が前の節にまたがる選手は0（2026-12-14）
- **締切の検め**（段3 の受け口）: 受け取りの時刻 < そのレースの締切、かつ受け取りの時点で、その sha256 が鍵の今の最新であること（`first_seen_at < 締切` は受け取りが締切の前なら自動で成り立つので条件にしない）
- **取得**（段1 のコード）: 日次のジョブ `comment_rank_raw`（`runVenueDailyJob` の型）。指定時刻 JST 05:40、補足 06:10・06:40。対象日 D の races がある場だけ取る（徳山は D−1 のページを、D−1 の races の R だけ。三国は D のページ）。races_init が live でまだ D を済ませていなければ待ち（incomplete、`motorPretestJob.js` と同じ）、最後の起動でも待ちなら error で Slack へ。D の races が全場で0件は error
- **消さない**: ADR-0067 の追記「保存した行は消さない」に合わせ、service_role に DELETE を渡さない

```sql
create table if not exists public.comment_rank_raw_comments (
  venue_code smallint not null check (venue_code in (10, 18)),          -- 場を足すのは ADR-0067 の見直しの契機。そのとき check を直す
  racer_id integer not null check (racer_id between 1000 and 9999),     -- race_entries.racer_id と同じ INTEGER（001）
  comment_date date not null,                                           -- 徳山はページの日、三国は履歴の日付
  text_sha256 text not null,
  comment_text text not null check (char_length(comment_text) between 1 and 1000), -- 書き手が同じ上限を前もって検め、外れは anomalies へ
  source_url text not null,
  first_seen_at timestamptz not null default now(),                     -- 書き換えない（列の権限で守る）
  became_latest_at timestamptz not null default now(),                  -- 戻り（A→B→A）のときだけ書き換える
  primary key (venue_code, racer_id, comment_date, text_sha256),
  unique (venue_code, racer_id, comment_date, became_latest_at),
  check (text_sha256 = encode(sha256(convert_to(comment_text, 'UTF8')), 'hex')),
  check ((venue_code = 18 and source_url like 'https://www.boatrace-tokuyama.jp/modules/yosou/%')
      or (venue_code = 10 and source_url like 'https://www.boatrace-mikuni.jp/modules/yosou/%'))
);
comment on table public.comment_rank_raw_comments is 'コメント順位（AI）の原文。場の公式サイトの選手コメントを版で積む。匿名は場の可否の show_raw の場だけ読める（ADR-0067 の追記 2026-12-13）';

alter table public.comment_rank_raw_comments enable row level security;
drop policy if exists comment_rank_raw_comments_read on public.comment_rank_raw_comments;
create policy comment_rank_raw_comments_read on public.comment_rank_raw_comments
  for select to anon, authenticated
  using (exists (select 1 from public.comment_rank_venue_flags f
                 where f.venue_code = comment_rank_raw_comments.venue_code and f.show_raw));
revoke all on public.comment_rank_raw_comments from anon, authenticated, service_role;
grant select on public.comment_rank_raw_comments to anon, authenticated;
grant select, insert on public.comment_rank_raw_comments to service_role;
grant update (became_latest_at) on public.comment_rank_raw_comments to service_role;
```

- ホスト（`source_url` の check）は過去分の取得（ADR-0101 の追記（2）、2026-12-09〜10）で 200 を返した2つ。既存の `venueEntryCourseStats/venueConfig.js` は徳山を http で持つ（取得の PR で照らす）
- 匿名は過去の全文と、使われなかった版まで読める。ADR-0067 は再表示を決めただけで、保存した全文の公開の範囲は決めていない。絞るなら `comment_date >= current_date - N` をポリシーに足す（N は目安（根拠なし））。オーナーの判断
- `became_latest_at` を上書きすると「時刻 T に最新だった版」は後から復元できない。監査は順位の表の `input_sha` で足りる（YAGNI）
- 全場を止める手: 匿名から場の可否の表の SELECT を REVOKE すると、原文の読みは権限エラーになる（止まる側に倒れる）

### 試験（PGlite、原文の表のマイグレーションに付ける）

1. `show_raw=false` に UPDATE した場は匿名で0行、もう一方の場は読める（P2-2 の (a)）
2. 表の列が上の8列だけ（印・評価の列が無い。P2-2 の (b)）
3. 匿名・ログインは INSERT・UPDATE・DELETE が権限エラー
4. 同じ鍵・同じ sha256 の2回目の挿入は PK で弾かれる
5. マイグレーションを2回当てても通り、UPDATE で止めた場が戻らない
6. `inspectMigration` の拒否が0、SECURITY DEFINER の関数を足していない
7. sha256 と本文が合わない行を弾く
8. 同じ鍵の同時刻（1要求で2版）を弾く
9. service_role の `first_seen_at`・本文の UPDATE と DELETE が権限エラー、`became_latest_at` の UPDATE は通る
10. 234 の表は、このポリシーがあるうちは DROP できない（戻しの順）

書き手の純関数（A→B→A・同じ日のページで文が違う・節の初日・上限を超える文・出力に evaluation・marks の鍵が無い）は、取得の PR の別の verify で試す。

### 適用の前と後（claude_ro）

- 前: `to_regclass('public.comment_rank_raw_comments')` が NULL。234 の2行が `show_raw=t`
- 後: `relrowsecurity=t`、`pg_policies` が SELECT の1本で `{anon,authenticated}`、`has_column_privilege('service_role','public.comment_rank_raw_comments','first_seen_at','UPDATE')` = f、`has_table_privilege('anon','public.comment_rank_raw_comments','INSERT')` = f、advisor の security に新しい警告が無い

### 戻し

`drop table if exists public.comment_rank_raw_comments;`（234 の表より先に。依存は RLS の式だけで外部キーは無い）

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
drop table if exists public.comment_rank_raw_comments;
drop table if exists public.comment_rank_venue_flags;  -- 段1の原文の表より後に
```

止めるだけなら `update public.comment_rank_venue_flags set show_rank = false where venue_code = <場の番号>;`（デプロイを待たない）。
