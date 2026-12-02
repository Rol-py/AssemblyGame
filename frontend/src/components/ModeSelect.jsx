import {
  ArrowLeft,
  Database,
  HeartPulse,
  Lock,
  Skull,
  Terminal,
  Timer,
} from 'lucide-react'
import MusicToggle from './MusicToggle.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import { MODES, totalCompletions } from '../game/progression.js'
import { getImportedMissions } from '../game/questionBank.js'
import { useAudio } from '../state/AudioContext.jsx'

const ICONS = {
  terminal: Terminal,
  database: Database,
  timer: Timer,
  heart: HeartPulse,
  skull: Skull,
}

export default function ModeSelect({ progress, onSelect, onBack, onOpenSettings }) {
  const audio = useAudio()
  const cleared = totalCompletions(progress)
  const importedCount = getImportedMissions().length

  return (
    <main className="screen mode-screen">
      <header className="screen-header">
        <button
          type="button"
          className="icon-button"
          onClick={() => { audio.playSfx('click'); onBack() }}
          aria-label="Back to lobby"
        >
          <ArrowLeft size={19} />
        </button>
        <div>
          <p className="eyebrow">SELECT DEPLOYMENT</p>
          <h2>GAME MODES</h2>
        </div>
        <div className="header-actions">
          <MusicToggle />
          <ThemeToggle onOpenSettings={onOpenSettings} />
          <span className="header-count">{cleared} CLEAR</span>
        </div>
      </header>

      <div className="mode-list">
        {MODES.map((mode, index) => {
          const Icon = ICONS[mode.icon] || Terminal
          const unlockedByProgress = cleared >= mode.unlockAt
          const importedReady = mode.id !== 'imported' || importedCount > 0
          const unlocked = unlockedByProgress && importedReady
          const tagline = mode.id === 'imported'
            ? (importedCount > 0 ? `${importedCount} imported mission${importedCount === 1 ? '' : 's'} ready` : 'Import questions from the lobby to play')
            : (unlockedByProgress ? mode.tagline : `LOCKED · ${mode.unlockAt} MISSIONS TO UNLOCK`)
          return (
            <button
              type="button"
              key={mode.id}
              className={`mode-card ${mode.accent} ${unlocked ? '' : 'locked'}`}
              onClick={() => {
                if (!unlocked) return
                audio.unlock()
                audio.playSfx('launch')
                onSelect(mode.id)
              }}
              disabled={!unlocked}
            >
              <span className="mode-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="mode-icon"><Icon size={22} strokeWidth={1.8} /></span>
              <span className="mode-copy">
                <strong>{mode.name}</strong>
                <small>{tagline}</small>
              </span>
              {unlocked ? (
                <span className="mode-chevron">›</span>
              ) : (
                <Lock size={16} className="mode-lock" />
              )}
            </button>
          )
        })}
      </div>
      <p className="mode-footnote">Clear missions to unlock the deeper systems.</p>
    </main>
  )
}
