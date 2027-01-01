// BuildScope logo: house outline with three rising bars, plus the two-tone wordmark.
// Recreated as SVG from the approved raster concept so it stays sharp at every size.
// tone="light" is for dark backgrounds.
type Tone = 'dark' | 'light';

export function LogoMark({ size = 40, tone = 'dark' }: { size?: number; tone?: Tone }) {
  const outline = tone === 'light' ? '#FFFFFF' : '#1F3D36';
  const bars = tone === 'light' ? '#7DBFA8' : '#3F8A73';
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M9 56V31L32 11l23 20" fill="none" stroke={outline} strokeWidth="5.5" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="M43 19v-9h6v14" fill="none" stroke={outline} strokeWidth="5.5" strokeLinecap="square" />
      <path d="M9 56h20" fill="none" stroke={outline} strokeWidth="5.5" strokeLinecap="square" />
      <rect x="16" y="41" width="7" height="11" fill={bars} />
      <rect x="26" y="35" width="7" height="17" fill={bars} />
      <rect x="36" y="28" width="7" height="24" fill={bars} />
    </svg>
  );
}

export function Logo({ size = 40, tone = 'dark' }: { size?: number; tone?: Tone }) {
  return (
    <span className={`logo logo-${tone}`} role="img" aria-label="BuildScope">
      <LogoMark size={size} tone={tone} />
      <span className="logo-word" aria-hidden="true"><b>Build</b><i>Scope</i></span>
    </span>
  );
}
