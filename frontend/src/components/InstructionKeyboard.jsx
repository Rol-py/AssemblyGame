import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Delete } from 'lucide-react'

const CATEGORIES = [
  {
    id: 'mnemonics',
    label: 'MNEMONICS',
    groups: [
      {
        label: 'DATA',
        items: ['MOV', 'MVI', 'LXI', 'LDA', 'STA', 'LDAX', 'STAX', 'XCHG'],
      },
      {
        label: 'ARITHMETIC',
        items: ['ADD', 'ADC', 'ADI', 'SUB', 'SBB', 'INR', 'DCR', 'INX', 'DCX', 'DAD'],
      },
      {
        label: 'LOGIC',
        items: ['ANA', 'ANI', 'ORA', 'ORI', 'XRA', 'XRI', 'CMP', 'CPI'],
      },
      {
        label: 'BRANCH',
        items: ['JMP', 'JZ', 'JNZ', 'JC', 'JNC', 'JP', 'JM', 'CALL', 'RET'],
      },
      {
        label: 'CONTROL',
        items: ['NOP', 'HLT', 'EI', 'DI', 'SIM', 'RIM'],
      },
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
      { label: 'REGISTER PAIRS', items: ['B', 'D', 'H', 'SP', 'PSW'] },
      { label: 'PAIR NAMES', items: ['BC', 'DE', 'HL'] },
    ],
  },
  {
    id: 'operands',
    label: 'OPERANDS',
    groups: [
      { label: '8-BIT HEX', items: ['00H', '01H', '05H', '0AH', '0FH', '10H', '1FH', '7FH', '80H', 'A5H', 'FFH'] },
      { label: '16-BIT HEX', items: ['0000H', '0100H', '1234H', '2000H', '2050H', '2500H', '3FFFH', 'FFFFH'] },
    ],
    hasHexInput: true,
  },
  {
    id: 'memory',
    label: 'MEMORY',
    groups: [
      { label: 'ADDRESSES', items: ['2000H', '2050H', '2100H', '2500H', '3000H', '3FFFH'] },
      { label: 'INDIRECT', items: ['M', 'BC', 'DE', 'HL'] },
    ],
    hasHexInput: true,
    hexLabel: 'ADDR',
  },
  {
    id: 'symbols',
    label: 'SYMBOLS',
    groups: [
      { label: 'SYNTAX', items: [',', ':', '(', ')', '+', '-'] },
      { label: 'DIRECTIVES', items: ['ORG', 'DB', 'DS', 'EQU', 'END'] },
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
  const [hexValue, setHexValue] = useState('')
  const [hexMode, setHexMode] = useState('8')
  const touchRef = useRef(null)
  const wheelLockRef = useRef(0)
  const bodyRef = useRef(null)

  const category = CATEGORIES[categoryIndex]

  useEffect(() => {
    setHexValue('')
  }, [categoryIndex])

  const goCategory = useCallback((direction) => {
    setCategoryIndex((current) => {
      const next = current + direction
      if (next < 0 || next >= CATEGORIES.length) return current
      return next
    })
  }, [])

  const handleInsert = useCallback((value) => {
    if (disabled) return
    onInsert(value)
  }, [disabled, onInsert])

  const handleHexSubmit = useCallback((event) => {
    event.preventDefault()
    if (disabled) return
    const raw = hexValue.trim().replace(/[^0-9a-fA-F]/g, '').toUpperCase()
    if (!raw) return
    const width = hexMode === '16' ? 4 : 2
    const normalized = raw.slice(-width).padStart(width, '0')
    handleInsert(`${normalized}H`)
    setHexValue('')
  }, [disabled, handleInsert, hexMode, hexValue])

  const onTouchStart = useCallback((event) => {
    if (event.touches.length !== 1) return
    const touch = event.touches[0]
    touchRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      target: event.target,
    }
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

    // Ignore mostly-vertical scroll gestures inside the expanded body.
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
    } else if (ady > adx && ady > 40 && !expanded) {
      if (event.deltaY < 0) {
        wheelLockRef.current = now
        setExpanded(true)
      }
    }
  }, [expanded, goCategory])

  const visibleGroups = useMemo(() => {
    if (expanded) return category.groups
    return category.groups.slice(0, 1).map((group) => ({
      ...group,
      items: group.items.slice(0, 12),
    }))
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
        <button
          type="button"
          className="keyboard-nav"
          onClick={() => goCategory(-1)}
          disabled={categoryIndex === 0}
          aria-label="Previous category"
        >
          <ChevronLeft size={16} />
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
        <button
          type="button"
          className="keyboard-nav"
          onClick={() => goCategory(1)}
          disabled={categoryIndex === CATEGORIES.length - 1}
          aria-label="Next category"
        >
          <ChevronRight size={16} />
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
                  className={`key-block ${/^[A-Z]{2,5}$/.test(item) ? 'key-op' : ''} ${/^[A-LM]$|^SP$|^PSW$|^BC$|^DE$|^HL$/.test(item) ? 'key-reg' : ''} ${/H$/.test(item) && /[0-9A-F]/.test(item) ? 'key-num' : ''}`}
                  onClick={() => handleInsert(item)}
                  disabled={disabled}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        ))}

        {category.hasHexInput && (
          <form className="hex-entry" onSubmit={handleHexSubmit}>
            <div className="keyboard-group-label">{category.hexLabel || 'HEX VALUE'}</div>
            <div className="hex-entry-row">
              <div className="hex-mode-toggle" role="radiogroup" aria-label="Hex width">
                <button type="button" className={hexMode === '8' ? 'active' : ''} onClick={() => setHexMode('8')}>8-BIT</button>
                <button type="button" className={hexMode === '16' ? 'active' : ''} onClick={() => setHexMode('16')}>16-BIT</button>
              </div>
              <input
                className="hex-input"
                value={hexValue}
                onChange={(event) => setHexValue(event.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, hexMode === '16' ? 4 : 2))}
                placeholder={hexMode === '16' ? '1234' : 'A5'}
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck="false"
                aria-label="Custom hexadecimal value"
                disabled={disabled}
              />
              <button type="submit" className="hex-insert" disabled={disabled || !hexValue.trim()}>INSERT</button>
            </div>
          </form>
        )}
      </div>

      <div className="keyboard-actions">
        <button type="button" className="key-action" onClick={onSpace} disabled={disabled}>SPACE</button>
        <button type="button" className="key-action" onClick={onEnter} disabled={disabled}>NEW LINE</button>
        <button type="button" className="key-action danger" onClick={onBackspace} disabled={disabled} aria-label="Backspace">
          <Delete size={16} />
        </button>
      </div>
    </section>
  )
}
