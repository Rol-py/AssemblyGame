import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Cpu,
  Lightbulb,
  Search,
  Shield,
  Trophy,
  X,
} from 'lucide-react'
import { checkDetectiveCase, getDetectiveCases, getDetectiveStages } from '@/api/client'
import { useResource } from '@/api/useResource'
import { useApp } from '@/state/AppContext'
import { useAudio } from '@/state/AudioContext'
import {
  Badge,
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
  ProgressBar,
} from '@/components/ui'
import { MemoryViewer, RegisterPanel, TracePanel } from '@/components/game'

const STAGE_FALLBACK = [
  { stage: 1, label: 'Instruction Identification' },
  { stage: 2, label: 'Find the Culprit' },
  { stage: 3, label: 'Predict the Processor' },
  { stage: 4, label: 'Execution Detective' },
  { stage: 5, label: 'Master Detective' },
]

function actualValue(actual = {}, target) {
  if (actual[target] !== undefined) return actual[target]
  const key = Object.keys(actual).find((item) => item.toUpperCase() === String(target).toUpperCase())
  return key ? actual[key] : null
}

function revealText(result) {
  const answer = result?.correctAnswer
  if (answer === null || answer === undefined) return ''
  if (typeof answer === 'string') return answer
  if (answer.value !== undefined) return String(answer.value)
  if (answer.line !== undefined) {
    return `Line ${answer.line}${answer.correction ? ` → ${answer.correction}` : ''}`
  }
  return JSON.stringify(answer)
}

function checkpointAnswerMap(answers = {}) {
  return Object.fromEntries(
    Object.entries(answers).filter(([key, value]) => key !== 'value' && value !== ''),
  )
}

