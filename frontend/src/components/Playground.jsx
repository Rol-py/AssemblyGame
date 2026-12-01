import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, CornerDownLeft, Plus, Trash2, X } from 'lucide-react'

const REGISTER = new Set(['A', 'B', 'C', 'D', 'E', 'H', 'L', 'M', 'SP', 'PSW'])
const MNEMONICS = new Set([
  'MOV', 'MVI', 'LXI', 'LDA', 'STA', 'LHLD', 'SHLD', 'LDAX', 'STAX', 'XCHG',
  'ADD', 'ADC', 'ADI', 'ACI', 'SUB', 'SBB', 'SUI', 'SBI', 'INR', 'DCR', 'INX',
  'DCX', 'DAD', 'DAA', 'CMA', 'CMC', 'STC', 'ANA', 'ANI', 'ORA', 'ORI', 'XRA',
  'XRI', 'CMP', 'CPI', 'RLC', 'RRC', 'RAL', 'RAR', 'JMP', 'JZ', 'JNZ', 'JC',
  'JNC', 'JP', 'JM', 'JPE', 'JPO', 'CALL', 'CC', 'CNC', 'CZ', 'CNZ', 'CP',
  'CM', 'CPE', 'CPO', 'RET', 'RC', 'RNC', 'RZ', 'RNZ', 'RP', 'RM', 'RPE',
  'RPO', 'RST', 'PUSH', 'POP', 'XTHL', 'SPHL', 'PCHL', 'IN', 'OUT', 'NOP',
  'HLT', 'DI', 'EI', 'RIM', 'SIM', 'ORG', 'DB', 'DS', 'EQU', 'END',
])

function splitTokens(line) {
  const tokens = []
  const pattern = /;.*$|"(?:[^"]*)"|[A-Za-z_][A-Za-z0-9_]*:?|0[xX][0-9A-Fa-f]+|[0-9][0-9A-Fa-f]*H\b|[0-9]+|,|\(|\)|\+|-|:|\S+/g
  let match
  while ((match = pattern.exec(line)) !== null) {
    tokens.push({ text: match[0], start: match.index, end: match.index + match[0].length })
  }
  return tokens
}

function tokenKind(text, index, tokens) {
  if (text.startsWith(';')) return 'comment'
  if (/^[A-Za-z_]\w*:$/.test(text)) return 'label'
  const upper = text.toUpperCase()
  if (MNEMONICS.has(upper)) {
    const prevCode = tokens.slice(0, index).find((t) => !t.text.startsWith(';'))
    if (!prevCode || /^[A-Za-z_]\w*:$/.test(prevCode.text)) return 'op'
  }
  if (REGISTER.has(upper)) return 'reg'
  if (/^(0[xX][0-9A-Fa-f]+|[0-9][0-9A-Fa-f]*H|[0-9]+)$/.test(text)) return 'num'
  if (/^[(),:+-]$/.test(text)) return 'sym'
  return 'plain'
}

