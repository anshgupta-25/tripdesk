import { motion } from 'framer-motion';

/**
 * Decorative dusk scene made only of SVG shapes: sunset, layered hills, a winding road
 * with a moving bus, a railway with a moving train, and a dotted route between two pins.
 */
function Bus() {
  return (
    <g>
      <rect x="0" y="0" width="74" height="30" rx="8" fill="#ff6a3d" />
      <rect x="0" y="20" width="74" height="4" fill="#d6457e" opacity="0.7" />
      {[8, 22, 36, 50].map((x) => (
        <rect key={x} x={x} y="5" width="11" height="10" rx="2.5" fill="#fff4ec" />
      ))}
      <rect x="63" y="5" width="9" height="13" rx="2.5" fill="#ffd9c7" />
      <circle cx="16" cy="31" r="5.5" fill="#0f1b3d" />
      <circle cx="16" cy="31" r="2" fill="#94a3c8" />
      <circle cx="58" cy="31" r="5.5" fill="#0f1b3d" />
      <circle cx="58" cy="31" r="2" fill="#94a3c8" />
      <circle cx="73" cy="22" r="2" fill="#fff3a8" />
    </g>
  );
}

function Train() {
  const coach = (x: number) => (
    <g key={x}>
      <rect x={x} y="0" width="62" height="22" rx="5" fill="#eef1fb" />
      <rect x={x} y="13" width="62" height="3" fill="#ff6a3d" />
      {[6, 20, 34, 48].map((w) => (
        <rect key={w} x={x + w} y="4" width="9" height="6" rx="1.5" fill="#1a2a5e" />
      ))}
    </g>
  );
  return (
    <g>
      {coach(0)}
      {coach(66)}
      <path d="M132 22 V4 a4 4 0 0 1 4-4 h18 l14 12 v10z" fill="#ff6a3d" />
      <rect x="140" y="4" width="11" height="7" rx="1.5" fill="#1a2a5e" />
      <circle cx="166" cy="17" r="1.8" fill="#fff3a8" />
    </g>
  );
}

export function TravelScene({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 420" className={className} role="img" aria-label="A bus and a train travelling between two cities at sunset">
      <defs>
        <radialGradient id="sun-g" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd39a" />
          <stop offset="60%" stopColor="#ff8a4c" />
          <stop offset="100%" stopColor="#ff5e62" />
        </radialGradient>
        <linearGradient id="hill-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b3a7a" />
          <stop offset="1" stopColor="#26285e" />
        </linearGradient>
        <linearGradient id="hill-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f2a63" />
          <stop offset="1" stopColor="#141d47" />
        </linearGradient>
      </defs>

      {/* Sun with soft halo */}
      <motion.g initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 1.4, ease: 'easeOut' }}>
        <circle cx="330" cy="200" r="120" fill="#ff8a4c" opacity="0.12" />
        <circle cx="330" cy="200" r="78" fill="url(#sun-g)" />
      </motion.g>

      {/* Stars */}
      {[
        [60, 50], [140, 90], [230, 40], [440, 60], [480, 130], [90, 150], [390, 30],
      ].map(([x, y], i) => (
        <motion.circle key={i} cx={x} cy={y} r={1.6} fill="#fff"
          animate={{ opacity: [0.2, 0.9, 0.2] }} transition={{ duration: 3 + i * 0.4, repeat: Infinity }} />
      ))}

      {/* Hills */}
      <path d="M0 250 Q 90 190 180 235 T 360 225 T 520 215 V420 H0z" fill="url(#hill-far)" />
      <path d="M0 290 Q 120 245 240 285 T 520 270 V420 H0z" fill="url(#hill-near)" />

      {/* Dotted route between two city pins */}
      <motion.path
        d="M70 140 C 170 60, 330 70, 450 120"
        fill="none" stroke="#ffd2bd" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 9"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2, delay: 0.3 }}
      />
      {[
        { x: 70, y: 140, label: 'DEL' },
        { x: 450, y: 120, label: 'JAI' },
      ].map((pin, i) => (
        <motion.g key={pin.label} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.4 + i * 1.6, type: 'spring' }}
          style={{ transformOrigin: `${pin.x}px ${pin.y}px` }}>
          <circle cx={pin.x} cy={pin.y} r="14" fill="#ff6a3d" opacity="0.25" />
          <circle cx={pin.x} cy={pin.y} r="6" fill="#ff6a3d" stroke="#fff" strokeWidth="2.5" />
          <rect x={pin.x - 22} y={pin.y - 40} width="44" height="20" rx="10" fill="#ffffff" opacity="0.95" />
          <text x={pin.x} y={pin.y - 26} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f1b3d" fontFamily="Poppins, sans-serif">
            {pin.label}
          </text>
        </motion.g>
      ))}

      {/* Railway + train */}
      <rect x="0" y="318" width="520" height="3" fill="#8b95c9" opacity="0.6" />
      {Array.from({ length: 27 }, (_, i) => (
        <rect key={i} x={i * 20} y="321" width="10" height="4" fill="#8b95c9" opacity="0.35" />
      ))}
      <motion.g initial={{ x: -200 }} animate={{ x: 560 }} transition={{ duration: 11, repeat: Infinity, ease: 'linear', delay: 1 }}>
        <g transform="translate(0 296)">
          <Train />
        </g>
      </motion.g>

      {/* Road + bus */}
      <path d="M0 370 H520 V420 H0z" fill="#0d1435" />
      {Array.from({ length: 13 }, (_, i) => (
        <rect key={i} x={i * 42 + 6} y="393" width="22" height="3" rx="1.5" fill="#ffd2bd" opacity="0.55" />
      ))}
      <motion.g initial={{ x: 560 }} animate={{ x: -100 }} transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}>
        <motion.g animate={{ y: [0, -1.5, 0] }} transition={{ duration: 0.5, repeat: Infinity }}>
          <g transform="translate(74 346) scale(-1 1)">
            <Bus />
          </g>
        </motion.g>
      </motion.g>
    </svg>
  );
}
