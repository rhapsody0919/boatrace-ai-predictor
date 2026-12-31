#!/usr/bin/env node
/**
 * 展示後の行（outer_alert_live、ADR-0117）の読み取りは中継の区分 live（短い Cache-Control）を通ることを守る。締切の前に行が増えるので長く持たない。
 */
import { RELAY_TABLES } from "../../api/_lib/sbRelay.js";
import { toRelayRequest } from "../../src/pure/relayFetch.js";
import assert from "node:assert/strict";

assert.equal(RELAY_TABLES.outer_alert_live, "live");
assert.equal(
  toRelayRequest("https://example.supabase.test/rest/v1/outer_alert_live?select=race_id", {}, "https://www.boat-ai.jp/api/sb")?.url,
  "https://www.boat-ai.jp/api/sb/rest/v1/outer_alert_live?select=race_id",
);
console.log("OK: outer_alert_live は live の区分で中継する");
