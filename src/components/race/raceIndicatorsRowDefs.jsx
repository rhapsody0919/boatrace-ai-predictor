/**
 * raceIndicators の行定義（基本の指標）と、行定義の共通の文脈（buildRowContext）。
 * buildRowDefs が各 build*Rows を順に並べる
 */
import { localVsNational } from "../../pure/localVsNational.js";
import { EMPTY, formatSigned } from "../../pure/dataFormat.js";
import {
  bestOfIndicator,
  formatIndicatorParts,
  getIndicator,
} from "../../pure/indicatorRegistry.js";
import { allMotorOfficial } from "../../pure/indicatorMotor.js";
import { isUnusedMotor, motorUsageCount } from "../../utils/motorUsage";
import {
  byBoat,
  translateTechnique,
  wakuRateOf,
} from "./raceIndicatorsHelpers";

export function buildRowContext({
  t,
  players,
  analysis,
  pending = {},
  entryWeights = null,
  gradeBadge = null,
}) {
  const {
    motor,
    racerForm,
    stPredictability,
    exhibitionTime,
    motorMaintenance,
    techniqueProfile,
    returnRate,
    racerStats,
    meetPrevRun,
    officialAvgSt,
    st30,
  } = analysis;

  const motorByBoat = byBoat(motor);
  const formByBoat = byBoat(racerForm);
  const stByBoat = byBoat(stPredictability);
  const exByBoat = byBoat(exhibitionTime);
  const maintenanceByBoat = byBoat(motorMaintenance);
  const techByBoat = byBoat(techniqueProfile);
  const rateByBoat = byBoat(returnRate);
  const statsByBoat = new Map((racerStats ?? []).map((s) => [s.boatNumber, s]));
  const meetPrevByBoat = byBoat(meetPrevRun);
  // 平均ST の2行（BOA-815）。公式は公式の出走表と同じ期、30走は v16 の st_mean30
  const officialStByBoat = new Map(
    (officialAvgSt?.rows ?? []).map((r) => [r.boatNumber, r.avgSt]),
  );
  const st30ByBoat = new Map((st30 ?? []).map((r) => [r.boatNumber, r.st30]));
  const officialPeriod = officialAvgSt?.period ?? null;

  // ソース別プレースホルダ: ロード中はスケルトン、取得済みでデータ無しは「—」
  const ph = (source) =>
    pending[source] ? (
      <span className="drt-skeleton" aria-hidden="true" />
    ) : (
      "—"
    );

  const localizedTechnique = (name) => translateTechnique(t, name);

  const c = {
    t,
    players,
    analysis,
    pending,
    ph,
    localizedTechnique,
    entryWeights,
    gradeBadge,
    racerForm,
    motorByBoat,
    formByBoat,
    stByBoat,
    exByBoat,
    maintenanceByBoat,
    techByBoat,
    rateByBoat,
    statsByBoat,
    meetPrevByBoat,
    officialStByBoat,
    st30ByBoat,
    officialPeriod,
  };
  c.cand = buildCandidates(players, c);
  return c;
}

// 指標ごとの候補値リスト（best共用）
function buildCandidates(players, c) {
  const { statsByBoat } = c;
  const cand = {
    // 勝率・当地勝率・2連率・モーター・平均ST・ST安定度・展示ST・展示タイム・回収率は登録簿の定義へ移した（src/pure/indicator*.js、ADR-0108）
  };

  cand.courseRate = players.map((p) => ({
    boat: p.number,
    value: wakuRateOf(statsByBoat, p.number)?.rate ?? null,
  }));
  return cand;
}

// 登録簿の定義（ADR-0108）から、出走表の行の見出し・詳しいタブ・最良を作る。
// key は今までの行の key（用語の説明 TermHintButton のキーを兼ねる）
export function rowFromIndicator(t, data, id, key) {
  const def = getIndicator(id);
  const values = def.select(data);
  return {
    key,
    label: t(def.text.label),
    shortLabel: t(def.text.short),
    tab: def.detailTab,
    best: bestOfIndicator(def, values),
    values,
    text: (p) => formatIndicatorParts(def, values.get(p.number)?.value ?? null),
  };
}

