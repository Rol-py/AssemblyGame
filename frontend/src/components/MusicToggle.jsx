import { Music2 } from 'lucide-react'
import { useAudio } from '../state/AudioContext.jsx'

export default function MusicToggle({ variant = 'icon' }) {
  const audio = useAudio()
  const playing = Boolean(audio.musicEnabled && audio.musicPlaying)
  const label = playing ? 'Turn background music off' : 'Turn background music on'

  if (variant === 'tool') {
    return (
      <button
        type="button"
        className={`tool-button ${playing ? 'active' : ''}`}
        onClick={() => audio.toggleMusic()}
        aria-label={label}
        aria-pressed={playing}
        title={label}
      >
        <Music2 size={14} /> MUSIC
      </button>
    )
  }

  return (
    <button
      type="button"
      className={`icon-button ${playing ? 'active' : ''}`}
      onClick={() => audio.toggleMusic()}
      aria-label={label}
      aria-pressed={playing}
      title={label}
    >
      <Music2 size={18} />
    </button>
  )
}
