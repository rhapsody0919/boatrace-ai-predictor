import { useTranslation } from "react-i18next";
import { RookieBadge } from "./RacerGradeBadge";
import FavoriteStarButton from "../common/FavoriteStarButton.jsx";
import "./RacerProfileHeader.css";
import { formatRacerKana } from "../../utils/racerName";
import { RACER_FRONT_TAKING_ID } from "./RacerFrontTaking";
import TermHintButton from "../race/TermHintButton";
import { FRONT_TAKING_MIN_RATE, FRONT_TAKING_MIN_RUNS } from "../../utils/frontTaking";
import { racerAgeOn } from "../../pure/racerAge";
import { getTodayJST } from "../../utils/dateUtils";
import RacerLabelBundle from "./RacerLabelBundle.jsx";
import { racerLabelList } from "../../pure/racerLabels.js";
import { useLatestFlyingLate } from "../../hooks/useLatestFlyingLate.js";

// 札を押すと前付けの説明へ移る。「動きを減らす」設定のときはスクロールを滑らかにしない
function scrollToFrontTaking() {
  const el = document.getElementById(RACER_FRONT_TAKING_ID);
  if (!el) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

// PC（1440px 以上、pc-zero 4/5）の見出しの1行に足す 登録番号・登録期・年齢（骨組みの見出し。プロフィールの同じ3つは本文で隠す）
function PcFacts({ wide, profile, racerId }) {
  if (!wide || !profile) return null;
  const age = racerAgeOn(profile.birth_date, getTodayJST());
  const facts = [
    `登録番号 ${racerId}`,
    profile.registration_period ?? null, // 値は「43期」の形（DB のまま）
    age != null ? `${age}歳` : null,
  ].filter(Boolean);
  return (
    <span className="racer-profile-header-pcfacts" translate="no" data-testid="racer-header-pc-facts">
      {facts.join("・")}
    </span>
  );
}

// 今期の F・L の札と、その数え方の「?」（最新の出走表の本数＋それ以降の F。足す規則は latestFlyingLate）
function FlyingLateLabels({ racerId }) {
  const labels = racerLabelList(useLatestFlyingLate(racerId) ?? undefined);
  return (
    <>
      <RacerLabelBundle labels={labels} flat />
      {labels.length > 0 && <TermHintButton termKey="racerFlyingLate" />}
    </>
  );
}

// 1440px 以上は見出しを1行に並べる印（RacerProfile.css。選手の CSS は :has() を使わない、verify-racer-css-no-has）
const headerClassOf = (wide) =>
  wide ? "racer-profile-header racer-profile-header--pc" : "racer-profile-header";

// 「イン屋」の札と、その根拠の事実・札の基準の「?」（plan.md §14、P-01。レース詳細の出走6艇と同じ形）
function InyaBadge({ t, facts }) {
  return (
    <>
      <button
        type="button"
        className="racer-profile-header-inya"
        aria-label={t("frontTaking.badgeAria")}
        onClick={scrollToFrontTaking}
      >
        {t("frontTaking.badge")}
      </button>
      {facts && (
        <span className="racer-profile-header-inya-facts">
          {t("frontTaking.facts", { runs: facts.runs, taken: facts.taken })}
          <TermHintButton
            termKey="racerFrontTaking"
            values={{ minRuns: FRONT_TAKING_MIN_RUNS, minRate: FRONT_TAKING_MIN_RATE }}
          />
        </span>
      )}
    </>
  );
}

/**
 * 選手個別ページのヒーロー部分（氏名・よみ・支部・級別）
 * よみは「選手名のよみ」で探す人と同姓同名の見分けのために出す（GS00、2026-10-28）
 * プロフィールが無い選手は見出しに登録番号を入れ、全員が同じ見出しにならないようにする
 */
export default function RacerProfileHeader({
  profile,
  grade,
  racerId,
  isInya = false,
  inyaFacts = null,
  wide = false,
}) {
  const { t } = useTranslation();
  const name =
    profile?.name?.replace(/\s+/g, "") ?? `登録番号${racerId}の選手情報なし`;
  const kana = formatRacerKana(profile?.name_kana);

  return (
    <div className={headerClassOf(wide)}>
      <div className="favorite-star-header-row">
        <h1 translate="no">{name}</h1>
        {racerId && (
          <FavoriteStarButton
            type="racer"
            id={Number(racerId)}
            name={name}
            entry="racer_header"
            withLabel
          />
        )}
      </div>
      {kana && (
        <p className="racer-profile-header-kana" translate="no">
          {kana}
        </p>
      )}
      <div className="racer-profile-header-meta">
        {profile?.branch && (
          <span className="racer-profile-header-branch" translate="no">
            {profile.branch}支部
          </span>
        )}
        {grade && <span className="racer-profile-header-grade">{grade}</span>}
        <FlyingLateLabels racerId={racerId} />
        <RookieBadge key={racerId} racerId={racerId} />
        <PcFacts wide={wide} profile={profile} racerId={racerId} />
        {isInya && <InyaBadge t={t} facts={inyaFacts} />}
      </div>
    </div>
  );
}
