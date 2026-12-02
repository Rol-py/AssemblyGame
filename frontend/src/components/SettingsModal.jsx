import { X, Check } from 'lucide-react'
import { useTheme } from '../state/ThemeContext.jsx'
import { useAudio } from '../state/AudioContext.jsx'

export default function SettingsModal({ open, onClose }) {
  const { theme, setTheme, themes } = useTheme()
  const audio = useAudio()

  if (!open) return null

  return (
    <div className="overlay-backdrop settings-backdrop" role="dialog" aria-modal="true" aria-label="Settings" onClick={onClose}>
      <section className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <header className="settings-head">
          <div>
            <p className="eyebrow">CUSTOMIZE</p>
            <h2>SETTINGS</h2>
          </div>
          <button type="button" className="icon-button" onClick={() => { audio.playSfx('click'); onClose() }} aria-label="Close settings">
            <X size={18} />
          </button>
        </header>

        <div className="settings-section">
          <div className="settings-section-head">
            <strong>VISUAL THEMES</strong>
            <span>{themes.length} THEMES</span>
          </div>
          <div className="theme-grid">
            {themes.map((item) => {
              const active = item.id === theme
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`theme-card ${active ? 'active' : ''}`}
                  onClick={() => { audio.playSfx('click'); setTheme(item.id) }}
                  aria-pressed={active}
                  aria-label={`${item.name} theme`}
                >
                  <div className="theme-preview" aria-hidden="true">
                    <span style={{ background: item.preview[0] }} />
                    <span style={{ background: item.preview[1] }} />
                    <span style={{ background: item.preview[2] }} />
                    <span style={{ background: item.preview[3] }} />
                  </div>
                  <div className="theme-card-copy">
                    <strong>{item.name}</strong>
                    <small>{item.description}</small>
                  </div>
                  <span className="theme-card-state">
                    {active ? <><Check size={14} /> ACTIVE</> : 'SELECT'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}