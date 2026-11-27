import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  Inbox,
  LoaderCircle,
  X,
} from 'lucide-react'

export function Button({ children, variant = 'default', size = '', className = '', ...props }) {
  const classes = [
    'btn',
    variant === 'primary' ? 'btn-primary' : '',
    variant === 'ghost' ? 'btn-ghost' : '',
    variant === 'gold' ? 'btn-gold' : '',
    variant === 'danger' ? 'btn-danger' : '',
    size === 'sm' ? 'btn-sm' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <button className={classes} {...props}>
      {children}
    </button>
  )
}

export function Card({ children, className = '', ...props }) {
  return (
    <div className={`card ${className}`} {...props}>
      {children}
    </div>
  )
}

export function Panel({ children, className = '', ...props }) {
  return (
    <div className={`panel ${className}`} {...props}>
      {children}
    </div>
  )
}

export function PanelHeader({ icon: Icon, title, action }) {
  return (
    <div className="panel-header">
      <div className="panel-title">
        {Icon && <Icon size={15} />}
        {title}
      </div>
      {action}
    </div>
  )
}

export function Badge({ children, tone = '', className = '' }) {
  const tones = {
    crimson: 'badge-crimson',
    gold: 'badge-gold',
    success: 'badge-success',
  }
  return (
    <span className={`badge ${tones[tone] || ''} ${className}`}>
      {children}
    </span>
  )
}

export function ProgressBar({ value = 0, tone = '', animated = true }) {
  const percent = Math.max(0, Math.min(100, Number(value) || 0))
  return (
    <div className="progress-track" role="progressbar" aria-valuenow={percent}>
      <motion.div
        className={`progress-fill ${tone}`}
        initial={animated ? { width: 0 } : false}
        animate={{ width: `${percent}%` }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
      />
    </div>
  )
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="btn-group">{actions}</div>}
    </header>
  )
}

export function SectionHeader({ icon: Icon, title, hint, action }) {
  return (
    <div className="section-header">
      <div>
        <h2 className="section-title">
          {Icon && <Icon size={16} />}
          {title}
        </h2>
        {hint && <div className="section-hint">{hint}</div>}
      </div>
      {action}
    </div>
  )
}

export function StatCard({ icon: Icon, label, value, note }) {
  return (
    <motion.div
      className="stat-card"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="stat-card-head">
        <span>{label}</span>
        {Icon && <Icon size={15} />}
      </div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </motion.div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, text, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon size={20} />
      </div>
      <div className="empty-title">{title}</div>
      {text && <div className="empty-text">{text}</div>}
      {action}
    </div>
  )
}

export function LoadingState({ label = 'Loading arena data...' }) {
  return (
    <div className="loading-state">
      <span className="spinner" />
      {label}
    </div>
  )
}

export function OfflineBanner({ offline }) {
  if (!offline) return null
  return (
    <div className="offline-banner">
      <AlertTriangle size={16} />
      <div>
        <strong>Offline training mode.</strong> Django is not reachable, so the app is using
        bundled content and saving progress in this browser only. Start the API to sync progress.
      </div>
    </div>
  )
}

export function NoticeBanner({ notice, onDismiss }) {
  if (!notice) return null
  return (
    <motion.div
      className="offline-banner"
      style={{ borderColor: 'var(--crimson)', background: 'var(--crimson-soft)', color: '#ff8796' }}
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div style={{ flex: 1 }}>
        <strong style={{ color: '#fff' }}>{notice.title}</strong>
        <div>{notice.detail}</div>
      </div>
      <Button variant="ghost" size="sm" className="btn-icon" onClick={onDismiss} aria-label="Dismiss">
        <X size={15} />
      </Button>
    </motion.div>
  )
}

/* ---------- Lightweight 8085 syntax highlighting (no extra dependency) ---------- */

const EDITOR_LINE_HEIGHT = 24
const EDITOR_PAD_Y = 14

