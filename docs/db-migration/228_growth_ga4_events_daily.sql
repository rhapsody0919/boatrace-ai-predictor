-- 228: GA4 の実験のイベントの日別（日 × 一覧の key × 次元の値）を置く表
--
-- 背景: growth_ga4_daily（218）は PV・sessions・着地だけで、イベントとカスタムディメンションが無い。実験（「今節の続き」BOA-1750 等）の読みを
--   オーナーの GA4 の画面に頼らず、読み取りの SQL でできるようにする。取る物は scripts/lib/growth/ga4EventSeries.js の一覧で、足すのに表の変更は要らない。
-- 書き手: scripts/growth/collect-ga4-daily.js だけ（service_role）。毎回 7daysAgo〜yesterday を取り直し、変わらない行は書かない。
-- 読み手: claude_ro。画面では使わないので anon・authenticated には何も付けない。
-- 戻し方: DROP TABLE public.growth_ga4_events_daily;（他の表から参照されない）
--   戻すときは、先に一覧（ga4EventSeries.js）を空にする PR を master に入れてから当てる（docs/design/ga4-events-daily/db-draft.md の「試験と適用の順」4）。
-- 適用の順: この表を先に当て、書き手のコードの PR は後（system-architect 2026-12-06 の P1）。足すだけで今のコードからは読まれない。
-- 適用後の確認（読み取り。claude_ro）:
--   SELECT to_regclass('public.growth_ga4_events_daily');  -> NULL でない
--   SELECT has_table_privilege('anon','public.growth_ga4_events_daily','SELECT');  -> false
--   SELECT has_table_privilege('claude_ro','public.growth_ga4_events_daily','SELECT');  -> true
-- 検証: scripts/maintenance の verify-ga4-events-daily-migration.js（PGlite、本番には接続しない）

BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.growth_ga4_events_daily (
    date          DATE        NOT NULL,
    key           TEXT        NOT NULL CHECK (key ~ '^[a-z0-9_]+$'),
    dims          TEXT        NOT NULL CHECK (dims <> '' AND length(dims) <= 1000),
    event_count   INTEGER     NOT NULL CHECK (event_count >= 0),
    total_users   INTEGER     CHECK (total_users >= 0),
    subject_to_thresholding BOOLEAN NOT NULL,
    other_row_loss          BOOLEAN NOT NULL,
    fetched_at    TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (date, key, dims)
);

COMMENT ON TABLE public.growth_ga4_events_daily IS
    'GA4 のイベントの日別（hostName=www.boat-ai.jp）。key は scripts/lib/growth/ga4EventSeries.js の一覧の名前、dims は次元の値を <API 名>=<値> で | につないだ物（合計は (total)）。total_users は date=firstSessionDate の層でだけ足せる。GA4 は Cookie に同意した人だけを数える';

COMMENT ON COLUMN public.growth_ga4_events_daily.date IS 'GA4 のプロパティの時間帯の日（JST）';
COMMENT ON COLUMN public.growth_ga4_events_daily.dims IS '一覧の並び順で <API 名>=<値> を | でつなぐ。値の %・|・= は %25・%7C・%3D。カスタムディメンションなしの合計は (total)';
COMMENT ON COLUMN public.growth_ga4_events_daily.total_users IS 'その日の totalUsers。日をまたいで足せない（date=firstSessionDate の層だけは足せる）';
COMMENT ON COLUMN public.growth_ga4_events_daily.subject_to_thresholding IS 'runReport の応答の metadata.subjectToThresholding。true の日の行の欠けは 0 と読まない';

ALTER TABLE public.growth_ga4_events_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_ga4_events_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.growth_ga4_events_daily TO service_role;
GRANT SELECT ON public.growth_ga4_events_daily TO claude_ro;

COMMIT;
