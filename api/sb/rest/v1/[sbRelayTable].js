/**
 * 画面の読み取りの中継: /api/sb/rest/v1/<表>（ADR-0116）。本体と許可の一覧は api/_lib/sbRelay.js
 */
import { createRelayHandler } from "../../../_lib/sbRelay.js";

export const config = {
  runtime: "edge",
};

export default createRelayHandler("table", "sbRelayTable");
