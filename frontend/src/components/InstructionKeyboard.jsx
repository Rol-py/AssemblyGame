import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Delete, CornerDownLeft } from 'lucide-react'

const CATEGORIES = [
  {
    id: 'mnemonics',
    label: 'MNEMONICS',
    groups: [
      { label: 'DATA', items: ['MOV', 'MVI', 'LXI', 'LDA', 'STA', 'LDAX', 'STAX', 'XCHG'] },
      { label: 'ARITH', items: ['ADD', 'ADC', 'ADI', 'SUB', 'SBB', 'INR', 'DCR', 'INX', 'DCX', 'DAD'] },
      { label: 'LOGIC', items: ['ANA', 'ANI', 'ORA', 'ORI', 'XRA', 'XRI', 'CMP', 'CPI'] },
      { label: 'BRANCH', items: ['JMP', 'JZ', 'JNZ', 'JC', 'JNC', 'JP', 'JM', 'CALL', 'RET'] },
      { label: 'CTRL', items: ['NOP', 'HLT', 'EI', 'DI', 'SIM', 'RIM'] },
    ],
  },
  {
    id: 'registers',
    label: 'REGISTERS',
    groups: [
      { label: '8-BIT', items: ['A', 'B', 'C', 'D', 'E', 'H', 'L', 'M'] },
    ],
  },
  {
    id: 'pairs',
    label: 'PAIRS',
    groups: [
      { label: 'PAIRS', items: ['B', 'D', 'H', 'SP', 'PSW', 'BC', 'DE', 'HL'] },
    ],
  },
  {
    id: 'operands',
    label: 'OPERANDS',
    groups: [
      { label: '8-BIT', items: ['00H', '01H', '05H', '0AH', '0FH', '1FH', '7FH', '80H', 'A5H', 'FFH'] },
      { label: '16-BIT', items: ['0000H', '0100H', '1234H', '2000H', '2050H', '2500H', '3FFFH', 'FFFFH'] },
    ],
  },
  {
    id: 'values',
    label: 'VALUES',
    groups: [
      { label: 'DIGITS', items: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] },
      { label: 'HEX', items: ['A', 'B', 'C', 'D', 'E', 'F', 'H'] },
      { label: 'SYNTAX', items: [',', ':', '(', ')', '+', '-'] },
    ],
  },
]

const SWIPE_X_THRESHOLD = 42
const SWIPE_Y_THRESHOLD = 36

