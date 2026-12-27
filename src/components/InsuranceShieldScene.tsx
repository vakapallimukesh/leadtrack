import { useEffect, useState } from 'react';
import TiltedCard from './reactbits/TiltedCard';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

export function InsuranceShieldScene() {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <div className="auth-hero-3d" aria-hidden="true">
      <TiltedCard
        containerWidth="100%"
        containerHeight="100%"
        imageWidth="100%"
        imageHeight="100%"
        rotateAmplitude={reducedMotion ? 0 : 9}
        scaleOnHover={reducedMotion ? 1 : 1.02}
        glare={reducedMotion ? 0 : 0.22}
        glareColor="#ffffff"
        shadow={0.18}
        radius={28}
        floating={!reducedMotion}
        showTooltip={false}
        parallax={reducedMotion ? 0 : 12}
        className="auth-hero-3d__card"
      >
        <div className="auth-hero-3d__stage">
          <svg
            viewBox="0 0 420 310"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="auth-hero-3d__svg"
            role="presentation"
          >
            <defs>
              <radialGradient id="lt-aura" cx="50%" cy="46%" r="52%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
                <stop offset="55%" stopColor="#BAE6FD" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0" />
              </radialGradient>

              <linearGradient id="lt-shield-outer" x1="120" y1="30" x2="300" y2="270" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#7DD3FC" />
                <stop offset="48%" stopColor="#2563EB" />
                <stop offset="100%" stopColor="#0F2A52" />
              </linearGradient>

              <linearGradient id="lt-shield-inner" x1="145" y1="54" x2="275" y2="246" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="55%" stopColor="#60A5FA" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>

              <linearGradient id="lt-shield-rim" x1="118" y1="36" x2="302" y2="250" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.35" />
              </linearGradient>

              <linearGradient id="lt-umbrella" x1="100" y1="60" x2="320" y2="145" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="35%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#1D4ED8" />
              </linearGradient>

              <linearGradient id="lt-umbrella-under" x1="120" y1="120" x2="300" y2="140" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0F2A52" stopOpacity="0.7" />
                <stop offset="50%" stopColor="#1E40AF" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#0F2A52" stopOpacity="0.7" />
              </linearGradient>

              <linearGradient id="lt-pedestal" x1="95" y1="252" x2="325" y2="278" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
                <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.5" />
              </linearGradient>

              <linearGradient id="lt-parent-left" x1="168" y1="150" x2="200" y2="250" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#CBD5E1" />
              </linearGradient>

              <linearGradient id="lt-parent-right" x1="220" y1="156" x2="252" y2="250" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F8FAFC" />
                <stop offset="100%" stopColor="#BFDBFE" />
              </linearGradient>

              <linearGradient id="lt-child" x1="196" y1="184" x2="224" y2="250" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#93C5FD" />
              </linearGradient>

              <filter id="lt-soft-shadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#0F2A52" floodOpacity="0.22" />
              </filter>
              <filter id="lt-fig-shadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#0F2A52" floodOpacity="0.24" />
              </filter>
            </defs>

            {/* Ambient luminous halo */}
            <circle cx="210" cy="148" r="136" fill="url(#lt-aura)" />

            {/* Subtle orbital protection rings */}
            <ellipse
              cx="210"
              cy="154"
              rx="148"
              ry="48"
              stroke="#38BDF8"
              strokeOpacity="0.34"
              strokeWidth="1.5"
              strokeDasharray="6 6"
              transform="rotate(-11 210 154)"
            />
            <ellipse
              cx="210"
              cy="154"
              rx="126"
              ry="38"
              stroke="#FFFFFF"
              strokeOpacity="0.7"
              strokeWidth="1.2"
              transform="rotate(9 210 154)"
            />

            {/* Floating glass droplets */}
            <g className={reducedMotion ? '' : 'auth-hero-3d__drift-a'}>
              <circle cx="72" cy="96" r="11" fill="#FFFFFF" fillOpacity="0.65" stroke="#BAE6FD" strokeWidth="1.5" />
              <circle cx="69" cy="93" r="3.5" fill="#FFFFFF" fillOpacity="0.9" />
            </g>
            <g className={reducedMotion ? '' : 'auth-hero-3d__drift-b'}>
              <circle cx="348" cy="112" r="14" fill="#E0F2FE" fillOpacity="0.72" stroke="#7DD3FC" strokeWidth="1.5" />
              <circle cx="344" cy="108" r="4.5" fill="#FFFFFF" fillOpacity="0.92" />
            </g>
            <g className={reducedMotion ? '' : 'auth-hero-3d__drift-a'}>
              <circle cx="326" cy="222" r="8" fill="#FFFFFF" fillOpacity="0.75" stroke="#93C5FD" strokeWidth="1.2" />
            </g>
            <g className={reducedMotion ? '' : 'auth-hero-3d__drift-b'}>
              <circle cx="94" cy="212" r="9.5" fill="#BAE6FD" fillOpacity="0.65" stroke="#FFFFFF" strokeWidth="1.3" />
            </g>

            {/* Frosted-glass circular pedestal disc */}
            <ellipse cx="210" cy="274" rx="108" ry="18" fill="#0F2A52" fillOpacity="0.14" />
            <ellipse cx="210" cy="264" rx="98" ry="16" fill="url(#lt-pedestal)" stroke="#FFFFFF" strokeWidth="1.5" />
            <ellipse cx="210" cy="262" rx="76" ry="11" fill="#FFFFFF" fillOpacity="0.45" />

            {/* Sculpted 3D Protective Shield */}
            <g filter="url(#lt-soft-shadow)">
              {/* Back bevel */}
              <path
                d="M210 34C244 48 278 52 302 58V142C302 204 260 246 210 264C160 246 118 204 118 142V58C142 52 176 48 210 34Z"
                fill="url(#lt-shield-outer)"
                stroke="url(#lt-shield-rim)"
                strokeWidth="2.5"
              />
              {/* Left glossy highlight face */}
              <path
                d="M210 46V250C168 234 132 198 132 142V68C152 63 182 58 210 46Z"
                fill="url(#lt-shield-inner)"
                fillOpacity="0.88"
              />
              {/* Right depth face */}
              <path
                d="M210 46V250C252 234 288 198 288 142V68C268 63 238 58 210 46Z"
                fill="#1D4ED8"
                fillOpacity="0.42"
              />
              {/* Crisp vertical ridge gleam */}
              <path d="M210 46V250" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.5" />
              {/* Diagonal glass reflection */}
              <path
                d="M142 78C164 72 190 66 206 58L182 148L138 118V82C138 80 140 78.5 142 78Z"
                fill="#FFFFFF"
                fillOpacity="0.22"
              />
            </g>

            {/* Sleek Curved Protective Umbrella Dome hovering inside shield crown */}
            <g filter="url(#lt-soft-shadow)">
              <ellipse cx="210" cy="134" rx="76" ry="11" fill="url(#lt-umbrella-under)" />
              <path
                d="M132 134C132 94 167 74 210 74C253 74 288 94 288 134C272 125 256 125 240 134C224 125 218 125 210 125C202 125 196 125 180 134C164 125 148 125 132 134Z"
                fill="url(#lt-umbrella)"
                stroke="#FFFFFF"
                strokeOpacity="0.85"
                strokeWidth="1.8"
              />
              {/* Umbrella rib curves */}
              <path d="M210 74C194 94 184 114 180 134" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.4" />
              <path d="M210 74C226 94 236 114 240 134" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.4" />
              <path d="M210 74V126" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="1.4" />
              {/* Top finial */}
              <rect x="207.5" y="64" width="5" height="12" rx="2.5" fill="#E0F2FE" stroke="#1E40AF" strokeWidth="1" />
              {/* Handle stem tucked neatly behind family */}
              <path d="M210 128V166" stroke="#E0F2FE" strokeOpacity="0.7" strokeWidth="3.5" strokeLinecap="round" />
            </g>

            {/* Minimalist 3D porcelain & navy stylized family safely under the canopy */}
            <g filter="url(#lt-fig-shadow)">
              {/* Contact shadow on inner pedestal */}
              <ellipse cx="210" cy="240" rx="54" ry="7" fill="#0F2A52" fillOpacity="0.28" />

              {/* Left parent */}
              <circle cx="182" cy="166" r="14" fill="url(#lt-parent-left)" stroke="#1E40AF" strokeOpacity="0.22" strokeWidth="1.2" />
              <path
                d="M161 236C161 206 168 186 182 186C196 186 203 206 203 236C203 239 200 241 196 241H168C164 241 161 239 161 236Z"
                fill="url(#lt-parent-left)"
              />
              <path
                d="M182 186C192 186 198 197 201 213L182 218V186Z"
                fill="#BFDBFE"
                fillOpacity="0.55"
              />

              {/* Right parent */}
              <circle cx="238" cy="171" r="13" fill="url(#lt-parent-right)" stroke="#1E40AF" strokeOpacity="0.22" strokeWidth="1.2" />
              <path
                d="M219 236C219 208 225 190 238 190C251 190 257 208 257 236C257 239 254 241 250 241H226C222 241 219 239 219 236Z"
                fill="url(#lt-parent-right)"
              />
              <path
                d="M238 190C248 190 254 202 256 218L238 222V190Z"
                fill="#93C5FD"
                fillOpacity="0.5"
              />

              {/* Child standing securely in center */}
              <circle cx="210" cy="192" r="10.5" fill="url(#lt-child)" stroke="#1E40AF" strokeOpacity="0.25" strokeWidth="1.2" />
              <path
                d="M196 238C196 218 201 206 210 206C219 206 224 218 224 238C224 240.5 222 242 219 242H201C198 242 196 240.5 196 238Z"
                fill="url(#lt-child)"
              />
              <path
                d="M210 206C217 206 221 214 223 226L210 229V206Z"
                fill="#3B82F6"
                fillOpacity="0.28"
              />

              {/* Subtle warm navy-blue collars/accents */}
              <circle cx="182" cy="192" r="2.2" fill="#2563EB" fillOpacity="0.5" />
              <circle cx="238" cy="196" r="2.2" fill="#2563EB" fillOpacity="0.5" />
              <circle cx="210" cy="212" r="1.8" fill="#1D4ED8" fillOpacity="0.6" />
            </g>

            {/* Small floating sparkle stars */}
            <path
              d="M108 134L110.5 141L117.5 143.5L110.5 146L108 153L105.5 146L98.5 143.5L105.5 141L108 134Z"
              fill="#FFFFFF"
              fillOpacity="0.92"
            />
            <path
              d="M316 80L318 85.5L323.5 87.5L318 89.5L316 95L314 89.5L308.5 87.5L314 85.5L316 80Z"
              fill="#FFFFFF"
              fillOpacity="0.88"
            />
            <path
              d="M336 168L337.5 172L341.5 173.5L337.5 175L336 179L334.5 175L330.5 173.5L334.5 172L336 168Z"
              fill="#FFFFFF"
              fillOpacity="0.82"
            />
          </svg>
        </div>
      </TiltedCard>
    </div>
  );
}
