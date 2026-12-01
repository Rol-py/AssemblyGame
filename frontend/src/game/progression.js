/* Local single-player progression. No account, no backend, no analytics. */
const STORAGE_KEY = 'assembly-arena.save.v2'

export const MODES = [
  {
    id: 'arena',
    name: 'Assembly Arena',
    tagline: 'Core programming missions',
    icon: 'terminal',
    unlockAt: 0,
    accent: 'crimson',
  },
  {
    id: 'heist',
    name: 'Memory Heist',
    tagline: 'Steal bytes from the bus',
    icon: 'database',
    unlockAt: 2,
    accent: 'gold',
  },
  {
    id: 'rush',
    name: 'Instruction Rush',
    tagline: 'Beat the countdown',
    icon: 'timer',
    unlockAt: 4,
    accent: 'crimson',
  },
  {
    id: 'survival',
    name: 'Survival',
    tagline: 'How long can you last?',
    icon: 'heart',
    unlockAt: 6,
    accent: 'gold',
  },
  {
    id: 'boss',
    name: 'Boss Battles',
    tagline: 'Multi-stage assaults',
    icon: 'skull',
    unlockAt: 8,
    accent: 'crimson',
  },
  {
    id: 'imported',
    name: 'Question Bank',
    tagline: 'Imported missions from your files',
    icon: 'database',
    unlockAt: 0,
    accent: 'gold',
  },
]

export const ACHIEVEMENTS = [
  { id: 'first-boot', name: 'FIRST BOOT', description: 'Complete your first mission.' },
  { id: 'bus-robber', name: 'BUS ROBBER', description: 'Complete 3 Memory Heist missions.' },
  { id: 'speed-demon', name: 'SPEED DEMON', description: 'Finish a rush with 20 seconds left.' },
  { id: 'survivor', name: 'SURVIVOR', description: 'Reach survival round 5.' },
  { id: 'boss-slayer', name: 'BOSS SLAYER', description: 'Defeat a boss battle.' },
  { id: 'tight-code', name: 'TIGHT CODE', description: 'Solve a mission one instruction under the limit.' },
  { id: 'veteran', name: 'VETERAN', description: 'Complete 10 missions.' },
]

const DEFAULTS = {
  xp: 0,
  completed: {},
  heistCompletions: 0,
  bestScores: {},
  achievements: [],
  history: [],
  lastSession: null,
  plays: 0,
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULTS }
    const parsed = JSON.parse(raw)
    return {
      ...DEFAULTS,
      ...parsed,
      completed: parsed.completed || {},
      bestScores: parsed.bestScores || {},
      achievements: parsed.achievements || [],
      history: parsed.history || [],
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress))
  } catch {
    // Storage can be unavailable in private mode; the game still plays.
  }
}

export function getLevel(xp) {
  return Math.floor(xp / 120) + 1
}

export function levelProgress(xp) {
  const within = xp % 120
  return { within, needed: 120, ratio: within / 120 }
}

export function totalCompletions(progress) {
  return Object.keys(progress.completed || {}).length
}

export function isModeUnlocked(progress, modeId) {
  const mode = MODES.find((item) => item.id === modeId)
  if (!mode) return false
  return totalCompletions(progress) >= mode.unlockAt
}

export function nextUnlock(progress) {
  return MODES.find((mode) => !isModeUnlocked(progress, mode.id)) || null
}

export function scoreCompletion({ mission, instructions, hintsUsed, attempts, secondsLeft }) {
  const limit = mission.constraints?.instructionLimit || instructions
  const efficiency = Math.max(0, limit - instructions) * 8
  const speed = mission.timeLimit && secondsLeft !== undefined
    ? Math.max(0, Math.round(secondsLeft * 1.4))
    : 0
  const penalties = hintsUsed * 6 + Math.max(0, attempts - 1) * 5
  const score = Math.max(10, Math.round(mission.xp + efficiency + speed - penalties))
  return { score, xp: score, efficiency, speed, penalties }
}

export function applyCompletion(progress, { mission, instructions, hintsUsed, attempts, secondsLeft, mode, bossComplete }) {
  const next = {
    ...progress,
    completed: { ...progress.completed },
    bestScores: { ...progress.bestScores },
    achievements: [...progress.achievements],
    history: [...progress.history],
    heistCompletions: progress.heistCompletions || 0,
  }
  const firstClear = !next.completed[mission.id]
  const { score, xp, efficiency, speed, penalties } = scoreCompletion({
    mission, instructions, hintsUsed, attempts, secondsLeft,
  })
  const awardedXp = firstClear ? xp : Math.max(4, Math.round(xp * 0.2))
  next.xp += awardedXp
  next.plays += 1
  if (firstClear) next.completed[mission.id] = { score, instructions, at: Date.now() }
  const previousBest = next.bestScores[mission.id] || 0
  next.bestScores[mission.id] = Math.max(previousBest, score)
  if (mode === 'heist' && firstClear) next.heistCompletions += 1
  next.history.unshift({
    id: mission.id,
    title: mission.title,
    mode,
    score,
    at: Date.now(),
  })
  next.history = next.history.slice(0, 12)

  const unlocked = []
  const grant = (id) => {
    if (!next.achievements.includes(id)) {
      next.achievements.push(id)
      unlocked.push(ACHIEVEMENTS.find((item) => item.id === id))
    }
  }
  if (totalCompletions(next) >= 1) grant('first-boot')
  if (next.heistCompletions >= 3) grant('bus-robber')
  if (mode === 'rush' && secondsLeft >= 20) grant('speed-demon')
  if (mode === 'survival' && Number(mission.round) >= 5) grant('survivor')
  if (mode === 'boss' && bossComplete) grant('boss-slayer')
  if (mission.constraints?.instructionLimit && instructions === mission.constraints.instructionLimit - 1) grant('tight-code')
  if (totalCompletions(next) >= 10) grant('veteran')

  const unlockedModes = MODES.filter((item) =>
    progress.completed && totalCompletions(progress) < item.unlockAt && totalCompletions(next) >= item.unlockAt)

  return {
    progress: next,
    awardedXp,
    score,
    efficiency,
    speed,
    penalties,
    firstClear,
    unlockedAchievements: unlocked.filter(Boolean),
    unlockedModes,
  }
}

export function saveSession(progress, session) {
  const next = { ...progress, lastSession: session }
  saveProgress(next)
  return next
}

export function clearSession(progress) {
  const next = { ...progress, lastSession: null }
  saveProgress(next)
  return next
}
