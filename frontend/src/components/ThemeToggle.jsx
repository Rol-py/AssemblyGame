import { Palette } from 'lucide-react'
import { useAudio } from '../state/AudioContext.jsx'
import { useTheme } from '../state/ThemeContext.jsx'

export default function ThemeToggle({ variant = 'icon', onOpenSettings }) {
  const { theme, toggleTheme, themes } = useTheme()
  const audio = useAudio()
  const active = themes.find((item) => item.id === theme)
  const label = 'Open settings'

  const handleClick = () => {
    audio.playSfx('click')
    if (onOpenSettings) onOpenSettings()
    else toggleTheme()
  }

  if (variant === 'tool') {
    return (
      <button type="button" className="tool-button theme-tool" onClick={handleClick} aria-label={label} title={label}>
        <Palette size={14} /> THEME
      </button>
    )
  }

  return (
    <button type="button" className="icon-button theme-toggle" onClick={handleClick} aria-label={label} title={label}>
      <Palette size={18} />
    </button>
  )
}
