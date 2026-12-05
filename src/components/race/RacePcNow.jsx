import { useTranslation } from "react-i18next";
import BoatBadge from "./BoatBadge";
import { translateTechnique } from "./raceIndicators";
import { translateWeather, translateWindDirection } from "../../utils/weatherInfo";
import { getRefundBoats } from "../../utils/raceOutcome";

const yen = (n) => (Number.isFinite(n) ? `¥${n.toLocaleString("ja-JP")}` : "—");

function Row({ label, children }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function ResultPart({ t, result }) {
  const order = [result.rank1, result.rank2, result.rank3].filter(Boolean);
  const tri = result.payouts?.sanrentan;
  const refund = getRefundBoats(result);
  return (
    <dl className="rpn__dl">
      <Row label={t("raceNow.order")}>
        <span className="rpn__order">
          {order.map((n, i) => (
            <span key={n} className="rpn__order-item">
              {i > 0 && <span aria-hidden="true">-</span>}
              <BoatBadge n={n} size="sm" />
            </span>
          ))}
          {result.winningTechnique && <span>{translateTechnique(t, result.winningTechnique)}</span>}
        </span>
      </Row>
      <Row label={t("raceNow.trifecta")}>
        {yen(tri?.amount)}
        {tri?.popularity != null && <small>{t("raceNow.popularity", { n: tri.popularity })}</small>}
      </Row>
      <Row label={t("raceNow.refund")}>
        {refund.length ? refund.join(", ") : t("raceNow.refundNone")}
      </Row>
    </dl>
  );
}

function WeatherPart({ t, weather, venueCode }) {
  if (!weather) return <p className="rpn__muted">{t("raceNow.noWeather")}</p>;
  // 風の向きは直前情報の気象と同じ変換（会場の向き）
  const wind = [
    weather.windDirection ? translateWindDirection(t, weather.windDirection, venueCode) : null,
    weather.windSpeed != null ? `${weather.windSpeed.toFixed(1)}m` : null,
  ].filter(Boolean);
  return (
    <dl className="rpn__dl">
      <Row label={t("raceNow.weather")}>{weather.weather ? translateWeather(t, weather.weather) : "—"}</Row>
      <Row label={t("raceNow.wind")}>{wind.length ? wind.join(" ") : "—"}</Row>
      <Row label={t("raceNow.wave")}>{weather.waveHeight != null ? `${weather.waveHeight}cm` : "—"}</Row>
    </dl>
  );
}

/**
 * PC（1800px 以上）の右の面「レースの今」（pc-zero 2/5、2026-12-05 オーナー承認の見本）。
 * 確定前は締切と気象、確定後は着順・3連単・返還と気象。判定の語・予想は出さない
 */
export default function RacePcNow({ prediction, racePrediction }) {
  const { t } = useTranslation();
  const result = prediction?.result;
  const finished = Boolean(result?.finished);
  return (
    <section className="rpn" data-testid="race-pc-now" aria-labelledby="race-pc-now-title">
      <h2 id="race-pc-now-title" className="rpn__title">
        {finished ? t("raceNow.resultTitle") : t("raceNow.title")}
      </h2>
      <div className="rpn__parts">
        {finished ? (
          <ResultPart t={t} result={result} />
        ) : (
          <dl className="rpn__dl">
            <Row label={t("raceNow.deadline")}>{racePrediction?.startTime ?? "—"}</Row>
          </dl>
        )}
        <WeatherPart t={t} weather={prediction?.weather} venueCode={racePrediction?.venueCode} />
      </div>
    </section>
  );
}
