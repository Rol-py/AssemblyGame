import { useRef } from 'react'
import { Play, RotateCcw } from 'lucide-react'

const REGISTER = new Set(['A', 'B', 'C', 'D', 'E', 'H', 'L', 'M', 'SP', 'PSW'])
const MNEMONICS = new Set([
  'MOV', 'MVI', 'LXI', 'LDA', 'STA', 'LHLD', 'SHLD', 'LDAX', 'STAX', 'XCHG',
  'ADD', 'ADC', 'ADI', 'ACI', 'SUB', 'SBB', 'SUI', 'SBI', 'INR', 'DCR', 'INX',
  'DCX', 'DAD', 'DAA', 'CMA', 'ANA', 'ANI', 'ORA', 'ORI', 'XRA', 'XRI', 'CMP',
  'CPI', 'RLC', 'RRC', 'RAL', 'RAR', 'STC', 'CMC', 'JMP', 'JZ', 'JNZ', 'JC',
  'JNC', 'CALL', 'RET', 'PUSH', 'POP', 'XTHL', 'SPHL', 'PCHL', 'IN', 'OUT',
  'NOP', 'HLT', 'DI', 'EI', 'RIM', 'SIM',
])

function tokenClass(token, isFirstCodeToken, seenLabel) {
  if (token.startsWith(';')) return 'tok-comment'
  if (/^\s+$/.test(token)) return ''
  if (/^[A-Za-z_]\w*:$/.test(token)) return 'tok-label'
  if (isFirstCodeToken && MNEMONICS.has(token.toUpperCase())) return 'tok-op'
  if (!seenLabel && /^[A-Za-z_]\w*:$/.test(token)) return 'tok-label'
  if (REGISTER.has(token.toUpperCase())) return 'tok-reg'
  if (/^(0[xX][0-9a-fA-F]+|[0-9][0-9A-Fa-f]*H?|\d+B)$/.test(token)) return 'tok-num'
  return 'tok-plain'
}

function highlightLine(line) {
  const parts = []
  const pattern = /(\s+|;.*|[A-Za-z_]\w*:|0[xX][0-9a-fA-F]+|\b[0-9A-Fa-f]+H\b|\b\d+B\b|[A-Za-z_]\w*|[^\s])/g
  let firstCode = true
  let seenLabel = false
  let match
  while ((match = pattern.exec(line)) !== null) {
    const token = match[0]
    const className = tokenClass(token, firstCode, seenLabel)
    if (className) parts.push(<span className={className} key={match.index}>{token}</span>)
    else parts.push(token)
    if (/^[A-Za-z_]\w*:$/.test(token)) seenLabel = true
    else if (!/^\s+$/.test(token) && !token.startsWith(';')) firstCode = false
  }
  return parts.length ? parts : '\u00a0'
}

export default function CodeEditor({
  value,
  onChange,
  onExecute,
  onReset,
  instructionCount,
  instructionLimit,
  disabled = false,
}) {
  const textareaRef = useRef(null)
  const overlayRef = useRef(null)
  const lines = value.split('\n')
  const overLimit = instructionLimit && instructionCount > instructionLimit

  const handleKeyDown = (event) => {
    if (event.key === 'Tab') {
      event.preventDefault()
      const node = event.currentTarget
      const start = node.selectionStart
      const end = node.selectionEnd
      const next = `${value.slice(0, start)}  ${value.slice(end)}`
      onChange(next)
      requestAnimationFrame(() => {
        node.selectionStart = start + 2
        node.selectionEnd = start + 2
      })
    }
  }

  const focusEditor = () => {
    textareaRef.current?.focus()
    requestAnimationFrame(() => {
      textareaRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  }

  return (
    <section className="editor-section">
      <div className="section-label-row">
        <span className="section-label">PROGRAM</span>
        <span className={`instruction-meter ${overLimit ? 'over' : ''}`}>
          {instructionCount}{instructionLimit ? `/${instructionLimit}` : ''} OPS
        </span>
      </div>
      <div className="editor-frame" onClick={focusEditor}>
        <div className="editor-gutter" aria-hidden="true">
          {lines.map((_, index) => <span key={index}>{String(index + 1).padStart(2, '0')}</span>)}
        </div>
        <div className="editor-code">
          <pre ref={overlayRef} className="editor-highlight" aria-hidden="true">
            {lines.map((line, index) => <span className="code-line" key={index}>{highlightLine(line)}{'\n'}</span>)}
          </pre>
          <textarea
            ref={textareaRef}
            className="editor-input"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            onScroll={(event) => {
              if (overlayRef.current) {
                overlayRef.current.scrollTop = event.currentTarget.scrollTop
                overlayRef.current.scrollLeft = event.currentTarget.scrollLeft
              }
            }}
            spellCheck="false"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            wrap="off"
            aria-label="8085 assembly source code"
            disabled={disabled}
          />
        </div>
      </div>
      <div className="editor-actions">
        <button type="button" className="primary-button execute-button" onClick={onExecute} disabled={disabled}>
          <Play size={17} fill="currentColor" /> EXECUTE
        </button>
        <button type="button" className="ghost-button" onClick={onReset} disabled={disabled} aria-label="Reset program">
          <RotateCcw size={17} /> RESET
        </button>
      </div>
    </section>
  )
}
