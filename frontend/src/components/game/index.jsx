import { Fragment, useState } from 'react'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Blocks,
  BookOpen,
  Check,
  Clock3,
  Crown,
  Flame,
  Gauge,
  Lock,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react'
import { Badge, EmptyState, ProgressBar } from '@/components/ui'
import { formatHex } from '@/lib/progression'

const ACHIEVEMENT_ICONS = {
  Zap,
  BookOpen,
  Blocks,
  Swords,
  Crown,
  Flame,
  Gauge,
  Trophy,
}

const REGISTER_NAMES = ['A', 'B', 'C', 'D', 'E', 'H', 'L']
const FLAG_NAMES = ['S', 'Z', 'P', 'AC', 'CY']

function addressHex(value) {
  return (Number(value) & 0xffff).toString(16).toUpperCase().padStart(4, '0')
}

function registerNumber(value) {
  if (value === null || value === undefined || value === '') return 0
  const text = String(value).trim()
  return /^[0-9a-f]+$/i.test(text) ? parseInt(text, 16) : Number(text) || 0
}

export function ModeCard({ mode, index = 0, featured = false, progress = null }) {
  const percent = progress?.total ? Math.min(100, (progress.completed / progress.total) * 100) : 0
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04, duration: 0.3 }}
    >
      <Link to={mode.path} className={`mode-card ${featured ? 'is-featured' : ''}`}>
        <div className="mode-icon">
          <mode.icon size={featured ? 24 : 20} />
        </div>
        <div>
          <div className="mode-card-title">{mode.title}</div>
          <div className="mode-card-desc">{mode.description}</div>
        </div>
        {featured && mode.difficulty && (
          <div className="mode-card-subtitle">{mode.difficulty}</div>
        )}
        {progress && (
          <div className="mode-card-progress">
            <div className="progress-meta">
              <span>Progress</span>
              <span>{progress.completed}/{progress.total}</span>
            </div>
            <ProgressBar value={percent} animated={false} />
          </div>
        )}
        <div className="mode-card-foot">
          <Badge tone={featured ? 'crimson' : ''}>{mode.tag}</Badge>
          <ArrowUpRight className="mode-card-arrow" size={17} />
        </div>
      </Link>
    </motion.div>
  )
}

export function ChallengeCard({ challenge, selected, onSelect, completed }) {
  return (
    <button
      type="button"
      className={`challenge-card ${selected ? 'selected' : ''}`}
      onClick={() => onSelect(challenge)}
    >
      <div className="card-top">
        <Badge tone={challenge.mode === 'boss' ? 'gold' : 'crimson'}>
          {challenge.mode === 'boss' ? 'BOSS' : challenge.difficulty}
        </Badge>
        {completed && (
          <Badge tone="success">
            <Check size={11} /> Done
          </Badge>
        )}
      </div>
      <div className="card-title">{challenge.title}</div>
      <div className="card-desc">{challenge.description}</div>
      <div className="card-meta">
        {challenge.time_limit_seconds && (
          <Badge>
            <Clock3 size={11} /> {challenge.time_limit_seconds}s
          </Badge>
        )}
        {challenge.instruction_limit && <Badge>≤ {challenge.instruction_limit} instr</Badge>}
        {challenge.minimum_instructions && <Badge>≥ {challenge.minimum_instructions} instr</Badge>}
        <Badge tone="gold">+{challenge.xp_reward} XP</Badge>
      </div>
    </button>
  )
}

export function AchievementCard({ achievement }) {
  const Icon = ACHIEVEMENT_ICONS[achievement.icon] || Trophy
  return (
    <div className={`achievement-card ${achievement.unlocked ? '' : 'locked'}`}>
      <div className="card-top">
        <div className="achievement-icon">
          <Icon size={17} />
        </div>
        {achievement.unlocked ? (
          <Badge tone="success">Unlocked</Badge>
        ) : (
          <Badge>
            <Lock size={10} /> Locked
          </Badge>
        )}
      </div>
      <div className="card-title">{achievement.name}</div>
      <div className="card-desc">{achievement.description}</div>
      <div className="card-meta">
        <Badge tone={achievement.tier === 'gold' ? 'gold' : ''}>{achievement.tier}</Badge>
        {achievement.xp_reward > 0 && <Badge>+{achievement.xp_reward} XP</Badge>}
      </div>
    </div>
  )
}