function normalizeInsertedText(text, currentLine, cursor) {
  const raw = String(text)
  if (/^[(),:+-:]$/.test(raw)) return raw
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) && /^[A-Z]+$/.test(raw)) {
    const before = currentLine.slice(0, cursor)
    const needsSpace = before.length > 0 && !/[\s(,+-]$/.test(before)
    const after = currentLine.slice(cursor)
    const needsTrailingSpace = after.length === 0 || !/^[\s,):+-]/.test(after)
    return `${needsSpace ? ' ' : ''}${raw}${needsTrailingSpace ? ' ' : ''}`
  }
  if (/H$/i.test(raw) || /^[0-9A-F]+$/i.test(raw)) {
    const before = currentLine.slice(0, cursor)
    const needsSpace = before.length > 0 && !/[\s(,+-]$/.test(before)
    return `${needsSpace ? ' ' : ''}${raw}`
  }
  const before = currentLine.slice(0, cursor)
  const needsSpace = before.length > 0 && !/[\s(,+-]$/.test(before)
  return `${needsSpace ? ' ' : ''}${raw}`
}

const Playground = forwardRef(function Playground({
  value,
  onChange,
  disabled = false,
  instructionCount,
  instructionLimit,
}, ref) {
  const lines = useMemo(() => String(value ?? '').split('\n'), [value])
  const [activeLine, setActiveLine] = useState(0)
  const [selectedToken, setSelectedToken] = useState(null) // { line, index }
  const [editingLine, setEditingLine] = useState(null)
  const inputRefs = useRef([])
  const rowRefs = useRef([])
  const skipFocusClearRef = useRef(false)

  useEffect(() => {
    setActiveLine((current) => Math.min(current, Math.max(0, lines.length - 1)))
  }, [lines.length])

  useEffect(() => {
    if (editingLine !== null && inputRefs.current[editingLine]) {
      const input = inputRefs.current[editingLine]
      input.focus()
      const len = input.value.length
      input.setSelectionRange(len, len)
    }
  }, [editingLine])

  const updateLines = useCallback((nextLines, nextActive = activeLine, nextEditing = editingLine) => {
    const safeActive = Math.max(0, Math.min(nextActive, nextLines.length - 1))
    setActiveLine(safeActive)
    setEditingLine(nextEditing === null ? null : Math.max(0, Math.min(nextEditing, nextLines.length - 1)))
    onChange(nextLines.join('\n'))
  }, [activeLine, editingLine, onChange])

  const setLineText = useCallback((lineIndex, text) => {
    const next = [...lines]
    next[lineIndex] = text
    onChange(next.join('\n'))
  }, [lines, onChange])

  const focusLine = useCallback((index, edit = true) => {
    const safe = Math.max(0, Math.min(index, lines.length - 1))
    setActiveLine(safe)
    setSelectedToken(null)
    if (edit && !disabled) setEditingLine(safe)
    requestAnimationFrame(() => {
      rowRefs.current[safe]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }, [disabled, lines.length])

  const insertAtCursor = useCallback((text) => {
    if (disabled) return
    let working = [...lines]
    let lineIndex = Math.max(0, Math.min(activeLine, working.length - 1))
    let lineText = working[lineIndex] ?? ''

    // If on a comment-only/empty starter line, insert into next code line.
    const trimmed = lineText.trim()
    const isCommentOnly = trimmed.startsWith(';') || trimmed === ''
    if (isCommentOnly && !(selectedToken && selectedToken.line === lineIndex)) {
      if (lineIndex < working.length - 1) {
        lineIndex += 1
        lineText = working[lineIndex] ?? ''
      } else {
        working.push('')
        lineIndex = working.length - 1
        lineText = ''
      }
    }

    const input = inputRefs.current[lineIndex]
    if (selectedToken && selectedToken.line === lineIndex) {
      const tokens = splitTokens(lineText)
      const token = tokens[selectedToken.index]
      if (token) {
        const nextLine = lineText.slice(0, token.start) + text + lineText.slice(token.end)
        working[lineIndex] = nextLine
        onChange(working.join('\n'))
        setActiveLine(lineIndex)
        setSelectedToken(null)
        setEditingLine(lineIndex)
        requestAnimationFrame(() => {
          const el = inputRefs.current[lineIndex]
          if (el) {
            const pos = token.start + text.length
            el.focus()
            el.setSelectionRange(pos, pos)
          }
        })
        return
      }
    }

    if (input && editingLine === lineIndex) {
      const start = input.selectionStart ?? lineText.length
      const end = input.selectionEnd ?? lineText.length
      const insertion = normalizeInsertedText(text, lineText, start)
      working[lineIndex] = lineText.slice(0, start) + insertion + lineText.slice(end)
      onChange(working.join('\n'))
      setActiveLine(lineIndex)
      setEditingLine(lineIndex)
      requestAnimationFrame(() => {
        const el = inputRefs.current[lineIndex]
        if (el) {
          const pos = start + insertion.length
          el.focus()
          el.setSelectionRange(pos, pos)
        }
      })
      return
    }

    const insertion = normalizeInsertedText(text, lineText, lineText.length)
    working[lineIndex] = lineText + insertion
    onChange(working.join('\n'))
    setActiveLine(lineIndex)
    setEditingLine(lineIndex)
  }, [activeLine, disabled, editingLine, lines, onChange, selectedToken])

  const backspace = useCallback(() => {
    if (disabled) return
    const lineIndex = Math.max(0, Math.min(activeLine, lines.length - 1))
    const lineText = lines[lineIndex] ?? ''
    if (selectedToken && selectedToken.line === lineIndex) {
      const tokens = splitTokens(lineText)
      const token = tokens[selectedToken.index]
      if (token) {
        let start = token.start
        let end = token.end
        if (start > 0 && lineText[start - 1] === ' ') start -= 1
        const next = lineText.slice(0, start) + lineText.slice(end)
        setLineText(lineIndex, next)
        setSelectedToken(null)
        setEditingLine(lineIndex)
        return
      }
    }
    const input = inputRefs.current[lineIndex]
    if (input && editingLine === lineIndex) {
      const start = input.selectionStart ?? 0
      const end = input.selectionEnd ?? 0
      if (start !== end) {
        const next = lineText.slice(0, start) + lineText.slice(end)
        setLineText(lineIndex, next)
        requestAnimationFrame(() => {
          const el = inputRefs.current[lineIndex]
          if (el) { el.focus(); el.setSelectionRange(start, start) }
        })
        return
      }
      if (start > 0) {
        const next = lineText.slice(0, start - 1) + lineText.slice(end)
        setLineText(lineIndex, next)
        requestAnimationFrame(() => {
          const el = inputRefs.current[lineIndex]
          if (el) { el.focus(); el.setSelectionRange(start - 1, start - 1) }
        })
        return
      }
      if (lineIndex > 0) {
        const prev = lines[lineIndex - 1] ?? ''
        const merged = [...lines]
        const joinPos = prev.length
        merged[lineIndex - 1] = prev + (prev && lineText ? ' ' : '') + lineText
        merged.splice(lineIndex, 1)
        updateLines(merged, lineIndex - 1, lineIndex - 1)
        requestAnimationFrame(() => {
          const el = inputRefs.current[lineIndex - 1]
          if (el) { el.focus(); el.setSelectionRange(joinPos, joinPos) }
        })
      }
      return
    }
    if (lineText.length > 0) {
      setLineText(lineIndex, lineText.slice(0, -1))
      setEditingLine(lineIndex)
    } else if (lineIndex > 0) {
      const next = [...lines]
      next.splice(lineIndex, 1)
      updateLines(next, lineIndex - 1, lineIndex - 1)
    }
  }, [activeLine, disabled, editingLine, lines, selectedToken, setLineText, updateLines])

  const newLine = useCallback(() => {
    if (disabled) return
    const lineIndex = Math.max(0, Math.min(activeLine, lines.length - 1))
    const input = inputRefs.current[lineIndex]
    const lineText = lines[lineIndex] ?? ''
    const cursor = input && editingLine === lineIndex ? (input.selectionStart ?? lineText.length) : lineText.length
    const before = lineText.slice(0, cursor)
    const after = lineText.slice(cursor)
    const next = [...lines]
    next[lineIndex] = before
    next.splice(lineIndex + 1, 0, after)
    updateLines(next, lineIndex + 1, lineIndex + 1)
  }, [activeLine, disabled, editingLine, lines, updateLines])

  useImperativeHandle(ref, () => ({
    insert: insertAtCursor,
    backspace,
    enter: newLine,
    space: () => insertAtCursor(' '),
    focus: () => focusLine(activeLine, true),
  }), [activeLine, backspace, focusLine, insertAtCursor, newLine])

  const deleteLine = useCallback((index) => {
    if (disabled) return
    if (lines.length === 1) {
      updateLines([''], 0, 0)
      return
    }
    const next = [...lines]
    next.splice(index, 1)
    const nextActive = Math.min(index, next.length - 1)
    updateLines(next, nextActive, nextActive)
  }, [disabled, lines, updateLines])

  const insertLineBelow = useCallback((index) => {
    if (disabled) return
    const next = [...lines]
    next.splice(index + 1, 0, '')
    updateLines(next, index + 1, index + 1)
  }, [disabled, lines, updateLines])

  const moveLine = useCallback((index, direction) => {
    if (disabled) return
    const target = index + direction
    if (target < 0 || target >= lines.length) return
    const next = [...lines]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    updateLines(next, target, target)
  }, [disabled, lines, updateLines])

  const overLimit = instructionLimit && instructionCount > instructionLimit

  return (
    <section className="playground-section" aria-label="Programming playground">
      <div className="section-label-row">
        <span className="section-label">PROGRAMMING PLAYGROUND</span>
        <span className={`instruction-meter ${overLimit ? 'over' : ''}`}>
          {instructionCount}{instructionLimit ? `/${instructionLimit}` : ''} OPS
        </span>
      </div>
      <div className="playground-frame">
        {lines.map((line, lineIndex) => {
          const tokens = splitTokens(line)
          const active = lineIndex === activeLine
          const isEditing = editingLine === lineIndex
          return (
            <div
              key={lineIndex}
              ref={(el) => { rowRefs.current[lineIndex] = el }}
              className={`program-line ${active ? 'active' : ''}`}
              onClick={() => { if (!disabled) { setActiveLine(lineIndex); setSelectedToken(null) } }}
            >
              <div className="program-gutter">{String(lineIndex + 1).padStart(2, '0')}</div>
              <div className="program-line-body">
                <div className="token-row">
                  {tokens.length === 0 && !isEditing && (
                    <span className="token-placeholder">Tap to add instruction...</span>
                  )}
                  {tokens.map((token, tokenIndex) => {
                    const kind = tokenKind(token.text, tokenIndex, tokens)
                    const isSelected = selectedToken?.line === lineIndex && selectedToken?.index === tokenIndex
                    return (
                      <button
                        type="button"
                        key={`${lineIndex}-${token.start}-${tokenIndex}`}
                        className={`token-block tok-${kind} ${isSelected ? 'selected' : ''}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (disabled) return
                          skipFocusClearRef.current = true
                          setActiveLine(lineIndex)
                          setSelectedToken({ line: lineIndex, index: tokenIndex })
                          setEditingLine(lineIndex)
                        }}
                        onDoubleClick={(event) => {
                          event.stopPropagation()
                          if (disabled) return
                          setActiveLine(lineIndex)
                          setEditingLine(lineIndex)
                          setSelectedToken(null)
                          requestAnimationFrame(() => {
                            const el = inputRefs.current[lineIndex]
                            if (el) { el.focus(); el.setSelectionRange(token.start, token.end) }
                          })
                        }}
                        title="Tap to select, double-tap to edit"
                      >
                        {token.text}
                      </button>
                    )
                  })}
                  {active && !isEditing && !disabled && (
                    <button
                      type="button"
                      className="token-block token-caret"
                      onClick={(event) => { event.stopPropagation(); setEditingLine(lineIndex) }}
                      aria-label="Edit line"
                    >
                      <CornerDownLeft size={12} />
                    </button>
                  )}
                </div>
                {isEditing && (
                  <div className="line-edit-row">
                    <input
                      ref={(el) => { inputRefs.current[lineIndex] = el }}
                      className="line-input"
                      value={line}
                      disabled={disabled}
                      spellCheck="false"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      autoComplete="off"
                      aria-label={`Line ${lineIndex + 1}`}
                      onChange={(event) => setLineText(lineIndex, event.target.value)}
                      onFocus={() => {
                        setActiveLine(lineIndex)
                        if (skipFocusClearRef.current) {
                          skipFocusClearRef.current = false
                          return
                        }
                        setSelectedToken(null)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          newLine()
                        } else if (event.key === 'Backspace' && (event.currentTarget.selectionStart ?? 0) === 0 && (event.currentTarget.selectionEnd ?? 0) === 0 && lineIndex > 0) {
                          event.preventDefault()
                          backspace()
                        } else if (event.key === 'ArrowUp' && lineIndex > 0) {
                          event.preventDefault()
                          focusLine(lineIndex - 1)
                        } else if (event.key === 'ArrowDown' && lineIndex < lines.length - 1) {
                          event.preventDefault()
                          focusLine(lineIndex + 1)
                        }
                      }}
                    />
                    <button type="button" className="line-action-btn" onClick={(event) => { event.stopPropagation(); setEditingLine(null) }} aria-label="Done editing">
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>
              <div className="program-line-actions">
                <button type="button" className="line-action-btn" onClick={(event) => { event.stopPropagation(); moveLine(lineIndex, -1) }} disabled={disabled || lineIndex === 0} aria-label="Move line up"><ArrowUp size={13} /></button>
                <button type="button" className="line-action-btn" onClick={(event) => { event.stopPropagation(); moveLine(lineIndex, 1) }} disabled={disabled || lineIndex === lines.length - 1} aria-label="Move line down"><ArrowDown size={13} /></button>
                <button type="button" className="line-action-btn" onClick={(event) => { event.stopPropagation(); insertLineBelow(lineIndex) }} disabled={disabled} aria-label="Insert line below"><Plus size={13} /></button>
                <button type="button" className="line-action-btn danger" onClick={(event) => { event.stopPropagation(); deleteLine(lineIndex) }} disabled={disabled} aria-label="Delete line"><Trash2 size={13} /></button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
})

export default Playground
