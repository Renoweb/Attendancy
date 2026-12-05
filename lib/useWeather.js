'use client'
import { useCallback, useEffect, useState } from 'react'

/*
 * useWeather — current weather for the user's location.
 *
 * Location comes ONLY from the browser's Geolocation API, which asks the user
 * for permission. If they don't allow it, we never guess (no IP lookup) and
 * the UI shows "Weather unavailable" with a way to enable location.
 *
 * The coordinates are sent only to:
 *   - Open-Meteo (weather)        https://open-meteo.com  (free, no API key)
 *   - BigDataCloud (city name)    https://www.bigdatacloud.com (free client API)
 * They are cached in this browser's localStorage, never stored in our database.
 *
 * status: 'loading' | 'ok' | 'denied' | 'unsupported' | 'error'
 */

const COORDS_KEY = 'attendancy:geo'
const WEATHER_KEY = 'attendancy:weather'
const WEATHER_TTL = 15 * 60 * 1000 // refresh every 15 minutes
const COORDS_TTL = 6 * 60 * 60 * 1000 // re-read position every 6 hours

// WMO weather codes → label, emoji and the scene effect to draw
export function describeWeather(code, isDay = true) {
    if (code === 0) return { label: 'Clear', emoji: isDay ? '☀️' : '🌙', kind: 'clear' }
    if (code === 1) return { label: 'Mostly clear', emoji: isDay ? '🌤️' : '🌙', kind: 'clear' }
    if (code === 2) return { label: 'Partly cloudy', emoji: '⛅', kind: 'cloudy' }
    if (code === 3) return { label: 'Overcast', emoji: '☁️', kind: 'cloudy' }
    if (code === 45 || code === 48) return { label: 'Foggy', emoji: '🌫️', kind: 'fog' }
    if (code >= 51 && code <= 57) return { label: 'Drizzle', emoji: '🌦️', kind: 'rain' }
    if (code >= 61 && code <= 67) return { label: 'Rain', emoji: '🌧️', kind: 'rain' }
    if (code >= 71 && code <= 77) return { label: 'Snow', emoji: '🌨️', kind: 'snow' }
    if (code >= 80 && code <= 82) return { label: 'Showers', emoji: '🌦️', kind: 'rain' }
    if (code === 85 || code === 86) return { label: 'Snow showers', emoji: '🌨️', kind: 'snow' }
    if (code >= 95) return { label: 'Thunderstorm', emoji: '⛈️', kind: 'storm' }
    return { label: 'Weather', emoji: '🌡️', kind: 'clear' }
}

const readCache = (key, ttl) => {
    try {
        const v = JSON.parse(localStorage.getItem(key) || 'null')
        return v && Date.now() - v.at < ttl ? v : null
    } catch { return null }
}
const writeCache = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify({ ...value, at: Date.now() })) } catch { }
}

async function fetchWeather(lat, lon) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,weather_code,is_day&timezone=auto`
    const res = await fetch(url)
    if (!res.ok) throw new Error('weather request failed')
    const json = await res.json()
    const c = json.current
    return { temp: Math.round(c.temperature_2m), code: c.weather_code, isDay: c.is_day === 1 }
}

async function fetchCity(lat, lon) {
    try {
        const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`)
        if (!res.ok) return null
        const j = await res.json()
        return j.city || j.locality || j.principalSubdivision || null
    } catch { return null }
}

export default function useWeather() {
    const [status, setStatus] = useState('loading')
    const [weather, setWeather] = useState(null) // { temp, code, isDay, city, label, emoji, kind }

    const load = useCallback(async (coords) => {
        try {
            const cached = readCache(WEATHER_KEY, WEATHER_TTL)
            const near = cached && Math.abs(cached.lat - coords.lat) < 0.05 && Math.abs(cached.lon - coords.lon) < 0.05
            let data = near ? cached : null
            if (!data) {
                const [w, city] = await Promise.all([fetchWeather(coords.lat, coords.lon), fetchCity(coords.lat, coords.lon)])
                data = { ...w, city, lat: coords.lat, lon: coords.lon }
                writeCache(WEATHER_KEY, data)
            }
            setWeather({ ...data, ...describeWeather(data.code, data.isDay) })
            setStatus('ok')
        } catch {
            setStatus('error')
        }
    }, [])

    // Ask the browser for the position (shows the permission prompt if needed)
    const requestLocation = useCallback(() => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setStatus('unsupported')
            return
        }
        setStatus('loading')
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const coords = { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3) }
                writeCache(COORDS_KEY, coords)
                load(coords)
            },
            (err) => setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'error'),
            { enableHighAccuracy: false, timeout: 15000, maximumAge: COORDS_TTL }
        )
    }, [load])

    useEffect(() => {
        let cancelled = false
        const start = async () => {
            if (typeof navigator === 'undefined' || !navigator.geolocation) { setStatus('unsupported'); return }

            // If the browser already says "denied", don't nag with a prompt
            try {
                const perm = await navigator.permissions?.query({ name: 'geolocation' })
                if (cancelled) return
                if (perm?.state === 'denied') { setStatus('denied'); return }
                if (perm?.state === 'granted') {
                    const cached = readCache(COORDS_KEY, COORDS_TTL)
                    if (cached) { load(cached); return }
                }
                // Keep the status in sync if the user changes the permission later
                if (perm) perm.onchange = () => { if (perm.state === 'granted') requestLocation(); if (perm.state === 'denied') setStatus('denied') }
            } catch { /* permissions API not available (e.g. some Safari versions) */ }

            requestLocation()
        }
        start()
        return () => { cancelled = true }
    }, [load, requestLocation])

    // Refresh the weather periodically while the page is open
    useEffect(() => {
        if (status !== 'ok') return
        const id = setInterval(() => {
            const coords = readCache(COORDS_KEY, Infinity)
            if (coords) load(coords)
        }, WEATHER_TTL)
        return () => clearInterval(id)
    }, [status, load])

    return { status, weather, requestLocation }
}