const EDITOR_MNEMONICS = new Set([
  'MOV', 'MVI', 'LXI', 'LDA', 'STA', 'LDAX', 'STAX', 'LHLD', 'SHLD', 'XCHG',
  'ADD', 'ADI', 'ADC', 'ACI', 'SUB', 'SUI', 'SBB', 'SBI', 'INR', 'DCR',
  'INX', 'DCX', 'DAD', 'DAA', 'CMA', 'ANA', 'ANI', 'ORA', 'ORI', 'XRA',
  'XRI', 'CMP', 'CPI', 'RLC', 'RRC', 'RAL', 'RAR', 'STC', 'CMC', 'JMP',
  'JZ', 'JNZ', 'JC', 'JNC', 'JP', 'JM', 'JPE', 'JPO', 'CALL', 'CZ', 'CNZ',
  'CC', 'CNC', 'RET', 'RZ', 'RNZ', 'RC', 'RNC', 'PUSH', 'POP', 'SPHL',
  'PCHL', 'XTHL', 'IN', 'OUT', 'HLT', 'NOP', 'DI', 'EI', 'RIM', 'SIM', 'RST',
])

const EDITOR_REGISTERS = new Set(['A', 'B', 'C', 'D', 'E', 'H', 'L', 'M', 'SP', 'PSW'])
const EDITOR_DIRECTIVES = new Set(['ORG', 'DB', 'EQU', 'END'])

const CODE_TOKEN_RE = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(ORG|DB|EQU|END)\b|\b(0[xX][0-9a-fA-F]+|0[bB][01]+|[0-9][0-9a-fA-F]*[Hh]|[01]+[Bb]|\d+)\b|\b([A-Za-z_]\w*)\b|(:)/g
const LABEL_DEFINITION_RE = /^[ \t]*[A-Za-z_]\w*[ \t]*:/

// Split at the first semicolon that is not inside a quoted string.
function splitComment(line) {
  let quote = null
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (quote) {
      if (char === quote) {
        if (line[index + 1] === quote) index += 1
        else quote = null
      }
    } else if (char === '"' || char === "'") {
      quote = char
    } else if (char === ';') {
      return [line.slice(0, index), line.slice(index)]
    }
  }
  return [line, '']
}

function collectLabelNames(lines) {
  const names = new Set()
  lines.forEach((line) => {
    const [code] = splitComment(line)
    const match = code.match(LABEL_DEFINITION_RE)
    if (match) names.add(match[1].toUpperCase())
  })
  return names
}

// Returns text nodes and highlighted spans. Every original character is kept
// so the layer stays pixel-aligned with the textarea above it.
function highlightCode(code, labelNames) {
  const parts = []
  const definesLabel = LABEL_DEFINITION_RE.test(code)
  let lastIndex = 0
  let match

  CODE_TOKEN_RE.lastIndex = 0
  while ((match = CODE_TOKEN_RE.exec(code)) !== null) {
    if (match.index > lastIndex) parts.push(code.slice(lastIndex, match.index))

    const [token, stringToken, directive, number, word] = match
    let className = ''
    if (stringToken) {
      className = 'tok-string'
    } else if (directive && EDITOR_DIRECTIVES.has(directive.toUpperCase())) {
      className = 'tok-directive'
    } else if (number) {
      className = 'tok-number'
    } else if (word) {
      const upper = word.toUpperCase()
      const rest = code.slice(match.index + word.length)
      if ((definesLabel && /^[ \t]*:/.test(rest)) || labelNames.has(upper)) {
        className = 'tok-label'
      } else if (EDITOR_MNEMONICS.has(upper)) {
        className = 'tok-mnemonic'
      } else if (EDITOR_REGISTERS.has(upper)) {
        className = 'tok-register'
      }
    } else {
      className = 'tok-label' // label colon
    }

    parts.push(
      className
        ? <span className={className} key={`t${match.index}`}>{token}</span>
        : token,
    )
    lastIndex = match.index + token.length
  }

  if (lastIndex < code.length) parts.push(code.slice(lastIndex))
  return parts
}

