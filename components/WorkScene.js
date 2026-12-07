'use client'
import { useEffect, useId, useRef, useState } from 'react'
import dayjs from 'dayjs'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { EyeOff, Sparkles, MapPin } from 'lucide-react'
import useWeather from '@/lib/useWeather'
import Daruma from './scenes/Daruma'

/*
 * WorkScene — a small animated Japanese-folklore scene that follows the
 * work-day state. The story is a Daruma wish doll: you paint one eye when you
 * set a goal (start work) and the second when it's achieved (log off).
 *
 *   DAY_START  → sunrise over Mt. Fuji, Daruma with blank eyes
 *   WORKING    → a little ninja runs, Daruma has one eye painted
 *   BREAK      → a tanuki sips matcha under falling sakura
 *   LOGGED_OFF → night, lantern glow, a fox sleeps, both eyes painted
 *
 * Everything is hand-drawn SVG (no external assets). Motion is disabled for
 * people who prefer reduced motion, and the scene can be hidden.
 */

const STORAGE_KEY = 'attendancy:work-scene'

const SKIES = {
  dawn: { top: '#8ec5ff', bottom: '#ffd3ad', fuji: '#6d7fb8', snow: '#ffffff', hills: '#7fb08a', ground: '#5d9466' },
  day: { top: '#5aa9f5', bottom: '#cde8ff', fuji: '#5b7fb5', snow: '#ffffff', hills: '#6fae7d', ground: '#4f8f5c' },
  sunset: { top: '#5b67c9', bottom: '#ffb27a', fuji: '#5c4f8f', snow: '#ffe1cc', hills: '#6a6a8f', ground: '#4b4a6e' },
  night: { top: '#0a1230', bottom: '#28396b', fuji: '#3a4a86', snow: '#c7d2fe', hills: '#1b2756', ground: '#111a3a' },
}

function skyPhase(state, hour) {
  if (state === 'LOGGED_OFF') return 'night'
  if (hour >= 5 && hour < 10) return 'dawn'
  if (hour >= 10 && hour < 16) return 'day'
  if (hour >= 16 && hour < 19) return 'sunset'
  return 'night'
}

function phraseFor(state, hour) {
  if (state === 'LOADING') return { jp: '少々お待ちを', romaji: 'Shōshō', meaning: 'Checking your status…' }
  if (state === 'WORKING') return { jp: '頑張って！', romaji: 'Ganbatte', meaning: 'Keep going, you’ve got this' }
  if (state === 'BREAK') return { jp: '一休み', romaji: 'Hitoyasumi', meaning: 'Take a breather, the tea is ready' }
  if (state === 'LOGGED_OFF') return { jp: 'お疲れ様でした', romaji: 'Otsukaresama', meaning: 'Great work today, rest well' }
  if (hour < 12) return { jp: 'おはよう', romaji: 'Ohayō', meaning: 'Start work to paint Daruma’s first eye' }
  if (hour < 18) return { jp: 'こんにちは', romaji: 'Konnichiwa', meaning: 'Start work to paint Daruma’s first eye' }
  return { jp: 'こんばんは', romaji: 'Konbanwa', meaning: 'Start work to paint Daruma’s first eye' }
}

