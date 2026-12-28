/**
 * /assets/* にファイルが無いときだけ、vercel.json の rewrites が呼ぶ（ファイルがある URL は関数を通らない）。
 * headers の /assets/(.*) の1年 immutable は 404 にも付き、ブラウザがその 404 を取り直さないので、
 * 関数の Cache-Control（vercel.json の headers より優先）で no-store に置き換える。
 */
export default function handler(req, res) {
  res.statusCode = 404;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end("not found");
}
