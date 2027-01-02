// i18n-allow-file: 今日のデータ一覧は ja だけ（元の /today と同じ。登録の PR が ja 以外では足す板に出さない）
import { useTranslation } from "react-i18next";
import InlineFetchError from "../InlineFetchError";
import { NigeSection, MakuriSection, NigashiSection } from "../digest/DigestRateSections.jsx";
import { useDigestResultLines } from "../digest/useDigestResultLines";
import { useMorningDigest, deriveDigestView } from "../../hooks/useMorningDigest.js";
import { getTodayJST } from "../../utils/dateUtils";
import "./MyDigest.css";

/**
 * /my の今日のボードの部品 E1 逃げが堅い選手・E2 まくりが利く選手・E3 逃がしやすい選手（my-candidates §5）。
 * 中身は /today の節（DigestRateSections）そのままで、取得は /today と同じ hook（useMorningDigest）。写しを作らない。
 * カードの締切は今の races の値（liveLists。取得前・失敗は朝の値）。
 * 見出しは部品の枠が持つので節の見出しは隠す（MyDigest.css）。結果の行は部品が出す節の行だけ引く（3部品が並んでも余計に引かない）。
 */

/** 朝のバッチ（JST 05:30ごろ公開）の前。「該当0件」と取り違えない文にする */
const NOT_GENERATED = "今日の分は、毎朝5時30分ごろから順に公開します（まだ公開前です）。";

/** 最初に出すカードの枚数（残りは「もっと見る」）。/today は6のまま、板は縦に長くなるので3（取りまとめの決め 12/21。目安、根拠なし） */
const PREVIEW = 3;
/** 件数札の「うち○○N件」。/today の「確定」は払戻確定などと紛れるので、/my は何の件数かが分かる言い方にする */
const CONFIRMED_LABEL = "結果が出た";

/** 節ごとの行だけを持つ view（結果の取得を、その部品の行に絞る） */
const only = (view, keys) => ({
  ...view,
  day: null,
  featured: null,
  sections: Object.fromEntries(keys.map((k) => [k, view.sections[k]])),
  nigashiList: keys.includes("nigashi") ? view.nigashiList : [],
  nigashiCourse3: keys.includes("nigashi") ? view.nigashiCourse3 : [],
});

function Loaded({ view, keys, testId, children }) {
  const { resultLine, confirmedOf, liveLists, live, error } = useDigestResultLines(only(view, keys), true);
  return (
    <div className="my-digest" data-testid={testId}>
      {view.day?.window_start && (
        <p className="my-digest__window">集計期間 {view.day.window_start} 〜 {view.day.window_end}（{view.day.window_days}日）</p>
      )}
      {error && <InlineFetchError message={`紹介のレースの結果を読み込めませんでした。時間をおいて開き直してください${live ? "" : "（締切と中止は朝の時点のもの）"}`} />}
      {children({ ...view, ...liveLists }, { resultLine, confirmedOf })}
    </div>
  );
}

function DigestPart({ keys, testId, render }) {
  const { t } = useTranslation();
  const { digest, hasFailed, loading, retry } = useMorningDigest(getTodayJST());
  if (hasFailed) return <InlineFetchError message="本日のデータ一覧を読み込めませんでした" onRetry={retry} />;
  if (loading) return <div className="my-part-loading" aria-hidden="true" />;
  if (digest?.state !== "generated") return <p className="my-part-zero">{NOT_GENERATED}</p>;
  const view = deriveDigestView(digest);
  return (
    <Loaded view={view} keys={keys} testId={testId}>
      {(live, lines) => render(live, { ...lines, t })}
    </Loaded>
  );
}

/** E1: 今日の「逃げが堅い選手」 */
export function MyDigestNigePart() {
  return (
    <DigestPart keys={["nige"]} testId="my-digest-nige"
      render={(v, l) => <NigeSection previewCount={PREVIEW} confirmedLabel={CONFIRMED_LABEL} sections={v.sections} day={v.day} {...l} />} />
  );
}

/** E2: 今日の「まくりが利く選手」 */
export function MyDigestMakuriPart() {
  return (
    <DigestPart keys={["makuri"]} testId="my-digest-makuri"
      render={(v, l) => <MakuriSection previewCount={PREVIEW} confirmedLabel={CONFIRMED_LABEL} sections={v.sections} {...l} />} />
  );
}

/** E3: 今日の「逃がしやすい選手」（2号艇の一覧、3号艇は畳む） */
export function MyDigestNigashiPart() {
  return (
    <DigestPart keys={["nigashi"]} testId="my-digest-nigashi"
      render={(v, l) => <NigashiSection previewCount={PREVIEW} confirmedLabel={CONFIRMED_LABEL} nigashiList={v.nigashiList} nigashiCourse3={v.nigashiCourse3} {...l} />} />
  );
}
