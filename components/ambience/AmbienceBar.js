'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Menu, Pause, Play, SkipBack, SkipForward, Sparkles, Volume1, Volume2, VolumeX, X, Power } from 'lucide-react'
import { useAmbience } from './AmbienceProvider'
import { Equalizer } from './AmbienceCard'

const fmt = (s) => {
  if (!s || !Number.isFinite(s)) return '0:00'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

const iconBtn = 'grid place-items-center rounded-full text-gray-600 hover:text-gray-900 hover:bg-gray-100 dark:text-gray-300 dark:hover:text-white dark:hover:bg-white/10 transition-colors active:scale-90'

// Fixed bottom player, shown once ambience playback has started
export default function AmbienceBar() {
  const amb = useAmbience()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef(null)

  // close the menu on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [menuOpen])

  if (!amb) return null
  const { tracks, index, track, playing, open, volume, muted, time, duration, loading, error,
    toggle, next, prev, playTrack, close, seek, setVolume, toggleMute } = amb

  const pct = duration ? (time / duration) * 100 : 0
  const volPct = (muted ? 0 : volume) * 100
  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  return (
    <>
    {/* In-flow spacer the height of the bar, so the last card can scroll fully above it */}
    {open && <div aria-hidden="true" className="h-28 sm:h-24 bg-[#f6f7fb] dark:bg-black" />}
    <AnimatePresence>
      {open && (
        <motion.div key="amb-bar" role="region" aria-label="Ambience player"
          initial={{ y: '110%' }} animate={{ y: 0 }} exit={{ y: '110%' }}
          transition={{ type: 'spring', stiffness: 260, damping: 30 }}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 dark:border-[#232323] bg-white/90 dark:bg-[#0c0c0c]/90 backdrop-blur-xl shadow-[0_-8px_30px_rgba(0,0,0,0.08)]">

          {/* Seek bar on the top edge, like YouTube Music */}
          <div className="relative -mt-2 px-0">
            <input type="range" min={0} max={duration || 0} step={0.1} value={time}
              onChange={(e) => seek(parseFloat(e.target.value))}
              aria-label="Seek" disabled={!duration}
              className="amb-range w-full block"
              style={{ '--amb-pct': `${pct}%`, '--amb-fill': track.to }} />
          </div>

          <div className="max-w-6xl mx-auto px-3 sm:px-6 pb-3 pt-1 sm:py-2.5 flex items-center gap-2 sm:gap-4">
            {/* Transport */}
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 order-3 sm:order-1">
              <button onClick={prev} aria-label="Previous track" className={`${iconBtn} w-9 h-9 hidden sm:grid`}>
                <SkipBack className="w-[18px] h-[18px] fill-current" />
              </button>
              <button onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}
                className="grid place-items-center w-11 h-11 rounded-full bg-gray-900 text-white dark:bg-white dark:text-black hover:scale-105 active:scale-95 transition-transform shadow-md">
                {loading && !playing ? <Loader2 className="w-5 h-5 animate-spin" />
                  : playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current translate-x-[1px]" />}
              </button>
              <button onClick={next} aria-label="Next track" className={`${iconBtn} w-9 h-9`}>
                <SkipForward className="w-[18px] h-[18px] fill-current" />
              </button>
              <span className="hidden md:inline ml-2 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                {fmt(time)} / {fmt(duration)}
              </span>
            </div>

            {/* Track info */}
            <div className="flex items-center gap-3 min-w-0 flex-1 order-1 sm:order-2 sm:justify-center">
              <motion.div key={index} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                className="shrink-0 w-11 h-11 rounded-lg grid place-items-center text-xl shadow-sm"
                style={{ background: `linear-gradient(135deg, ${track.from}, ${track.to})` }}>
                <span aria-hidden>{track.emoji}</span>
              </motion.div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm truncate">{track.title}</span>
                  {playing && <Equalizer active bars={3} className="text-indigo-500 h-3 shrink-0" />}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  {error ? <span className="text-red-500">{error}</span>
                    : <>Ambience · Track {index + 1} of {tracks.length} · on loop<span className="hidden lg:inline"> · Royalty-free</span></>}
                </div>
              </div>
            </div>

            {/* Volume + menu + close */}
            <div className="flex items-center gap-1 shrink-0 order-4 sm:order-3">
              <div className="hidden sm:flex items-center gap-1.5 mr-1">
                <button onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} className={`${iconBtn} w-9 h-9`}>
                  <VolIcon className="w-[18px] h-[18px]" />
                </button>
                <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                  aria-label="Volume" className="amb-range w-24"
                  style={{ '--amb-pct': `${volPct}%` }} />
              </div>

              <div className="relative" ref={menuRef}>
                <button onClick={() => setMenuOpen((v) => !v)} aria-label="Player menu" aria-expanded={menuOpen}
                  className={`${iconBtn} w-9 h-9 ${menuOpen ? 'bg-gray-100 dark:bg-white/10' : ''}`}>
                  <Menu className="w-[18px] h-[18px]" />
                </button>
                <AnimatePresence>
                  {menuOpen && (
                    <motion.div initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.97 }} transition={{ duration: 0.16 }}
                      className="absolute bottom-12 right-0 w-[min(20rem,calc(100vw-1.5rem))] origin-bottom-right rounded-2xl border border-gray-200 dark:border-[#262626] bg-white dark:bg-[#121212] shadow-2xl overflow-hidden">

                      {/* volume on mobile */}
                      <div className="sm:hidden flex items-center gap-2 px-4 pt-3 pb-2 border-b border-gray-100 dark:border-[#1f1f1f]">
                        <button onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} className={`${iconBtn} w-8 h-8`}>
                          <VolIcon className="w-4 h-4" />
                        </button>
                        <input type="range" min={0} max={1} step={0.01} value={muted ? 0 : volume}
                          onChange={(e) => setVolume(parseFloat(e.target.value))}
                          aria-label="Volume" className="amb-range flex-1" style={{ '--amb-pct': `${volPct}%` }} />
                      </div>

                      <div className="px-4 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Up next · loops forever</div>
                      <ul className="max-h-64 overflow-y-auto pb-1">
                        {tracks.map((t, i) => (
                          <li key={t.src}>
                            <button onClick={() => playTrack(i)}
                              className={`w-full flex items-center gap-3 px-4 py-2 text-left text-sm transition-colors hover:bg-gray-50 dark:hover:bg-white/5 ${i === index ? 'bg-indigo-50/70 dark:bg-indigo-500/10' : ''}`}>
                              <span className="w-8 h-8 rounded-md grid place-items-center text-base shrink-0"
                                style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}>{t.emoji}</span>
                              <span className={`flex-1 truncate ${i === index ? 'font-semibold text-indigo-600 dark:text-indigo-300' : ''}`}>{t.title}</span>
                              {i === index && playing && <Equalizer active bars={3} className="text-indigo-500 h-3" />}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="mx-4 mb-2 mt-1 flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-50 to-sky-50 dark:from-indigo-500/10 dark:to-sky-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" /> More soundscapes coming soon
                      </div>
                      <p className="px-4 pb-2.5 text-[11px] text-gray-400 dark:text-gray-500">
                        All audio is royalty-free and safe to play at work.
                      </p>
                      <button onClick={() => { setMenuOpen(false); close() }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-red-600 dark:text-red-400 border-t border-gray-100 dark:border-[#1f1f1f] hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors">
                        <Power className="w-4 h-4" /> Stop music & close player
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button onClick={close} aria-label="Close player" title="Stop & close" className={`${iconBtn} w-9 h-9`}>
                <X className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  )
}
