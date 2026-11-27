import { CONTENT } from './content'
import { levelFromXp, todayKey, updateStreak } from './progression'

const STORAGE_KEY = 'arena.local-state.v1'
const KEY_STORAGE = 'arena.profile-key.v1'

function makeKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16)
  })
}

export function getProfileKey() {
  let key = null
  try {
    key = localStorage.getItem(KEY_STORAGE)
  } catch {
    key = null
  }
  if (!key) {
    key = makeKey()
    try {
      localStorage.setItem(KEY_STORAGE, key)
    } catch {
      // Private browsing may block storage; the key still works for this session.
    }
  }
  return key
}

function defaultState() {
  return {
    key: getProfileKey(),
    profile: {
      key: getProfileKey(),
      display_name: 'Commander',
      xp: 0,
      streak: 0,
      longest_streak: 0,
      lastActiveDate: null,
    },
    records: [],
    unlocks: [],
  }
}

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultState()
    const parsed = JSON.parse(raw)
    return {
      ...defaultState(),
      ...parsed,
      profile: { ...defaultState().profile, ...(parsed.profile || {}) },
      records: Array.isArray(parsed.records) ? parsed.records : [],
      unlocks: Array.isArray(parsed.unlocks) ? parsed.unlocks : [],
    }
  } catch {
    return defaultState()
  }
}

export function saveLocalState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage can be unavailable; gameplay still works in memory.
  }
  return state
}

function serializeProfile(profile) {
  const progression = levelFromXp(profile.xp)
  return {
    key: profile.key,
    display_name: profile.display_name || 'Commander',
    xp: profile.xp || 0,
    level: progression.level,
    current_level_xp: progression.currentLevelXp,
    next_level_xp: progression.nextLevelXp,
    level_progress_percent: progression.percent,
    streak: profile.streak || 0,
    longest_streak: profile.longest_streak || 0,
    joined_at: profile.joined_at || new Date().toISOString(),
  }
}

function findContent(contentType, contentId) {
  const pools = {
    challenge: CONTENT.challenges,
    detective: CONTENT.detectiveCases,
    question: CONTENT.questions,
  }
  const pool = pools[contentType] || CONTENT.exercises
  return pool.find((item) => String(item.id) === String(contentId)) || null
}

function bestModeStreak(state, mode) {
  let streak = 0
  let best = 0
  const records = state.records
    .filter((record) => record.mode === mode)
    .slice()
    .reverse()
  records.forEach((record) => {
    if (record.status === 'completed' && record.metadata?.correct !== false) {
      streak += 1
      best = Math.max(best, streak)
    } else {
      streak = 0
    }
  })
  return best
}

function evaluateAchievements(state) {
  const completed = state.records.filter((record) => record.status === 'completed')
  const unlockedCodes = new Set(state.unlocks.map((item) => item.code))
  const newlyUnlocked = []

  CONTENT.achievements.forEach((achievement) => {
    if (unlockedCodes.has(achievement.code)) return
    const criteria = achievement.criteria || {}
    const required = Number(criteria.count || 1)
    let earned = false

    if (criteria.type === 'completions') {
      earned = completed.length >= required
    } else if (criteria.type === 'mode_completions') {
      earned = completed.filter((item) => item.mode === criteria.mode).length >= required
    } else if (criteria.type === 'mode_streak') {
      earned = bestModeStreak(state, criteria.mode) >= required
    } else if (criteria.type === 'streak') {
      earned = (state.profile.streak || 0) >= required
    } else if (criteria.type === 'xp') {
      earned = (state.profile.xp || 0) >= required
    }

    if (earned) {
      state.unlocks.push({
        code: achievement.code,
        name: achievement.name,
        tier: achievement.tier,
        icon: achievement.icon,
        xp_reward: achievement.xp_reward,
        unlocked_at: new Date().toISOString(),
      })
      state.profile.xp += achievement.xp_reward || 0
      newlyUnlocked.push({
        code: achievement.code,
        name: achievement.name,
        tier: achievement.tier,
        icon: achievement.icon,
        xp_reward: achievement.xp_reward,
        unlocked_at: new Date().toISOString(),
      })
    }
  })

  return newlyUnlocked
}

