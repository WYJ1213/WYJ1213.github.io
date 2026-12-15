import { site } from "@/content/site";

export function Crest({ footer = false }) {
  const prefix = footer ? "foot-" : "nav-";
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" data-crest role={footer ? undefined : "img"} aria-hidden={footer || undefined} aria-label={footer ? undefined : site.nav.crestLabel}>
    <defs>
    <linearGradient id={prefix + "sv"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F2F7FC"/><stop offset=".55" stopColor="#A9BCCF"/><stop offset="1" stopColor="#5E7590"/></linearGradient>
    <linearGradient id={prefix + "wg"} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#DDEAF6"/><stop offset=".6" stopColor="#7FA2C2"/><stop offset="1" stopColor="#3B5A7A"/></linearGradient>
    <linearGradient id={prefix + "sh"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1E3F66"/><stop offset="1" stopColor="#0B1A2C"/></linearGradient>
    <linearGradient id={prefix + "co"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFD2BC"/><stop offset="1" stopColor="#E07A5F"/></linearGradient>
    <filter id={prefix + "gl"} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <g id={prefix + "wingL"} stroke="#7FD3FF" strokeWidth=".8" strokeOpacity=".7">
    <path d="M58 52 L8 22 L14 30 L58 60Z" fill={`url(#${prefix}wg)`}/>
    <path d="M58 60 L10 36 L17 44 L58 67Z" fill={`url(#${prefix}wg)`}/>
    <path d="M58 67 L14 50 L21 57 L58 73Z" fill={`url(#${prefix}wg)`}/>
    <path d="M58 73 L20 63 L27 69 L58 78Z" fill={`url(#${prefix}wg)`}/>
    </g>
    <use href={"#" + prefix + "wingL"} transform="translate(160 0) scale(-1 1)"/>
    <g fill={`url(#${prefix}sv)`} stroke="#2A4058" strokeWidth=".8">
    <rect x="77" y="30" width="6" height="74" rx="2"/>
    <path d="M52 92 Q58 108 80 112 Q102 108 108 92 L102 95 Q98 103 80 105 Q62 103 58 95Z"/>
    <path d="M52 92 l-4 -6 l9 2Z"/><path d="M108 92 l4 -6 l-9 2Z"/>
    <rect x="66" y="34" width="28" height="5" rx="2"/>
    </g>
    <path d="M80 30 L104 38 L104 66 Q104 88 80 100 Q56 88 56 66 L56 38Z" fill={`url(#${prefix}sh)`} stroke="#7FD3FF" strokeWidth="2" filter={`url(#${prefix}gl)`}/>
    <path d="M80 35 L99 41.5 L99 66 Q99 84 80 94 Q61 84 61 66 L61 41.5Z" fill="none" stroke="#9FE3FF" strokeWidth=".9" strokeOpacity=".8"/>
    <text x="80" y="72" textAnchor="middle" fontFamily="Baskerville,'Libre Baskerville',Georgia,serif" fontWeight="700" fontSize="21" fill="#EEF4FA" letterSpacing="-.5">{site.nav.initials}</text>
    <g stroke="#2A4058" strokeWidth=".6">
    <path transform="translate(80 14) scale(1.25)" d="M0-8 2.4-2.5 8.6-2.5 3.6 1.2 5.4 7.2 0 3.6-5.4 7.2-3.6 1.2-8.6-2.5-2.4-2.5Z" fill={`url(#${prefix}co)`}/>
    <path transform="translate(62 21) scale(.8)" d="M0-8 2.4-2.5 8.6-2.5 3.6 1.2 5.4 7.2 0 3.6-5.4 7.2-3.6 1.2-8.6-2.5-2.4-2.5Z" fill={`url(#${prefix}sv)`}/>
    <path transform="translate(98 21) scale(.8)" d="M0-8 2.4-2.5 8.6-2.5 3.6 1.2 5.4 7.2 0 3.6-5.4 7.2-3.6 1.2-8.6-2.5-2.4-2.5Z" fill={`url(#${prefix}sv)`}/>
    </g>
    </svg>
  );
}

export function Divider() {
  return (
    <div className="divider" data-divider aria-hidden="true">
      <span />
      <svg aria-hidden="true" viewBox="0 0 34 34" width="30" height="30" fill="none" stroke="#7FD3FF" strokeWidth="1.4"><circle cx="17" cy="17" r="14" strokeDasharray="3 3"/><circle cx="17" cy="17" r="4.5"/><path d="M17 3v7M17 24v7M3 17h7M24 17h7"/></svg>
      <span />
    </div>
  );
}

export function Hand() {
  return (
    <svg aria-hidden="true" data-chibi-overlay="hand" className="hand" viewBox="0 0 30 30"><path d="M9 27c-3-2-5-6-5-10l2-6c.6-1.4 2.6-1 2.4.6L8 16l1-11c.2-1.6 2.6-1.6 2.6 0L12 14l1-12c.2-1.6 2.6-1.6 2.6 0L16 14l1.4-10c.3-1.5 2.5-1.3 2.5.3L19.6 15l2.2-6c.6-1.4 2.6-.9 2.4.6L22 20c-.6 4-3 7-7 7.4z" fill="#FFE0C8" stroke="#C98A62" strokeWidth="1"/></svg>
  );
}