export default function InstructionDetective() {
  const { data: cases, loading: casesLoading, offline } = useResource(
    () => getDetectiveCases(),
    [],
  )
  const { data: stages } = useResource(() => getDetectiveStages(), [])
  const { dashboard, recordCompletion } = useApp()
  const audio = useAudio()

  const [stage, setStage] = useState(1)
  const [activeSlug, setActiveSlug] = useState(null)
  const [selectedOption, setSelectedOption] = useState(null)
  const [selectedLine, setSelectedLine] = useState(null)
  const [predictions, setPredictions] = useState({})
  const [checkpointAnswers, setCheckpointAnswers] = useState({})
  const [result, setResult] = useState(null)
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hintsShown, setHintsShown] = useState(0)
  const [attempts, setAttempts] = useState({})
  const [completed, setCompleted] = useState([])
  const [sessionXp, setSessionXp] = useState(0)
  const [startTime, setStartTime] = useState(Date.now())
  const [selectedStep, setSelectedStep] = useState(null)

  const caseList = useMemo(() => cases || [], [cases])
  const stageList = useMemo(() => (stages?.length ? stages : STAGE_FALLBACK), [stages])
  const currentStage = stageList.find((item) => Number(item.stage) === Number(stage)) || stageList[0]
  const stageCases = useMemo(
    () => caseList
      .filter((item) => Number(item.stage) === Number(stage))
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [caseList, stage],
  )
  const current = stageCases.find((item) => item.slug === activeSlug) || stageCases[0] || null
  const sourceLines = useMemo(
    () => String(current?.source || '').split('\n').filter((line) => line.trim()),
    [current?.slug],
  )
  const solvedIds = useMemo(() => new Set(completed.map((id) => Number(id))), [completed])

  useEffect(() => {
    const ids = (dashboard?.recent_activity || [])
      .filter((item) => item.content_type === 'detective' && item.status === 'completed')
      .map((item) => Number(item.content_id))
    if (ids.length) setCompleted((items) => [...new Set([...items, ...ids])])
  }, [dashboard?.recent_activity])

  useEffect(() => {
    setActiveSlug(null)
  }, [stage])

  useEffect(() => {
    if (!current) return
    setSelectedOption(null)
    setSelectedLine(null)
    setPredictions({})
    setCheckpointAnswers({})
    setResult(null)
    setSubmitted(false)
    setError('')
    setHintsShown(0)
    setSelectedStep(null)
    setStartTime(Date.now())
  }, [current?.slug])

  const targets = useMemo(() => {
    if (!current) return []
    if (current.check_type === 'checkpoints') {
      return Array.from(new Set((current.checkpoints || []).flatMap((item) => item.targets || [])))
    }
    return current.targets || []
  }, [current?.slug])

  const checkpointComplete = useMemo(() => {
    if (!current || current.check_type !== 'checkpoints') return true
    return (current.checkpoints || []).every((item) =>
      (item.targets || []).every((target) =>
        String(checkpointAnswers[`${item.step}.${target}`] || '').trim(),
      ),
    )
  }, [current?.slug, checkpointAnswers])

  const canSubmit = useMemo(() => {
    if (!current || busy || submitted) return false
    if (current.check_type === 'options') return Boolean(selectedOption)
    if (current.check_type === 'culprit') return selectedLine !== null
    if (current.check_type === 'prediction') {
      return targets.length > 0 && targets.every((target) => String(predictions[target] || '').trim())
    }
    return checkpointComplete
  }, [current?.slug, selectedOption, selectedLine, predictions, checkpointAnswers, busy, submitted])

  function buildAnswer() {
    if (!current) return null
    if (current.check_type === 'options') return selectedOption
    if (current.check_type === 'culprit') return { line: Number(selectedLine) }
    if (current.check_type === 'prediction') {
      return Object.fromEntries(
        targets.map((target) => [target, String(predictions[target] || '').trim()]),
      )
    }
    const payload = {}
    ;(current.checkpoints || []).forEach((item) => {
      const step = String(item.step)
      payload[step] = {}
      ;(item.targets || []).forEach((target) => {
        const value = checkpointAnswers[`${item.step}.${target}`]
        if (String(value || '').trim()) payload[step][target] = value
      })
    })
    return payload
  }

  async function submit() {
    if (!current || !canSubmit) return
    setBusy(true)
    setError('')
    try {
      const response = await checkDetectiveCase(current.slug, { answer: buildAnswer() })
      setResult(response)
      setSubmitted(true)
      setSelectedStep(response.trace?.length ? response.trace.length - 1 : null)
      audio.playSfx(response.correct ? 'correct' : 'wrong')

      const attemptsForCase = (attempts[current.slug] || 0) + 1
      setAttempts((items) => ({ ...items, [current.slug]: attemptsForCase }))
      const elapsed = Math.max(1, Math.round((Date.now() - startTime) / 1000))
      const score = response.correct
        ? Math.max(50, 100 - hintsShown * 15 - (attemptsForCase - 1) * 10)
        : 0

      const completion = await recordCompletion({
        contentType: 'detective',
        contentId: current.id,
        status: response.correct ? 'completed' : 'attempted',
        score,
        timeTakenSeconds: elapsed,
        bonusXp: response.correct && score >= 95 ? 5 : 0,
        metadata: {
          mode: 'detective',
          title: current.title,
          slug: current.slug,
          stage: current.stage,
          checkType: current.check_type,
          correct: response.correct,
          attempts: attemptsForCase,
          score,
        },
      })

      if (response.correct) {
        setCompleted((items) => [...new Set([...items, current.id])])
        setSessionXp((value) => value + (completion?.xp_awarded || 0))
        audio.playSfx('xp')
      }
    } catch (requestError) {
      setError(requestError.message || 'Could not check this case.')
      audio.playSfx('wrong')
    } finally {
      setBusy(false)
    }
  }

  function nextCase() {
    if (!current) return
    const index = stageCases.findIndex((item) => item.slug === current.slug)
    if (index < stageCases.length - 1) {
      setActiveSlug(stageCases[index + 1].slug)
    } else if (Number(stage) < 5) {
      setStage(Number(stage) + 1)
    }
    audio.playSfx('step')
  }

  function retry() {
    setSelectedOption(null)
    setSelectedLine(null)
    setPredictions({})
    setCheckpointAnswers({})
    setResult(null)
    setSubmitted(false)
    setError('')
    setHintsShown(0)
    setSelectedStep(null)
    setStartTime(Date.now())
    audio.playSfx('click')
  }

  if (casesLoading) return <LoadingState label="Opening case files..." />

  return (
    <div>
      <PageHeader
        eyebrow="Primary game 02"
        title="Instruction Detective"
        description="Investigate 8085 instructions, expose faulty lines, predict real processor state, and reconstruct execution from emulator evidence."
        actions={
          offline ? <Badge tone="gold">Offline case files</Badge> : <Badge tone="success">API connected</Badge>
        }
      />

      <div className="detective-stages">
        {stageList.map((item) => {
          const solved = caseList.filter((caseItem) =>
            Number(caseItem.stage) === Number(item.stage) && solvedIds.has(Number(caseItem.id)),
          ).length
          const total = caseList.filter((caseItem) => Number(caseItem.stage) === Number(item.stage)).length
          return (
            <button
              type="button"
              key={item.stage}
              className={`detective-stage ${Number(stage) === Number(item.stage) ? 'active' : ''}`}
              onClick={() => {
                setStage(Number(item.stage))
                audio.playSfx('click')
              }}
            >
              <span className="detective-stage-number">{String(item.stage).padStart(2, '0')}</span>
              <span className="detective-stage-label">{item.label}</span>
              <span className="detective-stage-count">{solved}/{total}</span>
            </button>
          )
        })}
      </div>

      {!current ? (
        <Panel>
          <EmptyState
            icon={Search}
            title={`No cases in stage ${stage}`}
            text="Run python manage.py seed_content to load the Instruction Detective case files."
          />
        </Panel>
      ) : (
        <div className="split detective-layout">
          <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <Panel>
              <PanelHeader
                icon={Search}
                title="Case files"
                action={<Badge>{stageCases.length}</Badge>}
              />
              <div className="case-list">
                {stageCases.map((item) => (
                  <button
                    type="button"
                    key={item.slug}
                    className={`case-row ${current.slug === item.slug ? 'active' : ''}`}
                    onClick={() => {
                      setActiveSlug(item.slug)
                      audio.playSfx('click')
                    }}
                  >
                    <div className="case-row-title">{item.title}</div>
                    <div className="case-row-meta">
                      {item.difficulty} · {item.xp_reward} XP
                    </div>
                    {solvedIds.has(Number(item.id)) && (
                      <Badge tone="success"><Check size={10} /> Solved</Badge>
                    )}
                  </button>
                ))}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                icon={Lightbulb}
                title="Hints"
                action={<Badge>{Math.min(hintsShown, (current.hints || []).length)}/{(current.hints || []).length}</Badge>}
              />
              <div className="panel-body">
                {(current.hints || []).slice(0, hintsShown).map((hint) => (
                  <div className="feedback" key={hint} style={{ marginBottom: 10 }}>{hint}</div>
                ))}
                {hintsShown < (current.hints || []).length ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setHintsShown((value) => value + 1)
                      audio.playSfx('click')
                    }}
                  >
                    Reveal hint {hintsShown + 1}
                  </Button>
                ) : (
                  <p className="muted" style={{ fontSize: 12 }}>All hints revealed.</p>
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader icon={Trophy} title="Session" action={<Badge tone="gold">+{sessionXp} XP</Badge>} />
              <div className="panel-body">
                <div className="score-grid">
                  <div><span>Solved</span><strong>{solvedIds.size}/{caseList.length}</strong></div>
                  <div><span>Attempts</span><strong>{attempts[current.slug] || 0}</strong></div>
                  <div><span>Hints</span><strong>{hintsShown}</strong></div>
                  <div><span>Stage</span><strong>{stage}/5</strong></div>
                </div>
              </div>
            </Panel>
          </div>

          <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <Panel>
              <PanelHeader
                icon={Shield}
                title={current.title}
                action={
                  <div className="btn-group">
                    <Badge>{current.difficulty}</Badge>
                    {current.time_limit_seconds && (
                      <Badge tone="gold"><Clock3 size={10} /> {current.time_limit_seconds}s</Badge>
                    )}
                  </div>
                }
              />
              <div className="panel-body">
                <motion.p
                  key={current.slug}
                  className="mission-prompt"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  {current.prompt}
                </motion.p>

                {current.check_type === 'options' && (
                  <div className="detective-options">
                    {(current.options || []).map((option, index) => {
                      const isSelected = selectedOption === option
                      const isCorrect = submitted && option === revealText(result)
                      const isWrong = submitted && isSelected && !result?.correct
                      return (
                        <button
                          type="button"
                          key={option}
                          className={`detective-option ${isSelected ? 'selected' : ''} ${isCorrect ? 'correct' : ''} ${isWrong ? 'wrong' : ''}`}
                          onClick={() => {
                            if (submitted) return
                            setSelectedOption(option)
                            audio.playSfx('click')
                          }}
                          disabled={submitted || busy}
                        >
                          <span className="option-key">{String.fromCharCode(65 + index)}</span>
                          {option}
                        </button>
                      )
                    })}
                  </div>
                )}

                {current.check_type === 'culprit' && (
                  <div className="detective-source">
                    <div className="detail-label" style={{ marginBottom: 8 }}>
                      Select the suspicious line
                    </div>
                    {sourceLines.map((line, index) => {
                      const lineNumber = index + 1
                      const revealedLine = submitted ? Number(result?.correctAnswer?.line) : null
                      const classes = [
                        'source-line',
                        selectedLine === lineNumber ? 'selected' : '',
                        submitted && revealedLine === lineNumber ? 'culprit' : '',
                      ].filter(Boolean).join(' ')
                      return (
                        <button
                          type="button"
                          className={classes}
                          key={`${lineNumber}-${line}`}
                          onClick={() => {
                            if (submitted) return
                            setSelectedLine(lineNumber)
                            audio.playSfx('click')
                          }}
                          disabled={submitted || busy}
                        >
                          <span className="line-no">{lineNumber}</span>
                          <code>{line}</code>
                          {submitted && revealedLine === lineNumber && (
                            <Badge tone="crimson">Culprit</Badge>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}

                {current.check_type === 'prediction' && (
                  <div className="prediction-workspace">
                    <div className="detail-label" style={{ marginBottom: 8 }}>
                      Predict the final processor state
                    </div>
                    <div className="prediction-grid">
                      {targets.map((target) => (
                        <label className="prediction-field" key={target}>
                          <span>{target}</span>
                          <input
                            type="text"
                            value={predictions[target] || ''}
                            placeholder={target.startsWith('memory:') ? '5A' : '08'}
                            onChange={(event) => setPredictions((values) => ({
                              ...values,
                              [target]: event.target.value,
                            }))}
                            disabled={submitted || busy}
                          />
                          {submitted && (
                            <small>Actual: {actualValue(result?.actual, target) ?? '—'}</small>
                          )}
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {current.check_type === 'checkpoints' && (
                  <div className="checkpoint-workspace">
                    <div className="detail-label" style={{ marginBottom: 10 }}>
                      Predict the state after each marked instruction
                    </div>
                    {(current.checkpoints || []).map((item) => (
                      <div className="checkpoint-card" key={item.step}>
                        <div className="checkpoint-head">
                          <Badge tone="crimson">STEP {item.step}</Badge>
                          <span>{sourceLines[Number(item.step) - 1] || 'Instruction'}</span>
                        </div>
                        <div className="prediction-grid">
                          {(item.targets || []).map((target) => {
                            const key = `${item.step}.${target}`
                            const actual = submitted
                              ? actualValue(result?.checkpoints?.[String(item.step)]?.actual, target)
                              : null
                            return (
                              <label className="prediction-field" key={key}>
                                <span>{target}</span>
                                <input
                                  type="text"
                                  value={checkpointAnswers[key] || ''}
                                  placeholder="value"
                                  onChange={(event) => setCheckpointAnswers((values) => ({
                                    ...values,
                                    [key]: event.target.value,
                                  }))}
                                  disabled={submitted || busy}
                                />
                                {submitted && <small>Actual: {actual ?? '—'}</small>}
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {error && <div className="feedback error-message">{error}</div>}

                {submitted && (
                  <motion.div
                    className={`feedback ${result?.correct ? 'success' : ''}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    style={{ marginTop: 18 }}
                  >
                    <strong style={{ color: result?.correct ? 'var(--success)' : 'var(--danger)' }}>
                      {result?.correct ? 'Case closed.' : 'Evidence does not match.'}
                    </strong>{' '}
                    {result?.explanation}
                    {revealText(result) && (
                      <div style={{ marginTop: 8 }} className="mono">
                        Revealed: {revealText(result)}
                      </div>
                    )}
                    {(result?.failures || []).map((failure) => (
                      <div key={failure} style={{ marginTop: 4, fontSize: 11 }}>· {failure}</div>
                    ))}
                  </motion.div>
                )}

                <div className="btn-group" style={{ marginTop: 22 }}>
                  {!submitted ? (
                    <Button variant="primary" onClick={submit} disabled={!canSubmit}>
                      <Search size={14} /> {busy ? 'Checking...' : 'Submit findings'}
                    </Button>
                  ) : (
                    <>
                      <Button variant="primary" onClick={nextCase}>
                        Next case <ArrowRight size={14} />
                      </Button>
                      <Button variant="ghost" onClick={retry}>
                        Retry case
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                icon={Cpu}
                title="Evidence locker"
                action={
                  <Badge tone={result ? 'success' : ''}>
                    {result ? `${result.trace?.length || 0} steps` : 'Sealed'}
                  </Badge>
                }
              />
              <div className="panel-body">
                <div className="source-code-readonly">
                  <div className="detail-label" style={{ marginBottom: 8 }}>Case program</div>
                  <code>{current.source || '(no source for this case)'}</code>
                </div>
                {result?.state ? (
                  <div style={{ display: 'grid', gap: 16 }}>
                    {(result?.assemblerErrors || []).map((message) => (
                      <div className="feedback" key={message}>
                        <strong>Assembler evidence:</strong> {message}
                      </div>
                    ))}
                    {result?.state?.error && (
                      <div className="feedback">
                        <strong>Execution stopped:</strong> {result.state.error}
                      </div>
                    )}
                    <RegisterPanel state={result.state} />
                    <MemoryViewer state={result.state} center={0x2000} count={16} />
                    <TracePanel
                      trace={result.trace || []}
                      activeStep={selectedStep}
                      onSelect={setSelectedStep}
                    />
                  </div>
                ) : (
                  <EmptyState
                    icon={CircleHelp}
                    title="Evidence sealed"
                    text="Submit your findings to reveal the real trace and processor state."
                  />
                )}
              </div>
            </Panel>
          </div>

          <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <Panel>
              <PanelHeader icon={Activity} title="Stage briefing" />
              <div className="panel-body">
                <div className="stage-brief-number">{String(stage).padStart(2, '0')}</div>
                <div className="stage-brief-title">{currentStage?.label || `Stage ${stage}`}</div>
                <p className="muted" style={{ fontSize: 12 }}>
                  Stage 1 identifies instructions. Stage 2 finds faulty lines. Stage 3 predicts final
                  state. Stage 4 reconstructs execution. Stage 5 combines branches, carry, and stack
                  evidence.
                </p>
                <div className="progress-meta" style={{ marginTop: 14 }}>
                  <span>Stage cases</span>
                  <span>{stageCases.filter((item) => solvedIds.has(Number(item.id))).length}/{stageCases.length}</span>
                </div>
                <ProgressBar
                  value={stageCases.length
                    ? (stageCases.filter((item) => solvedIds.has(Number(item.id))).length / stageCases.length) * 100
                    : 0}
                  animated={false}
                />
              </div>
            </Panel>

            <Panel>
              <PanelHeader icon={Shield} title="Investigation rules" />
              <div className="panel-body">
                <div className="rule-list">
                  <div><Check size={13} /> Every prediction is checked by the Django 8085 emulator.</div>
                  <div><Check size={13} /> Answers, traces, and explanations stay hidden until you submit.</div>
                  <div><Check size={13} /> First completions award XP; replays do not duplicate rewards.</div>
                  <div><X size={13} /> Guessing without evidence will be flagged by the real machine state.</div>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