export default function InstructionKeyboard({
  onInsert,
  onBackspace,
  onEnter,
  onSpace,
  disabled = false,
}) {
  const [categoryIndex, setCategoryIndex] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const touchRef = useRef(null)
  const wheelLockRef = useRef(0)
  const bodyRef = useRef(null)

  const category = CATEGORIES[categoryIndex]

  const goCategory = useCallback((direction) => {
    setCategoryIndex((current) => {
      const next = current + direction
      if (next < 0 || next >= CATEGORIES.length) return current
      return next
    })
  }, [])

  const handleInsert = useCallback((value, kind) => {
    if (disabled) return
    onInsert(value, kind ? { kind } : undefined)
  }, [disabled, onInsert])

  const onTouchStart = useCallback((event) => {
    if (event.touches.length !== 1) return
    const touch = event.touches[0]
    touchRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now(), target: event.target }
  }, [])

  const onTouchEnd = useCallback((event) => {
    const start = touchRef.current
    touchRef.current = null
    if (!start || event.changedTouches.length !== 1) return
    const touch = event.changedTouches[0]
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const adx = Math.abs(dx)
    const ady = Math.abs(dy)
    const elapsed = Date.now() - start.time
    if (elapsed > 700) return
    const inScrollable = bodyRef.current?.contains(start.target)
    if (inScrollable && expanded && ady > adx) return
    if (adx > ady && adx > SWIPE_X_THRESHOLD) {
      goCategory(dx < 0 ? 1 : -1)
      return
    }
    if (ady > adx && ady > SWIPE_Y_THRESHOLD) {
      if (dy < 0) setExpanded(true)
      else setExpanded(false)
    }
  }, [expanded, goCategory])

  const onWheel = useCallback((event) => {
    const now = Date.now()
    if (now - wheelLockRef.current < 350) return
    const adx = Math.abs(event.deltaX)
    const ady = Math.abs(event.deltaY)
    if (adx > ady && adx > 30) {
      wheelLockRef.current = now
      goCategory(event.deltaX > 0 ? 1 : -1)
    } else if (ady > adx && ady > 40 && !expanded && event.deltaY < 0) {
      wheelLockRef.current = now
      setExpanded(true)
    }
  }, [expanded, goCategory])

  const visibleGroups = useMemo(() => {
    if (expanded) return category.groups
    if (category.id === 'mnemonics') {
      const first = category.groups[0]
      return first ? [{ ...first, items: first.items.slice(0, 10) }] : []
    }
    // Compact: show all groups for small categories, but keep height limited by CSS
    return category.groups.map((g) => ({ ...g, items: g.items.slice(0, 12) }))
  }, [category, expanded])

  return (
    <section
      className={`instruction-keyboard ${expanded ? 'expanded' : 'collapsed'} ${disabled ? 'disabled' : ''}`}
      aria-label="8085 instruction keyboard"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onWheel={onWheel}
    >
      <div className="keyboard-handle-row">
        <button
          type="button"
          className="keyboard-handle"
          onClick={() => setExpanded((value) => !value)}
          aria-label={expanded ? 'Collapse keyboard' : 'Expand keyboard'}
        >
          <span className="keyboard-grip" aria-hidden="true" />
          {expanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
      </div>

      <div className="keyboard-category-bar">
        <button type="button" className="keyboard-nav" onClick={() => goCategory(-1)} disabled={categoryIndex === 0} aria-label="Previous category">
          <ChevronLeft size={15} />
        </button>
        <div className="keyboard-tabs" role="tablist" aria-label="Instruction categories">
          {CATEGORIES.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={index === categoryIndex}
              className={`keyboard-tab ${index === categoryIndex ? 'active' : ''}`}
              onClick={() => setCategoryIndex(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button type="button" className="keyboard-nav" onClick={() => goCategory(1)} disabled={categoryIndex === CATEGORIES.length - 1} aria-label="Next category">
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="keyboard-body" ref={bodyRef}>
        {visibleGroups.map((group) => (
          <div className="keyboard-group" key={`${category.id}-${group.label}`}>
            <div className="keyboard-group-label">{group.label}</div>
            <div className="keyboard-keys">
              {group.items.map((item) => (
                <button
                  key={`${category.id}-${group.label}-${item}`}
                  type="button"
                  className={`key-block ${/^[A-Z]{2,5}$/.test(item) ? 'key-op' : ''} ${/^[A-LM]$|^SP$|^PSW$|^BC$|^DE$|^HL$/.test(item) && category.id !== 'values' ? 'key-reg' : ''} ${(/H$/.test(item) && /[0-9A-F]/.test(item)) || (category.id === 'values' && /^[0-9A-FH]$/.test(item)) ? 'key-num' : ''} ${/^[(),:+-]$/.test(item) ? 'key-sym' : ''}`}
                  onClick={() => handleInsert(item, category.id === 'values' ? (/^[0-9A-FH]$/.test(item) ? 'num' : ( /^[(),:+-]$/.test(item) ? 'sym' : undefined)) : undefined)}
                  disabled={disabled}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="keyboard-actions">
        <button type="button" className="key-action" onClick={onSpace} disabled={disabled}>SPACE</button>
        <button type="button" className="key-action" onClick={onEnter} disabled={disabled}><CornerDownLeft size={14} /> LINE</button>
        <button type="button" className="key-action danger" onClick={onBackspace} disabled={disabled} aria-label="Backspace">
          <Delete size={16} />
        </button>
      </div>
    </section>
  )
}