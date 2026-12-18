// Decorative line drawings for the landing page (blueprint cover + scrollytelling plates).
// Kept apart from landing.js so the page logic stays compact; the drawings are aria-hidden
// or labelled by their container, and captions carry the meaning.

export const BLUEPRINT = `
<svg viewBox="0 0 420 292" role="img" aria-label="Architectural elevation blueprint">
  <g stroke="#8fb0ff" fill="none" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
    <line x1="14" y1="252" x2="406" y2="252" />
    <path d="M56 252 H364 V244 H56 Z" />
    <path d="M70 244 V236 H350 V244" />
    <path d="M84 236 V228 H336 V236" />
    <path d="M78 112 L210 46 L342 112 Z" />
    <path d="M112 112 L210 64 L308 112 Z" opacity=".55" />
    <circle cx="210" cy="92" r="9" opacity=".85" />
    <rect x="86" y="112" width="248" height="16" />
    <line x1="86" y1="120" x2="334" y2="120" opacity=".55" />
    <g opacity=".95">
      <rect x="111" y="128" width="14" height="100" /><line x1="116" y1="132" x2="116" y2="224" opacity=".5"/><line x1="120" y1="132" x2="120" y2="224" opacity=".5"/>
      <rect x="173" y="128" width="14" height="100" /><line x1="178" y1="132" x2="178" y2="224" opacity=".5"/><line x1="182" y1="132" x2="182" y2="224" opacity=".5"/>
      <rect x="233" y="128" width="14" height="100" /><line x1="238" y1="132" x2="238" y2="224" opacity=".5"/><line x1="242" y1="132" x2="242" y2="224" opacity=".5"/>
      <rect x="295" y="128" width="14" height="100" /><line x1="300" y1="132" x2="300" y2="224" opacity=".5"/><line x1="304" y1="132" x2="304" y2="224" opacity=".5"/>
    </g>
    <path d="M196 228 V196 A14 14 0 0 1 224 196 V228" />
    <line x1="210" y1="34" x2="210" y2="264" stroke-dasharray="5 5" opacity=".45" />
    <line x1="86" y1="272" x2="334" y2="272" />
    <line x1="86" y1="266" x2="86" y2="278" /><line x1="334" y1="266" x2="334" y2="278" />
    <line x1="30" y1="46" x2="30" y2="252" />
    <line x1="24" y1="46" x2="36" y2="46" /><line x1="24" y1="252" x2="36" y2="252" />
    <g transform="translate(374 54)"><circle r="20" /><path d="M0 -15 L5 0 L0 15 L-5 0 Z" /><line x1="-20" y1="0" x2="20" y2="0" opacity=".5" /></g>
    <path d="M48 30 h28 M62 22 v16" opacity=".6" />
  </g>
  <g fill="#dbe6ff" font-size="9" font-family="monospace" letter-spacing="1.2">
    <text x="186" y="288">24.0 M</text>
    <text x="196" y="40" fill="#ff9d85">ELEVATION · 1:200</text>
    <text x="358" y="88" fill="#ff9d85" opacity=".85">N</text>
  </g>
</svg>`;

// Scrollytelling plates — decorative line drawings (aria-hidden); captions carry the meaning.
export const FIG_WEAVE = `
<svg viewBox="0 0 400 280" aria-hidden="true" focusable="false">
  <g stroke="rgba(147,177,247,.22)" stroke-width="1">
    <line x1="70" y1="24" x2="70" y2="244" /><line x1="200" y1="24" x2="200" y2="244" /><line x1="330" y1="24" x2="330" y2="244" />
  </g>
  <g fill="none" stroke="#93b1f7" stroke-width="1.4" opacity=".62">
    <path d="M70 70 C 125 70, 150 140, 200 140" />
    <path d="M70 150 C 120 150, 150 140, 200 140" />
    <path d="M70 150 C 120 150, 150 60, 200 60" />
    <path d="M200 60 C 250 60, 280 90, 330 90" />
    <path d="M200 140 C 250 140, 280 170, 330 170" />
    <path d="M200 140 C 250 140, 280 90, 330 90" opacity=".5" />
    <path d="M330 170 C 345 192, 345 216, 330 240" />
  </g>
  <g fill="none" stroke="#ff9d85" stroke-width="2">
    <path d="M70 230 C 125 230, 150 220, 200 220" />
    <path d="M200 220 C 250 220, 280 170, 330 170" />
  </g>
  <g fill="#0f2c4f" stroke="#93b1f7" stroke-width="1.6">
    <circle cx="70" cy="70" r="13" /><circle cx="70" cy="150" r="13" /><circle cx="70" cy="230" r="13" />
    <circle cx="200" cy="60" r="13" /><circle cx="200" cy="140" r="13" /><circle cx="200" cy="220" r="13" />
    <circle cx="330" cy="90" r="13" /><circle cx="330" cy="170" r="13" /><circle cx="330" cy="240" r="13" />
  </g>
  <g fill="#ff9d85">
    <circle cx="70" cy="230" r="5" /><circle cx="200" cy="220" r="5" /><circle cx="330" cy="170" r="5" />
  </g>
  <g fill="#dbe6ff" font-size="9" font-family="monospace" text-anchor="middle" letter-spacing="1">
    <text x="70" y="266">Y1</text><text x="200" y="266">Y2–3</text><text x="330" y="266">Y4–5</text>
  </g>
</svg>`;

