import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Flag,
  Heart,
  Lightbulb,
  LogOut,
  Play,
  RotateCcw,
  ShieldAlert,
  Timer,
} from 'lucide-react'
import Playground from './Playground.jsx'
import InstructionKeyboard from './InstructionKeyboard.jsx'
import MusicToggle from './MusicToggle.jsx'
import ResultPanel from './ResultPanel.jsx'
import ThemeToggle from './ThemeToggle.jsx'
import ReferenceSheet from './ReferenceSheet.jsx'
import { assemble, evaluateSubmission } from '../engine/index.js'
import { BOSS_BATTLES } from '../game/missions.js'
import { resolveMission } from '../game/session.js'
import { useAudio } from '../state/AudioContext.jsx'

const MODE_LABELS = {
  arena: 'ARENA',
  heist: 'HEIST',
  rush: 'RUSH',
  survival: 'SURVIVAL',
  boss: 'BOSS',
  imported: 'IMPORTED',
}

function formatTime(seconds) {
  const safe = Math.max(0, seconds || 0)
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

function resourceLabel(key) {
  const upper = String(key).toUpperCase()
  if (upper.startsWith('MEMORY:')) return `M[${upper.slice(7)}]`
  if (upper.startsWith('INPUT:') || upper.startsWith('PORT:')) return `IN[${upper.split(':')[1]}]`
  return upper
}

export default function MissionScreen({
  session,
  onSessionChange,
  onComplete,
  onAdvance,
  onExit,
  onRetry,
  onEndSession,
  onOpenSettings,
}) {
  const audio = useAudio()
  const playgroundRef = useRef(null)
  const mission = useMemo(() => resolveMission(session), [session])
  const [code, setCode] = useState(session.code || mission.starter)
  const [result, setResult] = useState(null)
  const [hintsUsed, setHintsUsed] = useState(session.hintsUsed || 0)
  const [attempts, setAttempts] = useState(session.attempts || 0)
  const [lives, setLives] = useState(session.lives ?? 3)
  const [timeLeft, setTimeLeft] = useState(session.timeLeft ?? mission.timeLimit ?? null)
  const [finished, setFinished] = useState(false)
  const [timedOut, setTimedOut] = useState(false)
  const [gameOver, setGameOver] = useState(false)
  const [reward, setReward] = useState(null)
  const [showBrief, setShowBrief] = useState(true)
  const [showRefs, setShowRefs] = useState(false)

  const instructionCount = useMemo(() => assemble(code).instructions.length, [code])
  const resources = Object.entries(mission.initialState || {})
  const mode = session.mode

  useEffect(() => {
    onSessionChange({ code, hintsUsed, attempts, lives, timeLeft })
  }, [code, hintsUsed, attempts, lives, timeLeft, onSessionChange])

  useEffect(() => {
    if (finished || gameOver || !mission.timeLimit || timeLeft === null) return undefined
    const timer = window.setInterval(() => setTimeLeft((value) => Math.max(0, value - 1)), 1000)
    return () => window.clearInterval(timer)
  }, [finished, gameOver, mission.timeLimit, mission.id, timeLeft === null])

  useEffect(() => {
    if (timeLeft === 0 && !finished && !gameOver) {
      setFinished(true)
      setTimedOut(true)
      audio.playSfx('error')
      if (mode === 'survival') {
        const remaining = lives - 1
        setLives(remaining)
        if (remaining <= 0) {
          setGameOver(true)
          onEndSession()
        }
      }
    }
  }, [timeLeft, finished, gameOver, mode, lives, audio, onEndSession])

  const execute = () => {
    if (finished) return
    const evaluation = evaluateSubmission(code, mission)
    const nextAttempts = attempts + 1
    setResult(evaluation)
    setAttempts(nextAttempts)
    if (evaluation.ok) {
      setFinished(true)
      const battle = BOSS_BATTLES.find((item) => item.id === session.battleId)
      const bossComplete = mode === 'boss' && battle && (session.stageIndex || 0) === battle.stages.length - 1
      const outcome = onComplete({
        mission,
        instructions: evaluation.constraints.count,
        hintsUsed,
        attempts: nextAttempts,
        secondsLeft: timeLeft === null ? undefined : timeLeft,
        mode,
        round: session.round,
        bossComplete,
      })
      setReward(outcome)
      audio.playSfx('success')
    } else {
      audio.playSfx('error')
      if (mode === 'survival') {
        const remaining = lives - 1
        setLives(remaining)
        if (remaining <= 0) {
          setGameOver(true)
          setFinished(true)
          onEndSession()
        }
      }
    }
  }

  const reset = () => {
    setCode(mission.starter)
    setResult(null)
    audio.playSfx('click')
  }

  const revealHint = () => {
    if (hintsUsed >= (mission.hints || []).length) return
    setHintsUsed((value) => value + 1)
    audio.playSfx('xp')
  }

  const restrictions = []
  if (mission.constraints?.instructionLimit) restrictions.push(`MAX ${mission.constraints.instructionLimit} OPS`)
  if (mission.constraints?.minimumInstructions) restrictions.push(`MIN ${mission.constraints.minimumInstructions} OPS`)
  if (mission.constraints?.bannedInstructions?.length) {
    restrictions.push(`NO ${mission.constraints.bannedInstructions.join(' / ')}`)
  }
  if (mission.constraints?.noTemporaryMemory) restrictions.push('NO TEMP MEMORY')
  if (mission.constraints?.requiredPairs?.length) restrictions.push(`USE ${mission.constraints.requiredPairs.join('/')}`)

  const overlay = reward || timedOut || gameOver

  return (
    <main className="screen mission-screen">
      <header className="mission-header">
        <button type="button" className="icon-button" onClick={() => { audio.playSfx('click'); onExit() }} aria-label="Exit mission">
          <ArrowLeft size={19} />
        </button>
        <div className="mission-heading">
          <span className="mission-chapter">{mission.chapter}</span>
          <strong>{mission.title}</strong>
        </div>
        <div className="mission-status">
          <span className="mode-badge">{MODE_LABELS[mode] || 'MISSION'}</span>
          {mission.timeLimit && (
            <span className={`timer-badge ${timeLeft <= 10 ? 'danger' : ''}`}>
              <Timer size={14} /> {formatTime(timeLeft)}
            </span>
          )}
          {mode === 'survival' && (
            <span className="lives-badge">
              <Heart size={14} fill="currentColor" /> {lives}
            </span>
          )}
        </div>
      </header>

      <div className="mission-workspace">
        <section className={`brief-panel ${showBrief ? '' : 'collapsed'}`}>
          <button type="button" className="brief-toggle" onClick={() => setShowBrief((value) => !value)}>
            <Flag size={15} /> MISSION BRIEF <ChevronDown size={15} className={showBrief ? 'rotated' : ''} />
          </button>
          {showBrief && (
            <div className="brief-body">
              <p>{mission.briefing}</p>
              <p className="objective-line"><span>OBJECTIVE</span> {mission.objective}</p>
              <div className="chip-row">
                {resources.map(([key, value]) => (
                  <span className="data-chip" key={key}>
                    {resourceLabel(key)} <b>{String(value).toUpperCase()}</b>
                  </span>
                ))}
                {restrictions.map((item) => <span className="rule-chip" key={item}>{item}</span>)}
              </div>
            </div>
          )}
        </section>

        <div className="mission-tools">
          <button type="button" className="tool-button" onClick={() => setShowRefs(true)}>
            <BookOpen size={15} /> REFS
          </button>
          <button type="button" className="tool-button" onClick={revealHint} disabled={hintsUsed >= (mission.hints || []).length}>
            <Lightbulb size={15} /> HINT {mission.hints?.length ? `${hintsUsed}/${mission.hints.length}` : ''}
          </button>
          <button type="button" className="tool-button" onClick={onExit}>
            <LogOut size={15} /> EXIT
          </button>
          <MusicToggle variant="tool" />
          <ThemeToggle variant="tool" onOpenSettings={onOpenSettings} />
        </div>
        <Playground
          ref={playgroundRef}
          value={code}
          onChange={setCode}
          instructionCount={instructionCount}
          instructionLimit={mission.constraints?.instructionLimit}
          disabled={finished}
        />

        <div className="playground-actions">
          <button type="button" className="primary-button execute-button" onClick={execute} disabled={finished}>
            <Play size={17} fill="currentColor" /> EXECUTE
          </button>
          <button type="button" className="ghost-button" onClick={reset} disabled={finished} aria-label="Reset program">
            <RotateCcw size={17} /> RESET
          </button>
        </div>

        <ResultPanel result={result} />
      </div>

      <InstructionKeyboard
        disabled={finished}
        onInsert={(token, meta) => playgroundRef.current?.insert(token, meta)}
        onBackspace={() => playgroundRef.current?.backspace()}
        onEnter={() => playgroundRef.current?.enter()}
        onSpace={() => playgroundRef.current?.space()}
      />

      {showRefs && <ReferenceSheet onClose={() => setShowRefs(false)} />}

      {overlay && (
        <div className="overlay-backdrop">
          <section className={`outcome-card ${reward ? 'victory' : 'defeat'}`}>
            {reward && (
              <>
                <span className="outcome-kicker">MISSION CLEARED</span>
                <h2>{mode === 'boss' ? 'BOSS STAGE DOWN' : 'SYSTEM BREACHED'}</h2>
                <div className="score-block">
                  <strong>+{reward.awardedXp}</strong><span>XP</span>
                  <em>{reward.score} PTS</em>
                </div>
                <div className="score-lines">
                  <span>EFFICIENCY <b>+{reward.efficiency}</b></span>
                  {reward.speed > 0 && <span>SPEED <b>+{reward.speed}</b></span>}
                  {reward.penalties > 0 && <span>PENALTIES <b>-{reward.penalties}</b></span>}
                  {!reward.firstClear && <span>REPLAY XP REDUCED</span>}
                </div>
                {reward.unlockedAchievements.map((item) => (
                  <p className="unlock-line" key={item.id}>UNLOCKED · {item.name}</p>
                ))}
                {reward.unlockedModes.map((item) => (
                  <p className="unlock-line" key={item.id}>NEW MODE · {item.name}</p>
                ))}
                <div className="outcome-actions">
                  <button type="button" className="primary-button" onClick={onAdvance}>
                    {mode === 'survival' ? 'NEXT ROUND' : mode === 'boss' ? 'NEXT STAGE' : 'NEXT MISSION'}
                  </button>
                  <button type="button" className="secondary-button" onClick={onExit}>EXIT</button>
                </div>
              </>
            )}
            {timedOut && !reward && !gameOver && (
              <>
                <span className="outcome-kicker">CLOCK ZERO</span>
                <h2>TIME EXPIRED</h2>
                <p className="outcome-note">The mission window closed. Recompile and try again.</p>
                <div className="outcome-actions">
                  <button type="button" className="primary-button" onClick={onRetry}><RotateCcw size={16} /> RETRY</button>
                  <button type="button" className="secondary-button" onClick={onExit}>EXIT</button>
                </div>
              </>
            )}
            {gameOver && (
              <>
                <ShieldAlert size={28} />
                <span className="outcome-kicker">SIGNAL LOST</span>
                <h2>RUN TERMINATED</h2>
                <p className="outcome-note">
                  You survived {Math.max(0, (session.round || 1) - 1)}{' '}
                  {Math.max(0, (session.round || 1) - 1) === 1 ? 'round' : 'rounds'}.
                </p>
                <div className="outcome-actions">
                  <button type="button" className="primary-button" onClick={onExit}>RETURN TO MODES</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  )
}