export function CodeEditor({
  value,
  onChange,
  minHeight = 260,
  placeholder,
  spellCheck = false,
  activeLine,
  errorLines,
  readOnly = false,
  filename = 'program.asm',
}) {
  const source = value == null ? '' : String(value)
  const lines = useMemo(() => source.split(/\r?\n/), [source])
  const labelNames = useMemo(() => collectLabelNames(lines), [lines])

  const active = Number(activeLine)
  const activeLineNumber = Number.isFinite(active) && active >= 1 ? Math.floor(active) : null
  const errorSet = useMemo(
    () => new Set(
      (Array.isArray(errorLines) ? errorLines : [])
        .map(Number)
        .filter((line) => Number.isFinite(line) && line >= 1)
        .map((line) => Math.floor(line)),
    ),
    [errorLines],
  )

  const isReadOnly = Boolean(readOnly) || typeof onChange !== 'function'
  const textareaRef = useRef(null)
  const gutterRef = useRef(null)
  const highlightRef = useRef(null)

  const syncScroll = useCallback((element) => {
    if (!element) return
    const { scrollTop, scrollLeft } = element
    if (gutterRef.current) gutterRef.current.style.transform = `translateY(${-scrollTop}px)`
    if (highlightRef.current) {
      highlightRef.current.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`
    }
  }, [])

  const handleScroll = useCallback((event) => syncScroll(event.currentTarget), [syncScroll])

  useLayoutEffect(() => {
    syncScroll(textareaRef.current)
  }, [source, minHeight, syncScroll])

  // Follow execution when the active line moves outside the visible area.
  useEffect(() => {
    if (!activeLineNumber || activeLineNumber > lines.length) return
    const textarea = textareaRef.current
    if (!textarea) return
    const top = EDITOR_PAD_Y + (activeLineNumber - 1) * EDITOR_LINE_HEIGHT
    const bottom = top + EDITOR_LINE_HEIGHT
    const viewTop = textarea.scrollTop
    const viewBottom = viewTop + textarea.clientHeight
    if (top < viewTop) textarea.scrollTop = Math.max(0, top - EDITOR_PAD_Y)
    else if (bottom > viewBottom) textarea.scrollTop = bottom - textarea.clientHeight + EDITOR_PAD_Y
    syncScroll(textarea)
  }, [activeLineNumber, lines.length, syncScroll])

  const renderedLines = useMemo(
    () => lines.map((line, index) => {
      const [code, comment] = splitComment(line)
      const tokens = highlightCode(code, labelNames)
      if (comment) {
        tokens.push(<span className="tok-comment" key="comment">{comment}</span>)
      }
      const classes = ['editor-line']
      if (activeLineNumber === index + 1) classes.push('is-active')
      if (errorSet.has(index + 1)) classes.push('is-error')
      return <div className={classes.join(' ')} key={index}>{tokens}</div>
    }),
    [lines, labelNames, activeLineNumber, errorSet],
  )

  return (
    <div className={`editor-wrap${isReadOnly ? ' is-readonly' : ''}`}>
      <div className="editor-head">
        <div className="editor-head-meta">
          <span className="editor-file">{filename}</span>
          <span className="editor-language">8085 · ASM</span>
        </div>
        <div className="editor-status">
          {activeLineNumber && (
            <span className="editor-status-item is-active">LN {activeLineNumber}</span>
          )}
          {errorSet.size > 0 && (
            <span className="editor-status-item is-error">{errorSet.size} err</span>
          )}
          <span className="editor-status-item">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>
      </div>
      <div className="editor-surface" style={{ minHeight }}>
        <div className="editor-gutter" aria-hidden="true">
          <div className="editor-gutter-inner" ref={gutterRef}>
            {lines.map((_, index) => {
              const classes = ['editor-gutter-line']
              if (activeLineNumber === index + 1) classes.push('is-active')
              if (errorSet.has(index + 1)) classes.push('is-error')
              return <div className={classes.join(' ')} key={index}>{index + 1}</div>
            })}
          </div>
        </div>
        <div className="editor-code-layer" aria-hidden="true">
          <div className="editor-code-inner" ref={highlightRef}>{renderedLines}</div>
        </div>
        <textarea
          ref={textareaRef}
          className="code-editor"
          value={source}
          onChange={(event) => onChange?.(event.target.value)}
          onScroll={handleScroll}
          placeholder={placeholder}
          spellCheck={spellCheck}
          wrap="off"
          readOnly={isReadOnly}
          aria-label="Assembly source editor"
          aria-readonly={isReadOnly || undefined}
        />
      </div>
    </div>
  )
}
