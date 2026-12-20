// 運営（オーナー・作り手）の端末の印。GA4 の PV から内部の閲覧を外すために使う（審査 measurement-planner 2026-12-20）。
// URL に ?internal=1 を付けて開くと端末に覚え、?internal=0 で忘れる。印のある端末は GA4 へ traffic_type を付けて送り、
// GA4 管理画面のデータフィルタ（オーナーが設定）で外す。値は IP 条件の既存のフィルタ（internal）と分ける。
export const INTERNAL_DEVICE_KEY = "boatai-user:internal-device";
export const INTERNAL_TRAFFIC_TYPE = "internal_device";

/**
 * 印を読む（?internal=1 で書き、=0 で消す）。search は location.search、storage は localStorage 相当。
 * 保存が使えない環境（プライベートモード等）では、この読み込みの URL の指定だけで判定する。
 */
export function readInternalDevice(search, storage) {
  // pure の根は URLSearchParams を使えないので、クエリを正規表現で引く
  const param = /[?&]internal=([^&#]*)/.exec(search ?? "")?.[1] ?? null;
  try {
    if (param === "1") storage.setItem(INTERNAL_DEVICE_KEY, "1");
    if (param === "0") storage.removeItem(INTERNAL_DEVICE_KEY);
    return storage.getItem(INTERNAL_DEVICE_KEY) === "1";
  } catch {
    return param === "1";
  }
}
