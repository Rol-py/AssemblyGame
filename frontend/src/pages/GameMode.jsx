import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Blocks,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Cpu,
  GripVertical,
  Lightbulb,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Wrench,
  X,
} from 'lucide-react'
import {
  assembleProgram,
  executeProgram,
  getExerciseList,
  getInstructionList,
  getInstructionSchemas,
  inspectMemory,
  validateInstruction,
  validateSubmission,
} from '@/api/client'
import { useResource } from '@/api/useResource'
import { useApp } from '@/state/AppContext'
import { useAudio } from '@/state/AudioContext'
import {
  Badge,
  Button,
  CodeEditor,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
  ProgressBar,
} from '@/components/ui'
import { MemoryViewer, RegisterPanel, TracePanel } from '@/components/game'

const LABEL_MNEMONIC = 'LABEL'
const HISTORY_LIMIT = 60

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function formatLine(mnemonic, operands = []) {
  if (mnemonic === LABEL_MNEMONIC) return `${String(operands[0] || '').trim()}:`
  const values = operands.map((value) => String(value).trim()).filter(Boolean)
  return values.length ? `${mnemonic} ${values.join(', ')}` : mnemonic
}

function formatBlock(block) {
  return formatLine(block.mnemonic, block.operands)
}

function linesFromFailures(failures = []) {
  return failures
    .map((message) => String(message).match(/line\s+(\d+)/i))
    .filter(Boolean)
    .map((match) => Number(match[1]))
}

function registerNumber(value) {
  if (value === null || value === undefined || value === '') return 0
  const text = String(value).trim()
  return /^[0-9a-f]+$/i.test(text) ? parseInt(text, 16) : Number(text) || 0
}

function defaultOperand(field) {
  if (!field) return ''
  if (field.kind === 'select') return field.choices?.[0] || ''
  return ''
}

function isCustomOperand(field, value) {
  return Boolean(field && field.kind === 'select' && value && !(field.choices || []).includes(value))
}

