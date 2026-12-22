import { memo } from 'react';
import { Icon } from '../../../components/Icon';
import { whenInLanguage } from '../../../i18n';
import { DEPTHS, type ReportedStreet, type Reports } from '../../../lib/reportedStreets';
import { useLocale } from '../ViewContext';

/** The five depth words, or a clear message when the reports did not load. */
export const ReportLegend = memo(function ReportLegend({ status, startOpen, onRetry }: { status: Reports['status']; startOpen: boolean; onRetry: () => void }) {
  const { copy } = useLocale();
  if (status === 'loading') return null;
  if (status === 'failed') {
    return (
      <div className="legend glass" role="alert">
        <b>{copy.reportsFailed}</b>
        <button type="button" className="legend-retry" onClick={onRetry}>
          {copy.tryAgain}
        </button>
      </div>
    );
  }
  return (
    <details className="legend glass" open={startOpen}>
      <summary>{copy.legendTitle}</summary>
      <ul>
        {DEPTHS.map((depth) => (
          <li key={depth}>
            <i data-depth={depth} aria-hidden="true" />
            {copy.depthWord[depth]}
          </li>
        ))}
      </ul>
      <p>{copy.legendNote}</p>
    </details>
  );
});

/** What was reported about one street. */
export const StreetCard = memo(function StreetCard({ street, onClose }: { street: ReportedStreet; onClose: () => void }) {
  const { copy, lang } = useLocale();
  return (
    <section className="street-card glass" role="dialog" aria-label={street.street}>
      <header>
        <div>
          <h2>{street.street}</h2>
          <p>{street.area}</p>
        </div>
        <button type="button" aria-label={copy.closeCard} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <p className="street-depth">
        <i data-depth={street.depth} aria-hidden="true" />
        <b>{copy.depthWord[street.depth]}</b>
      </p>
      <dl>
        <dt>{copy.reportedWhen}</dt>
        <dd>{whenInLanguage(lang, street.when)}</dd>
        <dt>{copy.reportedSource}</dt>
        <dd>
          {street.sourceUrl ? <a href={street.sourceUrl} target="_blank" rel="noopener noreferrer">{street.source}</a> : street.source}
        </dd>
        {street.alsoReportedBy && (
          <>
            <dt>{copy.alsoReported}</dt>
            <dd>
              {street.alsoReportedUrl ? <a href={street.alsoReportedUrl} target="_blank" rel="noopener noreferrer">{street.alsoReportedBy}</a> : street.alsoReportedBy}
            </dd>
          </>
        )}
      </dl>
      {!street.verified && <p className="street-check">{copy.notChecked}</p>}
      <p className="street-note">{copy.exactPart}</p>
    </section>
  );
});
