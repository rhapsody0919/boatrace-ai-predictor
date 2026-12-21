-- 5・6号艇アラートの RPC outer_alert_racer_history を軽くする race_facts の部分索引2本（2026-12-10）
-- 手で先に本番へ当てた（2026-12-10 夕方、オーナーが Supabase の SQL Editor で1文ずつ）。db-apply では流さない
-- 番号: 初めは 231 で入れたが、同じ日に #4624（231_race_result_weather.sql）と重なったので 232 に付け直した。
-- （CREATE INDEX CONCURRENTLY はトランザクションの中で流せない）。APPLIED.md に適用済みの行がある。
--
-- 背景: 230 の適用の後、朝のジョブ（outer-alert-morning.yml）の Export が RPC の statement timeout
-- （service_role の 8 秒）で2回落ちた（run 48475841418・48490484852）。EXPLAIN では女子戦の semi-join が
-- race_facts を全部読み、st_all が「結果のある走か」を race_facts の heap で確かめていた。
-- 設計と適用の手順: docs/design/outer-boats-alert/db-draft.md「追補: RPC の索引」の I3・I2。
-- 適用の後の確かめ（claude_ro、2026-12-10）: 2本とも indisvalid・indisready が t。
-- 同じ25人の本体の EXPLAIN で、女子戦は race_facts_female_idx、d0・st_all は race_facts_has_result_idx の
-- Index Only Scan になった。
--
-- 戻し: DROP INDEX CONCURRENTLY IF EXISTS public.race_facts_female_idx;
--       DROP INDEX CONCURRENTLY IF EXISTS public.race_facts_has_result_idx;
-- （1文ずつ。消しても RPC の結果は変わらず、遅くなるだけ）

-- I3: 女子戦で結果のあるレース
CREATE INDEX CONCURRENTLY IF NOT EXISTS race_facts_female_idx
    ON public.race_facts (race_id) WHERE field_gender = 'female' AND has_result;

-- I2: 結果のあるレース
CREATE INDEX CONCURRENTLY IF NOT EXISTS race_facts_has_result_idx
    ON public.race_facts (race_id) WHERE has_result;
