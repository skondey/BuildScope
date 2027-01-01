// A quiet morning scene used behind the sign-in panel and the projects welcome. Decorative only.
// Colours are SVG attributes, not inline styles, so the strict Content-Security-Policy still holds.
export function Landscape({ view, className }: { view: 'tall' | 'wide'; className: string }) {
  return (
    <svg className={className} viewBox={view === 'tall' ? '470 0 440 600' : '0 290 1200 310'} preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ls-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#CFE4E3" /><stop offset=".62" stopColor="#F3F0E2" /></linearGradient>
        <linearGradient id="ls-hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8DB8A2" /><stop offset="1" stopColor="#6FA089" /></linearGradient>
        <linearGradient id="ls-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#477B69" /><stop offset="1" stopColor="#336656" /></linearGradient>
      </defs>
      <rect width="1200" height="600" fill="url(#ls-sky)" />
      <circle cx="820" cy="336" r="44" fill="#F8D9A0" />
      <path d="M0 420C150 372 280 380 420 404S690 352 860 376s240-24 340-10v234H0z" fill="#C9DDD0" />
      <path d="M0 470c190-46 330-20 480-26s250-52 420-38 210 30 300 14v180H0z" fill="#AECDBB" />
      <path d="M250 600C420 520 590 468 760 468s290 24 440 6v126z" fill="url(#ls-hill)" />
      {/* House, lit from the right where the sun is */}
      <g>
        <path d="M618 512h146l40 10H640z" fill="#4F8570" opacity=".55" />
        <rect x="622" y="446" width="74" height="68" fill="#F1E6D2" />
        <rect x="696" y="446" width="62" height="68" fill="#FFF9EC" />
        <path d="M610 450l49-46 49 46z" fill="#C98F6B" />
        <path d="M659 404h64l49 46h-64z" fill="#DDA680" />
        <rect x="726" y="404" width="12" height="24" fill="#E9D7BE" />
        <rect x="648" y="474" width="22" height="40" fill="#3F7766" />
        <circle cx="665" cy="495" r="1.6" fill="#F8D9A0" />
        <rect x="710" y="466" width="34" height="24" fill="#F8D9A0" />
        <path d="M727 466v24M710 478h34" stroke="#FFF9EC" strokeWidth="2.5" />
      </g>
      {/* Trees */}
      <g>
        <rect x="581" y="484" width="6" height="34" fill="#7A6450" /><ellipse cx="584" cy="466" rx="22" ry="30" fill="#4C846F" /><path d="M584 436a22 30 0 0 1 0 60z" fill="#639B85" />
        <rect x="803" y="478" width="7" height="42" fill="#7A6450" /><ellipse cx="806" cy="456" rx="28" ry="37" fill="#4C846F" /><path d="M806 419a28 37 0 0 1 0 74z" fill="#639B85" />
        <rect x="849" y="492" width="5" height="26" fill="#7A6450" /><ellipse cx="851" cy="478" rx="17" ry="23" fill="#58917B" />
      </g>
      <path d="M380 600c90-54 230-84 420-78s280 22 400 4v74z" fill="url(#ls-front)" />
      <path d="M659 514c-4 20 30 24 26 42s-34 20-40 44h34c8-22 34-26 34-46s-40-20-36-40z" fill="#EFE3CC" />
    </svg>
  );
}
