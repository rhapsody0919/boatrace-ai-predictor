-- 218: GA4 の日別（チャネル別の PV・sessions・ユーザー、ページの型ごとの PV、google の自然検索の着地）を置く表
--
-- 背景: GA4 のサイト全体の PV は非公開の hq の Mac が取っていて、hq を閉じてから取る物が無い。窓口が PV の状況と
--   コアアップデートからの回復を読み取りの SQL で答えられるように、龍神の Actions（growth-ga4-daily.yml、Environment prod-jobs）で
--   毎日取り、この表に置く。龍神は公開のリポジトリなので、数字は repo・ログ・artifact に出さず、この表にだけ置く。
-- 書き手: scripts/growth/collect-ga4-daily.js だけ（service_role）。毎回 GA4 の 7daysAgo〜yesterday（プロパティの時間帯）を取り直し、
--   変わらない行は書かない。site の行がある日だけ、今回の取得に無い組を主キーで消す。
-- 読み手: claude_ro。画面では使わないので anon・authenticated には何も付けない。
-- 戻し方: DROP TABLE public.growth_ga4_daily;（他の表から参照されない）

BEGIN;

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.growth_ga4_daily (
    date              DATE        NOT NULL,
    series            TEXT        NOT NULL CHECK (series ~ '^(site|channel|pv_total|pv_non_ja|pv:.+|landing_total|landing:.+)$'),
    channel           TEXT        NOT NULL,
    page_views        INTEGER     CHECK (page_views >= 0),
    sessions          INTEGER     CHECK (sessions >= 0),
    active_users      INTEGER     CHECK (active_users >= 0),
    new_users         INTEGER     CHECK (new_users >= 0),
    fetched_at        TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (date, series, channel)
);

COMMENT ON TABLE public.growth_ga4_daily IS
    'GA4 の日別（hostName=www.boat-ai.jp）。series: site（合計、channel=(all)）・channel（sessionDefaultChannelGroup 別）・pv_total/pv_non_ja/pv:<型>（PV、チャネル別、型は scripts/lib/growth/ga4Daily.js の PAGE_TYPES、pv:その他は引き算）・landing_total/landing:<型>（google の自然検索の着地 sessions、channel=(all)）。取っていない指標は NULL。GA4 は Cookie に同意した人だけを数え、計測の切れ目は scripts/lib/ga4MeasurementBreaks.js。行が無い組は 0 か、pv:その他の引き算が負';
COMMENT ON COLUMN public.growth_ga4_daily.date IS 'GA4 のプロパティの時間帯の日（Search Console の PT の日と1日ずれうる）';
COMMENT ON COLUMN public.growth_ga4_daily.channel IS 'sessionDefaultChannelGroup。日付だけで取る系列（site・landing）は (all)';
COMMENT ON COLUMN public.growth_ga4_daily.fetched_at IS 'この行を最後に書いた取得の開始時刻（値が変わらない行は更新しない）';

-- 権限: 204（growth_gsc_daily）と同じ形。RLS は有効でポリシーなし。書くのは service_role（RLS を迂回）、読むのは claude_ro
ALTER TABLE public.growth_ga4_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.growth_ga4_daily FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.growth_ga4_daily TO service_role;
GRANT SELECT ON public.growth_ga4_daily TO claude_ro;

COMMIT;
