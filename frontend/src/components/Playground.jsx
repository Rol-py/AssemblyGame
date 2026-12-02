import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { Trash2, X } from 'lucide-react'

const MNEMONICS = new Set([
  'MOV','MVI','LXI','LDA','STA','LHLD','SHLD','LDAX','STAX','XCHG',
  'ADD','ADC','ADI','ACI','SUB','SBB','SUI','SBI','INR','DCR','INX',
  'DCX','DAD','DAA','CMA','CMC','STC','ANA','ANI','ORA','ORI','XRA',
  'XRI','CMP','CPI','RLC','RRC','RAL','RAR','JMP','JZ','JNZ','JC',
  'JNC','JP','JM','JPE','JPO','CALL','CC','CNC','CZ','CNZ','CP',
  'CM','CPE','CPO','RET','RC','RNC','RZ','RNZ','RP','RM','RPE',
  'RPO','RST','PUSH','POP','XTHL','SPHL','PCHL','IN','OUT','NOP',
  'HLT','DI','EI','RIM','SIM','ORG','DB','DS','EQU','END',
])
const REGISTERS = new Set(['A','B','C','D','E','H','L','M','SP','PSW','BC','DE','HL'])

function uid() {
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function tokenKind(text, index, tokens) {
  const t = String(text || '')
  if (t.startsWith(';')) return 'comment'
  if (/^[A-Za-z_]\w*:$/.test(t)) return 'label'
  const upper = t.toUpperCase()
  if (MNEMONICS.has(upper)) {
    const prevCode = tokens.slice(0, index).find((x) => !String(x.text).startsWith(';'))
    if (!prevCode || /^[A-Za-z_]\w*:$/.test(String(prevCode.text))) return 'op'
  }
  if (REGISTERS.has(upper)) return 'reg'
  if (/^(0[xX][0-9A-Fa-f]+|[0-9][0-9A-Fa-f]*H|[0-9]+)$/.test(t)) return 'num'
  if (/^[(),:+-]$/.test(t)) return 'sym'
  return 'plain'
}

function splitTokens(line) {
  const tokens = []
  const pattern = /;.*$|"(?:[^"]*)"|[A-Za-z_][A-Za-z0-9_]*:?|0[xX][0-9A-Fa-f]+|[0-9][0-9A-Fa-f]*H\b|[0-9]+|,|\(|\)|\+|-|:|\S+/g
  let match
  while ((match = pattern.exec(line)) !== null) {
    tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length })
  }
  return tokens
}

function parseCodeToLines(code) {
  const raw = String(code ?? '').replace(/\r\n/g, '\n')
  const srcLines = raw.split('\n')
  if (srcLines.length === 0) return [{ id: uid(), blocks: [] }]
  return srcLines.map((line) => {
    const toks = splitTokens(line)
    return {
      id: uid(),
      blocks: toks.map((tok, i) => ({ id: uid(), text: tok.text, kind: tokenKind(tok.text, i, toks) })),
    }
  })
}

