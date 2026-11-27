import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  RotateCcw,
  X,
} from 'lucide-react'
import { checkQuestion, getQuestionList } from '@/api/client'
import { useResource } from '@/api/useResource'
import { useApp } from '@/state/AppContext'
import {
  Badge,
  Button,
  Card,
  CodeEditor,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
  ProgressBar,
} from '@/components/ui'

function normalizeAnswer(value) {
  if (value === null || value === undefined) return ''
  return String(value).trim().toUpperCase().replace(/\s+/g, '')
}

function answerLabel(value) {
  if (value === null || value === undefined) return ''
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'object') {
    return value.value != null ? String(value.value) : JSON.stringify(value)
  }
  return String(value)
}

function linesFromFailures(failures = []) {
  return failures
    .map((message) => String(message).match(/line\s+(\d+)/i))
    .filter(Boolean)
    .map((match) => Number(match[1]))
}

export default function MnemonicTraining() {
  const { data: questions, loading, offline } = useResource(
    () => getQuestionList(),
    [],
  )
  const { recordCompletion } = useApp()
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState(null)
  const [code, setCode] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hintsShown, setHintsShown] = useState(0)
  const [earned, setEarned] = useState(0)
  const [completed, setCompleted] = useState([])

  const list = useMemo(() => questions || [], [questions])
  const current = list[index]
  const finished = list.length > 0 && index >= list.length
  const hasProgram = Boolean(current?.starter_code?.trim())
  const needsSelection = current?.question_type !== 'write_program'
  const canSubmit = !busy && (hasProgram ? (needsSelection ? Boolean(selected) : code.trim().length > 0) : Boolean(selected))
  const correctValue = submitted ? answerLabel(result?.correctAnswer) : ''

  useEffect(() => {
    if (!current) return
    setCode(current.starter_code || '')
    setSelected(null)
    setResult(null)
    setError('')
    setHintsShown(0)
  }, [current?.slug])

  async function submit() {
    if (!current || !canSubmit) return
    setBusy(true)
    setError('')
    try {
      const payload = hasProgram
        ? { source: code, ...(selected ? { answer: selected } : {}) }
        : { answer: selected }
      const response = await checkQuestion(current.slug, payload)
      setResult(response)
      setSubmitted(true)

      if (response.correct) {
        setEarned((value) => value + (response.xpReward || current.xp_reward || 0))
        setCompleted((items) => [...new Set([...items, current.slug])])
      }

      await recordCompletion({
        contentType: 'question',
        contentId: current.id,
        status: response.correct ? 'completed' : 'attempted',
        score: response.correct ? 100 : 0,
        metadata: { mode: current.mode || 'mnemonic', title: current.title },
      })
    } catch (requestError) {
      setError(requestError.message || 'Could not check this answer.')
    } finally {
      setBusy(false)
    }
  }

  function next() {
    setIndex((value) => value + 1)
    setSelected(null)
    setResult(null)
    setSubmitted(false)
    setHintsShown(0)
    setError('')
  }

  function restart() {
    setIndex(0)
    setSelected(null)
    setResult(null)
    setSubmitted(false)
    setHintsShown(0)
    setEarned(0)
    setCompleted([])
    setError('')
  }

  if (loading) return <LoadingState label="Loading mnemonic drills..." />

  if (finished) {
    return (
      <div>
        <PageHeader
          eyebrow="Session complete"
          title="Drill set cleared."
          description="Your results have been saved to your guest profile."
        />
        <Panel>
          <div className="panel-body" style={{ textAlign: 'center', padding: 50 }}>
            <div className="empty-icon" style={{ margin: '0 auto 16px', color: 'var(--success)' }}>
              <Check size={22} />
            </div>
            <h2 className="page-title" style={{ fontSize: 30 }}>{completed.length} / {list.length} correct</h2>
            <p className="muted">Session XP earned: <span className="mono text-crimson">+{earned}</span></p>
            <Button variant="primary" onClick={restart} style={{ marginTop: 18 }}>
              <RotateCcw size={14} /> Restart set
            </Button>
          </div>
        </Panel>
      </div>
    )
  }

  if (!current) {
    return (
      <div>
        <PageHeader
          eyebrow="Training mode 01"
          title="Mnemonic Training"
          description="Build instant recall of Intel 8085 instructions, flags, and addressing rules."
        />
        <Panel>
          <EmptyState
            icon={BookOpen}
            title="No drills available"
            text={offline
              ? 'The question bank is served by Django. Start the API and run the seed command to load questions.'
              : 'The seeded question bank is empty. Run python manage.py seed_content.'}
          />
        </Panel>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Training mode 01"
        title="Mnemonic Training"
        description="Identify the correct 8085 instruction behavior or execute a short program. Explanations appear only after you submit."
        actions={
          offline ? <Badge tone="gold">Offline content</Badge> : <Badge tone="success">API connected</Badge>
        }
      />

      <div style={{ marginBottom: 16 }}>
        <div className="progress-meta" style={{ marginBottom: 7 }}>
          <span>Question {index + 1} of {list.length}</span>
          <span>{Math.round((index / list.length) * 100)}% complete</span>
        </div>
        <ProgressBar value={(index / list.length) * 100} />
      </div>

      <div className="split">
        <div>
          <Panel>
            <PanelHeader
              icon={BookOpen}
              title={current.title}
              action={<Badge>{current.difficulty}</Badge>}
            />
            <div className="panel-body">
              <motion.p
                key={current.slug}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ marginTop: 0, marginBottom: 20, fontSize: 16, lineHeight: 1.6, whiteSpace: 'pre-line' }}
              >
                {current.prompt}
              </motion.p>

              {hasProgram && (
                <div style={{ marginBottom: 18 }}>
                  <div className="detail-label" style={{ marginBottom: 8 }}>Program to execute</div>
                  <CodeEditor
                    value={code}
                    onChange={setCode}
                    minHeight={150}
                    readOnly={submitted}
                    activeLine={submitted ? result?.state?.currentLine : null}
                    errorLines={submitted ? linesFromFailures(result?.failures) : []}
                    filename={`${current.slug}.asm`}
                  />
                </div>
              )}

              {(current.options || []).length > 0 && (
                <div className="grid" style={{ gap: 10 }}>
                  {current.options.map((option, optionIndex) => {
                    const isRevealedCorrect = submitted && normalizeAnswer(option) === normalizeAnswer(correctValue)
                    const optionClass = submitted
                      ? isRevealedCorrect
                        ? 'correct'
                        : normalizeAnswer(option) === normalizeAnswer(selected)
                          ? 'wrong'
                          : ''
                      : normalizeAnswer(option) === normalizeAnswer(selected)
                        ? 'selected'
                        : ''
                    return (
                      <button
                        key={option}
                        type="button"
                        className={`quiz-option ${optionClass}`}
                        onClick={() => !submitted && setSelected(option)}
                        disabled={submitted || busy}
                      >
                        <span className="option-key">{String.fromCharCode(65 + optionIndex)}</span>
                        {option}
                      </button>
                    )
                  })}
                </div>
              )}

              {error && <div className="feedback" style={{ marginTop: 14, color: 'var(--danger)' }}>{error}</div>}

              {submitted && (
                <motion.div
                  className={`feedback ${result?.correct ? 'success' : ''}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{ marginTop: 18 }}
                >
                  <strong style={{ color: result?.correct ? 'var(--success)' : 'var(--danger)' }}>
                    {result?.correct ? 'Correct.' : 'Not quite.'}
                  </strong>{' '}
                  {result?.explanation}
                  {correctValue && (
                    <div style={{ marginTop: 8 }} className="mono">
                      Correct answer: {correctValue}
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
                    {busy ? 'Checking...' : 'Submit answer'} <Check size={14} />
                  </Button>
                ) : (
                  <Button variant="primary" onClick={next}>
                    {index === list.length - 1 ? 'Finish set' : 'Next question'} <ArrowRight size={14} />
                  </Button>
                )}
              </div>
            </div>
          </Panel>
        </div>

        <div>
          <Panel>
            <PanelHeader icon={CircleHelp} title="Hints" />
            <div className="panel-body">
              {(current.hints || []).slice(0, hintsShown).map((hint) => (
                <div className="feedback" key={hint} style={{ marginTop: 0, marginBottom: 10 }}>
                  {hint}
                </div>
              ))}
              {hintsShown < (current.hints || []).length ? (
                <Button variant="ghost" onClick={() => setHintsShown((value) => value + 1)}>
                  Reveal hint {hintsShown + 1}
                </Button>
              ) : (
                <p className="muted" style={{ fontSize: 12 }}>All hints revealed for this question.</p>
              )}
            </div>
          </Panel>

          <Card style={{ marginTop: 16 }}>
            <div className="stat-card-head">
              <span>Session score</span>
              <X size={14} />
            </div>
            <div className="stat-value">{completed.length}</div>
            <div className="stat-note">correct answers this session</div>
            <div className="stat-note text-crimson">+{earned} XP earned</div>
          </Card>
        </div>
      </div>
    </div>
  )
}