export function buildLocalDashboard() {
  const state = loadLocalState()
  const completed = state.records.filter((record) => record.status === 'completed')
  const daily = CONTENT.challenges.filter((item) => item.is_daily)
  const modeTotals = {
    mnemonic: CONTENT.questions.filter((item) => item.mode === 'mnemonic').length
      + CONTENT.exercises.filter((item) => item.mode === 'mnemonic').length,
    gamemode: CONTENT.exercises.filter((item) => item.mode === 'gamemode').length,
    detective: CONTENT.detectiveCases.length,
    execution: CONTENT.exercises.filter((item) => item.mode === 'execution').length,
    challenge: CONTENT.challenges.filter((item) => item.mode === 'challenge').length,
    boss: CONTENT.challenges.filter((item) => item.mode === 'boss').length,
  }

  return {
    profile: serializeProfile(state.profile),
    stats: {
      completed_activities: completed.length,
      attempted_activities: state.records.length,
      exercises_completed: completed.filter((item) =>
        ['mnemonic', 'gamemode', 'execution'].includes(item.mode),
      ).length,
      detective_completed: completed.filter((item) => item.mode === 'detective').length,
      challenges_completed: completed.filter((item) =>
        ['challenge', 'boss'].includes(item.mode),
      ).length,
      daily_completed: completed.filter(
        (item) => item.content_type === 'challenge' && daily.some((d) => String(d.id) === String(item.content_id)),
      ).length,
      achievements_unlocked: state.unlocks.length,
      achievements_total: CONTENT.achievements.length,
    },
    daily_challenges: daily,
    recent_activity: state.records.slice(0, 6).map((record) => ({
      ...record,
      title: findContent(record.content_type, record.content_id)?.title || 'Activity',
    })),
    achievements: CONTENT.achievements.map((item) => ({
      ...item,
      unlocked: state.unlocks.some((unlock) => unlock.code === item.code),
    })),
    mode_stats: Object.entries(modeTotals).map(([mode, total]) => ({
      mode,
      total,
      completed: Math.min(
        completed.filter((item) => item.mode === mode).length,
        total,
      ),
    })),
    recommended_exercises: CONTENT.exercises
      .filter((item) => item.mode === 'mnemonic')
      .slice(0, 3),
  }
}

export function applyLocalAttempt(payload) {
  const state = loadLocalState()
  const content = findContent(payload.contentType, payload.contentId)
  if (!content) throw new Error('Content item not found')

  const isCompleted = payload.status === 'completed'
  const firstCompletion =
    isCompleted &&
    !state.records.some(
      (record) =>
        record.status === 'completed' &&
        record.content_type === payload.contentType &&
        String(record.content_id) === String(payload.contentId),
    )

  state.records.unshift({
    id: Date.now(),
    content_type: payload.contentType,
    content_id: String(payload.contentId),
    title: content.title,
    status: payload.status,
    score: payload.score || 0,
    time_taken_seconds: payload.timeTakenSeconds ?? null,
    mode: content.mode,
    metadata: payload.metadata || {},
    completed_at: new Date().toISOString(),
  })

  const bonusXp = payload.bonusXp ?? payload.bonus_xp ?? 0
  const xpAwarded = firstCompletion ? (content.xp_reward || 0) + Number(bonusXp || 0) : 0
  state.profile.xp += xpAwarded
  state.profile.streak = updateStreak(state.profile)
  state.profile.longest_streak = Math.max(
    state.profile.longest_streak || 0,
    state.profile.streak,
  )
  state.profile.lastActiveDate = todayKey()

  const newlyUnlocked = evaluateAchievements(state)
  saveLocalState(state)

  return {
    profile: serializeProfile(state.profile),
    xp_awarded: xpAwarded,
    newly_unlocked: newlyUnlocked,
    dashboard: buildLocalDashboard(),
  }
}
