/**
 * 「本日のデータ一覧」の選手の節（逃げが堅い・まくりが利く・逃がしやすい）。/today（MorningDataDigest）と
 * /my の今日のボードの部品（MyDigestParts）が同じ物を使う（写しを作らない）。
 * 行は useMorningDigest の deriveDigestView、結果の行は useDigestResultLines が渡す。
 */
import { DigestSection, DigestCardGrid, DigestRaceCard, RateWithBaseline } from "./index.js";
import { MORNING_DIGEST_SECTION_BY_KEY } from "../../data/morningDigestCopy";

function renderRateCard(row, keyPrefix, label, t, resultLine) {
  return (
    <DigestRaceCard key={`${keyPrefix}-${row.rank}`} row={row} collapsible resultLine={resultLine(keyPrefix, row)}>
      {(expanded) => (
        <RateWithBaseline
          expanded={expanded}
          label={label}
          rate={row.metric_value}
          skillDelta={row.metric_skill_delta}
          baselineGrade={row.detail?.baselineGrade ?? null}
          venueName={t(`venues.${row.venue_code}`)}
          venueBaseline={row.metric_venue_baseline}
          sampleSize={row.sample_size}
          isSmallSample={row.is_small_sample}
          rate90d={row.rate_90d}
          sampleSize90d={row.sample_size_90d}
        />
      )}
    </DigestRaceCard>
  );
}

export function NigeSection({ confirmedLabel, sections, day, t, resultLine, confirmedOf, previewCount }) {
  return (
    <DigestSection
      title={MORNING_DIGEST_SECTION_BY_KEY.nige.title}
      description={MORNING_DIGEST_SECTION_BY_KEY.nige.description}
      count={sections.nige?.length ?? 0}
      total={day?.notes?.sectionCounts?.nigeCandidates ?? null}
      confirmed={confirmedOf("nige", sections.nige ?? [])}
      confirmedLabel={confirmedLabel}
    >
      <DigestCardGrid rows={sections.nige ?? []} previewCount={previewCount}>
        {(row) =>
          renderRateCard(row, "nige", "1コースに入ったときに逃げ切った割合", t, resultLine)
        }
      </DigestCardGrid>
    </DigestSection>
  );
}

export function MakuriSection({ confirmedLabel, sections, t, resultLine, confirmedOf, previewCount }) {
  return (
    <DigestSection
      title={MORNING_DIGEST_SECTION_BY_KEY.makuri.title}
      description={MORNING_DIGEST_SECTION_BY_KEY.makuri.description}
      count={sections.makuri?.length ?? 0}
      notice={MORNING_DIGEST_SECTION_BY_KEY.makuri.notice}
      confirmed={confirmedOf("makuri", sections.makuri ?? [])}
      confirmedLabel={confirmedLabel}
    >
      <DigestCardGrid rows={sections.makuri ?? []} previewCount={previewCount}>
        {(row) =>
          renderRateCard(row, "makuri", `${row.course}コースに入ったときにまくりで1着になった割合`, t, resultLine)
        }
      </DigestCardGrid>
    </DigestSection>
  );
}

export function NigashiSection({ confirmedLabel, nigashiList, nigashiCourse3, t, resultLine, confirmedOf, previewCount }) {
  const renderNigashiCard = (row) =>
    renderRateCard(
      row,
      "nigashi",
      `${row.course}コースに入ったときに1号艇に逃げ切られた割合`,
      t,
      resultLine,
    );
  return (
    <>
            {/* 逃がしは当日の2号艇を一覧に、3号艇は折りたたみの中に出す。4〜6号艇は出さない（過去日の保存に
                残っていても出さない。2026-10-15 オーナー承認） */}
            <DigestSection
              title={MORNING_DIGEST_SECTION_BY_KEY.nigashi.title}
              description={MORNING_DIGEST_SECTION_BY_KEY.nigashi.description}
              count={nigashiList.length}
              confirmed={confirmedOf("nigashi", nigashiList)}
      confirmedLabel={confirmedLabel}
              emptyMessage={MORNING_DIGEST_SECTION_BY_KEY.nigashi.emptyMessage}
              after={
                nigashiCourse3.length > 0 && (
                  <details className="digest-fold" data-testid="nigashi-course3">
                    <summary className="digest-fold__summary">
                      {MORNING_DIGEST_SECTION_BY_KEY.nigashi.course3Title}（
                      {nigashiCourse3.length}件）
                    </summary>
                    <DigestCardGrid rows={nigashiCourse3}>
                      {renderNigashiCard}
                    </DigestCardGrid>
                  </details>
                )
              }
            >
              <DigestCardGrid rows={nigashiList} previewCount={previewCount}>
                {renderNigashiCard}
              </DigestCardGrid>
            </DigestSection>
    </>
  );
}
