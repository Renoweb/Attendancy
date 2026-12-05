'use client'
import { motion } from 'framer-motion'
import { Headphones, Pause, Play, Repeat, Sparkles } from 'lucide-react'
import { useAmbience } from './AmbienceProvider'

// Animated equaliser bars (calm, not jumpy)
export function Equalizer({ active, className = '', bars = 4 }) {
  return (
    <span className={`inline-flex items-end gap-[3px] h-4 ${className}`} aria-hidden="true">
      {Array.from({ length: bars }).map((_, i) => (
        <motion.span key={i} className="w-[3px] rounded-full bg-current"
          initial={false}
          animate={active ? { height: ['30%', '100%', '45%', '80%', '30%'] } : { height: '30%' }}
          transition={active ? { duration: 1.6 + i * 0.25, repeat: Infinity, ease: 'easeInOut', delay: i * 0.15 } : { duration: 0.3 }}
        />
      ))}
    </span>
  )
}

// Dashboard banner that invites people to start the ambience playlist
export default function AmbienceCard() {
  const amb = useAmbience()
  if (!amb) return null
  const { tracks, track, playing, loading, toggle, open } = amb

  return (
    <section className="relative overflow-hidden rounded-2xl border border-indigo-200/60 dark:border-indigo-500/20 bg-gradient-to-br from-indigo-50 via-white to-sky-50 dark:from-[#0e0f1f] dark:via-[#0b0b12] dark:to-[#071521] shadow-sm">
      {/* soft drifting glows */}
      <motion.div aria-hidden className="absolute -top-16 -left-10 w-56 h-56 rounded-full bg-indigo-300/30 dark:bg-indigo-500/15 blur-3xl"
        animate={{ x: [0, 30, 0], y: [0, 12, 0] }} transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }} />
      <motion.div aria-hidden className="absolute -bottom-20 right-0 w-64 h-64 rounded-full bg-sky-300/30 dark:bg-sky-500/10 blur-3xl"
        animate={{ x: [0, -24, 0], y: [0, -10, 0] }} transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }} />

      <div className="relative flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 p-5 sm:p-6">
        <div className="flex items-start gap-4 min-w-0 flex-1">
          <div className="shrink-0 w-12 h-12 rounded-2xl grid place-items-center text-white shadow-lg shadow-indigo-500/25"
            style={{ background: `linear-gradient(135deg, ${track.from}, ${track.to})` }}>
            {playing ? <Equalizer active className="text-white" /> : <Headphones className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-semibold tracking-tight">Ambience for deep focus</h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Sparkles className="w-3 h-3" /> More soundscapes coming soon
              </span>
            </div>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              {playing
                ? <>Now playing <span className="font-medium text-gray-900 dark:text-gray-100">{track.emoji} {track.title}</span>. Breathe in, settle down, let the work flow.</>
                : 'Soft rain, quiet bamboo and slow light. Calm ASMR soundscapes to quiet the noise and keep you in the zone.'}
            </p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-500">
              <Repeat className="w-3.5 h-3.5" /> {tracks.length} tracks · plays on a gentle loop until you pause · all audio is royalty-free
            </p>
          </div>
        </div>

        <button onClick={toggle} disabled={loading && !playing}
          className="shrink-0 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 transition-all shadow-md shadow-indigo-600/25 disabled:opacity-70 w-full sm:w-auto">
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
          {playing ? 'Pause' : open ? 'Resume' : 'Play ambience'}
        </button>
      </div>
    </section>
  )
}