export default function WorkScene({ state, status, totalSeconds = 0 }) {
  const reduce = useReducedMotion()
  const uid = useId().replace(/:/g, '')
  const [hidden, setHidden] = useState(false)
  const [hour, setHour] = useState(dayjs().hour())
  const [burst, setBurst] = useState(null) // milestone hours being celebrated
  const prevHours = useRef(null)
  const { status: wStatus, weather, requestLocation } = useWeather()
  const [showLocHelp, setShowLocHelp] = useState(false)
  const wKind = wStatus === 'ok' ? weather.kind : null
  const hideSun = wKind === 'rain' || wKind === 'storm' || wKind === 'snow' || weather?.code === 3 || wKind === 'fog'

  useEffect(() => {
    setHidden(localStorage.getItem(STORAGE_KEY) === 'off')
    const id = setInterval(() => setHour(dayjs().hour()), 60_000)
    return () => clearInterval(id)
  }, [])

  const toggle = (off) => {
    setHidden(off)
    localStorage.setItem(STORAGE_KEY, off ? 'off' : 'on')
  }

  // Celebrate crossing 4h and 8h (only live crossings, not on page load)
  useEffect(() => {
    const h = Math.floor(totalSeconds / 3600)
    if (prevHours.current !== null && h > prevHours.current && (h === 4 || h === 8)) {
      setBurst(h)
      setTimeout(() => setBurst(null), 4500)
    }
    prevHours.current = h
  }, [totalSeconds])

  const phase = skyPhase(state, hour)
  const sky = SKIES[phase]
  const phrase = phraseFor(state, hour)
  const eyes = state === 'DAY_START' ? 0 : state === 'LOGGED_OFF' ? 2 : 1

  // Loop helper: no infinite motion when the user prefers reduced motion
  const loop = (animate, transition) =>
    reduce ? {} : { animate, transition: { repeat: Infinity, ease: 'easeInOut', ...transition } }

  const header = (onScene) => (
    <div className="flex items-start justify-between gap-3">
      <div className={onScene ? 'px-3 py-1.5 rounded-xl bg-black/25 backdrop-blur-md text-white' : ''}>
        <div className={`text-xs font-medium ${onScene ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'}`}>Today</div>
        <div className="text-base sm:text-lg font-semibold tracking-tight leading-tight">{dayjs().format('dddd, MMM D')}</div>
        <WeatherLine status={wStatus} weather={weather} onScene={onScene}
          onEnable={() => { setShowLocHelp(true); requestLocation() }}
          showHelp={showLocHelp && wStatus === 'denied'} />
      </div>
      <div className="flex items-center gap-1.5">
        <span className={`inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full ${onScene ? 'bg-black/25 backdrop-blur-md text-white' : status.pill}`}>
          <span className="relative flex w-2 h-2">
            {status.pulse && <span className={`absolute inset-0 rounded-full ${status.dot} animate-ping opacity-75`} />}
            <span className={`relative w-2 h-2 rounded-full ${status.dot}`} />
          </span>
          {status.label}
        </span>
        {onScene ? (
          <button onClick={() => toggle(true)} title="Hide scene" aria-label="Hide scene"
            className="p-1.5 rounded-full bg-black/25 backdrop-blur-md text-white/80 hover:text-white transition-colors">
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button onClick={() => toggle(false)} title="Show scene" aria-label="Show scene"
            className="p-1.5 rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-[#1a1a1a] transition-colors">
            <Sparkles className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )

  if (hidden) return <div className="px-6 sm:px-7 pt-6 sm:pt-7">{header(false)}</div>

  return (
    <motion.div className="relative h-[250px] sm:h-[180px] overflow-hidden select-none"
      initial={false} animate={{ backgroundColor: sky.top }} transition={{ duration: 1.2 }}>
      {/* On mobile the drawing sits in the lower 170px and the open sky above
          (same colour as the gradient's top) gives the date/weather chip room. */}
      <svg viewBox="0 0 600 170" preserveAspectRatio="xMidYMax slice" className="absolute inset-x-0 bottom-0 w-full h-[170px] sm:top-0 sm:h-full" aria-hidden="true">
        <defs>
          <linearGradient id={`ws-sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <motion.stop offset="0%" initial={false} animate={{ stopColor: sky.top }} transition={{ duration: 1.2 }} />
            <motion.stop offset="100%" initial={false} animate={{ stopColor: sky.bottom }} transition={{ duration: 1.2 }} />
          </linearGradient>
          <radialGradient id={`ws-glow-${uid}`}>
            <stop offset="0%" stopColor="#ffd166" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#ffd166" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`ws-lantern-${uid}`}>
            <stop offset="0%" stopColor="#ffb347" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#ffb347" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Sky */}
        <rect width="600" height="170" fill={`url(#ws-sky-${uid})`} />

        {/* Sun / moon / stars */}
        {phase === 'night' ? (
          <g>
            {STARS.map((s, i) => (
              <motion.circle key={i} cx={s[0]} cy={s[1]} r={s[2]} fill="#fff"
                initial={{ opacity: 0.4 }}
                {...loop({ opacity: [0.2, 1, 0.2] }, { duration: 2 + (i % 4), delay: i * 0.3 })} />
            ))}
            <g transform="translate(410 40)">
              <circle r="26" fill={`url(#ws-glow-${uid})`} opacity="0.35" />
              <mask id={`ws-moon-${uid}`}>
                <circle r="13" fill="#fff" />
                <circle r="11" cx="6" cy="-4" fill="#000" />
              </mask>
              <circle r="13" fill="#fef3c7" mask={`url(#ws-moon-${uid})`} />
            </g>
          </g>
        ) : hideSun ? null : (
          <motion.g
            initial={state === 'DAY_START' && !reduce ? { y: 50 } : { y: 0 }}
            animate={{ y: 0 }}
            transition={{ duration: 2.5, ease: 'easeOut' }}>
            <circle cx={SUN[phase].x} cy={SUN[phase].y} r="34" fill={`url(#ws-glow-${uid})`} />
            <circle cx={SUN[phase].x} cy={SUN[phase].y} r="15" fill={phase === 'sunset' ? '#ff9f5a' : '#ffd166'} />
          </motion.g>
        )}

        {/* Clouds (not at night) */}
        {phase !== 'night' && (
          <>
            <motion.g opacity="0.85" initial={{ x: 0 }}
              {...loop({ x: [0, -40, 0] }, { duration: state === 'WORKING' ? 10 : 26 })}>
              <Cloud x={380} y={30} s={1} />
            </motion.g>
            <motion.g opacity="0.7" initial={{ x: 0 }}
              {...loop({ x: [0, 30, 0] }, { duration: state === 'WORKING' ? 12 : 30 })}>
              <Cloud x={60} y={44} s={0.7} />
            </motion.g>
          </>
        )}

        {(wKind === 'cloudy' || wKind === 'rain' || wKind === 'storm') && (
          <g opacity={wKind === 'cloudy' ? 0.9 : 0.75}>
            <motion.g initial={{ x: 0 }} {...loop({ x: [0, 25, 0] }, { duration: 20 })}>
              <Cloud x={230} y={22} s={1.2} tint={wKind === 'cloudy' ? '#fff' : '#9ca3af'} />
            </motion.g>
            <motion.g initial={{ x: 0 }} {...loop({ x: [0, -25, 0] }, { duration: 24 })}>
              <Cloud x={500} y={52} s={0.9} tint={wKind === 'cloudy' ? '#f1f5f9' : '#94a3b8'} />
            </motion.g>
            <motion.g initial={{ x: 0 }} {...loop({ x: [0, 20, 0] }, { duration: 18 })}>
              <Cloud x={130} y={30} s={1} tint={wKind === 'cloudy' ? '#f8fafc' : '#9ca3af'} />
            </motion.g>
          </g>
        )}

        {/* Mt. Fuji */}
        <motion.path d="M-10 170 L120 74 Q150 56 180 74 L320 170 Z" initial={false} animate={{ fill: sky.fuji }} transition={{ duration: 1.2 }} />
        <path d="M120 74 Q150 56 180 74 L170 84 L160 78 L150 88 L140 78 L130 84 Z" fill={sky.snow} />

        {/* Hills + ground */}
        <motion.path d="M0 170 L0 136 Q90 118 190 132 T380 128 T600 124 L600 170 Z" initial={false} animate={{ fill: sky.hills }} transition={{ duration: 1.2 }} />
        <motion.rect y="150" width="600" height="20" initial={false} animate={{ fill: sky.ground }} transition={{ duration: 1.2 }} />

        {/* Pagoda silhouette + lantern at night */}
        {phase === 'night' && <Pagoda x={232} />}

        {/* Scene characters */}
        <AnimatePresence mode="wait">
          <motion.g key={state}
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.4 }}>
            {state === 'DAY_START' && <Birds loop={loop} />}
            {state === 'WORKING' && <Ninja loop={loop} />}
            {state === 'BREAK' && <Tanuki loop={loop} />}
            {state === 'LOGGED_OFF' && <SleepingFox loop={loop} glowId={`ws-lantern-${uid}`} />}
          </motion.g>
        </AnimatePresence>

        {/* Daruma — the wish doll */}
        <Daruma x={470} y={152} eyes={eyes} loop={loop} night={phase === 'night'} sleeping={state === 'LOGGED_OFF'} />

        {/* Live weather effects */}
        {(wKind === 'rain' || wKind === 'storm') && <rect width="600" height="170" fill="#1e293b" opacity="0.18" />}
        {(wKind === 'rain' || wKind === 'storm') && !reduce && RAIN.map((r, i) => (
          <motion.line key={i} x1="0" y1="0" x2="-4" y2="10" stroke="#e0f2fe" strokeWidth="1.2" strokeLinecap="round" opacity="0.7"
            initial={{ x: r.x, y: -20 }}
            animate={{ x: [r.x, r.x - 40], y: [-20, 180] }}
            transition={{ duration: r.d, delay: r.delay, repeat: Infinity, ease: 'linear' }} />
        ))}
        {wKind === 'storm' && !reduce && (
          <motion.rect width="600" height="170" fill="#fff"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0, 0.55, 0, 0.35, 0] }}
            transition={{ duration: 6, times: [0, 0.8, 0.82, 0.85, 0.87, 0.9], repeat: Infinity }} />
        )}
        {wKind === 'snow' && !reduce && SNOW.map((f, i) => (
          <motion.circle key={i} r={f.r} fill="#fff" opacity="0.9"
            initial={{ x: f.x, y: -10 }}
            animate={{ x: [f.x, f.x + 12, f.x - 6], y: [-10, 80, 180] }}
            transition={{ duration: f.d, delay: f.delay, repeat: Infinity, ease: 'linear' }} />
        ))}
        {wKind === 'fog' && [0, 1, 2].map((i) => (
          <motion.rect key={i} x="-100" y={70 + i * 28} width="800" height="22" rx="11" fill="#fff" opacity={0.22 - i * 0.04}
            initial={{ x: 0 }} {...loop({ x: [0, i % 2 ? 40 : -40, 0] }, { duration: 14 + i * 3 })} />
        ))}

        {/* Falling sakura on breaks */}
        {state === 'BREAK' && !reduce && PETALS.map((p, i) => (
          <motion.ellipse key={i} rx="3" ry="2" fill="#f9a8d4"
            initial={{ x: p.x, y: -10, rotate: 0, opacity: 0.9 }}
            animate={{ x: [p.x, p.x - 30, p.x - 60], y: [-10, 80, 180], rotate: [0, 180, 360] }}
            transition={{ duration: p.d, delay: p.delay, repeat: Infinity, ease: 'linear' }} />
        ))}
      </svg>

      {/* Milestone burst */}
      <AnimatePresence>
        {burst && (
          <motion.div className="absolute inset-0 pointer-events-none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <svg viewBox="0 0 600 170" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 w-full h-full">
              {Array.from({ length: 22 }).map((_, i) => {
                const a = (i / 22) * Math.PI * 2
                return (
                  <motion.ellipse key={i} rx="5" ry="3.2" fill={i % 2 ? '#fbcfe8' : '#f472b6'}
                    initial={{ x: 300, y: 85, opacity: 1, rotate: 0 }}
                    animate={{ x: 300 + Math.cos(a) * 260, y: 85 + Math.sin(a) * 110, opacity: 0, rotate: 270 }}
                    transition={{ duration: 2.2, ease: 'easeOut', delay: (i % 3) * 0.08 }} />
                )
              })}
            </svg>
            <motion.div initial={{ scale: 0.8, y: 10 }} animate={{ scale: 1, y: 0 }}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-4 py-2 rounded-2xl bg-white/90 dark:bg-black/70 backdrop-blur text-center shadow-xl">
              <div className="text-lg font-bold text-pink-600 dark:text-pink-400">🌸 {burst} hours! すごい!</div>
              <div className="text-xs text-gray-600 dark:text-gray-300">Sugoi — amazing focus today</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dims the bright sky slightly in dark mode */}
      <div className="absolute inset-0 pointer-events-none dark:bg-black/20" />

      {/* Overlays */}
      <div className="absolute inset-x-0 top-0 p-4 sm:p-5">{header(true)}</div>
      <AnimatePresence mode="wait">
        <motion.div key={phrase.romaji}
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }}
          className="absolute left-4 sm:left-5 bottom-3 max-w-[60%] px-3 py-1.5 rounded-xl bg-black/30 backdrop-blur-md text-white">
          <div className="text-sm font-semibold leading-tight">
            {phrase.jp} <span className="font-medium text-white/80">{phrase.romaji}</span>
          </div>
          <div className="text-[11px] text-white/75 leading-tight truncate">{phrase.meaning}</div>
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/* Weather line inside the date chip                                    */
/* ------------------------------------------------------------------ */
function WeatherLine({ status, weather, onScene, onEnable, showHelp }) {
  const muted = onScene ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'
  if (status === 'loading') {
    return <div className={`mt-0.5 text-[11px] ${muted} animate-pulse`}>Getting weather…</div>
  }
  if (status === 'ok' && weather) {
    return (
      <div className={`mt-0.5 text-xs font-medium ${onScene ? 'text-white' : 'text-gray-700 dark:text-gray-200'} flex items-center gap-1 flex-wrap`}>
        <span>{weather.emoji} {weather.temp}°C</span>
        <span className={muted}>· {weather.label}</span>
        {weather.city && (
          <span className={`inline-flex items-center gap-0.5 ${muted}`}>· <MapPin className="w-3 h-3" />{weather.city}</span>
        )}
      </div>
    )
  }
  // denied / unsupported / error
  return (
    <div className="mt-0.5 max-w-[240px]">
      <div className={`text-[11px] ${muted}`}>Weather info unavailable</div>
      {status !== 'unsupported' && (
        <button onClick={onEnable}
          className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 ${onScene ? 'text-white decoration-white/50 hover:decoration-white' : 'text-blue-600 dark:text-blue-400'}`}>
          <MapPin className="w-3 h-3" />
          {status === 'error' ? 'Try again' : 'Enable location to see the weather'}
        </button>
      )}
      {showHelp && (
        <div className={`mt-1 text-[11px] leading-snug ${muted}`}>
          Your browser won’t ask again because location was blocked or the popup was closed earlier.
          Click the 🔒 / ⓘ icon left of the website address, set <b>Location</b> to <b>Allow</b>, then reload the page.
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Static data                                                          */
/* ------------------------------------------------------------------ */
const SUN = { dawn: { x: 290, y: 64 }, day: { x: 300, y: 38 }, sunset: { x: 255, y: 82 } }
const STARS = [[40, 20, 1.2], [95, 48, 0.9], [200, 22, 1.3], [270, 50, 0.8], [330, 18, 1.1], [395, 42, 1], [445, 16, 0.9], [575, 70, 1.2], [560, 14, 0.8], [140, 12, 0.9]]
const RAIN = Array.from({ length: 34 }, (_, i) => ({ x: (i * 53) % 640, d: 0.7 + (i % 5) * 0.12, delay: (i % 9) * 0.11 }))
const SNOW = Array.from({ length: 26 }, (_, i) => ({ x: (i * 61) % 620, r: 1.2 + (i % 3) * 0.7, d: 6 + (i % 5), delay: (i % 7) * 0.8 }))
const PETALS = [
  { x: 120, d: 7, delay: 0 }, { x: 260, d: 8, delay: 1.2 }, { x: 400, d: 6.5, delay: 2.1 },
  { x: 520, d: 7.5, delay: 0.6 }, { x: 330, d: 9, delay: 3 }, { x: 610, d: 8, delay: 1.8 }, { x: 200, d: 7.2, delay: 4 },
]

/* ------------------------------------------------------------------ */
/* Pieces                                                               */
/* ------------------------------------------------------------------ */
function Cloud({ x, y, s, tint = '#fff' }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={tint}>
      <ellipse cx="0" cy="8" rx="30" ry="9" />
      <circle cx="-10" cy="2" r="10" />
      <circle cx="8" cy="-1" r="13" />
      <circle cx="24" cy="5" r="8" />
    </g>
  )
}

function Birds({ loop }) {
  return (
    <motion.g initial={{ x: 0 }} {...loop({ x: [0, 60, 0], y: [0, -6, 0] }, { duration: 9 })}>
      {[[280, 70], [300, 62], [318, 74]].map(([bx, by], i) => (
        <motion.path key={i} d={`M${bx - 6} ${by} Q${bx - 3} ${by - 4} ${bx} ${by} Q${bx + 3} ${by - 4} ${bx + 6} ${by}`}
          stroke="#1f2937" strokeWidth="1.4" fill="none" strokeLinecap="round"
          {...loop({ scaleY: [1, 0.4, 1] }, { duration: 0.6, delay: i * 0.15 })} />
      ))}
    </motion.g>
  )
}

function Ninja({ loop }) {
  // Speed lines + running body
  return (
    <g>
      {/* ground dashes scrolling left to sell the motion */}
      <motion.g initial={{ x: 0 }} {...loop({ x: [0, -60] }, { duration: 0.6, ease: 'linear' })}>
        {Array.from({ length: 14 }).map((_, i) => (
          <rect key={i} x={i * 60} y="158" width="22" height="2" rx="1" fill="#fff" opacity="0.25" />
        ))}
      </motion.g>
      {[0, 1, 2].map((i) => (
        <motion.rect key={i} y={118 + i * 9} width="26" height="2" rx="1" fill="#fff" opacity="0.5"
          {...loop({ x: [262, 226], opacity: [0.6, 0] }, { duration: 0.5, delay: i * 0.15, ease: 'linear' })} />
      ))}

      <motion.g initial={{ y: 0 }} {...loop({ y: [0, -4, 0] }, { duration: 0.32 })}>
        <g transform="translate(310 150)">
          {/* back leg */}
          <motion.g style={{ originX: 0.5, originY: 0 }} {...loop({ rotate: [35, -35, 35] }, { duration: 0.32, ease: 'linear' })}>
            <rect x="-2.5" y="-17" width="5" height="16" rx="2.5" fill="#0f172a" />
          </motion.g>
          {/* back arm */}
          <motion.g style={{ originX: 0.5, originY: 0 }} {...loop({ rotate: [-40, 40, -40] }, { duration: 0.32, ease: 'linear' })}>
            <rect x="-2" y="-31" width="4" height="13" rx="2" fill="#0f172a" />
          </motion.g>
          {/* torso, leaning forward */}
          <g transform="rotate(12 0 -24)">
            <rect x="-7" y="-34" width="14" height="19" rx="6" fill="#1e293b" />
            <rect x="-7" y="-22" width="14" height="3" fill="#dc2626" />
          </g>
          {/* front leg */}
          <motion.g style={{ originX: 0.5, originY: 0 }} {...loop({ rotate: [-35, 35, -35] }, { duration: 0.32, ease: 'linear' })}>
            <rect x="-2.5" y="-17" width="5" height="16" rx="2.5" fill="#1e293b" />
          </motion.g>
          {/* front arm with scroll */}
          <motion.g style={{ originX: 0.3, originY: 0 }} {...loop({ rotate: [40, -40, 40] }, { duration: 0.32, ease: 'linear' })}>
            <rect x="0" y="-31" width="4" height="13" rx="2" fill="#1e293b" />
            <rect x="-1" y="-20" width="8" height="4" rx="2" fill="#fde68a" />
          </motion.g>
          {/* head */}
          <g transform="translate(4 -42)">
            <circle r="8.5" fill="#1e293b" />
            <rect x="-4" y="-3" width="12" height="5" rx="2.5" fill="#fde7d4" />
            <circle cx="0" cy="-0.5" r="1.1" fill="#111827" />
            <circle cx="5" cy="-0.5" r="1.1" fill="#111827" />
            {/* headband + fluttering tails */}
            <rect x="-8.5" y="-6" width="17" height="2.6" fill="#dc2626" />
            <motion.path d="M-8 -5 Q-16 -9 -22 -5" stroke="#dc2626" strokeWidth="2.4" fill="none" strokeLinecap="round"
              {...loop({ d: ['M-8 -5 Q-16 -9 -22 -5', 'M-8 -5 Q-16 -1 -22 -7', 'M-8 -5 Q-16 -9 -22 -5'] }, { duration: 0.35 })} />
            <motion.path d="M-8 -4 Q-15 -3 -20 1" stroke="#ef4444" strokeWidth="2" fill="none" strokeLinecap="round"
              {...loop({ d: ['M-8 -4 Q-15 -3 -20 1', 'M-8 -4 Q-15 -7 -20 -3', 'M-8 -4 Q-15 -3 -20 1'] }, { duration: 0.35, delay: 0.1 })} />
          </g>
        </g>
      </motion.g>
    </g>
  )
}

function Tanuki({ loop }) {
  return (
    <g transform="translate(320 151)">
      <ellipse cx="0" cy="0" rx="26" ry="4" fill="#000" opacity="0.18" />
      {/* tail */}
      <motion.g style={{ originX: 0, originY: 0.6 }} {...loop({ rotate: [-6, 6, -6] }, { duration: 2.4 })}>
        <ellipse cx="22" cy="-10" rx="9" ry="6" fill="#8b5e3c" />
        <rect x="18" y="-15" width="3" height="10" rx="1.5" fill="#5b3a22" />
        <rect x="24" y="-15" width="3" height="10" rx="1.5" fill="#5b3a22" />
      </motion.g>
      {/* body */}
      <ellipse cx="0" cy="-15" rx="17" ry="16" fill="#9a6b45" />
      <ellipse cx="0" cy="-11" rx="10" ry="10" fill="#e8cba8" />
      {/* teapot */}
      <g transform="translate(-36 -2)">
        <ellipse cx="0" cy="-7" rx="9" ry="7" fill="#365314" />
        <rect x="-4" y="-16" width="8" height="3" rx="1.5" fill="#3f6212" />
        <path d="M8 -9 L14 -13" stroke="#365314" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      {/* head (gentle sip nod) */}
      <motion.g style={{ originX: 0.5, originY: 1 }} {...loop({ rotate: [0, -6, 0, 0] }, { duration: 4, times: [0, 0.35, 0.6, 1] })}>
        <g transform="translate(0 -36)">
          <circle cx="-9" cy="-9" r="4" fill="#5b3a22" />
          <circle cx="9" cy="-9" r="4" fill="#5b3a22" />
          <circle r="12" fill="#a8774f" />
          {/* raccoon mask */}
          <path d="M-11 0 Q-6 -6 0 -1 Q6 -6 11 0 Q6 4 0 2 Q-6 4 -11 0 Z" fill="#4a2f1b" />
          <path d="M-7 -1 Q-5 -3 -3 -1" stroke="#fff" strokeWidth="1.1" fill="none" strokeLinecap="round" />
          <path d="M3 -1 Q5 -3 7 -1" stroke="#fff" strokeWidth="1.1" fill="none" strokeLinecap="round" />
          <ellipse cx="0" cy="5" rx="5" ry="3.5" fill="#e8cba8" />
          <circle cx="0" cy="3.5" r="1.4" fill="#1f2937" />
          <circle cx="-7" cy="5" r="1.8" fill="#f9a8d4" opacity="0.7" />
          <circle cx="7" cy="5" r="1.8" fill="#f9a8d4" opacity="0.7" />
        </g>
      </motion.g>
      {/* paws + matcha cup, lifting to sip */}
      <motion.g {...loop({ y: [0, -6, 0, 0] }, { duration: 4, times: [0, 0.35, 0.6, 1] })}>
        <g transform="translate(0 -22)">
          <path d="M-7 4 L-6 -4 L6 -4 L7 4 Z" fill="#f5f5f4" />
          <rect x="-6" y="-4" width="12" height="2.5" fill="#65a30d" />
          <circle cx="-9" cy="1" r="3.5" fill="#5b3a22" />
          <circle cx="9" cy="1" r="3.5" fill="#5b3a22" />
          {/* steam */}
          {[-3, 1, 4].map((sx, i) => (
            <motion.path key={i} d={`M${sx} -7 Q${sx - 3} -12 ${sx} -16 Q${sx + 3} -20 ${sx} -24`}
              stroke="#fff" strokeWidth="1.4" fill="none" strokeLinecap="round"
              initial={{ opacity: 0 }}
              {...loop({ opacity: [0, 0.8, 0], y: [2, -6, -12] }, { duration: 2.4, delay: i * 0.6 })} />
          ))}
        </g>
      </motion.g>
    </g>
  )
}

function SleepingFox({ loop, glowId }) {
  return (
    <g transform="translate(330 151)">
      <ellipse cx="0" cy="0" rx="30" ry="4" fill="#000" opacity="0.25" />
      {/* lantern */}
      <g transform="translate(-64 -42)">
        <line x1="0" y1="-30" x2="0" y2="-12" stroke="#78350f" strokeWidth="1.2" />
        <motion.circle r="22" fill={`url(#${glowId})`} {...loop({ opacity: [0.5, 0.9, 0.5] }, { duration: 3 })} />
        <ellipse rx="9" ry="12" fill="#f97316" />
        <path d="M-9 -4 H9 M-9 4 H9" stroke="#c2410c" strokeWidth="1" />
        <rect x="-5" y="-14" width="10" height="3" rx="1" fill="#292524" />
        <rect x="-5" y="11" width="10" height="3" rx="1" fill="#292524" />
      </g>
      {/* breathing fox, curled up */}
      <motion.g style={{ originX: 0.5, originY: 1 }} {...loop({ scaleY: [1, 1.05, 1] }, { duration: 3.2 })}>
        <ellipse cx="2" cy="-11" rx="24" ry="12" fill="#f97316" />
        {/* tail wrapped around */}
        <path d="M24 -8 Q30 4 6 2 Q-14 2 -22 -4" stroke="#fb923c" strokeWidth="10" fill="none" strokeLinecap="round" />
        <circle cx="-23" cy="-4" r="5" fill="#fff7ed" />
        {/* head resting */}
        <g transform="translate(-14 -14)">
          <path d="M-6 -8 L-3 -17 L1 -9 Z" fill="#ea580c" />
          <path d="M4 -8 L8 -16 L10 -7 Z" fill="#ea580c" />
          <ellipse cx="1" cy="-3" rx="10" ry="8" fill="#fb923c" />
          <path d="M-9 0 Q-4 6 4 3 L-2 -1 Z" fill="#fff7ed" />
          <path d="M-4 -4 Q-2 -2 0 -4" stroke="#7c2d12" strokeWidth="1.2" fill="none" strokeLinecap="round" />
          <path d="M3 -4 Q5 -2 7 -4" stroke="#7c2d12" strokeWidth="1.2" fill="none" strokeLinecap="round" />
          <circle cx="-9" cy="1" r="1.3" fill="#1f2937" />
        </g>
      </motion.g>
      {/* z z z */}
      {[0, 1, 2].map((i) => (
        <motion.text key={i} x={-4} y={-30} fontSize={9 + i * 2} fontWeight="700" fill="#e0e7ff"
          initial={{ opacity: 0 }}
          {...loop({ opacity: [0, 1, 0], x: [0, 10 + i * 4, 18 + i * 6], y: [0, -14 - i * 6, -28 - i * 8] }, { duration: 3.6, delay: i * 1.2 })}>
          z
        </motion.text>
      ))}
    </g>
  )
}

function Pagoda({ x }) {
  return (
    <g transform={`translate(${x} 150)`} fill="#0b1229">
      <rect x="-3" y="-62" width="6" height="10" />
      <path d="M-14 -50 L14 -50 L10 -54 L-10 -54 Z" />
      <rect x="-8" y="-50" width="16" height="10" />
      <path d="M-18 -38 L18 -38 L13 -42 L-13 -42 Z" />
      <rect x="-10" y="-38" width="20" height="12" />
      <path d="M-22 -24 L22 -24 L16 -28 L-16 -28 Z" />
      <rect x="-12" y="-24" width="24" height="24" />
      <rect x="-3" y="-14" width="6" height="14" fill="#fbbf24" opacity="0.7" />
      <rect x="-8" y="-36" width="4" height="5" fill="#fbbf24" opacity="0.5" />
    </g>
  )
}
