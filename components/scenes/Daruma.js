'use client'
import { motion, AnimatePresence } from 'framer-motion'

// Daruma wish doll: one eye is painted when a goal is set, the second when it's achieved.
// `sleeping` (after logging off): droopy eyelids that still show both painted eyes,
// a nightcap, little z's and a slower rock.
// `loop` is the reduced-motion-aware animation helper from WorkScene.
export default function Daruma({ x, y, eyes, loop, night, scale = 1, sleeping = false }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="0" cy="1" rx="22" ry="4" fill="#000" opacity="0.18" />
      <motion.g style={{ originX: 0.5, originY: 1 }} initial={{ rotate: 0 }}
        {...loop(sleeping ? { rotate: [-1.5, 1.5, -1.5] } : { rotate: [-3, 3, -3] }, { duration: sleeping ? 5 : 3.2 })}>
        {/* body */}
        <ellipse cx="0" cy="-27" rx="24" ry="27" fill={night ? '#b91c1c' : '#dc2626'} />
        <ellipse cx="-9" cy="-38" rx="6" ry="9" fill="#fff" opacity="0.18" />
        {/* gold belly pattern */}
        <path d="M-15 -11 Q0 -3 15 -11" stroke="#fbbf24" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M-10 -6 Q0 -1 10 -6" stroke="#fbbf24" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        {/* face */}
        <ellipse cx="0" cy="-33" rx="15" ry="13" fill="#fff7ed" />
        {/* brows */}
        <path d="M-12 -41 Q-7 -45 -2 -41" stroke="#111827" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M2 -41 Q7 -45 12 -41" stroke="#111827" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        {/* eyes: white circles, painted pupils appear as goals are set/achieved */}
        <circle cx="-6.5" cy="-34" r="4.6" fill="#fff" stroke="#1f2937" strokeWidth="1.1" />
        <circle cx="6.5" cy="-34" r="4.6" fill="#fff" stroke="#1f2937" strokeWidth="1.1" />
        <AnimatePresence>
          {eyes >= 1 && (
            <motion.circle key="e1" cx="-6.5" cy="-34" fill="#111827"
              initial={{ r: 0 }} animate={{ r: 3.2 }} exit={{ r: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} />
          )}
          {eyes >= 2 && (
            <motion.circle key="e2" cx="6.5" cy="-34" fill="#111827"
              initial={{ r: 0 }} animate={{ r: 3.2 }} exit={{ r: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.3 }} />
          )}
        </AnimatePresence>
        {/* sleepy eyelids drooping over the painted eyes */}
        <AnimatePresence>
          {sleeping && (
            <motion.g key="lids" initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.6 }}>
              {[-6.5, 6.5].map((cx) => (
                <g key={cx}>
                  <path d={`M${cx - 4.9} -34 A4.9 4.9 0 0 1 ${cx + 4.9} -34 Z`} fill="#fde7d4" />
                  <path d={`M${cx - 4.9} -34 Q${cx} -32 ${cx + 4.9} -34`} stroke="#1f2937" strokeWidth="1.3" fill="none" strokeLinecap="round" />
                </g>
              ))}
            </motion.g>
          )}
        </AnimatePresence>
        {/* mustache + mouth */}
        <path d="M-7 -26 Q-3 -29 0 -26 Q3 -29 7 -26" stroke="#111827" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        <path d="M-2.5 -23 Q0 -21.5 2.5 -23" stroke="#111827" strokeWidth="1.1" fill="none" strokeLinecap="round" />
        {/* nightcap */}
        <AnimatePresence>
          {sleeping && (
            <motion.g key="cap" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 200, damping: 16 }}>
              <path d="M-17 -47 Q-4 -76 26 -62 Q8 -60 17 -48 Q0 -53 -17 -47 Z" fill="#6366f1" />
              <path d="M-18 -47 Q0 -54 18 -48" stroke="#e0e7ff" strokeWidth="4" fill="none" strokeLinecap="round" />
              <circle cx="26" cy="-62" r="3.6" fill="#e0e7ff" />
            </motion.g>
          )}
        </AnimatePresence>
      </motion.g>
      {/* its own little z's */}
      {sleeping && [0, 1].map((i) => (
        <motion.text key={i} x={0} y={0} fontSize={7 + i * 2} fontWeight="700" fill="#e0e7ff"
          initial={{ opacity: 0, x: 22, y: -48 }}
          {...loop({ opacity: [0, 1, 0], x: [22, 28 + i * 3, 33 + i * 5], y: [-48, -58 - i * 4, -68 - i * 6] }, { duration: 3.4, delay: 0.8 + i * 1.5 })}>
          z
        </motion.text>
      ))}
    </g>
  )
}

