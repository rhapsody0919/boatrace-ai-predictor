/**
 * 画面の読み取りの中継: /api/sb/rest/v1/rpc/<関数>（ADR-0116。STABLE の関数を GET で）。本体と許可の一覧は api/_lib/sbRelay.js
 */
import { createRelayHandler } from "../../../../_lib/sbRelay.js";

export const config = {
  runtime: "edge",
};

export default createRelayHandler("rpc", "sbRelayFn");