// 当地勝率の下の、本人の全国勝率との差（色なし、意味づけ）。勝率・2連率の「上位N割」は表には出さない（オーナー 2026-11-28）
function localDiffText(t, p) {
  const diff = localVsNational(p.localWinRate, p.winRate);
  if (diff === null) return null;
  return (
    <span className="drt-sub drt-local-diff">
      {/* 符号は共通の + / −（U+2212）/ ±（M 規則1、オーナー 2026-12-07） */}
      {t("dataTable.localVsNational", { diff: formatSigned(diff, 2) })}
    </span>
  );
}

export function buildBasicRatioRows(c) {
  const { t, players, gradeBadge } = c;
  const winRate = rowFromIndicator(
    t,
    { players },
    "racer.winRate.official",
    "winRate",
  );
  const localWinRate = rowFromIndicator(
    t,
    { players },
    "racer.localWinRate.official",
    "localWinRate",
  );
  const twoRate = rowFromIndicator(
    t,
    { players },
    "racer.twoRate.official",
    "twoRate",
  );
  return [
    {
      ...winRate,
      // 札（adornment: gradeBadge）: 級の札と F・L の印は使い手が渡す（データ出走表は RaceGradeAdornment）。
      // 渡さない使い手（AI 用のコピー）は級を字で出す。行の定義は CSS を読む部品を import しない
      // （verify-ai-copy-*.js が CSS の無い束で読む）
      render: (p) => (
        <span className="drt-value">
          <span className="drt-grade">
            {gradeBadge ? gradeBadge(p) : p.grade}
          </span>
          {winRate.text(p).text}
        </span>
      ),
    },
    {
      ...localWinRate,
      render: (p) => {
        const { text } = localWinRate.text(p);
        return text === EMPTY ? (
          text
        ) : (
          <span className="drt-value">
            {text}
            {p.showLocalDiff && localDiffText(t, p)}
          </span>
        );
      },
    },
    {
      ...twoRate,
      render: (p) => {
        const { text, unit } = twoRate.text(p);
        return text === EMPTY ? (
          text
        ) : (
          <span className="drt-value">
            <span>
              {text}
              <span className="drt-unit">{unit}</span>
            </span>
          </span>
        );
      },
    },
  ];
}

// モーターの行の定義: 値のある艇が全部公式の値（過去のレース等）なら名前も「公式・節の時点」。
// 取得中は名前を自社のままにし、値は骨組み（公式の値を出してから名前ごと入れ替えない。定義の統一 §1.3）
function motorRowDef(c) {
  const { t, players, analysis, pending } = c;
  const data = { players, analysis };
  const own = rowFromIndicator(t, data, "motor.twoRate.last90d", "motor");
  if (pending.motor) return { ...own, best: new Set(), loading: true };
  if (allMotorOfficial(own.values)) {
    return {
      ...rowFromIndicator(t, data, "motor.twoRate.official", "motor"),
      hintKey: "motorOfficial",
      official: true,
    };
  }
  // 自社の名前の行で公式の値に落ちた艇は、値の下に「公式」と書き、最良の比べ合いから外す（定義が違う）
  const ownOnly = new Map(
    [...own.values].map(([boat, v]) => [boat, v.source === "own" ? v : { ...v, hidden: true }]),
  );
  return { ...own, best: bestOfIndicator(getIndicator("motor.twoRate.last90d"), ownOnly), mixed: true };
}

// 未使用の新モーター（2連率0・使用回数0）があれば、その「—」の意味を注記する（BOA-702）。
// 使用回数が分からず全艇0%（モーター交換直後）のときは、従来どおり「交換直後」
function specialMotorNote(t, rates, motorByBoat) {
  if (rates.some((c) => isUnusedMotor(c.value, motorByBoat.get(c.boat)))) {
    return t("dataTable.motorUnusedNote");
  }
  const values = rates.map((c) => c.value).filter((v) => v !== null);
  return values.length > 0 && values.every((v) => v === 0)
    ? t("dataTable.motorResetNote")
    : null;
}

