import { ChevronRight, Library, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import MusicToggle from './MusicToggle.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import { getLevel, levelProgress, totalCompletions } from '../game/progression.js'
import { getImportedMissions } from '../game/questionBank.js'
import { useAudio } from '../state/AudioContext.jsx'

export default function Lobby({ progress, onPlay, onContinue, onOpenBank, onOpenSettings }) {
  const audio = useAudio()
  const level = getLevel(progress.xp)
  const bar = levelProgress(progress.xp)
  const canContinue = Boolean(progress.lastSession)
  const importedCount = getImportedMissions().length

  const soundToggle = () => {
    if (audio.muted) {
      audio.toggleMute()
      audio.unlock()
      audio.playSfx('click')
    } else {
      audio.playSfx('click')
      audio.toggleMute()
    }
  }

  return (
    <main className="screen lobby-screen">
      <div className="lobby-noise" aria-hidden="true" />
      <header className="lobby-top">
        <div className="logo-lockup">
          <span className="logo-mark">A5</span>
          <span className="logo-text">ASSEMBLY <b>ARENA</b></span>
        </div>
        <div className="lobby-controls">
          <MusicToggle />
          <ThemeToggle onOpenSettings={onOpenSettings} />
          <button
            type="button"
            className="icon-button"
            onClick={soundToggle}
            aria-label={audio.muted ? 'Unmute sound' : 'Mute sound'}
          >
            {audio.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
        </div>
      </header>

      <section className="lobby-hero">
        <p className="eyebrow"><span className="live-dot" /> INTEL 8085 // COMBAT SIMULATOR</p>
        <h1>WRITE CODE.<br /><span>BREAK SYSTEMS.</span></h1>
        <p className="lobby-tagline">
          Real assembly missions. Real processor state. One portable cockpit.
        </p>
        <div className="lobby-actions">
          <button type="button" className="primary-button big" onClick={onPlay}>
            <Play size={20} fill="currentColor" /> PLAY <ChevronRight size={18} />
          </button>
          <button
            type="button"
            className="secondary-button big"
            onClick={onContinue}
            disabled={!canContinue}
          >
            <RotateCcw size={18} /> CONTINUE
          </button>
        </div>
        <button type="button" className="bank-entry-button" onClick={onOpenBank}>
          <Library size={16} /> QUESTION BANK {importedCount > 0 ? <span>{importedCount} LIVE</span> : <span>IMPORT</span>}
        </button>
        {!canContinue && <p className="lobby-hint">No active run. Press PLAY to deploy.</p>}
      </section>

      <footer className="lobby-footer">
        <div className="rank-strip">
          <span className="rank-level">LV {String(level).padStart(2, '0')}</span>
          <div className="xp-track"><span style={{ width: `${Math.max(3, bar.ratio * 100)}%` }} /></div>
          <span className="rank-detail">{bar.within}/{bar.needed} XP</span>
          <span className="rank-missions">{totalCompletions(progress)} CLEARED</span>
        </div>
        <span className="build-tag">LOCAL BUILD · 8085</span>
      </footer>
    </main>
  )
}
