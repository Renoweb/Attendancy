'use client'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

/*
 * AmbienceProvider — one shared audio player for the dashboard.
 *
 * Plays the playlist in order and loops back to the first track after the
 * last one, until the user pauses or closes the player. Nothing persists the
 * playback itself: closing the tab/browser stops it. Only the volume and the
 * last track are remembered in localStorage.
 *
 * To add a track, append it to TRACKS.
 */

export const TRACKS = [
  { title: 'Cloud Hush', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478637/cloud-hush.mp3', emoji: '☁️', from: '#64748b', to: '#a5b4fc' },
  { title: 'Velvet Rain', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478637/velvet-rain.mp3', emoji: '🌧️', from: '#1e3a8a', to: '#60a5fa' },
  { title: 'Whispering Bamboo', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478636/whispering-bamboo.mp3', emoji: '🎋', from: '#14532d', to: '#4ade80' },
  { title: 'Glass Petals', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478635/glass-petals.mp3', emoji: '🌸', from: '#9d174d', to: '#f9a8d4' },
  { title: 'Aurora Drift', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478635/aurora-drift.mp3', emoji: '🌌', from: '#312e81', to: '#2dd4bf' },
  { title: 'Warm Candlelight', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478635/warm-candlelight.mp3', emoji: '🕯️', from: '#7c2d12', to: '#fbbf24' },
  { title: 'Silk Current', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478635/silk-current.mp3', emoji: '🌊', from: '#0c4a6e', to: '#67e8f9' },
  { title: 'Paper Garden', src: 'https://res.cloudinary.com/wljcdcur/video/upload/v1796478635/paper-garden.mp3', emoji: '🍃', from: '#3f6212', to: '#d9f99d' },
]

const VOL_KEY = 'attendancy:ambience-volume'
const TRACK_KEY = 'attendancy:ambience-track'

const AmbienceContext = createContext(null)
export const useAmbience = () => useContext(AmbienceContext)

export default function AmbienceProvider({ children }) {
  const audioRef = useRef(null)
  const failures = useRef(0) // stop skipping if every track fails to load

  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false) // bottom bar visible
  const [volume, setVolumeState] = useState(0.6)
  const [muted, setMuted] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Create the audio element once (client only)
  useEffect(() => {
    const a = new Audio()
    a.preload = 'auto'
    audioRef.current = a
    const savedVol = parseFloat(localStorage.getItem(VOL_KEY))
    if (!Number.isNaN(savedVol)) { a.volume = savedVol; setVolumeState(savedVol) } else a.volume = 0.6
    const savedTrack = parseInt(localStorage.getItem(TRACK_KEY), 10)
    if (savedTrack >= 0 && savedTrack < TRACKS.length) setIndex(savedTrack)
    return () => { a.pause(); a.src = '' }
  }, [])

  const load = useCallback((i, autoplay) => {
    const a = audioRef.current
    if (!a) return
    setIndex(i)
    localStorage.setItem(TRACK_KEY, String(i))
    setTime(0); setDuration(0); setError(null)
    a.src = TRACKS[i].src
    if (autoplay) {
      setLoading(true)
      a.play().then(() => { setPlaying(true); failures.current = 0 }).catch((e) => {
        if (e?.name !== 'AbortError') { setPlaying(false); setError('Couldn’t start playback') }
      }).finally(() => setLoading(false))
    }
  }, [])

  const next = useCallback(() => load((index + 1) % TRACKS.length, true), [index, load])
  const prev = useCallback(() => {
    const a = audioRef.current
    // Like most players: restart the track if we're more than 3s in
    if (a && a.currentTime > 3) { a.currentTime = 0; return }
    load((index - 1 + TRACKS.length) % TRACKS.length, true)
  }, [index, load])

  // Audio events: progress, auto-advance with wrap-around, error skipping
  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    const onTime = () => setTime(a.currentTime)
    const onMeta = () => setDuration(a.duration || 0)
    const onEnded = () => next() // last → first is handled by the modulo
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onWaiting = () => setLoading(true)
    const onPlaying = () => setLoading(false)
    const onError = () => {
      failures.current += 1
      if (failures.current >= TRACKS.length) { setPlaying(false); setError('Tracks are unavailable right now'); return }
      next()
    }
    a.addEventListener('timeupdate', onTime)
    a.addEventListener('loadedmetadata', onMeta)
    a.addEventListener('ended', onEnded)
    a.addEventListener('play', onPlay)
    a.addEventListener('pause', onPause)
    a.addEventListener('waiting', onWaiting)
    a.addEventListener('playing', onPlaying)
    a.addEventListener('error', onError)
    return () => {
      a.removeEventListener('timeupdate', onTime)
      a.removeEventListener('loadedmetadata', onMeta)
      a.removeEventListener('ended', onEnded)
      a.removeEventListener('play', onPlay)
      a.removeEventListener('pause', onPause)
      a.removeEventListener('waiting', onWaiting)
      a.removeEventListener('playing', onPlaying)
      a.removeEventListener('error', onError)
    }
  }, [next])

  const play = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    setOpen(true)
    if (!a.src) { load(index, true); return }
    setLoading(true)
    a.play().catch(() => setError('Couldn’t start playback')).finally(() => setLoading(false))
  }, [index, load])

  const pause = useCallback(() => audioRef.current?.pause(), [])
  const toggle = useCallback(() => (playing ? pause() : play()), [playing, pause, play])
  const playTrack = useCallback((i) => { setOpen(true); load(i, true) }, [load])

  // Close = stop playback and remove the bar
  const close = useCallback(() => {
    const a = audioRef.current
    if (a) { a.pause(); a.currentTime = 0 }
    setOpen(false)
  }, [])

  const seek = useCallback((t) => { const a = audioRef.current; if (a && duration) a.currentTime = t }, [duration])

  const setVolume = useCallback((v) => {
    const a = audioRef.current
    setVolumeState(v)
    localStorage.setItem(VOL_KEY, String(v))
    if (a) { a.volume = v; if (v > 0 && a.muted) { a.muted = false; setMuted(false) } }
  }, [])
  const toggleMute = useCallback(() => {
    const a = audioRef.current
    if (!a) return
    a.muted = !a.muted
    setMuted(a.muted)
  }, [])

  // Lock-screen / media-key controls
  useEffect(() => {
    if (!('mediaSession' in navigator) || !open) return
    const t = TRACKS[index]
    navigator.mediaSession.metadata = new window.MediaMetadata({ title: t.title, artist: 'Ambience', album: 'Focus soundscapes' })
    navigator.mediaSession.setActionHandler('play', play)
    navigator.mediaSession.setActionHandler('pause', pause)
    navigator.mediaSession.setActionHandler('nexttrack', next)
    navigator.mediaSession.setActionHandler('previoustrack', prev)
  }, [index, open, play, pause, next, prev])

  // Let fixed buttons (theme toggle) move out of the bar's way
  useEffect(() => {
    document.body.dataset.player = open ? 'open' : 'closed'
    return () => { delete document.body.dataset.player }
  }, [open])

  return (
    <AmbienceContext.Provider value={{
      tracks: TRACKS, index, track: TRACKS[index], playing, open, volume, muted, time, duration, loading, error,
      play, pause, toggle, next, prev, playTrack, close, seek, setVolume, toggleMute, setOpen,
    }}>
      {children}
    </AmbienceContext.Provider>
  )
}
