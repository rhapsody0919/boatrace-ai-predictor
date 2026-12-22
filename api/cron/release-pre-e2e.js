/**
 * 配備の前の全件 E2E を起こす（docs/design/e2e-selected-scope/design.md 4章 C2、scripts/lib/releasePreE2e.js）。
 * cron（vercel.json）は UTC `45 1,7,19 * * *` = JST 10:45・16:45・04:45。release-dispatch の定時（11:45・17:45・05:45）の60分前。
 * master の先の sha で e2e-nightly.yml を workflow_dispatch する。結果を定時の関所に足すのは別の段（C2-3）で、ここは配備を止めない。
 * モード（scrape_job_state.mode の job='release_pre_e2e'）が off（または行なし）なら何もしない。shadow は起こさず、
 * 起こすはずだった sha だけを返す。live で起こす。
 *
 * maxDuration は、レジストリ（release_pre_e2e.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { createReleasePreE2eRun } from "../../scripts/lib/releasePreE2e.js";

export const config = {
  maxDuration: 60,
};

// 共通ラッパへ渡す引数（verify-release-pre-e2e.js が job 名とモードのゲートを見る）
export const handlerOptions = Object.freeze({
  job: "release_pre_e2e",
  run: createReleasePreE2eRun(),
  modeGated: true,
});

export default createScrapeCronHandler(handlerOptions);