export function buildMotorRow(c) {
  const { t, ph, motorByBoat } = c;
  const { loading, mixed, official = false, ...motor } = motorRowDef(c);
  const cand = {
    motor: [...motor.values].map(([boat, v]) => ({ boat, value: v.value })),
  };
  const special = specialMotorNote(t, cand.motor, motorByBoat);
  return [
    {
      ...motor,
      // 狭い幅だけの期間の札（DataRaceTable の PERIOD_NOTES は「過去90日」）を、公式の行は「公式」にする
      note: special ?? (official ? t("dataTable.periodOfficial") : null),
      noteNarrowOnly: !special && official,
      render: (p) => {
        const row = motorByBoat.get(p.number);
        const rate = motor.values.get(p.number)?.value ?? null;
        if (loading || rate === null) return ph("motor");
        // 一度も使われていない新モーター（2連率0・使用回数0）は、0.0% だと「2着以内0回」と読まれるため「—」（BOA-702）。
        // 使用回数が1以上なら本物の0%なので 0.0% のまま
        if (isUnusedMotor(rate, row)) return "—";
        // 使用回数が分からず全艇0%（モーター交換直後で実績なし）も「—」（従来の扱い）
        const values = cand.motor.map((c) => c.value).filter((v) => v !== null);
        const allZero = values.length > 0 && values.every((v) => v === 0);
        if (allZero && motorUsageCount(row) === null) return "—";
        // /my の出走表は号機を出さない（hideMotorNo は DataRaceTable の mine）。値が「—」の艇（新モーター等）は今のまま号機も出さない
        return (
          <NumberedValue t={t} n={p.hideMotorNo ? null : p.motorNumber}>
            {/* 単位は別の要素にし、狭い一覧カードでは一回り小さくする（RaceCardDataTable.css、BOA-586） */}
            <span>
              {motor.text(p).text}
              <span className="drt-unit">{motor.text(p).unit}</span>
            </span>
            {mixed && motor.values.get(p.number)?.source === "official" && (
              <span className="drt-sub">{t("dataTable.periodOfficial")}</span>
            )}
          </NumberedValue>
        );
      },
    },
    buildBoatRow(c),
  ];
}

// モーターの号機・ボートの番号は率の下に同じ形で出す（番号が無ければ出さない）
function NumberedValue({ t, n, children }) {
  return (
    <span className="drt-value">
      {children}
      {n ? <span className="drt-sub">{t("dataTable.equipmentNo", { n })}</span> : null}
    </span>
  );
}

// ボート（船体）の番号と公式の出走表の2連率。値は出走表の行そのもの（players）で、追加の取得は無い。
// 効き目を確かめていないので最良の金は付けない
function buildBoatRow(c) {
  const { t, players } = c;
  const rateOf = (p) => (p.boat2Rate ? Number(p.boat2Rate) : null);
  // 全艇0%（ボートの入れ替え直後で実績なし）は、モーターの行と同じく「—」と注記
  const known = players.map(rateOf).filter((v) => v !== null);
  const allZero = known.length > 0 && known.every((v) => v === 0);
  return {
    key: "boat",
    label: t("dataTable.rowBoat"),
    shortLabel: t("dataTable.rowBoatShort"),
    tab: null,
    best: null,
    note: allZero ? t("dataTable.motorResetNote") : t("dataTable.periodOfficial"),
    noteNarrowOnly: !allZero,
    render: (p) => {
      const rate = allZero ? null : rateOf(p);
      return (
        <NumberedValue t={t} n={p.boatNumber}>
          <span>
            {rate === null ? EMPTY : rate.toFixed(1)}
            {rate !== null && <span className="drt-unit">%</span>}
          </span>
        </NumberedValue>
      );
    },
  };
}

export function buildFormRow(c) {
  const { t, ph, players, analysis, formByBoat } = c;
  const form = rowFromIndicator(
    t,
    { players, analysis },
    "racer.form.winRateDelta90d",
    "form",
  );
  return [
    {
      ...form,
      render: (p) => {
        const row = formByBoat.get(p.number);
        if (!row || row.delta === null || row.delta === undefined)
          return ph("racerForm");
        // 90日前との差は符号つきの数字だけ。↑↓と緑・赤は偶然の幅を見ない判定なので出さない（plan.md §14、G1 束1）
        // 符号は共通の + / −（U+2212）/ ±（M 規則1、オーナー 2026-12-07）。表示の桁に丸めて 0 なら ±0.00
        return <span className="drt-value">{formatSigned(row.delta, 2)}</span>;
      },
    },
  ];
}
