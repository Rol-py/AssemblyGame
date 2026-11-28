import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

const AudioStateContext = createContext(null)
const STORAGE_KEY = 'arena.audio.v1'

const DEFAULTS = {
  musicVolume: 0.22,
  sfxVolume: 0.5,
  muted: false,
  enabled: false,
  musicEnabled: false,
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS
  } catch {
    return DEFAULTS
  }
}

const MELODY = [196, 261.63, 329.63, 261.63, 220, 277.18, 349.23, 277.18]

export function AudioProvider({ children }) {
  const [settings, setSettings] = useState(loadSettings)
  const [musicPlaying, setMusicPlaying] = useState(false)
  const audioRef = useRef(null)
  const gainsRef = useRef(null)
  const timerRef = useRef(null)
  const noteRef = useRef(0)

  const ensureContext = useCallback(() => {
    if (audioRef.current || typeof window === 'undefined') return audioRef.current
    const AudioApi = window.AudioContext || window.webkitAudioContext
    if (!AudioApi) return null
    const context = new AudioApi()
    const master = context.createGain()
    const music = context.createGain()
    const sfx = context.createGain()
    music.connect(master)
    sfx.connect(master)
    master.connect(context.destination)
    audioRef.current = context
    gainsRef.current = { master, music, sfx }
    return context
  }, [])

  const applyGains = useCallback(() => {
    const context = audioRef.current
    const gains = gainsRef.current
    if (!context || !gains) return
    const now = context.currentTime
    const target = settings.muted ? 0 : 1
    gains.master.gain.setTargetAtTime(target, now, 0.03)
    gains.music.gain.setTargetAtTime(settings.musicVolume, now, 0.05)
    gains.sfx.gain.setTargetAtTime(settings.sfxVolume, now, 0.03)
  }, [settings.muted, settings.musicVolume, settings.sfxVolume])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // Audio preferences are optional; private browsing may block storage.
    }
    applyGains()
  }, [settings, applyGains])

  const tone = useCallback((frequency, duration, type, gainNode, delay = 0, peak = 0.2) => {
    const context = audioRef.current
    if (!context || !gainNode) return
    const start = context.currentTime + delay
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, start)
    envelope.gain.setValueAtTime(0.0001, start)
    envelope.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), start + 0.02)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    oscillator.connect(envelope)
    envelope.connect(gainNode)
    oscillator.start(start)
    oscillator.stop(start + duration + 0.02)
  }, [])

  const stopMusic = useCallback(() => {
    if (timerRef.current !== null && typeof window !== 'undefined') {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    setMusicPlaying(false)
  }, [])

  const startMusic = useCallback(async () => {
    const context = ensureContext()
    if (!context) return false
    if (context.state === 'suspended') await context.resume()
    if (timerRef.current !== null) {
      setMusicPlaying(true)
      return true
    }
    noteRef.current = 0
    const playBar = () => {
      const gains = gainsRef.current
      if (!gains) return
      const index = noteRef.current % MELODY.length
      tone(MELODY[index], 0.42, 'triangle', gains.music, 0, 0.16)
      if (index % 4 === 0) tone(MELODY[index] / 2, 0.7, 'sine', gains.music, 0, 0.13)
      tone(MELODY[(index + 2) % MELODY.length], 0.3, 'sine', gains.music, 0.26, 0.07)
      noteRef.current += 1
    }
    playBar()
    timerRef.current = window.setInterval(playBar, 620)
    setMusicPlaying(true)
    setSettings((current) => ({ ...current, enabled: true }))
    return true
  }, [ensureContext, tone])

  const unlock = useCallback(async () => {
    const context = ensureContext()
    if (!context) return false
    if (context.state === 'suspended') await context.resume()
    setSettings((current) => ({ ...current, enabled: true }))
    return true
  }, [ensureContext])

  const playSfx = useCallback(async (name = 'click') => {
    const context = ensureContext()
    if (!context) return
    if (context.state === 'suspended') await context.resume()
    const gains = gainsRef.current
    if (!gains) return
    if (name === 'launch') {
      tone(261.63, 0.12, 'square', gains.sfx, 0, 0.09)
      tone(392, 0.14, 'square', gains.sfx, 0.08, 0.08)
      tone(523.25, 0.22, 'triangle', gains.sfx, 0.16, 0.11)
    } else if (name === 'correct' || name === 'success') {
      tone(523.25, 0.16, 'triangle', gains.sfx, 0, 0.18)
      tone(659.25, 0.18, 'triangle', gains.sfx, 0.09, 0.16)
      tone(783.99, 0.28, 'triangle', gains.sfx, 0.18, 0.15)
    } else if (name === 'wrong' || name === 'error') {
      tone(196, 0.22, 'sawtooth', gains.sfx, 0, 0.12)
      tone(164.81, 0.3, 'sawtooth', gains.sfx, 0.1, 0.1)
    } else if (name === 'xp') {
      tone(659.25, 0.12, 'sine', gains.sfx, 0, 0.14)
      tone(987.77, 0.2, 'sine', gains.sfx, 0.08, 0.12)
    } else if (name === 'step') {
      tone(880, 0.06, 'square', gains.sfx, 0, 0.08)
    } else {
      tone(440, 0.07, 'triangle', gains.sfx, 0, 0.1)
    }
  }, [ensureContext, tone])

  useEffect(() => () => stopMusic(), [stopMusic])

  const toggleMusic = useCallback(async () => {
    if (settings.musicEnabled) {
      stopMusic()
      setSettings((current) => ({ ...current, musicEnabled: false }))
      return
    }
    await unlock()
    const started = await startMusic()
    if (started) setSettings((current) => ({ ...current, musicEnabled: true }))
  }, [settings.musicEnabled, stopMusic, unlock, startMusic])

  useEffect(() => {
    if (!settings.musicEnabled || musicPlaying || typeof window === 'undefined') return undefined
    const resume = async () => {
      await unlock()
      await startMusic()
    }
    window.addEventListener('pointerdown', resume, { once: true })
    window.addEventListener('keydown', resume, { once: true })
    return () => {
      window.removeEventListener('pointerdown', resume)
      window.removeEventListener('keydown', resume)
    }
  }, [settings.musicEnabled, musicPlaying, unlock, startMusic])

  const value = useMemo(() => ({
    ...settings,
    musicPlaying,
    supported: typeof window !== 'undefined'
      && Boolean(window.AudioContext || window.webkitAudioContext),
    unlock,
    startMusic,
    stopMusic,
    playSfx,
    setMusicVolume: (musicVolume) =>
      setSettings((current) => ({ ...current, musicVolume: Number(musicVolume) })),
    setSfxVolume: (sfxVolume) =>
      setSettings((current) => ({ ...current, sfxVolume: Number(sfxVolume) })),
    toggleMute: () => setSettings((current) => ({ ...current, muted: !current.muted })),
    toggleMusic,
  }), [settings, musicPlaying, unlock, startMusic, stopMusic, playSfx, toggleMusic])

  return (
    <AudioStateContext.Provider value={value}>
      {children}
    </AudioStateContext.Provider>
  )
}

export function useAudio() {
  const context = useContext(AudioStateContext)
  if (!context) throw new Error('useAudio must be used inside AudioProvider')
  return context
}
