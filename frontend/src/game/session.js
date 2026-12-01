/* Active-session routing for all five game modes. */
import {
  ARENA_MISSIONS,
  HEIST_MISSIONS,
  RUSH_MISSIONS,
  BOSS_BATTLES,
  getMission,
  getSurvivalMission,
  getBossStage,
} from './missions.js'
import { getImportedMissions } from './questionBank.js'

const key = () => `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

function firstUnsolved(list, progress) {
  return list.find((item) => !progress.completed?.[item.id]) || list[0]
}

export function createSession(mode, progress) {
  const base = { mode, code: '', hintsUsed: 0, attempts: 0, timeLeft: null, key: key() }
  if (mode === 'arena') {
    const mission = firstUnsolved(ARENA_MISSIONS, progress)
    return { ...base, missionId: mission.id, code: mission.starter }
  }
  if (mode === 'heist') {
    const mission = firstUnsolved(HEIST_MISSIONS, progress)
    return { ...base, missionId: mission.id, code: mission.starter }
  }
  if (mode === 'rush') {
    return { ...base, missionId: RUSH_MISSIONS[0].id, code: RUSH_MISSIONS[0].starter }
  }
  if (mode === 'survival') {
    const mission = getSurvivalMission(1)
    return {
      ...base,
      missionId: mission.id,
      code: mission.starter,
      round: 1,
      lives: 3,
      score: 0,
    }
  }
  if (mode === 'boss') {
    const battle = BOSS_BATTLES[0]
    const mission = getBossStage(battle.id, 0)
    return {
      ...base,
      missionId: mission.id,
      code: mission.starter,
      battleId: battle.id,
      stageIndex: 0,
    }
  }
  if (mode === 'imported') {
    const imported = getImportedMissions()
    const mission = firstUnsolved(imported, progress)
    if (!mission) return null
    return { ...base, missionId: mission.id, code: mission.starter || '; Write your program below\n' }
  }
  return null
}

export function resolveMission(session) {
  if (!session) return null
  if (session.mode === 'survival') return getSurvivalMission(session.round || 1)
  if (session.mode === 'boss') return getBossStage(session.battleId, session.stageIndex || 0)
  if (session.mode === 'imported') {
    return getImportedMissions().find((item) => item.id === session.missionId) || null
  }
  return getMission(session.missionId)
}

export function nextSession(session, progress) {
  if (!session) return null
  if (session.mode === 'survival') {
    return {
      ...session,
      round: (session.round || 1) + 1,
      missionId: null,
      code: '',
      hintsUsed: 0,
      attempts: 0,
      timeLeft: null,
      key: key(),
    }
  }
  if (session.mode === 'boss') {
    const battle = BOSS_BATTLES.find((item) => item.id === session.battleId)
    const nextIndex = (session.stageIndex || 0) + 1
    if (!battle || nextIndex >= battle.stages.length) return null
    return {
      ...session,
      stageIndex: nextIndex,
      missionId: null,
      code: '',
      hintsUsed: 0,
      attempts: 0,
      timeLeft: null,
      key: key(),
    }
  }
  if (session.mode === 'arena') {
    const list = ARENA_MISSIONS
    const current = list.findIndex((item) => item.id === session.missionId)
    const next = firstUnsolved(list.slice(current + 1), progress) || firstUnsolved(list, progress)
    if (!next || next.id === session.missionId) return null
    return { ...session, missionId: next.id, code: next.starter, hintsUsed: 0, attempts: 0, timeLeft: null, key: key() }
  }
  if (session.mode === 'heist') {
    const list = HEIST_MISSIONS
    const current = list.findIndex((item) => item.id === session.missionId)
    const next = firstUnsolved(list.slice(current + 1), progress) || firstUnsolved(list, progress)
    if (!next || next.id === session.missionId) return null
    return { ...session, missionId: next.id, code: next.starter, hintsUsed: 0, attempts: 0, timeLeft: null, key: key() }
  }
  if (session.mode === 'rush') {
    const current = RUSH_MISSIONS.findIndex((item) => item.id === session.missionId)
    const next = RUSH_MISSIONS[(current + 1) % RUSH_MISSIONS.length]
    return { ...session, missionId: next.id, code: next.starter, hintsUsed: 0, attempts: 0, timeLeft: null, key: key() }
  }
  if (session.mode === 'imported') {
    const list = getImportedMissions()
    const current = list.findIndex((item) => item.id === session.missionId)
    const next = firstUnsolved(list.slice(current + 1), progress) || firstUnsolved(list, progress)
    if (!next || next.id === session.missionId) return null
    return { ...session, missionId: next.id, code: next.starter || '; Write your program below\n', hintsUsed: 0, attempts: 0, timeLeft: null, key: key() }
  }
  return null
}

export function missionLabel(session) {
  if (!session) return ''
  if (session.mode === 'survival') return `SURVIVAL · ROUND ${session.round || 1}`
  if (session.mode === 'boss') {
    const battle = BOSS_BATTLES.find((item) => item.id === session.battleId)
    return battle ? battle.title : 'BOSS BATTLE'
  }
  const mission = resolveMission(session)
  return mission ? mission.chapter : ''
}