export const FIG_CHRONO = `
<svg viewBox="0 0 400 280" aria-hidden="true" focusable="false">
  <g fill="none" stroke="#93b1f7" stroke-width="1.4" opacity=".8">
    <circle cx="200" cy="128" r="84" />
    <ellipse cx="200" cy="128" rx="32" ry="84" opacity=".55" />
    <ellipse cx="200" cy="128" rx="62" ry="84" opacity=".4" />
    <line x1="116" y1="128" x2="284" y2="128" opacity=".55" />
    <line x1="128" y1="86" x2="272" y2="86" opacity=".3" />
    <line x1="128" y1="170" x2="272" y2="170" opacity=".3" />
  </g>
  <g fill="#ff9d85">
    <rect x="152" y="96" width="8" height="8" /><rect x="232" y="76" width="8" height="8" />
    <rect x="254" y="150" width="8" height="8" /><rect x="134" y="152" width="8" height="8" />
  </g>
  <g stroke="#ff9d85" stroke-width="1" stroke-dasharray="3 3" opacity=".7">
    <line x1="156" y1="104" x2="156" y2="252" /><line x1="236" y1="84" x2="236" y2="252" />
    <line x1="258" y1="158" x2="258" y2="252" /><line x1="138" y1="160" x2="138" y2="252" />
  </g>
  <line x1="28" y1="252" x2="372" y2="252" stroke="#93b1f7" stroke-width="1.4" />
  <g stroke="#93b1f7" stroke-width="1.2" opacity=".7">
    <line x1="56" y1="246" x2="56" y2="258" /><line x1="110" y1="246" x2="110" y2="258" /><line x1="164" y1="246" x2="164" y2="258" />
    <line x1="218" y1="246" x2="218" y2="258" /><line x1="272" y1="246" x2="272" y2="258" /><line x1="326" y1="246" x2="326" y2="258" />
  </g>
  <rect x="164" y="247" width="108" height="10" fill="rgba(255,157,133,.35)" />
  <circle cx="236" cy="252" r="5" fill="#ff9d85" />
  <g fill="#dbe6ff" font-size="9" font-family="monospace" letter-spacing="1">
    <text x="40" y="274">ANTIQUITY</text><text x="298" y="274">TODAY</text>
  </g>
</svg>`;

export const FIG_SHEET = `
<svg viewBox="0 0 400 280" aria-hidden="true" focusable="false">
  <rect x="52" y="18" width="296" height="244" rx="4" fill="none" stroke="#93b1f7" stroke-width="1.6" />
  <line x1="52" y1="56" x2="348" y2="56" stroke="#93b1f7" stroke-width="1" opacity=".6" />
  <g fill="none" stroke="#93b1f7" stroke-width="1.3" opacity=".85">
    <rect x="70" y="70" width="12" height="12" /><line x1="92" y1="76" x2="230" y2="76" />
    <rect x="70" y="100" width="12" height="12" /><line x1="92" y1="106" x2="214" y2="106" />
    <rect x="70" y="130" width="12" height="12" /><line x1="92" y1="136" x2="238" y2="136" />
    <rect x="70" y="160" width="12" height="12" /><line x1="92" y1="166" x2="206" y2="166" />
    <rect x="70" y="190" width="12" height="12" /><line x1="92" y1="196" x2="226" y2="196" />
    <rect x="70" y="220" width="12" height="12" /><line x1="92" y1="226" x2="198" y2="226" />
  </g>
  <g fill="none" stroke="#ff9d85" stroke-width="1.5">
    <rect x="262" y="70" width="66" height="46" />
    <line x1="262" y1="116" x2="328" y2="70" opacity=".65" /><line x1="262" y1="70" x2="328" y2="116" opacity=".65" />
  </g>
  <g fill="none" stroke="#93b1f7" stroke-width="1.3">
    <path d="M270 156 L295 132 L326 156 Z" /><rect x="270" y="156" width="56" height="40" />
    <line x1="288" y1="196" x2="288" y2="172" /><line x1="298" y1="196" x2="298" y2="172" /><line x1="308" y1="196" x2="308" y2="172" />
  </g>
  <g fill="#ff9d85"><rect x="70" y="34" width="34" height="6" /><rect x="292" y="34" width="36" height="6" opacity=".6" /></g>
</svg>`;
