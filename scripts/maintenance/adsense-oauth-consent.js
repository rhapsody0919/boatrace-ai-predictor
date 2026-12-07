#!/usr/bin/env node
/**
 * AdSense の読み取りの同意を1回だけ取り、refresh token を手元のファイルに書く（オーナーが手で回す。作り手は回さない）。
 *   node scripts/maintenance/adsense-oauth-consent.js --client <Desktop 型のクライアントの JSON> --out <書くトークンのファイル> [--force]
 * 仕組み: Google の native-app の手順（Desktop app 型・ループバック http://127.0.0.1:<空きポート>・PKCE。OOB は廃止）
 *   https://developers.google.com/identity/protocols/oauth2/native-app
 * 前提: GCP で AdSense Management API を有効にし、OAuth 同意画面を「本番（In production）」に公開しておく。「テスト中」のままだと
 *   refresh token が7日で失効する（https://developers.google.com/identity/protocols/oauth2#expiration）。未審査なので「未確認のアプリ」の警告を越えて同意する。
 * scope は adsense.readonly だけ。トークンの値は画面に出さない。--out は 0600 で書き、既にあれば --force が無い限り止める。
 * 読むのは scripts/lib/growth/adsenseDaily.js の adsenseClient（google-detail.json の adsense.tokenFile）。
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { google } from "googleapis";
import { SCOPE } from "../lib/growth/adsenseDaily.js";

function parseArgs(argv) {
  const opt = { force: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--force") opt.force = true;
    else if (["--client", "--out"].includes(argv[i]) && argv[i + 1]) opt[argv[i].slice(2)] = argv[(i += 1)];
    else throw new Error(`不正な引数: ${argv[i]}`);
  }
  if (!opt.client || !opt.out) throw new Error("--client <クライアントの JSON> と --out <トークンのファイル> が要る");
  return opt;
}

/** 127.0.0.1 の空きポートで1回だけ code を受ける */
function listen() {
  return new Promise((resolve, reject) => {
    const server = http.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

/** 1回だけ code を受ける。5分で同意が無ければ閉じる */
function waitForCode(server, state) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.close();
      reject(new Error("5分の間に同意が無かった（回し直す）"));
    }, 5 * 60 * 1000);
    server.on("request", (req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname !== "/") return res.writeHead(404).end();
      const ok = url.searchParams.get("state") === state && url.searchParams.get("code");
      res.writeHead(ok ? 200 : 400, { "content-type": "text/plain; charset=utf-8" });
      res.end(ok ? "同意を受け取った。このタブは閉じてよい。" : "同意を受け取れなかった。端末の表示を見る。");
      clearTimeout(timer);
      server.close();
      if (ok) resolve(url.searchParams.get("code"));
      else reject(new Error(`同意が返らない: ${url.searchParams.get("error") ?? "state の不一致"}`));
    });
  });
}

async function main(argv) {
  const opt = parseArgs(argv);
  if (fs.existsSync(opt.out) && !opt.force) throw new Error(`${opt.out} が既にある（取り直すなら --force）`);
  const c = JSON.parse(fs.readFileSync(opt.client, "utf8"));
  if (!c.installed?.client_id) throw new Error("--client が Desktop app 型のクライアントの JSON でない（installed が無い）");
  const server = await listen();
  const redirectUri = `http://127.0.0.1:${server.address().port}`;
  const auth = new google.auth.OAuth2(c.installed.client_id, c.installed.client_secret, redirectUri);
  const { codeVerifier, codeChallenge } = await auth.generateCodeVerifierAsync();
  const state = randomBytes(16).toString("hex");
  const url = auth.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [SCOPE],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  console.log(`ブラウザで同意する（開かなければ次を開く）:\n${url}`);
  spawn("open", [url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  const code = await waitForCode(server, state);
  const { tokens } = await auth.getToken({ code, codeVerifier, redirect_uri: redirectUri });
  if (!tokens.refresh_token) throw new Error("refresh_token が返らない（Google アカウントの「サードパーティのアクセス」で外してから回し直す）");
  fs.mkdirSync(path.dirname(opt.out), { recursive: true });
  // 既存の権限を引き継がないよう、新しい一時ファイルに 0600 で書いてから置き換える
  const tmp = `${opt.out}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ refresh_token: tokens.refresh_token, scope: tokens.scope, created_at: new Date().toISOString() })}\n`, { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, opt.out);
  console.log(`refresh token を ${opt.out} に書いた（0600。値は出さない）`);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(`adsense-oauth-consent: ${e.message}`);
  process.exitCode = 1;
});
