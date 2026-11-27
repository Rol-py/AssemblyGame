import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Blocks,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  GripVertical,
  MoveDown,
  MoveUp,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react'
import { getExerciseList, getInstructionList, validateSubmission } from '@/api/client'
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
import { RegisterPanel, TracePanel } from '@/components/game'

let blockSequence = 0
function newBlockId() {
  blockSequence += 1
  return `block-${blockSequence}`
}

function blocksToSource(blocks) {
  return blocks.length ? `${blocks.map((block) => block.text).join('\n')}\n` : ''
}

function sourceToBlocks(source) {
  return String(source || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith(';'))
    .map((text) => ({ id: newBlockId(), text }))
}

export default function AssemblyBuilder() {
  const { data: exercises, loading } = useResource(
    () => getExerciseList({ mode: 'builder' }),
    [],
  )
  const { data: instructions } = useResource(() => getInstructionList(), [])
  const { recordCompletion } = useApp()
  const [activeSlug, setActiveSlug] = useState(null)
  const [blocks, setBlocks] = useState([])
  const [source, setSource] = useState('')
  const [view, setView] = useState('blocks')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hintsShown, setHintsShown] = useState(0)
  const [paletteOpen, setPaletteOpen] = useState(true)

  const list = useMemo(() => exercises || [], [exercises])
  const current = list.find((item) => item.slug === activeSlug) || list[0]
  const toolbox = useMemo(() => instructions || [], [instructions])
  const categories = useMemo(
    () => ['All', ...new Set(toolbox.map((item) => item.category).filter(Boolean))],
    [toolbox],
  )
  const filtered = useMemo(() => toolbox.filter((item) => {
    const matchesCategory = category === 'All' || item.category === category
    const needle = search.trim().toLowerCase()
    const matchesSearch = !needle
      || [item.code, item.name, item.example, item.syntax]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    return matchesCategory && matchesSearch && item.example
  }), [toolbox, category, search])
  const grouped = useMemo(() => {
    const groups = new Map()
    filtered.forEach((item) => {
      if (!groups.has(item.category)) groups.set(item.category, [])
      groups.get(item.category).push(item)
    })
    return [...groups.entries()]
  }, [filtered])
  const instructionCount = useMemo(
    () => sourceToBlocks(source).length,
    [source],
  )

  useEffect(() => {
    if (!current) return
    const starter = current.starter_code || ''
    setSource(starter)
    setBlocks(sourceToBlocks(starter))
    setView('blocks')
    setResult(null)
    setError('')
    setHintsShown(0)
  }, [current?.slug])

  function applyBlocks(next) {
    setBlocks(next)
    setSource(blocksToSource(next))
  }

  function switchView(next) {
    if (next === 'blocks' && view === 'source') setBlocks(sourceToBlocks(source))
    setView(next)
  }

  function addBlock(item, index = blocks.length) {
    const next = [...blocks]
    next.splice(index, 0, { id: newBlockId(), text: item.example })
    applyBlocks(next)
  }

  function updateBlock(id, text) {
    applyBlocks(blocks.map((block) => (block.id === id ? { ...block, text } : block)))
  }

  function deleteBlock(id) {
    applyBlocks(blocks.filter((block) => block.id !== id))
  }

  function moveBlock(index, delta) {
    const target = index + delta
    if (target < 0 || target >= blocks.length) return
    const next = [...blocks]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    applyBlocks(next)
  }

  function dropBlock(event, targetIndex) {
    event.preventDefault()
    event.stopPropagation()
    const raw = event.dataTransfer.getData('text/plain')
    let payload
    try {
      payload = JSON.parse(raw)
    } catch {
      payload = { type: 'new', text: raw }
    }
    if (!payload?.text) return
    const next = [...blocks]
    if (payload.type === 'move') {
      const from = next.findIndex((block) => block.id === payload.id)
      if (from < 0) return
      const [item] = next.splice(from, 1)
      next.splice(from < targetIndex ? targetIndex - 1 : targetIndex, 0, item)
    } else {
      next.splice(targetIndex, 0, { id: newBlockId(), text: payload.text })
    }
    applyBlocks(next)
  }

  function reset() {
    const starter = current?.starter_code || ''
    setSource(starter)
    setBlocks(sourceToBlocks(starter))
    setResult(null)
    setError('')
  }

  async function evaluate() {
    if (!current) return
    setBusy(true)
    setError('')
    try {
      const response = await validateSubmission({
        content_type: 'exercise',
        slug: current.slug,
        source,
      })
      setResult(response)
      await recordCompletion({
        contentType: 'exercise',
        contentId: current.id,
        status: response.ok ? 'completed' : 'attempted',
        score: response.ok ? 100 : 0,
        metadata: { mode: current.mode, title: current.title },
      })
    } catch (requestError) {
      setError(requestError.message || 'The emulator API is unavailable.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <LoadingState label="Loading builder exercises..." />

  if (!current) {
    return (
      <div>
        <PageHeader eyebrow="Training mode 02" title="Assembly Builder" />
        <Panel>
          <EmptyState
            icon={Blocks}
            title="No builder exercises"
            text="Seed the Django content tables to load construction tasks."
          />
        </Panel>
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        eyebrow="Training mode 02"
        title="Assembly Builder"
        description="Drag instruction blocks into a program, arrange them, or write raw assembly. The Django emulator verifies the final machine state."
        actions={
          <div className="btn-group">
            <Badge tone={result && !result.ok ? 'crimson' : ''}>
              {instructionCount}
              {current.instruction_limit ? ` / ${current.instruction_limit}` : ''} instructions
            </Badge>
            <Button variant="ghost" onClick={reset} disabled={busy}>
              <RotateCcw size={14} /> Reset
            </Button>
            <Button variant="primary" onClick={evaluate} disabled={busy}>
              <Play size={14} /> {busy ? 'Checking...' : 'Run & check'}
            </Button>
          </div>
        }
      />

      <Panel className="builder-palette-panel">
        <PanelHeader
          icon={Blocks}
          title="Instruction toolbox"
          action={
            <div className="btn-group">
              <Badge>{filtered.length} blocks</Badge>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPaletteOpen((value) => !value)}
              >
                {paletteOpen ? 'Hide' : 'Show'}
              </Button>
            </div>
          }
        />
        {paletteOpen && (
          <div className="panel-body builder-palette-body">
            <div className="builder-palette-controls">
              <div className="search-box">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search mnemonics or examples"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label="Search instruction toolbox"
                />
              </div>
              <div className="toolbox-tabs">
                {categories.map((name) => (
                  <button
                    type="button"
                    key={name}
                    className={`toolbox-tab ${category === name ? 'active' : ''}`}
                    onClick={() => setCategory(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="toolbox-groups builder-palette-groups">
              {grouped.length === 0 && <p className="muted">No instructions match that search.</p>}
              {grouped.map(([name, items]) => (
                <div className="toolbox-group" key={name}>
                  <div className="detail-label" style={{ marginBottom: 8 }}>{name}</div>
                  <div className="block-palette">
                    {items.map((item) => (
                      <button
                        type="button"
                        className="block-chip is-draggable"
                        key={item.code}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData('text/plain', JSON.stringify({
                            type: 'new',
                            text: item.example,
                          }))
                        }}
                        onClick={() => addBlock(item)}
                        title={`${item.name}: ${item.syntax}`}
                      >
                        + {item.example}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <div className="split">
        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader
              icon={Blocks}
              title={current.title}
              action={<Badge>{current.difficulty}</Badge>}
            />
            <div className="panel-body">
              <p style={{ marginTop: 0 }}>{current.prompt}</p>
              <div className="builder-tabs" role="tablist" aria-label="Program editor mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'blocks'}
                  className={`builder-tab ${view === 'blocks' ? 'active' : ''}`}
                  onClick={() => switchView('blocks')}
                >
                  <Blocks size={13} /> Blocks
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={view === 'source'}
                  className={`builder-tab ${view === 'source' ? 'active' : ''}`}
                  onClick={() => switchView('source')}
                >
                  <CodeEditorIcon /> Source
                </button>
              </div>

              {view === 'blocks' ? (
                <div
                  className="builder-workspace"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => dropBlock(event, blocks.length)}
                >
                  {blocks.length === 0 && (
                    <EmptyState
                      title="Drop blocks here"
                      text="Drag an instruction from the toolbox, or switch to Source and type assembly."
                    />
                  )}
                  {blocks.map((block, index) => (
                    <motion.div
                      className="builder-block"
                      key={block.id}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData('text/plain', JSON.stringify({
                          type: 'move',
                          id: block.id,
                        }))
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => dropBlock(event, index)}
                      layout
                    >
                      <GripVertical size={14} className="drag-handle" />
                      <span className="block-number">{index + 1}</span>
                      <input
                        value={block.text}
                        onChange={(event) => updateBlock(block.id, event.target.value)}
                        aria-label={`Instruction ${index + 1}`}
                        placeholder="Assembly instruction"
                        spellCheck={false}
                        autoComplete="off"
                      />
                      <div className="block-actions">
                        <button type="button" onClick={() => moveBlock(index, -1)} aria-label="Move up" disabled={index === 0}>
                          <MoveUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveBlock(index, 1)}
                          aria-label="Move down"
                          disabled={index === blocks.length - 1}
                        >
                          <MoveDown size={13} />
                        </button>
                        <button type="button" onClick={() => deleteBlock(block.id)} aria-label="Delete block">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              ) : (
                <CodeEditor
                  value={source}
                  onChange={setSource}
                  minHeight={240}
                  filename={`${current.slug}.asm`}
                />
              )}
            </div>
          </Panel>

          {result && (
            <motion.div
              className={`result-box ${result.ok ? '' : 'error'}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {result.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                <strong>{result.ok ? 'Objective achieved.' : 'Objective not met.'}</strong>
              </div>
              {(result.failures || []).map((failure) => (
                <div key={failure} style={{ marginTop: 5, fontFamily: 'var(--mono)', fontSize: 11 }}>
                  · {failure}
                </div>
              ))}
              {error && <div style={{ marginTop: 6, fontFamily: 'var(--mono)', fontSize: 11 }}>· {error}</div>}
            </motion.div>
          )}
          {!result && error && <div className="result-box error">· {error}</div>}

          <Panel>
            <PanelHeader
              icon={CircleHelp}
              title="Execution trace"
              action={<Badge>{result?.trace?.length || 0} steps</Badge>}
            />
            <div className="panel-body">
              <TracePanel trace={result?.trace || []} />
            </div>
          </Panel>
        </div>

        <div style={{ display: 'grid', gap: 16 }}>
          <Panel>
            <PanelHeader icon={ChevronRight} title="Exercise queue" />
            <div className="list">
              {list.map((item) => (
                <button
                  type="button"
                  key={item.slug}
                  className={`list-row ${current.slug === item.slug ? 'selected' : ''}`}
                  style={{
                    background: current.slug === item.slug ? 'var(--crimson-soft)' : 'transparent',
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
                    <div className="list-row-sub">{item.difficulty} · +{item.xp_reward} XP</div>
                  </div>
                  <ChevronRight size={14} style={{ color: 'var(--text-3)' }} />
                </button>
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader icon={ShieldCheck} title="Expected state" />
            <div className="panel-body">
              <pre className="code-block">{JSON.stringify(current.expected_state || {}, null, 2)}</pre>
              {(current.hints || []).slice(0, hintsShown).map((hint) => (
                <div className="feedback" key={hint} style={{ marginTop: 12 }}>{hint}</div>
              ))}
              {hintsShown < (current.hints || []).length && (
                <Button variant="ghost" size="sm" onClick={() => setHintsShown(hintsShown + 1)}>
                  Reveal hint {hintsShown + 1}
                </Button>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Final machine state" />
            <div className="panel-body">
              <RegisterPanel state={result?.state} />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

function CodeEditorIcon() {
  return <code style={{ fontSize: 12, lineHeight: 1 }}>{'<>'}</code>
}
