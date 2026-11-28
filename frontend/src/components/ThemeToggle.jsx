import { Moon, Sun } from 'lucide-react'
import { useAudio } from '../state/AudioContext.jsx'
import { useTheme } from '../state/ThemeContext.jsx'

export default function ThemeToggle({ variant = 'icon' }) {
  const { isLight, toggleTheme } = useTheme()
  const audio = useAudio()
  const Icon = isLight ? Moon : Sun
  const label = isLight ? 'Switch to dark mode' : 'Switch to light mode'

  const handleClick = () => {
    audio.playSfx('click')
    toggleTheme()
  }

  if (variant === 'tool') {
    return (
      <button type="button" className="tool-button theme-tool" onClick={handleClick} aria-label={label} title={label}>
        <Icon size={14} /> {isLight ? 'DARK' : 'LIGHT'}
      </button>
    )
  }

  return (
    <button type="button" className="icon-button theme-toggle" onClick={handleClick} aria-label={label} title={label}>
      <Icon size={18} />
    </button>
  )
}
