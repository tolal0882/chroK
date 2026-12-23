import { memo } from 'react';
import { useLocale } from '../ViewContext';

const LINKS = {
  harm: 'https://data.opendevelopmentcambodia.net/dataset/flood-disaster-in-cambodia-1996-2021',
  lost: 'https://data.opendevelopmentcambodia.net/en/dataset/global-surface-water-data-2020-from-joint-research-centre-jrc',
  jica: 'https://openjicareport.jica.go.jp/pdf/12394508_01.pdf',
};

/** Settings, "About our data": every source with its year and licence. */
export const AboutData = memo(function AboutData() {
  const { copy } = useLocale();
  const source = (href: string, name: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${copy.dataOpen}: ${name}`}>
      {copy.dataOpen}
    </a>
  );
  return (
    <div className="set-body set-data">
      <section className="set-sec">
        <h2>{copy.dataMap}</h2>
        <p>{copy.dataReports}</p>
        <p>
          {copy.dataSim}
          <small>{copy.dataSimLimits}</small>
          <small>{copy.dataSimSources}</small>
        </p>
        <p>{copy.dataStreets}</p>
        <p>
          {copy.dataDistricts}
          <small>{copy.dataOldBorders}</small>
        </p>
        <p>
          {copy.dataLost}
          <br />
          {source(LINKS.lost, 'JRC')}
        </p>
      </section>
      <section className="set-sec">
        <h2>{copy.dataLive}</h2>
        <p>{copy.dataRain}</p>
        <p>{copy.dataRiders}</p>
      </section>
      <section className="set-sec">
        <h2>{copy.dataFacts}</h2>
        <p>
          {copy.dataHarm}
          <small>{copy.dataHarmNote}</small>
          {source(LINKS.harm, 'NCDM')}
        </p>
        <p>
          {copy.dataJica}
          <small>{copy.dataJicaNote}</small>
          {source(LINKS.jica, 'JICA')}
        </p>
      </section>
    </div>
  );
});
