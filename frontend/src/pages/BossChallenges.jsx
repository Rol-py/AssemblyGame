import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  CheckCircle2,
  Clock3,
  Crown,
  Play,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import { getChallengeList, validateSubmission } from '@/api/client'
import { useResource } from '@/api/useResource'
import { useApp } from '@/state/AppContext'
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
import { ChallengeCard, ExplanationPanel, RegisterPanel, TracePanel } from '@/components/game'
import { formatClock } from '@/lib/progression'

export default function BossChallenges() {
  const { data: bosses, loading } = useResource(
    () => getChallengeList({ mode: 'boss' }),
    [],
  )
  const { recordCompletion, profile } = useApp()
  const [activeSlug, setActiveSlug] = useState(null)
  const [code, setCode] = useState('')
  const [secondsElapsed, setSecondsElapsed] = useState(0)
  const [running, setRunning] = useState(false)
  const [machine, setMachine] = useState(null)
  const [result, setResult] = useState(null)
  const [selectedStep, setSelectedStep] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [completed, setCompleted] = useState([])

  const list = useMemo(() => bosses || [], [bosses])
  const current = list.find((item) => item.slug === activeSlug) || list[0]
  const levelWarning = current && profile && current.recommended_level > profile.level

  useEffect(() => {
    if (!current) return
    setCode(current.starter_code || '')
    setSecondsElapsed(0)
    setRunning(true)
    setMachine(null)
    setResult(null)
    setSelectedStep(null)
    setError('')
  }, [current?.slug])

  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setSecondsElapsed((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  async function submit() {
    if (!current) return
    setRunning(false)
    setBusy(true)
    setError('')
    try {
      const response = await validateSubmission({
        content_type: 'boss',
        slug: current.slug,
        source: code,
        time_taken_seconds: secondsElapsed,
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
        timeTakenSeconds: secondsElapsed,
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
    setSecondsElapsed(0)
    setRunning(true)
    setMachine(null)
    setResult(null)
    setSelectedStep(null)
    setError('')
  }

  if (loading) return <LoadingState label="Loading boss challenges..." />

  if (!current) {
    return (
      <div>
        <PageHeader eyebrow="Training mode 05" title="Boss Challenges" />
        <Panel>
          <EmptyState
            icon={Crown}
            title="No bosses available"
            text="Seed the backend content to load advanced engineering problems."
          />
        </Panel>
      </div>
    )
  }

  const failures = [...(result?.failures || []), ...(error ? [error] : [])]
  const trace = result?.trace || []
  const selected = selectedStep !== null ? trace[selectedStep]?.explanation : null

  return (
    <div>
      <PageHeader
        eyebrow="Training mode 05"
        title="Boss Challenges"
        description="Advanced engineering problems with hard instruction limits, required register pairs, banned memory use, and server-verified execution."
        actions={
          <>
            <div className={`timer ${current.time_limit_seconds && secondsElapsed > current.time_limit_seconds ? 'expired' : ''}`}>
              <Clock3 size={14} />
              {formatClock(secondsElapsed)}
            </div>
            <Badge tone="gold">LV {profile?.level || 1} OPERATOR</Badge>
          </>
        }
      />

      {levelWarning && (
        <div className="offline-banner" style={{ borderColor: 'var(--crimson)', background: 'var(--crimson-soft)', color: '#ff8796' }}>
          <ShieldAlert size={16} />
          <div>
            <strong style={{ color: '#fff' }}>Recommended level {current.recommended_level}.</strong> You can attempt this boss now, but the restrictions assume more training.
          </div>
        </div>
      )}

      <div className="split">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader
              icon={Crown}
              title={current.title}
              action={<Badge tone="gold">+{current.xp_reward} XP</Badge>}
            />
            <div className="panel-body">
              <p style={{ marginTop: 0 }}>{current.description}</p>
              <div className="result-box" style={{ borderColor: 'var(--border)', background: 'var(--crimson-soft)', color: 'var(--text)' }}>
                <strong>Objective:</strong> {current.objective}
              </div>
              <div className="card-meta" style={{ marginTop: 14 }}>
                <Badge>{current.difficulty}</Badge>
                {current.time_limit_seconds && <Badge>{current.time_limit_seconds}s target</Badge>}
                <Badge>≤ {current.instruction_limit} instructions</Badge>
                {current.minimum_instructions && <Badge tone="gold">≥ {current.minimum_instructions} instructions</Badge>}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              icon={Play}
              title="Boss solution editor"
              action={
                <div className="btn-group">
                  <Button size="sm" variant="ghost" onClick={reset} disabled={busy}>
                    <RotateCcw size={13} /> Reset
                  </Button>
                  <Button size="sm" variant="primary" onClick={submit} disabled={busy}>
                    <Play size={13} /> {busy ? 'Attacking...' : 'Attack'}
                  </Button>
                </div>
              }
            />
            <div className="panel-body">
              <CodeEditor
                value={code}
                onChange={setCode}
                minHeight={270}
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
                  className={`result-box ${result.ok ? '' : 'error'}`}
                  style={{ marginTop: 14 }}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {result.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                    <strong>{result.ok ? 'Boss defeated.' : 'Boss held the line.'}</strong>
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

          <Panel>
            <PanelHeader title="Final machine state" />
            <div className="panel-body"><RegisterPanel state={machine} /></div>
          </Panel>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader title="Boss roster" />
            <div style={{ padding: 14, display: 'grid', gap: 12 }}>
              {list.map((boss) => (
                <ChallengeCard
                  key={boss.slug}
                  challenge={boss}
                  selected={boss.slug === current.slug}
                  onSelect={(item) => setActiveSlug(item.slug)}
                  completed={completed.includes(boss.slug)}
                />
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Constraints & target" />
            <div className="panel-body">
              <div className="detail-label">Expected state</div>
              <pre className="code-block" style={{ marginTop: 8 }}>
                {JSON.stringify(current.expected_state || {}, null, 2)}
              </pre>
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
                  Temporary memory access is banned for this boss.
                </div>
              )}
              <div className="detail-label" style={{ marginTop: 16 }}>Hints</div>
              <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
                {(current.hints || []).map((hint) => (
                  <div className="feedback" key={hint} style={{ marginTop: 0 }}>
                    {hint}
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}
