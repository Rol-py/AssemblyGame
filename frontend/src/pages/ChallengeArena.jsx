import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  Clock3,
  Play,
  RotateCcw,
  ShieldAlert,
  Swords,
  XCircle,
} from 'lucide-react'
import { getChallengeList, validateSubmission } from '@/api/client'
import { useResource } from '@/api/useResource'
import { useApp } from '@/state/AppContext'
import { MODE_CARDS } from '@/config/navigation'
import {
  Badge,
  Button,
  CodeEditor,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
} from '@/components/ui'
import { ChallengeCard, ExplanationPanel, TracePanel } from '@/components/game'
import { formatClock } from '@/lib/progression'

export default function ChallengeArena() {
  const { data: challenges, loading } = useResource(
    () => getChallengeList({ mode: 'challenge' }),
    [],
  )
  const { recordCompletion } = useApp()
  const [activeSlug, setActiveSlug] = useState(null)
  const [code, setCode] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [running, setRunning] = useState(false)
  const [machine, setMachine] = useState(null)
  const [result, setResult] = useState(null)
  const [selectedStep, setSelectedStep] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [completed, setCompleted] = useState([])

  const list = useMemo(() => challenges || [], [challenges])
  const current = list.find((item) => item.slug === activeSlug) || list[0]

  useEffect(() => {
    if (!current) return
    setCode(current.starter_code || '')
    setSecondsLeft(current.time_limit_seconds || 0)
    setRunning(Boolean(current.time_limit_seconds))
    setMachine(null)
    setResult(null)
    setSelectedStep(null)
    setError('')
  }, [current?.slug])

  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          setRunning(false)
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [running, current?.slug])

  function selectChallenge(challenge) {
    setActiveSlug(challenge.slug)
  }

  async function submit() {
    if (!current) return
    setRunning(false)
    setBusy(true)
    setError('')
    const timeTaken = current.time_limit_seconds
      ? current.time_limit_seconds - secondsLeft
      : null
    try {
      const response = await validateSubmission({
        content_type: 'challenge',
        slug: current.slug,
        source: code,
        time_taken_seconds: timeTaken,
      })
      setMachine(response.state)
      setResult(response)
      setSelectedStep(response.trace.length ? response.trace.length - 1 : null)
      if (response.ok) setCompleted((items) => [...new Set([...items, current.slug])])

      await recordCompletion({
        contentType: 'challenge',
        contentId: current.id,
        status: response.ok ? 'completed' : 'attempted',
        score: response.ok ? 100 : 0,
        timeTakenSeconds: timeTaken,
        metadata: { mode: current.mode, title: current.title },
      })
    } catch (requestError) {
      setError(requestError.message || 'The emulator API is unavailable.')
      setResult(null)
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setCode(current?.starter_code || '')
    setSecondsLeft(current?.time_limit_seconds || 0)
    setRunning(Boolean(current?.time_limit_seconds))
    setResult(null)
    setMachine(null)
    setSelectedStep(null)
    setError('')
  }

  if (loading) return <LoadingState label="Loading challenge arena..." />

  if (!current) {
    return (
      <div>
        <PageHeader eyebrow="Training mode 03" title="Challenge Arena" />
        <Panel>
          <EmptyState
            icon={Swords}
            title="No challenges available"
            text="Seed the backend content to populate timed challenges."
          />
        </Panel>
      </div>
    )
  }

  const timedOut = Boolean(current.time_limit_seconds && secondsLeft <= 0)
  const failures = [
    ...(timedOut ? ['Time limit expired.'] : []),
    ...(result?.failures || []),
    ...(error ? [error] : []),
  ]
  const trace = result?.trace || []
  const selected = selectedStep !== null ? trace[selectedStep]?.explanation : null

  return (
    <div>
      <PageHeader
        eyebrow="Training mode 03"
        title="Challenge Arena"
        description="Timed programming tasks with instruction budgets and strict verification. Every submission is checked by executing your program."
        actions={
          <div className={`timer ${timedOut ? 'expired' : ''}`}>
            <Clock3 size={14} />
            {formatClock(secondsLeft)}
          </div>
        }
      />

      <div className="split">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader
              icon={Swords}
              title={current.title}
              action={
                <div className="card-meta">
                  {current.is_daily && <Badge tone="gold">Daily</Badge>}
                  <Badge>{current.difficulty}</Badge>
                  <Badge tone="gold">+{current.xp_reward} XP</Badge>
                </div>
              }
            />
            <div className="panel-body">
              <p style={{ marginTop: 0 }}>{current.description}</p>
              <div className="result-box" style={{ borderColor: 'var(--border)', background: 'var(--crimson-soft)', color: 'var(--text)' }}>
                <strong>Objective:</strong> {current.objective}
              </div>
              {(current.tags || []).length > 0 && (
                <div className="card-meta" style={{ marginTop: 14 }}>
                  {current.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}
                </div>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              icon={Play}
              title="Solution editor"
              action={
                <div className="btn-group">
                  <Button size="sm" variant="ghost" onClick={reset} disabled={busy}>
                    <RotateCcw size={13} /> Reset
                  </Button>
                  <Button size="sm" variant="primary" onClick={submit} disabled={busy}>
                    <Play size={13} /> {busy ? 'Checking...' : 'Submit solution'}
                  </Button>
                </div>
              }
            />
            <div className="panel-body">
              <CodeEditor
                value={code}
                onChange={setCode}
                minHeight={280}
                readOnly={busy}
                activeLine={result?.state?.currentLine}
                errorLines={failures
                  .map((message) => String(message).match(/line\s+(\d+)/i))
                  .filter(Boolean)
                  .map((match) => Number(match[1]))}
                filename={`${current.slug}.asm`}
              />
              {result && (
                <motion.div
                  className={`result-box ${result.ok && !timedOut ? '' : 'error'}`}
                  style={{ marginTop: 14 }}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {result.ok && !timedOut ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                    <strong>{result.ok && !timedOut ? 'Challenge cleared.' : 'Challenge not cleared.'}</strong>
                  </div>
                  {failures.map((failure) => (
                    <div key={failure} style={{ marginTop: 5, fontFamily: 'var(--mono)', fontSize: 11 }}>
                      · {failure}
                    </div>
                  ))}
                </motion.div>
              )}
              {!result && error && <div className="result-box error">· {error}</div>}
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              icon={ShieldAlert}
              title="Execution trace"
              action={<Badge>{trace.length} steps</Badge>}
            />
            <div className="panel-body">
              <TracePanel
                trace={trace}
                activeStep={selectedStep === null ? trace.length - 1 : selectedStep}
                onSelect={setSelectedStep}
              />
            </div>
          </Panel>

          {selected && (
            <Panel>
              <PanelHeader title="Step explanation" />
              <div className="panel-body"><ExplanationPanel explanation={selected} /></div>
            </Panel>
          )}
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader title="Challenge queue" />
            <div style={{ padding: 14, display: 'grid', gap: 12 }}>
              {list.map((challenge) => (
                <ChallengeCard
                  key={challenge.slug}
                  challenge={challenge}
                  selected={challenge.slug === current.slug}
                  onSelect={selectChallenge}
                  completed={completed.includes(challenge.slug)}
                />
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Constraints & target" />
            <div className="panel-body">
              <div className="detail-label">Expected state</div>
              <pre className="code-block">{JSON.stringify(current.expected_state || {}, null, 2)}</pre>
              <div className="detail-label" style={{ marginTop: 16 }}>Allowed instructions</div>
              <div className="card-meta" style={{ marginTop: 8 }}>
                {(current.allowed_instructions || []).length
                  ? current.allowed_instructions.map((item) => <Badge key={item} tone="success">{item}</Badge>)
                  : <Badge>All supported instructions</Badge>}
              </div>
              <div className="detail-label" style={{ marginTop: 16 }}>Banned instructions</div>
              <div className="card-meta" style={{ marginTop: 8 }}>
                {(current.banned_instructions || []).length
                  ? current.banned_instructions.map((item) => <Badge key={item} tone="crimson">{item}</Badge>)
                  : <Badge>None</Badge>}
              </div>
              {(current.required_pairs || []).length > 0 && (
                <>
                  <div className="detail-label" style={{ marginTop: 16 }}>Required pairs</div>
                  <div className="card-meta" style={{ marginTop: 8 }}>
                    {current.required_pairs.map((pair) => <Badge key={pair} tone="gold">{pair}</Badge>)}
                  </div>
                </>
              )}
              {current.no_temporary_memory && (
                <div className="result-box error" style={{ marginTop: 14 }}>
                  Temporary memory access is banned for this challenge.
                </div>
              )}
            </div>
          </Panel>

          <div className="grid" style={{ gap: 12 }}>
            {MODE_CARDS.filter((item) => item.path === '/bosses').map((mode) => (
              <Link key={mode.path} to={mode.path} className="mode-card" style={{ minHeight: 130 }}>
                <div className="mode-icon"><mode.icon size={18} /></div>
                <div>
                  <div className="mode-card-title">{mode.title}</div>
                  <div className="mode-card-desc">{mode.description}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
