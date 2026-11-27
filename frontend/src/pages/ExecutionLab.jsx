import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  ChevronRight,
  Cpu,
  Eye,
  Play,
  RotateCcw,
  Search,
  SkipForward,
  Terminal,
  Wrench,
} from 'lucide-react'
import {
  assembleProgram,
  executeProgram,
  getExerciseList,
  inspectMemory,
  stepEmulator,
  validateSubmission,
} from '@/api/client'
import { useResource } from '@/api/useResource'
import { useApp } from '@/state/AppContext'
import {
  Badge,
  Button,
  CodeEditor,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
} from '@/components/ui'
import { ExplanationPanel, MemoryViewer, RegisterPanel, TracePanel } from '@/components/game'
import { formatHex } from '@/lib/progression'

const BLANK_PROGRAM = '; Write an 8085 program and run it\nMVI A, 01H\nHLT\n'

function linesFromErrors(errors = []) {
  return errors
    .map((message) => String(message).match(/line\s+(\d+)/i))
    .filter(Boolean)
    .map((match) => Number(match[1]))
}

export default function ExecutionLab() {
  const { data: samples, loading } = useResource(
    () => getExerciseList({ mode: 'execution' }),
    [],
  )
  const { recordCompletion } = useApp()
  const [activeSlug, setActiveSlug] = useState(null)
  const [source, setSource] = useState(BLANK_PROGRAM)
  const [machine, setMachine] = useState(null)
  const [notice, setNotice] = useState('Machine ready. Assemble, step, or run a program.')
  const [error, setError] = useState('')
  const [assembly, setAssembly] = useState(null)
  const [busy, setBusy] = useState(false)
  const [stepLimit, setStepLimit] = useState(1000)
  const [memoryAddress, setMemoryAddress] = useState('')
  const [memoryData, setMemoryData] = useState(null)
  const [selectedStep, setSelectedStep] = useState(null)
  const [verification, setVerification] = useState(null)

  const list = useMemo(() => samples || [], [samples])
  const current = list.find((item) => item.slug === activeSlug) || null
  const trace = machine?.trace || []
  const lastStep = machine?.lastStep || trace[trace.length - 1] || null
  const selected = selectedStep !== null ? trace[selectedStep]?.explanation : null
  const activeLine = machine?.lastStep?.line ?? lastStep?.line ?? machine?.currentLine ?? null
  const errorLines = useMemo(() => linesFromErrors([
    ...(assembly?.errors || []),
    ...(machine?.error ? [machine.error] : []),
  ]), [assembly, machine?.error])
  const hlAddress = machine
    ? (registerNumber(machine.regs?.H) << 8) | registerNumber(machine.regs?.L)
    : 0

  useEffect(() => {
    if (!current) return
    setSource(current.starter_code || '')
    setMachine(null)
    setAssembly(null)
    setMemoryData(null)
    setVerification(null)
    setSelectedStep(null)
    setNotice(`Loaded sample: ${current.title}`)
    setError('')
  }, [current?.slug])

  async function withBusy(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (requestError) {
      setError(requestError.message || 'The emulator API is unavailable.')
    } finally {
      setBusy(false)
    }
  }

  function loadBlank() {
    setActiveSlug(null)
    setSource(BLANK_PROGRAM)
    setMachine(null)
    setAssembly(null)
    setMemoryData(null)
    setVerification(null)
    setSelectedStep(null)
    setNotice('Blank program loaded.')
    setError('')
  }

  function reset() {
    setMachine(null)
    setMemoryData(null)
    setVerification(null)
    setSelectedStep(null)
    setNotice('Machine reset. The next step or run starts from the initial state.')
    setError('')
  }

  function assemble() {
    withBusy(async () => {
      const result = await assembleProgram({ source })
      setAssembly(result)
      setNotice(
        result.ok
          ? `Assembled ${result.instructions.length} instructions into ${result.size} bytes.`
          : 'Assembly errors found. See the console below.',
      )
    })
  }

  function step() {
    withBusy(async () => {
      const payload = machine?.machine
        ? { machine: machine.machine }
        : { source, initial_state: current?.initial_state || {} }
      const result = await stepEmulator(payload)
      setMachine(result)
      setSelectedStep(result.trace.length ? result.trace.length - 1 : null)
      setNotice(
        result.error
          ? result.error
          : result.lastStep
            ? `Executed ${result.lastStep.source} at ${result.lastStep.address}H.`
            : 'Step complete.',
      )
    })
  }

  function run() {
    withBusy(async () => {
      const result = await executeProgram({
        source,
        initial_state: current?.initial_state || {},
        max_steps: Number(stepLimit) || 1000,
      })
      setMachine(result)
      setSelectedStep(result.trace.length ? result.trace.length - 1 : null)
      setNotice(
        result.error || (result.halted
          ? `Program halted after ${result.steps} steps.`
          : `Stopped after ${result.steps} steps.`),
      )

      if (current) {
        const check = await validateSubmission({
          content_type: 'exercise',
          slug: current.slug,
          source,
        })
        setVerification(check)
        await recordCompletion({
          contentType: 'exercise',
          contentId: current.id,
          status: check.ok ? 'completed' : 'attempted',
          score: check.ok ? 100 : 0,
          metadata: { mode: current.mode, title: current.title },
        })
      }
    })
  }

  function inspect() {
    if (!machine?.machine) {
      setNotice('Run or step a program before inspecting memory.')
      return
    }
    withBusy(async () => {
      const address = memoryAddress.trim()
      const result = await inspectMemory(
        address
          ? { machine: machine.machine, start: address, length: 16 }
          : { machine: machine.machine },
      )
      setMemoryData(result)
      setNotice(address ? `Inspected 16 bytes starting at ${address}H.` : 'Inspected memory around HL.')
    })
  }

  if (loading) return <LoadingState label="Initializing execution lab..." />

  return (
    <div>
      <PageHeader
        eyebrow="Training mode 04"
        title="Execution Lab"
        description="Assemble and run real 8085 machine code, then inspect registers, flags, memory, and a step-by-step explanation of every instruction."
        actions={
          <>
            <Button variant="ghost" onClick={loadBlank} disabled={busy}>
              <Terminal size={14} /> Blank program
            </Button>
            <Button variant="ghost" onClick={reset} disabled={busy}>
              <RotateCcw size={14} /> Reset CPU
            </Button>
            <Button variant="ghost" onClick={assemble} disabled={busy}>
              <Wrench size={14} /> Assemble
            </Button>
            <Button variant="ghost" onClick={step} disabled={busy}>
              <SkipForward size={14} /> Step
            </Button>
            <Button variant="primary" onClick={run} disabled={busy}>
              <Play size={14} /> {busy ? 'Working...' : 'Run'}
            </Button>
          </>
        }
      />

      <div className="exec-toolbar">
        <label className="field-inline">
          Step limit
          <input
            type="number"
            min="1"
            max="100000"
            value={stepLimit}
            onChange={(event) => setStepLimit(event.target.value)}
          />
        </label>
        <Badge tone={error || machine?.error ? 'crimson' : machine?.halted ? 'success' : ''}>
          {error || machine?.error ? 'ERROR' : machine?.halted ? 'HALTED' : 'READY'}
        </Badge>
        {lastStep && <Badge tone="gold">CURRENT: {lastStep.source}</Badge>}
        {assembly && (
          <Badge>{assembly.instructions.length} instructions · {assembly.size} bytes</Badge>
        )}
      </div>

      <div className="split">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader icon={Cpu} title="Program source" />
            <div className="panel-body">
              <CodeEditor
                value={source}
                onChange={setSource}
                minHeight={250}
                activeLine={activeLine}
                errorLines={errorLines}
                filename={current ? `${current.slug}.asm` : 'program.asm'}
              />
              <div className="console-box" style={{ marginTop: 14 }}>
                <div style={{ color: 'var(--crimson)' }}>&gt; {notice}</div>
                {error && <div style={{ color: 'var(--danger)' }}>&gt; {error}</div>}
                {machine?.error && (
                  <div style={{ color: 'var(--danger)' }}>&gt; {machine.error}</div>
                )}
                {(assembly?.errors || []).map((message) => (
                  <div key={message} style={{ color: 'var(--danger)' }}>&gt; {message}</div>
                ))}
                {(machine?.output || []).map((item, index) => (
                  <div key={`${item.port}-${index}`}>&gt; {item.text}</div>
                ))}
                {verification && !verification.ok && verification.failures.map((failure) => (
                  <div key={failure} style={{ color: 'var(--danger)' }}>&gt; {failure}</div>
                ))}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              icon={Activity}
              title="Execution history"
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

          <Panel>
            <PanelHeader icon={Eye} title="Selected instruction explained" />
            <div className="panel-body">
              <ExplanationPanel explanation={selected} />
            </div>
          </Panel>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader title="Register file" />
            <div className="panel-body">
              <RegisterPanel state={machine} />
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Memory inspector"
              action={<Badge>HL = {formatHex(machine?.regs?.H)}{formatHex(machine?.regs?.L)}H</Badge>}
            />
            <div className="panel-body">
              <div className="memory-controls">
                <input
                  type="text"
                  placeholder="Address (e.g. 3000)"
                  value={memoryAddress}
                  onChange={(event) => setMemoryAddress(event.target.value)}
                  aria-label="Memory address"
                />
                <Button size="sm" variant="ghost" onClick={inspect} disabled={busy}>
                  <Search size={13} /> Inspect
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setMemoryAddress(''); setMemoryData(null) }}>
                  Around HL
                </Button>
              </div>
              <MemoryViewer
                state={machine}
                center={hlAddress}
                count={32}
                addresses={memoryData?.addresses}
                values={memoryData?.values}
              />
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Sample programs" />
            <div className="list">
              <button
                type="button"
                className="list-row"
                onClick={loadBlank}
              >
                <div className="list-row-main">
                  <div className="list-row-title">Blank program</div>
                  <div className="list-row-sub">Start from scratch</div>
                </div>
              </button>
              {list.map((item) => (
                <motion.button
                  type="button"
                  key={item.slug}
                  className="list-row"
                  whileHover={{ x: 3 }}
                  style={{
                    background: current?.slug === item.slug ? 'var(--crimson-soft)' : 'transparent',
                    border: 0,
                    borderBottom: '1px solid var(--border-neutral)',
                    color: 'inherit',
                    textAlign: 'left',
                    width: '100%',
                  }}
                  onClick={() => setActiveSlug(item.slug)}
                >
                  <div className="list-row-main">
                    <div className="list-row-title">{item.title}</div>
                    <div className="list-row-sub">{item.difficulty} · {item.instruction_code || '8085'}</div>
                  </div>
                  <ChevronRight size={14} style={{ color: 'var(--text-3)' }} />
                </motion.button>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

function registerNumber(value) {
  if (value === null || value === undefined) return 0
  const text = String(value).trim()
  return /^[0-9a-f]+$/i.test(text) ? parseInt(text, 16) : Number(text) || 0
}