function InstructionModal({
  open,
  mnemonic,
  schema,
  mode,
  draft,
  customFlags,
  validation,
  onClose,
  onDraftChange,
  onCustomChange,
  onSave,
}) {
  if (!open) return null
  const isLabel = mnemonic === LABEL_MNEMONIC
  const fields = isLabel
    ? [{ kind: 'number', type: 'label', label: 'Label name', bits: 0, placeholder: 'LOOP' }]
    : schema?.operands || []
  const preview = formatLine(mnemonic, draft.operands)

  return (
    <AnimatePresence>
      <motion.div
        className="modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
      >
        <motion.div
          className="modal-card"
          role="dialog"
          aria-modal="true"
          aria-label={`Configure ${mnemonic}`}
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ duration: 0.18 }}
        >
          <div className="modal-head">
            <div>
              <div className="eyebrow">Tile configuration</div>
              <h2 className="modal-title">{mnemonic}</h2>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="Close operand configuration"
            >
              <X size={17} />
            </button>
          </div>

          <div className="modal-body">
            <p className="modal-hint">
              {isLabel
                ? 'Add a label tile so conditional jumps have a target. Labels do not count as instructions.'
                : schema?.note || 'Configure the operands, then add the tile to your program.'}
            </p>

            {fields.length === 0 && !isLabel && (
              <div className="feedback">This instruction has no operands.</div>
            )}

            <div className="operand-fields">
              {fields.map((field, index) => {
                const value = draft.operands[index] ?? ''
                const custom = customFlags[index] || !field.choices
                const inputId = `operand-${index}`
                return (
                  <label className="operand-field" key={`${field.label}-${index}`}>
                    <span className="detail-label">
                      {field.label} · {field.type}
                    </span>
                    {field.kind === 'select' && !custom ? (
                      <select
                        value={value || field.choices?.[0] || ''}
                        onChange={(event) => {
                          if (event.target.value === '__custom__') {
                            onCustomChange(index, true)
                            onDraftChange(index, '')
                          } else {
                            onDraftChange(index, event.target.value)
                          }
                        }}
                      >
                        {(field.choices || []).map((choice) => (
                          <option value={choice} key={choice}>{choice}</option>
                        ))}
                        <option value="__custom__">Free-form value…</option>
                      </select>
                    ) : (
                      <>
                        <input
                          type="text"
                          list={isLabel ? undefined : inputId}
                          value={value}
                          placeholder={
                            field.placeholder ||
                            (field.bits ? `Hex or decimal, e.g. ${field.bits === 8 ? '3CH' : '2500H'}` : 'LOOP')
                          }
                          onChange={(event) => onDraftChange(index, event.target.value)}
                          autoFocus={index === 0}
                        />
                        {!isLabel && (
                          <datalist id={inputId}>
                            {(field.bits === 8 ? ['00H', '05H', '3CH', '7FH', 'FFH'] : ['0000H', '2000H', '2500H', 'FFFFH']).map(
                              (example) => <option value={example} key={example} />,
                            )}
                          </datalist>
                        )}
                        {field.kind === 'select' && (
                          <button
                            type="button"
                            className="operand-custom-reset"
                            onClick={() => {
                              onCustomChange(index, false)
                              onDraftChange(index, field.choices?.[0] || '')
                            }}
                          >
                            Use preset choices
                          </button>
                        )}
                      </>
                    )}
                  </label>
                )
              })}
            </div>

            <div className="modal-preview">
              <div className="detail-label">Program line</div>
              <code>{preview}</code>
            </div>

            {validation?.checking && <div className="feedback">Checking operands with the assembler…</div>}
            {validation && !validation.checking && (
              <div className={`feedback ${validation.ok ? 'success' : ''}`}>
                {validation.ok ? (
                  <><Check size={13} /> Valid single instruction</>
                ) : (
                  <>
                    <strong>{validation.unavailable ? 'Preview only' : 'Operand check failed'}</strong>
                    {(validation.errors || []).map((message) => (
                      <div key={message}>· {message}</div>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="modal-foot">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button
              variant="primary"
              onClick={onSave}
              disabled={Boolean(validation?.checking) || Boolean(validation && !validation.ok && !validation.unavailable)}
            >
              {mode === 'edit' ? <Pencil size={14} /> : <Plus size={14} />}
              {mode === 'edit' ? 'Save tile' : 'Add tile'}
            </Button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}

export default function GameMode() {
  const { data: missions, loading: missionsLoading } = useResource(
    () => getExerciseList({ mode: 'gamemode' }),
    [],
  )
  const { data: instructions, loading: instructionsLoading } = useResource(
    () => getInstructionList(),
    [],
  )
  const { data: schemas, offline: schemasOffline } = useResource(
    () => getInstructionSchemas(),
    [],
  )
  const { recordCompletion } = useApp()
  const audio = useAudio()

  const [activeSlug, setActiveSlug] = useState(null)
  const [blocks, setBlocks] = useState([])
  const [past, setPast] = useState([])
  const [future, setFuture] = useState([])
  const [dragIndex, setDragIndex] = useState(null)
  const [paletteSearch, setPaletteSearch] = useState('')
  const [paletteCategory, setPaletteCategory] = useState('All')
  const [modal, setModal] = useState(null)
  const [draft, setDraft] = useState({ mnemonic: '', operands: [] })
  const [customFlags, setCustomFlags] = useState([])
  const [validation, setValidation] = useState(null)
  const [assembly, setAssembly] = useState(null)
  const [machine, setMachine] = useState(null)
  const [check, setCheck] = useState(null)
  const [notice, setNotice] = useState('Add mnemonic tiles to build your program.')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [hintsShown, setHintsShown] = useState(0)
  const [attempts, setAttempts] = useState({})
  const [completed, setCompleted] = useState([])
  const [sessionXp, setSessionXp] = useState(0)
  const [startTime, setStartTime] = useState(Date.now())
  const [memoryAddress, setMemoryAddress] = useState('')
  const [memoryData, setMemoryData] = useState(null)
  const [selectedStep, setSelectedStep] = useState(null)

  const missionList = useMemo(() => missions || [], [missions])
  const current = missionList.find((item) => item.slug === activeSlug) || missionList[0] || null
  const instructionList = useMemo(() => instructions || [], [instructions])
  const instructionByCode = useMemo(
    () => Object.fromEntries(instructionList.map((item) => [item.code, item])),
    [instructionList],
  )
  const source = useMemo(() => blocks.map(formatBlock).join('\n'), [blocks])
  const instructionCount = blocks.filter((block) => block.mnemonic !== LABEL_MNEMONIC).length
  const limit = current?.instruction_limit || null
  const overLimit = Boolean(limit && instructionCount > limit)
  const trace = machine?.trace || []
  const activeLine = machine?.lastStep?.line ?? trace[trace.length - 1]?.line ?? null
  const errorLines = useMemo(
    () => linesFromFailures([...(assembly?.errors || []), ...(check?.failures || [])]),
    [assembly?.errors, check?.failures],
  )
  const hlAddress = machine
    ? (registerNumber(machine.regs?.H) << 8) | registerNumber(machine.regs?.L)
    : 0

  const categories = useMemo(() => {
    const names = new Set(instructionList.map((item) => item.category).filter(Boolean))
    return ['All', ...Array.from(names).sort(), 'Program flow']
  }, [instructionList])

  const palette = useMemo(() => {
    const codes = new Set([...Object.keys(schemas || {}), ...instructionList.map((item) => item.code)])
    codes.add(LABEL_MNEMONIC)
    const needle = paletteSearch.trim().toLowerCase()
    return Array.from(codes)
      .map((code) => {
        const instruction = instructionByCode[code] || {}
        const category = code === LABEL_MNEMONIC
          ? 'Program flow'
          : instruction.category || 'Other'
        return { code, category, name: instruction.name || 'Label for a jump target' }
      })
      .filter((item) => paletteCategory === 'All' || item.category === paletteCategory)
      .filter((item) =>
        !needle
        || item.code.toLowerCase().includes(needle)
        || item.name.toLowerCase().includes(needle),
      )
      .sort((a, b) => {
        if (a.code === LABEL_MNEMONIC) return -1
        if (b.code === LABEL_MNEMONIC) return 1
        return a.code.localeCompare(b.code)
      })
  }, [schemas, instructionList, instructionByCode, paletteCategory, paletteSearch])

  const paletteGroups = useMemo(() => {
    const groups = new Map()
    palette.forEach((item) => {
      if (!groups.has(item.category)) groups.set(item.category, [])
      groups.get(item.category).push(item)
    })
    return Array.from(groups.entries())
  }, [palette])

  useEffect(() => {
    if (!current) return
    setBlocks([])
    setPast([])
    setFuture([])
    setAssembly(null)
    setMachine(null)
    setCheck(null)
    setMemoryData(null)
    setSelectedStep(null)
    setHintsShown(0)
    setNotice(`Loaded mission: ${current.title}`)
    setError('')
    setStartTime(Date.now())
  }, [current?.slug])

  useEffect(() => {
    if (!modal) return
    let cancelled = false
    setValidation({ checking: true })

    if (modal.mnemonic === LABEL_MNEMONIC) {
      const valid = /^[A-Za-z_]\w*$/.test(String(draft.operands[0] || '').trim())
      setValidation({
        ok: valid,
        errors: valid ? [] : ['Use a label made of letters, digits, or underscores, starting with a letter.'],
      })
      return undefined
    }

    const line = formatLine(modal.mnemonic, draft.operands)
    const handle = window.setTimeout(async () => {
      try {
        const result = await validateInstruction(line)
        if (!cancelled) setValidation(result)
      } catch (requestError) {
        if (!cancelled) {
          setValidation({
            ok: false,
            unavailable: true,
            errors: [requestError.message || 'Preview check unavailable; the emulator will verify on run.'],
          })
        }
      }
    }, 180)

    return () => {
      cancelled = true
      window.clearTimeout(handle)
    }
  }, [modal?.mnemonic, draft.mnemonic, JSON.stringify(draft.operands), customFlags.join(',')])

  function commit(nextBlocks) {
    setPast((items) => [...items, clone(blocks)].slice(-HISTORY_LIMIT))
    setBlocks(nextBlocks)
    setFuture([])
  }

  function undo() {
    if (!past.length) return
    const previous = past[past.length - 1]
    setPast((items) => items.slice(0, -1))
    setFuture((items) => [clone(blocks), ...items].slice(0, HISTORY_LIMIT))
    setBlocks(previous)
    audio.playSfx('step')
  }

  function redo() {
    if (!future.length) return
    const next = future[0]
    setFuture((items) => items.slice(1))
    setPast((items) => [...items, clone(blocks)].slice(-HISTORY_LIMIT))
    setBlocks(next)
    audio.playSfx('step')
  }

  function resetProgram() {
    setPast([])
    setFuture([])
    setBlocks([])
    setAssembly(null)
    setMachine(null)
    setCheck(null)
    setMemoryData(null)
    setSelectedStep(null)
    setNotice('Tile program cleared.')
    setError('')
    audio.playSfx('click')
  }

  function openAddTile(mnemonic) {
    const schema = schemas?.[mnemonic] || instructionByCode[mnemonic]?.schema || null
    const operands = (schema?.operands || []).map(defaultOperand)
    setDraft({ mnemonic, operands })
    setCustomFlags((schema?.operands || []).map((field, index) =>
      isCustomOperand(field, operands[index]),
    ))
    setModal({ mode: 'add', mnemonic })
    setValidation(null)
    audio.playSfx('click')
  }

  function openEditTile(index) {
    const block = blocks[index]
    if (!block) return
    const schema = schemas?.[block.mnemonic] || null
    setDraft({ mnemonic: block.mnemonic, operands: [...block.operands] })
    setCustomFlags((block.operands || []).map((value, fieldIndex) =>
      isCustomOperand(schema?.operands?.[fieldIndex], value),
    ))
    setModal({ mode: 'edit', mnemonic: block.mnemonic, index })
    setValidation(null)
    audio.playSfx('click')
  }

  function closeModal() {
    setModal(null)
    setValidation(null)
  }

  function changeDraftOperand(index, value) {
    setDraft((currentDraft) => {
      const operands = [...currentDraft.operands]
      while (operands.length <= index) operands.push('')
      operands[index] = value
      return { ...currentDraft, operands }
    })
  }

  function changeCustomFlag(index, value) {
    setCustomFlags((flags) => {
      const next = [...flags]
      while (next.length <= index) next.push(false)
      next[index] = value
      return next
    })
  }

  function saveTile() {
    if (!modal) return
    const operands = draft.operands.map((value) => String(value).trim().toUpperCase())
    if (operands.some((value) => !value)) {
      setValidation({ ok: false, errors: ['Fill in every operand before adding the tile.'] })
      return
    }
    const block = { id: makeId(), mnemonic: modal.mnemonic, operands }
    if (modal.mode === 'edit') {
      const next = blocks.map((item, index) => (index === modal.index ? block : item))
      commit(next)
      setNotice(`Updated ${formatBlock(block)}.`)
    } else {
      commit([...blocks, block])
      setNotice(`Added ${formatBlock(block)}.`)
    }
    closeModal()
    audio.playSfx('click')
  }

  function removeTile(index) {
    commit(blocks.filter((_, itemIndex) => itemIndex !== index))
    setNotice('Tile removed.')
    audio.playSfx('step')
  }

  function moveTile(index, delta) {
    const target = index + delta
    if (target < 0 || target >= blocks.length) return
    const next = [...blocks]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    commit(next)
    audio.playSfx('step')
  }

  function dropTile(index) {
    if (dragIndex === null || dragIndex === index) return
    const next = [...blocks]
    const [moved] = next.splice(dragIndex, 1)
    next.splice(index, 0, moved)
    commit(next)
    setDragIndex(null)
    audio.playSfx('step')
  }

  async function withBusy(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (requestError) {
      setError(requestError.message || 'The emulator API is unavailable.')
      audio.playSfx('wrong')
    } finally {
      setBusy(false)
    }
  }

  function assemble() {
    withBusy(async () => {
      if (!source.trim()) throw new Error('Add at least one tile before assembling.')
      const result = await assembleProgram({ source })
      setAssembly(result)
      setNotice(
        result.ok
          ? `Assembled ${result.instructions.length} instructions into ${result.size} bytes.`
          : 'Assembly errors found. Inspect the program tiles.',
      )
      audio.playSfx(result.ok ? 'step' : 'wrong')
    })
  }

  function runProgram() {
    withBusy(async () => {
      if (!source.trim()) throw new Error('Add at least one tile before running.')
      if (overLimit) throw new Error(`Mission limit is ${limit} instructions; the program has ${instructionCount}.`)

      const execution = await executeProgram({
        source,
        initial_state: current?.initial_state || {},
        max_steps: 1000,
      })
      setMachine(execution)
      setSelectedStep(execution.trace?.length ? execution.trace.length - 1 : null)
      setNotice(
        execution.error
          ? execution.error
          : execution.halted
            ? `Halted after ${execution.steps} steps.`
            : `Execution stopped after ${execution.steps} steps.`,
      )

      const elapsed = Math.max(1, Math.round((Date.now() - startTime) / 1000))
      const verification = await validateSubmission({
        content_type: 'exercise',
        slug: current.slug,
        source,
        initial_state: current.initial_state || {},
        expected_state: current.expected_state || {},
        constraints: limit ? { instruction_limit: limit } : {},
        time_taken_seconds: elapsed,
      })
      setCheck(verification)

      const nextAttempts = (attempts[current.slug] || 0) + 1
      setAttempts((items) => ({ ...items, [current.slug]: nextAttempts }))
      const score = verification.ok
        ? Math.max(55, 100 - hintsShown * 15 - (nextAttempts - 1) * 10)
        : 0
      const completion = await recordCompletion({
        contentType: 'exercise',
        contentId: current.id,
        status: verification.ok ? 'completed' : 'attempted',
        score,
        timeTakenSeconds: elapsed,
        bonusXp: verification.ok && score >= 95 ? 5 : 0,
        metadata: {
          mode: 'gamemode',
          title: current.title,
          slug: current.slug,
          correct: verification.ok,
          attempts: nextAttempts,
          score,
        },
      })

      if (verification.ok) {
        setCompleted((items) => [...new Set([...items, current.slug])])
        setSessionXp((value) => value + (completion?.xp_awarded || 0))
        audio.playSfx('correct')
        audio.playSfx('xp')
      } else {
        audio.playSfx('wrong')
      }
    })
  }

  function inspect() {
    if (!machine?.machine) {
      setNotice('Run the program before inspecting memory.')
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
      setNotice(address ? `Inspected 16 bytes from ${address}H.` : 'Inspected memory around HL.')
      audio.playSfx('step')
    })
  }

  if (missionsLoading || instructionsLoading) {
    return <LoadingState label="Loading GameMode missions..." />
  }

  if (!current) {
    return (
      <div>
        <PageHeader
          eyebrow="Primary game 01"
          title="GameMode"
          description="Construct Intel 8085 programs from mnemonic tiles and verify them with the real emulator."
        />
        <Panel>
          <EmptyState
            icon={Blocks}
            title="No missions available"
            text="Run python manage.py seed_content to load the GameMode exercise bank."
          />
        </Panel>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Primary game 01"
        title="GameMode"
        description="Build a program from mnemonic tiles, configure every operand, then assemble and verify it with the authoritative 8085 emulator."
        actions={
          <>
            <Button variant="ghost" onClick={undo} disabled={!past.length || busy}>
              <Undo2 size={14} /> Undo
            </Button>
            <Button variant="ghost" onClick={redo} disabled={!future.length || busy}>
              <Redo2 size={14} /> Redo
            </Button>
            <Button variant="ghost" onClick={resetProgram} disabled={busy}>
              <RotateCcw size={14} /> Reset
            </Button>
            <Button variant="ghost" onClick={assemble} disabled={busy}>
              <Wrench size={14} /> Assemble
            </Button>
            <Button variant="primary" onClick={runProgram} disabled={busy}>
              <Play size={14} /> {busy ? 'Working...' : 'Run & check'}
            </Button>
          </>
        }
      />

      <div className="mission-strip">
        <label className="mission-select">
          <span>Mission</span>
          <select
            value={current.slug}
            onChange={(event) => setActiveSlug(event.target.value)}
            disabled={busy}
          >
            {missionList.map((item) => (
              <option value={item.slug} key={item.slug}>
                {item.title} · {item.difficulty}
              </option>
            ))}
          </select>
        </label>
        <div className="mission-meta">
          <Badge tone="crimson">{current.difficulty}</Badge>
          <Badge tone="gold">+{current.xp_reward} XP</Badge>
          {current.instruction_code && <Badge>Key: {current.instruction_code}</Badge>}
          {limit && (
            <Badge tone={overLimit ? 'crimson' : ''}>
              {instructionCount}/{limit} instructions
            </Badge>
          )}
          {completed.includes(current.slug) && <Badge tone="success">Solved</Badge>}
          {schemasOffline && <Badge tone="gold">Offline tile guide</Badge>}
        </div>
      </div>

      {error && <div className="feedback error-message">{error}</div>}

      <div className="split gm-layout">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader
              icon={Blocks}
              title="Mission brief"
              action={<Badge>{missionList.indexOf(current) + 1} / {missionList.length}</Badge>}
            />
            <div className="panel-body">
              <p className="mission-prompt">{current.prompt}</p>
              <div className="mission-objective">
                <div className="detail-label">Expected processor state</div>
                <code>{JSON.stringify(current.expected_state || {}, null, 2)}</code>
              </div>
              <div className="btn-group" style={{ marginTop: 14 }}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveSlug(missionList[Math.max(0, missionList.indexOf(current) - 1)].slug)}
                  disabled={missionList.indexOf(current) === 0 || busy}
                >
                  <ChevronLeft size={13} /> Previous
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setActiveSlug(missionList[Math.min(missionList.length - 1, missionList.indexOf(current) + 1)].slug)}
                  disabled={missionList.indexOf(current) === missionList.length - 1 || busy}
                >
                  Next <ChevronRight size={13} />
                </Button>
              </div>
            </div>
          </Panel>

          <Panel className="gm-palette-panel">
            <PanelHeader
              icon={Sparkles}
              title="Mnemonic toolbox"
              action={<Badge>{palette.length} tiles</Badge>}
            />
            <div className="panel-body">
              <div className="gm-toolbar">
                <label className="search-box">
                  <Search size={14} />
                  <input
                    className="search-input"
                    type="search"
                    placeholder="Search mnemonics…"
                    value={paletteSearch}
                    onChange={(event) => setPaletteSearch(event.target.value)}
                  />
                </label>
              </div>
              <div className="gm-tabs">
                {categories.map((category) => (
                  <button
                    type="button"
                    key={category}
                    className={`gm-tab ${paletteCategory === category ? 'active' : ''}`}
                    onClick={() => setPaletteCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
              <div className="gm-palette-groups">
                {paletteGroups.map(([category, items]) => (
                  <div className="gm-palette-group" key={category}>
                    <div className="detail-label">{category}</div>
                    <div className="gm-chip-row">
                      {items.map((item) => (
                        <button
                          type="button"
                          className="gm-chip"
                          key={item.code}
                          onClick={() => openAddTile(item.code)}
                          title={item.name}
                        >
                          <Plus size={11} /> {item.code}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                {!paletteGroups.length && (
                  <EmptyState title="No matching tiles" text="Try a different search or category." />
                )}
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              icon={Cpu}
              title="Program tiles"
              action={
                <Badge tone={overLimit ? 'crimson' : ''}>
                  {instructionCount} instructions
                </Badge>
              }
            />
            <div className="panel-body">
              <div className="gm-workspace">
                {blocks.length === 0 ? (
                  <div className="gm-empty">
                    <Blocks size={22} />
                    <div>Click a mnemonic tile to add your first instruction.</div>
                  </div>
                ) : blocks.map((block, index) => (
                  <div
                    className={`gm-tile ${dragIndex === index ? 'is-dragging' : ''}`}
                    key={block.id}
                    draggable
                    onDragStart={() => setDragIndex(index)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => dropTile(index)}
                  >
                    <span className="gm-grip" aria-hidden="true"><GripVertical size={13} /></span>
                    <span className="gm-line-number">{index + 1}</span>
                    <button
                      type="button"
                      className="gm-tile-code"
                      onClick={() => openEditTile(index)}
                      title="Edit this tile"
                    >
                      {formatBlock(block)}
                    </button>
                    <span className="gm-tile-actions">
                      <button type="button" onClick={() => moveTile(index, -1)} disabled={index === 0} aria-label="Move tile up">
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveTile(index, 1)}
                        disabled={index === blocks.length - 1}
                        aria-label="Move tile down"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button type="button" onClick={() => openEditTile(index)} aria-label="Edit tile">
                        <Pencil size={12} />
                      </button>
                      <button type="button" onClick={() => removeTile(index)} aria-label="Remove tile">
                        <Trash2 size={12} />
                      </button>
                    </span>
                  </div>
                ))}
              </div>

              <div className="detail-label" style={{ marginTop: 16, marginBottom: 8 }}>
                Generated source
              </div>
              <CodeEditor
                value={source}
                onChange={() => {}}
                minHeight={source.split('\n').length > 8 ? 240 : 150}
                readOnly
                activeLine={activeLine}
                errorLines={errorLines}
                filename={`${current.slug}.asm`}
              />

              <div className="console-box" style={{ marginTop: 14 }}>
                <div style={{ color: 'var(--crimson)' }}>&gt; {notice}</div>
                {(assembly?.errors || []).map((message) => (
                  <div key={message} style={{ color: 'var(--danger)' }}>&gt; {message}</div>
                ))}
                {machine?.error && <div style={{ color: 'var(--danger)' }}>&gt; {machine.error}</div>}
                {(check?.failures || []).map((failure) => (
                  <div key={failure} style={{ color: 'var(--danger)' }}>&gt; {failure}</div>
                ))}
                {(machine?.output || []).map((item, index) => (
                  <div key={`${item.port}-${index}`}>&gt; {item.text}</div>
                ))}
              </div>

              {check && (
                <motion.div
                  className={`feedback ${check.ok ? 'success' : ''}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{ marginTop: 14 }}
                >
                  <strong>{check.ok ? 'Mission complete.' : 'Verification failed.'}</strong>{' '}
                  {check.ok
                    ? check.explanation || 'The emulator confirms the required processor state.'
                    : 'Review the failures above, edit the tiles, and run again.'}
                </motion.div>
              )}
            </div>
          </Panel>
        </div>

        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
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
            <PanelHeader
              icon={Activity}
              title="Session score"
              action={<Badge tone="gold">+{sessionXp} XP</Badge>}
            />
            <div className="panel-body">
              <div className="score-grid">
                <div><span>Solved</span><strong>{completed.length}/{missionList.length}</strong></div>
                <div><span>Attempts</span><strong>{attempts[current.slug] || 0}</strong></div>
                <div><span>Hints used</span><strong>{hintsShown}</strong></div>
                <div><span>Instructions</span><strong>{instructionCount}</strong></div>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Register file" />
            <div className="panel-body">
              <RegisterPanel state={machine} />
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Memory inspector"
              action={<Badge>HL = {String(machine?.regs?.H || '00')}{String(machine?.regs?.L || '00')}H</Badge>}
            />
            <div className="panel-body">
              <div className="memory-controls">
                <input
                  type="text"
                  placeholder="Address (e.g. 2100)"
                  value={memoryAddress}
                  onChange={(event) => setMemoryAddress(event.target.value)}
                  aria-label="Memory address"
                />
                <Button size="sm" variant="ghost" onClick={inspect} disabled={busy}>
                  <Search size={13} /> Inspect
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setMemoryAddress(''); setMemoryData(null) }}
                >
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
            <PanelHeader
              icon={Activity}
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
        </div>
      </div>

      <InstructionModal
        open={Boolean(modal)}
        mnemonic={modal?.mnemonic || ''}
        schema={schemas?.[modal?.mnemonic]}
        mode={modal?.mode}
        draft={draft}
        customFlags={customFlags}
        validation={validation}
        onClose={closeModal}
        onDraftChange={changeDraftOperand}
        onCustomChange={changeCustomFlag}
        onSave={saveTile}
      />
    </div>
  )
}
