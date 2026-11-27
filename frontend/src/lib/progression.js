// Keep this formula in sync with backend/apps/progress/services.py.
export function levelFromXp(xp) {
  let level = 1
  let remaining = Math.max(0, Math.floor(Number(xp) || 0))
  let threshold = 100

  while (remaining >= threshold) {
    remaining -= threshold
    level += 1
    threshold = Math.floor(threshold * 1.25)
  }

  return {
    level,
    currentLevelXp: remaining,
    nextLevelXp: threshold,
    percent: threshold ? Math.min(100, Math.round((remaining / threshold) * 100)) : 100,
  }
}

export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10)
}

export function updateStreak(profile) {
  const today = todayKey()
  if (profile.lastActiveDate === today) return profile.streak || 0
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  const next = profile.lastActiveDate === yesterday ? (profile.streak || 0) + 1 : 1
  return next
}

export function formatHex(value) {
  if (value === null || value === undefined || value === '') return '--'
  const numeric = typeof value === 'string' && /^[0-9a-f]+$/i.test(value.trim())
    ? parseInt(value, 16)
    : Number(value)
  if (!Number.isFinite(numeric)) return '--'
  return numeric.toString(16).toUpperCase().padStart(2, '0')
}

export function formatClock(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0))
  const minutes = Math.floor(safe / 60)
  return `${String(minutes).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}