export function RegisterPanel({ state }) {
  if (!state?.regs) {
    return <EmptyState title="No machine state" text="Load a program to inspect registers." />
  }
  const registers = state.regs
  const decimals = state.regsDecimal || {}
  const flags = state.flags || {}
  const pairs = [
    ['BC', registerNumber(registers.B), registerNumber(registers.C)],
    ['DE', registerNumber(registers.D), registerNumber(registers.E)],
    ['HL', registerNumber(registers.H), registerNumber(registers.L)],
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <div className="detail-label" style={{ marginBottom: 8 }}>Registers</div>
        <div className="register-grid">
          {REGISTER_NAMES.map((register) => (
            <div className="register-cell" key={register}>
              <div className="register-label">{register}</div>
              <div className="register-value">{formatHex(registers[register])}</div>
              <div className="register-decimal">
                {decimals[register] ?? registerNumber(registers[register])}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="detail-label" style={{ marginBottom: 8 }}>Register pairs</div>
        <div className="detail-grid">
          {pairs.map(([name, high, low]) => {
            const value = ((high & 0xff) << 8) | (low & 0xff)
            return (
              <div className="register-cell pair-cell" key={name}>
                <div className="register-label">{name}</div>
                <div className="register-value">{addressHex(value)}</div>
                <div className="register-decimal">{value}</div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="detail-grid">
        <div className="register-cell">
          <div className="register-label">PC</div>
          <div className="register-value">{formatHex(registers.PC ?? state.pc)}</div>
          <div className="register-decimal">{decimals.PC ?? state.pc}</div>
        </div>
        <div className="register-cell">
          <div className="register-label">SP</div>
          <div className="register-value">{formatHex(registers.SP ?? state.sp)}</div>
          <div className="register-decimal">{decimals.SP ?? state.sp}</div>
        </div>
      </div>

      <div>
        <div className="detail-label" style={{ marginBottom: 8 }}>Flags</div>
        <div className="flag-row">
          {FLAG_NAMES.map((flag) => (
            <span
              key={flag}
              className={`flag-pill ${flags[flag] ? 'on' : ''}`}
            >
              {flag} = {flags[flag] ?? 0}
            </span>
          ))}
        </div>
      </div>

      {(state.cycles > 0 || state.steps > 0) && (
        <div className="detail-grid">
          <div className="detail-field">
            <div className="detail-label">Steps</div>
            <div className="detail-value">{state.steps ?? 0}</div>
          </div>
          <div className="detail-field">
            <div className="detail-label">Cycles</div>
            <div className="detail-value">{state.cycles ?? 0}</div>
          </div>
        </div>
      )}
    </div>
  )
}

export function ExplanationPanel({ explanation }) {
  if (!explanation) {
    return (
      <EmptyState
        title="No step selected"
        text="Run or step a program, then select an instruction in the trace to see what changed."
      />
    )
  }
  const entries = (values) => Object.entries(values || {})
  return (
    <div className="explain-panel">
      <div className="explain-head">
        <strong>{explanation.instruction || explanation.mnemonic || 'Instruction'}</strong>
        {explanation.conditionMeaning && (
          <Badge tone="gold">{explanation.conditionMeaning}</Badge>
        )}
      </div>
      {explanation.text && <p className="explain-text">{explanation.text}</p>}
      {explanation.operation && (
        <div className="explain-operation">{explanation.operation}</div>
      )}
      <div className="explain-columns">
        <div>
          <div className="detail-label">Previous</div>
          <div className="explain-list">
            {entries(explanation.previous).length ? entries(explanation.previous).map(([key, value]) => (
              <div key={key}><span>{key}</span><strong>{value}</strong></div>
            )) : <div className="muted">—</div>}
          </div>
        </div>
        <div>
          <div className="detail-label">Result</div>
          <div className="explain-list">
            {entries(explanation.result).length ? entries(explanation.result).map(([key, value]) => (
              <div key={key}><span>{key}</span><strong>{value}</strong></div>
            )) : <div className="muted">—</div>}
          </div>
        </div>
      </div>
      {entries(explanation.flags).length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="detail-label">Flags changed</div>
          <div className="flag-row" style={{ marginTop: 8 }}>
            {entries(explanation.flags).map(([flag, change]) => (
              <span className="flag-pill on" key={flag}>
                {flag}: {change.from} → {change.to}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function TracePanel({ trace = [], activeStep, onSelect }) {
  const [expanded, setExpanded] = useState(null)
  if (!trace.length) {
    return (
      <EmptyState
        title="No execution trace yet"
        text="Run or step the program to record each instruction and its resulting state."
      />
    )
  }
  const selected = expanded !== null ? expanded : activeStep ?? trace.length - 1
  const entries = trace.map((entry, index) => ({ ...entry, index }))

  return (
    <div className="trace-wrap">
      <table className="trace-table">
        <thead>
          <tr>
            <th>#</th>
            <th>SRC</th>
            <th>INSTRUCTION</th>
            <th>AFTER</th>
          </tr>
        </thead>
        <tbody>
          {[...entries].reverse().map((entry) => (
            <Fragment key={entry.index}>
              <tr
                className={`trace-row ${selected === entry.index ? 'is-selected' : ''}`}
                onClick={() => {
                  setExpanded(expanded === entry.index ? null : entry.index)
                  onSelect?.(entry.index)
                }}
              >
                <td>{entry.step ?? entry.index + 1}</td>
                <td>{entry.line ?? '--'}</td>
                <td className="instruction">{entry.source || entry.mnemonic}</td>
                <td>
                  A={formatHex(entry.after?.regs?.A)} · B={formatHex(entry.after?.regs?.B)} ·
                  {' '}Z={entry.after?.flags?.Z ?? 0} · CY={entry.after?.flags?.CY ?? 0}
                </td>
              </tr>
              {selected === entry.index && (
                <tr className="trace-detail-row">
                  <td colSpan={4}>
                    <ExplanationPanel explanation={entry.explanation} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function MemoryViewer({
  state,
  center = 0,
  count = 32,
  addresses: requestedAddresses,
  values: requestedValues = [],
}) {
  const useRequested = Array.isArray(requestedAddresses) && requestedAddresses.length > 0
  if (!state && !useRequested) {
    return <EmptyState title="No memory loaded" text="Run a program to inspect its memory." />
  }

  const addresses = useRequested
    ? requestedAddresses.map((address) => registerNumber(address) & 0xffff)
    : Array.from(
        { length: count },
        (_, index) => (((Number(center) || 0) - Math.floor(count / 2)) + index) & 0xffff,
      )
  const memory = state?.memory || {}

  return (
    <div className="memory-grid">
      {addresses.map((address, index) => {
        const value = useRequested
          ? requestedValues[index]
          : memory[addressHex(address)] ?? memory[addressHex(address).toLowerCase()]
        return (
          <div className="memory-cell" key={`${address}-${index}`}>
            <span>{addressHex(address)}</span>
            <span>{formatHex(value)}</span>
          </div>
        )
      })}
    </div>
  )
}
