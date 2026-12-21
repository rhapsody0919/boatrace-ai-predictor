/**
 * heavySlot.js - 手元の verify:pr を、重い処理の枠（run-heavy.sh の枠。既定2本）の中で回す。
 * run-heavy.sh は変えず、自分を `bash run-heavy.sh node <script> <args>` で再実行して同じ枠を共有する（2026-12-21、手元の高負荷の直し）。
 * 素通しにする場合: CI（CI=true|1）・既に枠の中（祖先のプロセスが枠の pid。run-heavy.sh を外から包んだ場合の2重取りの詰まりを避ける）・
 * 枠の置き場を作れない（run-heavy.sh は mkdir に失敗すると exit 1 で終わるため、先に見て素通しにする）。
 */
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN_HEAVY = path.join(HERE, "run-heavy.sh");
export const lockDirOf = (env) => env.RYUJIN_HEAVY_LOCK_DIR ?? path.join(homedir(), ".cache", "ryujin-local-heavy");

/**
 * 枠を取って再実行するか。素通しなら理由を返す
 * @param {{env: Record<string, string|undefined>, slotPids: number[], ancestors: number[], lockDirOk: boolean}} a
 * @returns {{wrap: boolean, reason: string|null}}
 */
export function decideSlot({ env, slotPids, ancestors, lockDirOk }) {
  if (env.CI === "true" || env.CI === "1") return { wrap: false, reason: null };
  if (slotPids.some((p) => ancestors.includes(p))) return { wrap: false, reason: null };
  if (!lockDirOk)
    return { wrap: false, reason: "重い処理の枠の置き場を作れない。枠を取らずそのまま回す" };
  return { wrap: true, reason: null };
}

const ancestorsOf = (pid) => {
  const out = [];
  for (let p = pid, i = 0; p > 1 && i < 50; i++) {
    out.push(p);
    p = Number(execFileSync("ps", ["-o", "ppid=", "-p", String(p)], { encoding: "utf8" }).trim());
  }
  return out;
};

const readSlotPids = (dir) => {
  try {
    return readdirSync(dir).flatMap((n) => {
      try {
        return [Number(readFileSync(path.join(dir, n, "pid"), "utf8").trim())];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
};

/** 枠が要る処理の頭で呼ぶ。素通しなら何もせず戻る。枠を取る場合は再実行の終了まで待って process.exit する */
export async function runUnderSlot(scriptPath, argv, env = process.env) {
  const dir = lockDirOf(env);
  let lockDirOk = true;
  try {
    mkdirSync(path.join(dir, "slots"), { recursive: true });
    mkdirSync(path.join(dir, "waiting"), { recursive: true });
  } catch {
    lockDirOk = false;
  }
  const d = decideSlot({
    env,
    slotPids: readSlotPids(path.join(dir, "slots")),
    ancestors: ancestorsOf(process.pid),
    lockDirOk,
  });
  if (d.reason) console.warn(`WARN: ${d.reason}`);
  if (!d.wrap) return;
  const child = spawn("bash", [RUN_HEAVY, process.execPath, scriptPath, ...argv], { stdio: "inherit", env });
  // 受けた終了の合図は子へ渡す（子が後片付けをする。外側だけ死ぬと bash と中の node が孤児で走り続ける）
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
  const code = await new Promise((resolve) =>
    child.on("close", (c, sig) => resolve(c ?? 128 + (sig === "SIGINT" ? 2 : 15))),
  );
  process.exit(code);
}
