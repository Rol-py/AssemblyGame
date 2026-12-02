import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioProvider, useAudio } from './state/AudioContext.jsx'
import Lobby from './components/Lobby.jsx'
import ModeSelect from './components/ModeSelect.jsx'
import MissionScreen from './components/MissionScreen.jsx'
import QuestionBankScreen from './components/QuestionBankScreen.jsx'
import SettingsModal from './components/SettingsModal.jsx'
import { createSession, nextSession, resolveMission } from './game/session.js'
import {
  applyCompletion,
  clearSession,
  loadProgress,
  saveProgress,
  saveSession,
} from './game/progression.js'

const uniqueKey = () => `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

function Toasts({ items }) {
  return (
    <div className="toast-stack" aria-live="polite">
      {items.map((item) => (
        <div className={`toast toast-${item.kind}`} key={item.id}>
          <strong>{item.title}</strong>
          {item.detail && <span>{item.detail}</span>}
        </div>
      ))}
    </div>
  )
}

function Game() {
  const audio = useAudio()
  const [progress, setProgress] = useState(loadProgress)
  const [screen, setScreen] = useState('lobby')
  const [session, setSession] = useState(null)
  const [toasts, setToasts] = useState([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const completedRef = useRef(false)

  useEffect(() => {
    if (session && !completedRef.current) {
      setProgress((current) => saveSession(current, session))
    }
  }, [session])

  const notify = useCallback((title, detail, kind = 'xp') => {
    const id = `${Date.now()}-${Math.random()}`
    setToasts((current) => [...current, { id, title, detail, kind }])
    window.setTimeout(() => setToasts((current) => current.filter((item) => item.id !== id)), 3200)
  }, [])

  const handlePlay = () => {
    audio.unlock()
    audio.playSfx('click')
    setScreen('modes')
  }

  const handleContinue = () => {
    const saved = progress.lastSession
    if (!saved) return
    audio.unlock()
    audio.playSfx('launch')
    const candidate = { ...saved, key: saved.key || uniqueKey() }
    const next = resolveMission(candidate) ? candidate : createSession(candidate.mode, progress)
    if (!next) return
    completedRef.current = false
    setSession(next)
    setScreen('mission')
  }

  const handleSelectMode = (mode) => {
    const next = createSession(mode, progress)
    if (!next) return
    completedRef.current = false
    setSession(next)
    setProgress((current) => saveSession(current, next))
    setScreen('mission')
  }

  const updateSession = useCallback((patch) => {
    setSession((current) => (current ? { ...current, ...patch } : current))
  }, [])

  const handleComplete = (payload) => {
    completedRef.current = true
    const outcome = applyCompletion(progress, payload)
    setProgress(outcome.progress)
    saveProgress({ ...outcome.progress, lastSession: null })
    if (outcome.awardedXp) notify(`+${outcome.awardedXp} XP`, outcome.firstClear ? 'MISSION CLEARED' : 'REPLAY CLEARED')
    outcome.unlockedAchievements.forEach((item) => notify('ACHIEVEMENT', item.name, 'achievement'))
    outcome.unlockedModes.forEach((item) => notify('MODE UNLOCKED', item.name, 'achievement'))
    return outcome
  }

  const handleAdvance = () => {
    const next = nextSession(session, progress)
    completedRef.current = false
    if (next) {
      setSession(next)
      setProgress((current) => saveSession(current, next))
      audio.playSfx('launch')
      return
    }
    setSession(null)
    setScreen('modes')
    setProgress((current) => {
      const cleared = clearSession(current)
      saveProgress(cleared)
      return cleared
    })
  }

  const handleRetry = () => {
    completedRef.current = false
    const next = {
      ...session,
      code: '',
      hintsUsed: 0,
      attempts: 0,
      timeLeft: null,
      key: uniqueKey(),
    }
    setSession(next)
    setProgress((current) => saveSession(current, next))
  }

  const handleEndSession = () => {
    completedRef.current = true
    saveProgress({ ...progress, lastSession: null })
  }

  const handleExit = () => {
    completedRef.current = true
    setSession(null)
    setScreen('modes')
    setProgress((current) => {
      const cleared = clearSession(current)
      saveProgress(cleared)
      return cleared
    })
  }

  return (
    <div className="game-root">
      {screen === 'lobby' && (
        <Lobby progress={progress} onPlay={handlePlay} onContinue={handleContinue} onOpenBank={() => { audio.playSfx('click'); setScreen('bank') }} onOpenSettings={() => setSettingsOpen(true)} />
      )}
      {screen === 'modes' && (
        <ModeSelect
          progress={progress}
          onSelect={handleSelectMode}
          onBack={() => { audio.playSfx('click'); setScreen('lobby') }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {screen === 'mission' && session && resolveMission(session) && (
        <MissionScreen
          key={session.key}
          session={session}
          progress={progress}
          onSessionChange={updateSession}
          onComplete={handleComplete}
          onAdvance={handleAdvance}
          onRetry={handleRetry}
          onExit={handleExit}
          onEndSession={handleEndSession}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
      {screen === 'bank' && (
        <QuestionBankScreen onBack={() => { audio.playSfx('click'); setScreen('lobby') }} />
      )}
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Toasts items={toasts} />
    </div>
  )
}

export default function App() {
  return (
    <AudioProvider>
      <Game />
    </AudioProvider>
  )
}
