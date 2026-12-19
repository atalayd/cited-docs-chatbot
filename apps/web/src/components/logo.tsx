// Inline so the mark takes the text colour. As an <img> the SVG's currentColor resolves to black and vanishes on the dark theme.
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" fill="none" aria-hidden="true" className={className}>
      <path
        d="M48 48C48 39.1634 55.1634 32 64 32H144.485C148.729 32 152.799 33.6853 155.799 36.6853L199.315 80.201C202.315 83.201 204 87.2714 204 91.5147V208C204 216.837 196.837 224 188 224H64C55.1634 224 48 216.837 48 208V48Z"
        fill="currentColor"
        opacity="0.1"
      />
      <g stroke="currentColor" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round">
        <path d="M48 48C48 39.1634 55.1634 32 64 32H144.485C148.729 32 152.799 33.6853 155.799 36.6853L199.315 80.201C202.315 83.201 204 87.2714 204 91.5147V208C204 216.837 196.837 224 188 224H64C55.1634 224 48 216.837 48 208V48Z" />
        <path d="M144 32V80C144 88.8366 151.163 96 160 96H204" />
        <path d="M88 128H164M88 168H140" />
      </g>
      <circle cx="164" cy="168" r="16" fill="currentColor" />
    </svg>
  );
}
