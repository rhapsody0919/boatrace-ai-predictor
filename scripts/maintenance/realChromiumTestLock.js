/**
 * 本物の @sparticuz/chromium を起こす試験（verify-morning-image-a・-b、verify-sns-japanese-font）を、同じマシンの上で1つずつ回すためのロック。
 * launchChromium（scripts/lib/launchChromium.js）は起動の前に同じ実行ファイルの Chromium を止め（reapChromium）、/tmp の残りを消す
 * （cleanTmpLeftovers）。CI の verify は試験を並べて回すので、2つが同時に起動すると後の起動が先のブラウザを止め、
 * 「Target page, context or browser has been closed」で落ちた（2026-12-21、#5345・#5330 の verify）。
 * ロックは os.tmpdir() の下のディレクトリ（mkdir が原子的に1つだけ成功する）。cleanTmpLeftovers の消す名前には当たらない
 */
import { mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const LOCK = path.join(tmpdir(), "boatai-real-chromium-test.lock");
// 落ちたプロセスが残したロックは、この時間を過ぎたら取り直す（1本の試験は数秒〜数十秒）
const STALE_MS = 180_000;

const ageMs = async () =>
  Date.now() -
  (await stat(LOCK)
    .then((s) => s.mtimeMs)
    .catch(() => Date.now()));

/** ロックを取ってから run を呼び、終われば外す。waitMs を過ぎても取れなければ投げる */
export async function withRealChromiumLock(run, { waitMs = 240_000 } = {}) {
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      await mkdir(LOCK);
      break;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if ((await ageMs()) > STALE_MS) {
        await rm(LOCK, { recursive: true, force: true });
        continue;
      }
      if (Date.now() > until)
        throw new Error(
          `本物の Chromium の試験の順番を ${waitMs}ms 待っても取れない（${LOCK}）`,
        );
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  try {
    return await run();
  } finally {
    await rm(LOCK, { recursive: true, force: true });
  }
}
