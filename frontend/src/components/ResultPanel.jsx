import { useState } from 'react'
import { ChevronDown, CircleCheck, CircleX, Cpu } from 'lucide-react'

const REG_KEYS = ['A', 'B', 'C', 'D', 'E', 'H', 'L', 'SP', 'PC']
const FLAG_KEYS = ['S', 'Z', 'AC', 'P', 'CY']

export default function ResultPanel({ result }) {
  const [showTrace, setShowTrace] = useState(false)
  if (!result) {
    return (
      <section className="result-panel idle">
        <div className="result-idle-icon"><Cpu size={22} strokeWidth={1.5} /></div>
        <p>CPU STANDBY</p>
        <span>Execute your program to inspect registers and memory.</span>
      </section>
    )
  }

  const { state, ok, failures } = result
  const programEnd = state.instructions.reduce(
    (end, item) => Math.max(end, item.address + item.size),
    state.origin || 0,
  )
  const memory = Object.entries(state.memory)
    .filter(([address]) => parseInt(address, 16) >= programEnd)
    .slice(0, 6)
  const trace = (state.trace || []).slice(-4).reverse()

  return (
    <section className={`result-panel ${ok ? 'pass' : 'fail'}`}>
      <div className="result-status">
        {ok ? <CircleCheck size={18} /> : <CircleX size={18} />}
        <strong>{ok ? 'MISSION COMPLETE' : 'EXECUTION FAILED'}</strong>
        <span>{state.steps} STEPS · {state.cycles} CYCLES</span>
      </div>
      {!ok && (
        <ul className="failure-list">
          {failures.slice(0, 4).map((failure, index) => <li key={index}>{failure}</li>)}
          {failures.length > 4 && <li>+{failures.length - 4} more checks failed</li>}
        </ul>
      )}
      {state.error && <p className="execution-error">{state.error}</p>}

      <div className="register-grid">
        {REG_KEYS.map((key) => (
          <div className="register-cell" key={key}>
            <span>{key}</span>
            <b>{state.regs[key]}</b>
          </div>
        ))}
      </div>
      <div className="flag-row">
        {FLAG_KEYS.map((flag) => (
          <span className={`flag-chip ${state.flags[flag] ? 'on' : ''}`} key={flag}>
            {flag}<b>{state.flags[flag]}</b>
          </span>
        ))}
        {state.halted && <span className="flag-chip on">HLT</span>}
      </div>
      {memory.length > 0 && (
        <div className="memory-line">
          <span className="mini-label">MEM</span>
          {memory.map(([address, value]) => (
            <span key={address}>{address}:{value}</span>
          ))}
        </div>
      )}
      {state.output.length > 0 && (
        <div className="memory-line">
          <span className="mini-label">OUT</span>
          {state.output.map((item, index) => <span key={index}>{item.text}</span>)}
        </div>
      )}

      <button type="button" className="trace-toggle" onClick={() => setShowTrace((value) => !value)}>
        TRACE <ChevronDown size={14} className={showTrace ? 'rotated' : ''} />
      </button>
      {showTrace && (
        <div className="trace-list">
          {trace.length ? trace.map((entry) => (
            <div key={entry.step}>
              <span>{entry.address}</span>
              <code>{entry.source}</code>
              <span>A:{entry.after.regs.A}</span>
            </div>
          )) : <span>No instructions executed.</span>}
        </div>
      )}
    </section>
  )
}
