import test from 'node:test'
import assert from 'node:assert/strict'
import { ALL_MISSIONS, getBossStage, getSurvivalMission, BOSS_BATTLES } from './missions.js'
import { createSession, nextSession, resolveMission } from './session.js'
import { evaluateSubmission } from '../engine/index.js'

test('every mission is playable with its reference solution', () => {
  for (const item of ALL_MISSIONS) {
    const result = evaluateSubmission(item.solution, item)
    assert.equal(
      result.ok,
      true,
      `${item.id}: ${result.failures.join(' | ') || 'unknown failure'}`,
    )
  }
})

test('alternate valid solutions are accepted', () => {
  const mission = ALL_MISSIONS.find((item) => item.id === 'arena-sum-three')
  // ADD C then ADD B reaches the same result with a different instruction order.
  const alternate = mission.solution.replace('ADD B\nADD C', 'ADD C\nADD B')
  assert.equal(evaluateSubmission(alternate, mission).ok, true)
})

test('survival and boss stages generate valid playable missions', () => {
  for (let round = 1; round <= 14; round += 1) {
    const generated = getSurvivalMission(round)
    assert.ok(generated.title.startsWith(`ROUND ${round}`))
    assert.equal(generated.round, round)
    assert.equal(evaluateSubmission(generated.solution, generated).ok, true)
  }
  for (const battle of BOSS_BATTLES) {
    for (let stage = 0; stage < battle.stages.length; stage += 1) {
      const generated = getBossStage(battle.id, stage)
      assert.ok(generated)
      assert.equal(evaluateSubmission(generated.solution, generated).ok, true)
    }
  }
})

test('advancing resets the clock while preserving the run', () => {
  const progress = { completed: {} }
  const rush = { ...createSession('rush', progress), timeLeft: 3 }
  const nextRush = nextSession(rush, progress)
  assert.equal(nextRush.timeLeft, null)
  assert.equal(resolveMission(nextRush).id, 'rush-2')

  const survival = { ...createSession('survival', progress), lives: 2, timeLeft: 5 }
  const nextSurvival = nextSession(survival, progress)
  assert.equal(nextSurvival.round, 2)
  assert.equal(nextSurvival.lives, 2)
  assert.equal(nextSurvival.timeLeft, null)
  assert.equal(resolveMission(nextSurvival).round, 2)

  const boss = { ...createSession('boss', progress), timeLeft: 9 }
  const nextBoss = nextSession(boss, progress)
  assert.equal(nextBoss.stageIndex, 1)
  assert.equal(nextBoss.timeLeft, null)
})
