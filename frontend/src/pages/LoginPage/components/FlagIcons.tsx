import { useId } from 'react';

/** Crisp inline SVG flags so they render identically on macOS, iOS, Android, and Windows. */

export function CambodiaFlag() {
  const clipId = useId();
  return (
    <svg width="22" height="16" viewBox="0 0 24 18" aria-hidden="true">
      <clipPath id={clipId}>
        <rect width="24" height="18" rx="3" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect width="24" height="18" fill="#032EA1" />
        <rect y="4.5" width="24" height="9" fill="#E00025" />
        {/* Angkor Wat silhouette */}
        <path
          fill="#FFFFFF"
          d="M6.6 12.2v-.8h.7v-.8h.9V9.4l.4-.8.4.8v1.2h1.2V8.8l.45-1.1.45 1.1v1.8h.5V8l.55-1.45.55 1.45v2.6h.5V8.8l.45-1.1.45 1.1v1.8h1.2V9.4l.4-.8.4.8v1.2h.9v.8h.7v.8H6.6z"
        />
      </g>
      <rect x="0.35" y="0.35" width="23.3" height="17.3" rx="2.65" fill="none" stroke="rgba(15,27,51,0.16)" strokeWidth="0.7" />
    </svg>
  );
}

export function UkFlag() {
  const clipId = useId();
  return (
    <svg width="22" height="16" viewBox="0 0 24 18" aria-hidden="true">
      <clipPath id={clipId}>
        <rect width="24" height="18" rx="3" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect width="24" height="18" fill="#012169" />
        <path d="M0 0L24 18M24 0L0 18" stroke="#FFFFFF" strokeWidth="3.6" />
        <path d="M0 0L24 18M24 0L0 18" stroke="#C8102E" strokeWidth="1.8" />
        <path d="M12 0V18M0 9H24" stroke="#FFFFFF" strokeWidth="5.4" />
        <path d="M12 0V18M0 9H24" stroke="#C8102E" strokeWidth="3" />
      </g>
      <rect x="0.35" y="0.35" width="23.3" height="17.3" rx="2.65" fill="none" stroke="rgba(15,27,51,0.16)" strokeWidth="0.7" />
    </svg>
  );
}
