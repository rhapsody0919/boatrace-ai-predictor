/**
 * VenueGuide - 会場別ビジターガイドの共通コンポーネント（BOA-134）
 * 一覧・詳細のJSX構造を言語非依存にし、lang/guides/copyで言語別ページを組み立てる
 */
import { Suspense } from "react";
import { Link, useParams, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSocialMeta } from "../hooks/useSocialMeta";
import Header from "../components/Header";
import Footer from "../components/Footer";
import { getSiteFooterLinks } from "../components/siteFooterLinks";
import {
  VenueListStructuredData,
  VenueDetailStructuredData,
} from "../components/VenueStructuredData";
import { lazyPage } from "../components/lazyPage.js";
import { useHydrated } from "../hooks/useHydrated.js";
import { VENUE_IMAGE_DIMENSIONS } from "../data/venueImageDimensions";
import "./EnglishGuide.css";
import "./EnglishVenueGuide.css";

const SITE_URL = "https://www.boat-ai.jp";

// leaflet は読み込み時に window を読むので、地図はブラウザでだけ読み込む。待つ間は同じ大きさの空の枠
const VenueMap = lazyPage(() => import("../components/VenueMap.jsx"));
const MAP_PLACEHOLDER = <div className="evg-map" />;

function DeferredVenueMap(props) {
  if (!useHydrated()) return MAP_PLACEHOLDER;
  return (
    <Suspense fallback={MAP_PLACEHOLDER}>
      <VenueMap {...props} />
    </Suspense>
  );
}

// 会場カード（一覧・地域ハブページ共通、BOA-136）
export function VenueCard({ venue, to, nightRaceBadge }) {
  return (
    <Link to={to} className="evg-card">
      <div className="evg-card-head">
        <h2>
          {venue.name} <span className="eg-kanji">{venue.kanji}</span>
        </h2>
        <span className="evg-region">{venue.region}</span>
      </div>
      <p className="evg-tagline">{venue.tagline}</p>
      <div className="evg-badges">
        {venue.facts.nightRace && (
          <span className="evg-badge evg-badge--night">{nightRaceBadge}</span>
        )}
        <span className="evg-badge">{venue.facts.water}</span>
      </div>
    </Link>
  );
}

// 会場一覧ページ（/{lang}/venues）
// App外で描画されるため、共通フッターを個別に置く（BOA-632）
function SiteFooter() {
  const { t } = useTranslation();
  return <Footer links={getSiteFooterLinks(t)} />;
}

export function VenueGuideList({ lang, guides, copy }) {
  const base = `/${lang}`;
  useSocialMeta({
    title: copy.listTitle,
    description: copy.listDescription,
    url: `${SITE_URL}${base}/venues`,
  });

  return (
    <div className="app">
      <title>{copy.listTitle}</title>
      <meta name="description" content={copy.listDescription} />
      <link rel="canonical" href={`${SITE_URL}${base}/venues`} />
      <VenueListStructuredData lang={lang} guides={guides} />

      <Header />

      <div className="eg-container">
        <section className="eg-hero">
          <h1>{copy.heroTitle}</h1>
          <p className="eg-hero-lead">{copy.heroLead}</p>
        </section>

        <div className="evg-list">
          {guides.map((v) => (
            <VenueCard
              key={v.slug}
              venue={v}
              to={`${base}/venues/${v.slug}`}
              nightRaceBadge={copy.nightRaceBadge}
            />
          ))}
        </div>

        <section className="eg-cta">
          <h2>{copy.ctaHeading}</h2>
          <Link to={`${base}/`} className="eg-cta-button">
            {copy.ctaButton}
          </Link>
        </section>
      </div>
      <SiteFooter />
    </div>
  );
}

function VenueHero({ copy, venue }) {
  return (
    <section className="eg-hero">
      <h1>{copy.detailHeading(venue)}</h1>
      <p className="evg-tagline evg-tagline--hero">{venue.tagline}</p>
    </section>
  );
}