function serializeLines(lines) {
  return lines.map((line) => {
    let out = ''
    for (let i = 0; i < line.blocks.length; i += 1) {
      const b = line.blocks[i]
      const prev = line.blocks[i - 1]
      const text = String(b.text ?? '')
      if (!text) continue
      if (out === '') {
        out = text
      } else if (/^[,):]$/.test(text)) {
        out += text
      } else if (/^[(]$/.test(text)) {
        out += (prev && /^[A-Za-z0-9_]$/.test(String(prev.text).slice(-1)) ? '' : ' ') + text
      } else if (prev && /^[,(:(+-]$/.test(String(prev.text))) {
        out += (String(prev.text) === ',' || String(prev.text) === ':' ? ' ' : '') + text
      } else if (String(prev?.text) === ')') {
        out += ' ' + text
      } else {
        out += ' ' + text
      }
    }
    return out
  }).join('\n')
}

function isMnemonic(text) {
  return MNEMONICS.has(String(text || '').toUpperCase())
}

function isStarterCommentLine(line) {
  return line.blocks.length === 1 && String(line.blocks[0].text).trim().startsWith(';')
}

const LONG_PRESS_MS = 420

const Playground = forwardRef(function Playground({
  value,
  onChange,
  disabled = false,
  instructionCount,
  instructionLimit,
}, ref) {
  const [lines, setLines] = useState(() => parseCodeToLines(value || '; Write your program below\n'))
  const [activeLine, setActiveLine] = useState(0)
  const [selected, setSelected] = useState(null) // {lineId, blockId}
  const [drag, setDrag] = useState(null) // {lineId, blockId, x,y, overLineId, overIndex}
  const [holding, setHolding] = useState(null) // {lineId, blockId}
  const [deleteArmed, setDeleteArmed] = useState(null) // {lineId, blockId}
  const lastSerializedRef = useRef(serializeLines(lines))
  const linesRef = useRef(lines)
  const holdTimerRef = useRef(null)
  const pointerRef = useRef(null)
  const frameRef = useRef(null)
  const deleteZoneRef = useRef(null)
  const dragRef = useRef(null)

  linesRef.current = lines
  const setDragState = useCallback((next) => {
    dragRef.current = typeof next === 'function' ? next(dragRef.current) : next
    setDrag(dragRef.current)
  }, [])

  const emit = useCallback((nextLines) => {
    setLines(nextLines)
    const code = serializeLines(nextLines)
    lastSerializedRef.current = code
    onChange(code)
  }, [onChange])

  // Sync external value changes (reset, mission change)
  useEffect(() => {
    const incoming = String(value ?? '').replace(/\r\n/g, '\n')
    if (incoming === lastSerializedRef.current) return
    const parsed = parseCodeToLines(incoming || '; Write your program below\n')
    lastSerializedRef.current = serializeLines(parsed)
    setLines(parsed)
    setActiveLine(0)
    setSelected(null)
    setDragState(null)
    setDeleteArmed(null)
  }, [value])

  useEffect(() => () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current)
    if (frameRef.current) cancelAnimationFrame(frameRef.current)
  }, [])

  const focusLine = useCallback((lineId) => {
    const idx = linesRef.current.findIndex((l) => l.id === lineId)
    if (idx >= 0) setActiveLine(idx)
  }, [])

  const getInsertTarget = useCallback(() => {
    const current = linesRef.current
    let idx = Math.max(0, Math.min(activeLine, current.length - 1))
    let line = current[idx]
    // If on starter comment and inserting code, move to next/new line
    if (line && isStarterCommentLine(line) && !selected) {
      if (idx < current.length - 1) {
        idx += 1
        line = current[idx]
      } else {
        return { createLineAfter: idx, lineIndex: idx + 1, line: null }
      }
    }
    return { lineIndex: idx, line }
  }, [activeLine, selected])

  const insertBlock = useCallback((text, meta) => {
    if (disabled) return
    const clean = String(text ?? '').trim()
    if (!clean) return
    const current = linesRef.current
    const hintedKind = meta?.kind
    const inferredKind = isMnemonic(clean) ? 'op' : (/^[0-9A-F]+H$/i.test(clean) || /^[0-9]+$/.test(clean) ? 'num' : (REGISTERS.has(clean.toUpperCase()) ? 'reg' : (/^[(),:+-]$/.test(clean) ? 'sym' : 'plain')))
    const kind = hintedKind || inferredKind
    const block = { id: uid(), text: clean, kind }

    // Mnemonic always starts a new instruction line (except if replacing selected mnemonic in place? no, easier: new line)
    if (isMnemonic(clean)) {
      let idx = Math.max(0, Math.min(activeLine, current.length - 1))
      const active = current[idx]
      // If active line is empty or starter comment, replace/put in next line
      if (active && isStarterCommentLine(active)) {
        const next = [...current]
        if (idx < current.length - 1) {
          const target = next[idx + 1]
          if (target.blocks.length === 0) {
            next[idx + 1] = { ...target, blocks: [block] }
            emit(next)
            setActiveLine(idx + 1)
            setSelected({ lineId: next[idx + 1].id, blockId: block.id })
            return
          }
        }
        const newLine = { id: uid(), blocks: [block] }
        next.splice(idx + 1, 0, newLine)
        emit(next)
        setActiveLine(idx + 1)
        setSelected({ lineId: newLine.id, blockId: block.id })
        return
      }
      if (active && active.blocks.length === 0) {
        const next = [...current]
        next[idx] = { ...active, blocks: [block] }
        emit(next)
        setSelected({ lineId: active.id, blockId: block.id })
        return
      }
      // If selected block is a mnemonic on a line with only that mnemonic? start new line
      if (selected) {
        const selLineIdx = current.findIndex((l) => l.id === selected.lineId)
        const selLine = current[selLineIdx]
        const selBlockIdx = selLine?.blocks.findIndex((b) => b.id === selected.blockId) ?? -1
        const selBlock = selLine?.blocks[selBlockIdx]
        if (selBlock && isMnemonic(selBlock.text) && selBlockIdx === 0) {
          // replace the selected mnemonic
          const next = current.map((l) => l.id === selLine.id ? { ...l, blocks: l.blocks.map((b) => b.id === selBlock.id ? block : b) } : l)
          emit(next)
          setSelected({ lineId: selLine.id, blockId: block.id })
          setActiveLine(selLineIdx)
          return
        }
      }
      const newLine = { id: uid(), blocks: [block] }
      const next = [...current]
      const insertAt = idx + 1
      next.splice(insertAt, 0, newLine)
      emit(next)
      setActiveLine(insertAt)
      setSelected({ lineId: newLine.id, blockId: block.id })
      return
    }

    // Non-mnemonic: insert into active/selected line
    const target = getInsertTarget()
    let next = [...current]
    let lineIndex = target.lineIndex
    let line = target.line
    if (target.createLineAfter !== undefined) {
      const newLine = { id: uid(), blocks: [block] }
      next.splice(target.createLineAfter + 1, 0, newLine)
      emit(next)
      setActiveLine(target.createLineAfter + 1)
      setSelected({ lineId: newLine.id, blockId: block.id })
      return
    }
    if (!line) return

    const isValueChar = /^[0-9A-FH]$/i.test(clean)
    const mergeAsValue = (targetBlock) => {
      if (!targetBlock) return false
      const t = String(targetBlock.text || '').toUpperCase()
      const c = clean.toUpperCase()
      if (!isValueChar) return false
      // Merge into numeric/hex-building block (digits/hex chars, optional trailing H already present? no)
      if (/^[0-9A-F]+H?$/.test(t)) {
        if (t.endsWith('H')) return false
        if (/^[0-9A-F]$/.test(c) || c === 'H') return true
      }
      // Merge plain digit sequence being built
      if (/^[0-9A-F]+$/.test(t) && /^[0-9A-FH]$/.test(c)) return true
      return false
    }

    let insertIndex = line.blocks.length
    let selIdx = -1
    if (selected && selected.lineId === line.id) {
      selIdx = line.blocks.findIndex((b) => b.id === selected.blockId)
      if (selIdx >= 0) insertIndex = selIdx + 1
    }

    // Try merge into selected block (value building)
    if (selIdx >= 0) {
      const selBlock = line.blocks[selIdx]
      const selText = String(selBlock.text || '').toUpperCase()
      const c = clean.toUpperCase()
      const canMergeIntoSelected = isValueChar && /^[0-9A-F]+$/.test(selText) && /^[0-9A-FH]$/.test(c)
      // Don't merge if selected is a pure register token and user likely wants register?
      // But from VALUES category A-F/H are value chars; heuristic: merge when selected is num-kind or is a hex-digit-only block
      const selIsNumLike = selBlock.kind === 'num' || /^[0-9]+$/.test(selText) || (/^[0-9A-F]+$/.test(selText) && selText !== 'A' && selText !== 'B' && selText !== 'C' && selText !== 'D' && selText !== 'E' && selText !== 'H')
      const selIsHexBuilding = /^[0-9A-F]+$/.test(selText) && (selBlock.kind === 'num' || /[0-9]/.test(selText) || selText.length > 1)
      if (canMergeIntoSelected && (selIsNumLike || selIsHexBuilding || selBlock.kind === 'num')) {
        const mergedText = selText + c
        const mergedBlock = { ...selBlock, text: mergedText, kind: 'num' }
        const newBlocks = line.blocks.map((b) => b.id === selBlock.id ? mergedBlock : b)
        next[lineIndex] = { ...line, blocks: newBlocks }
        emit(next)
        setSelected({ lineId: line.id, blockId: mergedBlock.id })
        setActiveLine(lineIndex)
        return
      }
    }

    const newBlocks = [...line.blocks]
    newBlocks.splice(insertIndex, 0, block)
    next[lineIndex] = { ...line, blocks: newBlocks }
    emit(next)
    setSelected({ lineId: line.id, blockId: block.id })
    setActiveLine(lineIndex)
  }, [activeLine, disabled, emit, getInsertTarget, selected])

  const deleteBlock = useCallback((lineId, blockId) => {
    if (disabled) return
    const current = linesRef.current
    const next = []
    for (const line of current) {
      if (line.id !== lineId) { next.push(line); continue }
      const blocks = line.blocks.filter((b) => b.id !== blockId)
      if (blocks.length === 0) {
        // keep empty line unless it's the only line; keep at least one line
      }
      next.push({ ...line, blocks })
    }
    // remove empty lines but keep at least one, and keep starter comment if it's first? no, just keep one
    let cleaned = next.filter((l, i) => l.blocks.length > 0 || next.length === 1)
    if (cleaned.length === 0) cleaned = [{ id: uid(), blocks: [] }]
    emit(cleaned)
    setSelected((s) => (s && s.blockId === blockId ? null : s))
    setDeleteArmed(null)
  }, [disabled, emit])

  const deleteLine = useCallback((lineId) => {
    if (disabled) return
    const current = linesRef.current
    let next = current.filter((l) => l.id !== lineId)
    if (next.length === 0) next = [{ id: uid(), blocks: [] }]
    emit(next)
    setSelected(null)
  }, [disabled, emit])

  const backspace = useCallback(() => {
    if (disabled) return
    const current = linesRef.current
    if (selected) {
      deleteBlock(selected.lineId, selected.blockId)
      return
    }
    // remove last block from active line
    const idx = Math.max(0, Math.min(activeLine, current.length - 1))
    const line = current[idx]
    if (!line) return
    if (line.blocks.length > 0) {
      const last = line.blocks[line.blocks.length - 1]
      deleteBlock(line.id, last.id)
    } else if (current.length > 1) {
      deleteLine(line.id)
      setActiveLine(Math.max(0, idx - 1))
    }
  }, [activeLine, deleteBlock, deleteLine, disabled, selected])

  const newLine = useCallback(() => {
    if (disabled) return
    const current = linesRef.current
    const idx = Math.max(0, Math.min(activeLine, current.length - 1))
    const nl = { id: uid(), blocks: [] }
    const next = [...current]
    next.splice(idx + 1, 0, nl)
    emit(next)
    setActiveLine(idx + 1)
    setSelected(null)
  }, [activeLine, disabled, emit])

  useImperativeHandle(ref, () => ({
    insert: insertBlock,
    backspace,
    enter: newLine,
    space: () => {},
    focus: () => {},
  }), [backspace, insertBlock, newLine])

  // Drag and drop
  const clearHold = useCallback(() => {
    if (holdTimerRef.current) { clearTimeout(holdTimerRef.current); holdTimerRef.current = null }
  }, [])

  const onBlockPointerDown = useCallback((e, lineId, blockId) => {
    if (disabled) return
    if (e.button !== 0) return
    e.stopPropagation()
    const target = e.currentTarget
    pointerRef.current = { lineId, blockId, startX: e.clientX, startY: e.clientY, moved: false, pointerId: e.pointerId, target }
    clearHold()
    holdTimerRef.current = setTimeout(() => {
      const p = pointerRef.current
      if (p && !p.moved && p.lineId === lineId && p.blockId === blockId) {
        setDeleteArmed({ lineId, blockId })
        setHolding({ lineId, blockId })
      }
    }, LONG_PRESS_MS)
  }, [clearHold, disabled])

  useEffect(() => {
    const onMove = (e) => {
      const p = pointerRef.current
      if (!p) return
      const dx = e.clientX - p.startX
      const dy = e.clientY - p.startY
      if (!p.moved && Math.hypot(dx, dy) > 8) {
        p.moved = true
        clearHold()
        setHolding(null)
        setDeleteArmed(null)
        setDragState({ lineId: p.lineId, blockId: p.blockId, x: e.clientX, y: e.clientY, overLineId: p.lineId, overIndex: 0 })
        try { p.target.setPointerCapture(p.pointerId) } catch {}
      }
      if (p.moved) {
        e.preventDefault()
        if (frameRef.current) cancelAnimationFrame(frameRef.current)
        frameRef.current = requestAnimationFrame(() => {
          // find drop target
          const els = document.elementsFromPoint(e.clientX, e.clientY)
          const overBlock = els.find((el) => el.dataset && el.dataset.blockId && el.dataset.lineId)
          const overLine = els.find((el) => el.dataset && el.dataset.lineId && el.classList.contains('program-line'))
          const overDelete = els.find((el) => el.classList && el.classList.contains('playground-delete-zone'))
          let overLineId = p.lineId
          let overIndex = 0
          let overDeleteZone = !!overDelete
          if (overBlock) {
            overLineId = overBlock.dataset.lineId
            const line = linesRef.current.find((l) => l.id === overLineId)
            const bIdx = line ? line.blocks.findIndex((b) => b.id === overBlock.dataset.blockId) : -1
            const rect = overBlock.getBoundingClientRect()
            const before = e.clientX < rect.left + rect.width / 2
            overIndex = bIdx >= 0 ? (before ? bIdx : bIdx + 1) : 0
          } else if (overLine) {
            overLineId = overLine.dataset.lineId
            const line = linesRef.current.find((l) => l.id === overLineId)
            overIndex = line ? line.blocks.length : 0
          }
          setDragState({ lineId: p.lineId, blockId: p.blockId, x: e.clientX, y: e.clientY, overLineId, overIndex, overDeleteZone })
        })
      }
    }
    const onUp = (e) => {
      const p = pointerRef.current
      if (!p) return
      clearHold()
      if (p.moved) {
        setDragState((currentDrag) => {
          if (currentDrag?.overDeleteZone) {
            deleteBlock(currentDrag.lineId, currentDrag.blockId)
          } else if (currentDrag) {
            // move block
            const current = linesRef.current
            const srcLineIdx = current.findIndex((l) => l.id === currentDrag.lineId)
            const dstLineIdx = current.findIndex((l) => l.id === currentDrag.overLineId)
            if (srcLineIdx >= 0 && dstLineIdx >= 0) {
              const srcLine = current[srcLineIdx]
              const srcIdx = srcLine.blocks.findIndex((b) => b.id === currentDrag.blockId)
              if (srcIdx >= 0) {
                const block = srcLine.blocks[srcIdx]
                const next = current.map((l) => ({ ...l, blocks: [...l.blocks] }))
                next[srcLineIdx].blocks.splice(srcIdx, 1)
                let dstIdx = currentDrag.overIndex
                if (srcLineIdx === dstLineIdx && srcIdx < dstIdx) dstIdx -= 1
                dstIdx = Math.max(0, Math.min(dstIdx, next[dstLineIdx].blocks.length))
                next[dstLineIdx].blocks.splice(dstIdx, 0, block)
                // clean empty lines
                let cleaned = next.filter((l, i) => l.blocks.length > 0 || next.length === 1)
                if (cleaned.length === 0) cleaned = [{ id: uid(), blocks: [] }]
                emit(cleaned)
                setActiveLine(dstLineIdx)
                setSelected({ lineId: currentDrag.overLineId, blockId: block.id })
              }
            }
          }
          return null
        })
      } else {
        // tap: select
        setSelected({ lineId: p.lineId, blockId: p.blockId })
        focusLine(p.lineId)
      }
      pointerRef.current = null
      setHolding(null)
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [clearHold, deleteBlock, emit, focusLine])

  const overLimit = instructionLimit && instructionCount > instructionLimit

  const handleWorkspaceTap = useCallback((e) => {
    if (disabled) return
    if (e.target.closest('.token-block') || e.target.closest('.playground-delete-zone') || e.target.closest('.block-delete-pop')) return
    setSelected(null)
    setDeleteArmed(null)
  }, [disabled])

  return (
    <section className="playground-section" aria-label="Programming playground">
      <div className="section-label-row">
        <span className="section-label">PROGRAMMING PLAYGROUND</span>
        <span className={`instruction-meter ${overLimit ? 'over' : ''}`}>
          {instructionCount}{instructionLimit ? `/${instructionLimit}` : ''} OPS
        </span>
      </div>
      <div className={`playground-frame ${drag ? 'is-dragging' : ''}`} onPointerDown={handleWorkspaceTap}>
        {lines.map((line, lineIndex) => {
          const active = lineIndex === activeLine
          return (
            <div
              key={line.id}
              data-line-id={line.id}
              className={`program-line ${active ? 'active' : ''} ${drag?.overLineId === line.id ? 'drop-target' : ''}`}
              onPointerDown={() => { if (!disabled) setActiveLine(lineIndex) }}
            >
              <div className="program-gutter">{String(lineIndex + 1).padStart(2, '0')}</div>
              <div className="program-line-body">
                <div className="token-row">
                  {line.blocks.length === 0 && (
                    <span className="token-placeholder">Tap blocks below to build an instruction</span>
                  )}
                  {line.blocks.map((block, blockIndex) => {
                    const isSelected = selected?.lineId === line.id && selected?.blockId === block.id
                    const isDeleteArmed = deleteArmed?.lineId === line.id && deleteArmed?.blockId === block.id
                    const isDragSource = drag?.lineId === line.id && drag?.blockId === block.id
                    const showDropBefore = drag && drag.overLineId === line.id && drag.overIndex === blockIndex && !isDragSource
                    return (
                      <span key={block.id} className="token-slot">
                        {showDropBefore && <span className="drop-caret" aria-hidden="true" />}
                        <button
                          type="button"
                          data-line-id={line.id}
                          data-block-id={block.id}
                          className={`token-block tok-${block.kind || tokenKind(block.text, blockIndex, line.blocks)} ${isSelected ? 'selected' : ''} ${isDragSource ? 'drag-source' : ''} ${isDeleteArmed ? 'delete-armed' : ''}`}
                          onPointerDown={(e) => onBlockPointerDown(e, line.id, block.id)}
                          onContextMenu={(e) => e.preventDefault()}
                          disabled={disabled}
                        >
                          {block.text}
                        </button>
                        {isDeleteArmed && (
                          <button
                            type="button"
                            className="block-delete-pop"
                            onPointerDown={(e) => { e.stopPropagation(); }}
                            onClick={(e) => { e.stopPropagation(); deleteBlock(line.id, block.id) }}
                            aria-label={`Delete ${block.text}`}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </span>
                    )
                  })}
                  {drag && drag.overLineId === line.id && drag.overIndex === line.blocks.length && (
                    <span className="drop-caret" aria-hidden="true" />
                  )}
                </div>
              </div>
            </div>
          )
        })}
        <div className={`playground-delete-zone ${drag ? 'visible' : ''} ${drag?.overDeleteZone ? 'active' : ''}`} ref={deleteZoneRef} aria-hidden={!drag}>
          <Trash2 size={16} />
          <span>{drag?.overDeleteZone ? 'RELEASE TO DELETE' : 'DRAG HERE TO DELETE'}</span>
        </div>
      </div>
    </section>
  )
})

export default Playground