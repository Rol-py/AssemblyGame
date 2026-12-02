import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const ThemeContext = createContext(null)
const STORAGE_KEY = 'assembly-arena.theme.v1'
const LEGACY_KEY = 'assembly-arena.theme.v1'

export const THEMES = [
  { id: 'dark', name: 'Original Dark', description: 'Classic crimson cockpit', colorScheme: 'dark', preview: ['#08090a', '#121214', '#e11d33', '#d7a64a'] },
  { id: 'light', name: 'Original Light', description: 'Warm light workspace', colorScheme: 'light', preview: ['#f2f0eb', '#ffffff', '#c4162c', '#a97816'] },
  { id: 'dark-gold', name: 'Dark Gold', description: 'Black, bronze and gold', colorScheme: 'dark', preview: ['#090806', '#15120d', '#c89b3c', '#f0c75e'] },
  { id: 'midnight-blue', name: 'Midnight Blue', description: 'Deep navy and electric blue', colorScheme: 'dark', preview: ['#070b14', '#101826', '#3b82f6', '#60a5fa'] },
  { id: 'emerald', name: 'Emerald', description: 'Deep green and mint accents', colorScheme: 'dark', preview: ['#07110d', '#0f1d17', '#10b981', '#6ee7b7'] },
]

const THEME_IDS = new Set(THEMES.map((t) => t.id))

function loadTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (THEME_IDS.has(saved)) return saved
    // legacy migration
    if (saved === 'light' || saved === 'dark') return saved
    return 'dark'
  } catch {
    return 'dark'
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(loadTheme)

  useEffect(() => {
    const meta = THEMES.find((t) => t.id === theme) || THEMES[0]
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = meta.colorScheme
    const themeColor = document.querySelector('meta[name="theme-color"]')
    if (themeColor) themeColor.setAttribute('content', meta.preview[0])
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Theme persistence is optional; private browsing may block storage.
    }
  }, [theme])

  const setTheme = useCallback((next) => {
    setThemeState(THEME_IDS.has(next) ? next : 'dark')
  }, [])

  const toggleTheme = useCallback(() => {
    setThemeState((current) => (current === 'dark' ? 'light' : 'dark'))
  }, [])

  const value = useMemo(() => {
    const meta = THEMES.find((t) => t.id === theme) || THEMES[0]
    return {
      theme,
      setTheme,
      toggleTheme,
      themes: THEMES,
      isLight: meta.colorScheme === 'light',
    }
  }, [theme, setTheme, toggleTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