function VenuePhoto({ venue }) {
  return (
    <figure className="evg-photo">
      <img
        src={venue.image.src}
        alt={venue.image.alt}
        loading="lazy"
        width={VENUE_IMAGE_DIMENSIONS[venue.image.src]?.width}
        height={VENUE_IMAGE_DIMENSIONS[venue.image.src]?.height}
      />
      <figcaption>
        <a
          href={venue.image.creditUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {venue.image.credit}
        </a>
      </figcaption>
    </figure>
  );
}

function VenueIntroSection({ copy, venue }) {
  return (
    <section className="eg-section">
      <h2>{copy.whyVisit}</h2>
      {venue.intro.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </section>
  );
}

function VenueRaceVideoSection({ copy }) {
  return (
    <section className="eg-section">
      <h2>{copy.raceVideoHeading}</h2>
      <div className="evg-map">
        <iframe
          title={copy.raceVideoHeading}
          src="https://www.youtube.com/embed/videoseries?list=UU4zGMicoES8FZwkhiXXZThg"
          loading="lazy"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      <p className="eg-note">{copy.raceVideoNote}</p>
    </section>
  );
}

function VenueAccessSection({ copy, venue }) {
  return (
    <section className="eg-section">
      <h2>{copy.gettingThere}</h2>
      <ul className="eg-list">
        {venue.access.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
      <p className="eg-note">{copy.entranceNote}</p>
      {venue.lat && venue.lng && (
        <>
          <p className="evg-map-label">{copy.multiMapLabel}</p>
          <DeferredVenueMap
            venue={venue}
            venueLabel={venue.name}
            attractions={venue.nearbyAttractions}
          />
        </>
      )}
      {venue.mapQuery && (
        <>
          <p className="evg-map-label">{copy.googleMapLabel}</p>
          <div className="evg-map">
            <iframe
              title={copy.mapHeading}
              src={`https://www.google.com/maps?q=${encodeURIComponent(venue.mapQuery)}&output=embed`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        </>
      )}
    </section>
  );
}

function VenueFactsSection({ copy, venue }) {
  return (
    <section className="eg-section">
      <h2>{copy.quickFacts}</h2>
      <div className="eg-facts-grid">
        <div className="eg-fact">
          <strong>{copy.factLabels.water}</strong>
          <span>{venue.facts.water}</span>
        </div>
        <div className="eg-fact">
          <strong>{copy.factLabels.character}</strong>
          <span>{venue.facts.character}</span>
        </div>
        <div className="eg-fact">
          <strong>{copy.factLabels.nightRace}</strong>
          <span>
            {venue.facts.nightRace ? copy.nightRaceYes : copy.nightRaceNo}
          </span>
        </div>
        <div className="eg-fact">
          <strong>{copy.factLabels.entrance}</strong>
          <span>¥100</span>
        </div>
      </div>
      {venue.videoUrl && (
        <a
          className="evg-video-link"
          href={venue.videoUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.videoLabel}
        </a>
      )}
    </section>
  );
}

function VenueScheduleSection({ copy, venue }) {
  return (
    <section className="eg-section">
      <h2>{copy.scheduleHeading}</h2>
      <p>{venue.schedule.typicalRaceDays}</p>
      {venue.schedule.seasonalNotes && (
        <p className="eg-note">{venue.schedule.seasonalNotes}</p>
      )}
      <a
        href={`https://www.boatrace.jp/owpc/pc/site/place/stadium/br${String(venue.code).padStart(2, "0")}/`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {copy.scheduleOfficialLabel}
      </a>
    </section>
  );
}

function VenueAttractionsSection({ copy, venue }) {
  return (
    <section className="eg-section">
      <h2>{copy.nearbyAttractionsHeading}</h2>
      <ul className="eg-list">
        {venue.nearbyAttractions.map((a, i) => (
          <li key={i}>
            <strong>{a.name}</strong> — {a.description}
            {a.url && (
              <>
                {" "}
                <a href={a.url} target="_blank" rel="noopener noreferrer">
                  {copy.officialSiteLabel}
                </a>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function VenueLanguageSection({ copy, venue }) {
  return (
    <section className="eg-section">
      <h2>{copy.languageBarrierHeading}</h2>
      {copy.languageBarrierBody.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <a
        href="https://www.boatrace.jp/extent/common/en/"
        target="_blank"
        rel="noopener noreferrer"
      >
        {copy.languageBarrierLinkLabel}
      </a>
      {venue.cashless && (
        <>
          <h3 className="eg-subheading">{copy.cashlessHeading}</h3>
          <p>{venue.cashless.note}</p>
          <a
            href={venue.cashless.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {copy.cashlessLinkLabel}
          </a>
        </>
      )}
      {venue.languageSupport && (
        <>
          <h3 className="eg-subheading">{copy.languageSupportHeading}</h3>
          <p>{venue.languageSupport.note}</p>
          <a
            href={venue.languageSupport.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {copy.languageSupportLinkLabel}
          </a>
        </>
      )}
    </section>
  );
}

// CTA の行き先: 言語版の会場ページ。code が整数の 1〜24 でなければ壊れたデータとして言語版のトップへ
function venueCtaPath(base, code) {
  return Number.isInteger(code) && code >= 1 && code <= 24
    ? `${base}/venue/${code}`
    : `${base}/`;
}

// 会場詳細ページ（/{lang}/venues/:slug）
export function VenueGuideDetail({ lang, guides, copy }) {
  const { slug } = useParams();
  const base = `/${lang}`;
  const venue = guides.find((v) => v.slug === slug) ?? null;
  useSocialMeta({
    title: venue ? copy.detailTitle(venue) : undefined,
    description: venue ? copy.detailDescription(venue) : undefined,
    url: venue ? `${SITE_URL}${base}/venues/${venue.slug}` : undefined,
  });

  if (!venue) {
    return <Navigate to={`${base}/venues`} replace />;
  }

  return (
    <div className="app">
      <title>{copy.detailTitle(venue)}</title>
      <meta name="description" content={copy.detailDescription(venue)} />
      <link rel="canonical" href={`${SITE_URL}${base}/venues/${venue.slug}`} />
      <VenueDetailStructuredData lang={lang} venue={venue} />

      <Header />

      <div className="eg-container">
        <nav className="evg-breadcrumb">
          <Link to={`${base}/venues`}>{copy.backToAll}</Link>
        </nav>

        <VenueHero copy={copy} venue={venue} />

        {venue.image && <VenuePhoto venue={venue} />}

        <VenueIntroSection copy={copy} venue={venue} />

        <VenueRaceVideoSection copy={copy} />

        <VenueAccessSection copy={copy} venue={venue} />

        <VenueFactsSection copy={copy} venue={venue} />

        {venue.schedule?.typicalRaceDays && (
          <VenueScheduleSection copy={copy} venue={venue} />
        )}

        {venue.nearbyAttractions?.length > 0 && (
          <VenueAttractionsSection copy={copy} venue={venue} />
        )}

        <VenueLanguageSection copy={copy} venue={venue} />

        <section className="eg-section eg-highlight">
          <h2>{copy.bettingTip}</h2>
          <p>{venue.tip}</p>
        </section>

        <section className="eg-section eg-disclaimer">
          <h2>{copy.beforeYouBet}</h2>
          <p>{copy.disclaimer}</p>
        </section>

        <section className="eg-cta">
          <h2>{copy.seeTodaysPredictions(venue)}</h2>
          <Link to={venueCtaPath(base, venue.code)} className="eg-cta-button">
            {copy.ctaButton}
          </Link>
        </section>
      </div>
      <SiteFooter />
    </div>
  );
}
