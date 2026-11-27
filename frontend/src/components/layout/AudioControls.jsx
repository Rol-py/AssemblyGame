import { useState } from 'react'
import { Music2, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { useAudio } from '@/state/AudioContext'

export default function AudioControls({ compact = false }) {
  const [open, setOpen] = useState(false)
  const audio = useAudio()
  const icon = audio.muted || !audio.enabled ? <VolumeX size={16} /> : <Volume2 size={16} />

  return (
    <div className={`audio-controls ${compact ? 'is-compact' : ''}`}>
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        aria-label="Audio controls"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value)
          audio.playSfx('click')
        }}
      >
        {icon}
      </button>
      {open && (
        <div className="audio-panel">
          <div className="audio-panel-head">
            <span>Audio workstation</span>
            <button
              type="button"
              className="audio-close"
              onClick={() => setOpen(false)}
              aria-label="Close audio controls"
            >
              ×
            </button>
          </div>
          {!audio.supported && (
            <p className="audio-note">Web audio is unavailable in this browser.</p>
          )}
          <div className="audio-actions">
            <button
              type="button"
              className={`btn ${audio.musicPlaying ? 'btn-primary' : 'btn-ghost'} btn-sm`}
              disabled={!audio.supported}
              onClick={() => {
                if (audio.musicPlaying) audio.stopMusic()
                else audio.startMusic()
              }}
            >
              <Music2 size={13} />
              {audio.musicPlaying ? 'Stop music' : 'Start music'}
            </button>
            <button
              type="button"
              className={`btn ${audio.muted ? 'btn-danger' : 'btn-ghost'} btn-sm`}
              onClick={audio.toggleMute}
            >
              {audio.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              {audio.muted ? 'Muted' : 'Mute all'}
            </button>
          </div>
          <label className="audio-slider">
            <span><Music2 size={12} /> Music {Math.round(audio.musicVolume * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={audio.musicVolume}
              onChange={(event) => audio.setMusicVolume(event.target.value)}
            />
          </label>
          <label className="audio-slider">
            <span><Sparkles size={12} /> Effects {Math.round(audio.sfxVolume * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={audio.sfxVolume}
              onChange={(event) => audio.setSfxVolume(event.target.value)}
            />
          </label>
          <div className="audio-preview">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => audio.playSfx('correct')}
              disabled={!audio.supported}
            >
              Preview effect
            </button>
          </div>
          <p className="audio-note">
            Music starts only after you press Start, respecting mobile autoplay rules.
          </p>
        </div>
      )}
    </div>
  )
}
