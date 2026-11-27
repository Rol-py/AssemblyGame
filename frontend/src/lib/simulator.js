/* A deliberately small, transparent 8085 interpreter for Phase 1.
 * It supports the instruction subset needed by the built-in exercises and
 * challenges. Unsupported mnemonics surface a clear error instead of silently
 * pretending to execute.
 */

const REGISTERS = ['A', 'B', 'C', 'D', 'E', 'H', 'L']
const PAIRS = {
  B: ['B', 'C'],
  D: ['D', 'E'],
  H: ['H', 'L'],
  SP: ['SPH', 'SPL'],
}

function parseNumber(raw, labels = {}) {
  if (raw === null || raw === undefined) return 0
  const token = String(raw).trim().toUpperCase()
  if (Object.prototype.hasOwnProperty.call(labels, token)) return labels[token]
  if (/^[0-9A-F]+H$/.test(token)) return parseInt(token.slice(0, -1), 16)
  if (/^0X[0-9A-F]+$/.test(token)) return parseInt(token.slice(2), 16)
  if (/^[01]+B$/.test(token)) return parseInt(token.slice(0, -1), 2)
  if (/^\d+$/.test(token)) return parseInt(token, 10)
  const parsed = parseInt(token, 16)
  return Number.isNaN(parsed) ? 0 : parsed
}

// Content JSON stores register/memory values as bare hexadecimal strings.
function parseContentValue(raw) {
  const token = String(raw ?? '').trim().toUpperCase()
  if (/^[0-9A-F]+$/.test(token)) return parseInt(token, 16)
  return parseNumber(token)
}

export function parseProgram(source = '') {
  const lines = String(source).split(/\r?\n/)
  const instructions = []
  const labels = {}
  const errors = []

  lines.forEach((rawLine, lineIndex) => {
    let line = rawLine.split(';')[0].trim()
    if (!line) return

    const labelMatch = line.match(/^([A-Za-z_][\w]*)\s*:/)
    if (labelMatch) {
      const name = labelMatch[1].toUpperCase()
      if (Object.prototype.hasOwnProperty.call(labels, name)) {
        errors.push(`Line ${lineIndex + 1}: duplicate label ${name}`)
      }
      labels[name] = instructions.length
      line = line.slice(labelMatch[0].length).trim()
      if (!line) return
    }

    const parts = line.replace(/,/g, ' ').split(/\s+/).filter(Boolean)
    if (!parts.length) return
    instructions.push({
      mnemonic: parts[0].toUpperCase(),
      operands: parts.slice(1),
      line: lineIndex + 1,
      raw: line,
    })
  })

  return { instructions, labels, errors }
}

function cloneState(state) {
  return {
    ...state,
    regs: { ...state.regs },
    flags: { ...state.flags },
    memory: state.memory.slice(),
    trace: [...state.trace],
    output: [...state.output],
    inputPorts: { ...state.inputPorts },
  }
}

function pairValue(state, name) {
  if (name === 'SP') return state.regs.SP & 0xffff
  const [high, low] = PAIRS[name] || PAIRS.B
  return ((state.regs[high] & 0xff) << 8) | (state.regs[low] & 0xff)
}

function setPair(state, name, value) {
  const limited = value & 0xffff
  if (name === 'SP') {
    state.regs.SP = limited
    return
  }
  const [high, low] = PAIRS[name] || PAIRS.B
  state.regs[high] = (limited >> 8) & 0xff
  state.regs[low] = limited & 0xff
}

function readOperand(state, token, labels) {
  const value = String(token ?? '').trim().toUpperCase()
  if (value === 'M') return state.memory[pairValue(state, 'H')]
  if (REGISTERS.includes(value)) return state.regs[value]
  if (value === 'SP') return state.regs.SP & 0xffff
  return parseNumber(token, labels) & 0xffff
}

function writeOperand(state, token, value, labels) {
  const target = String(token ?? '').trim().toUpperCase()
  const limited = value & 0xff
  if (target === 'M') {
    state.memory[pairValue(state, 'H')] = limited
    return
  }
  if (REGISTERS.includes(target)) {
    state.regs[target] = limited
    return
  }
  if (target === 'SP') {
    state.regs.SP = value & 0xffff
    return
  }
  // Immediate sources are not writable; resolving them here keeps helpers simple.
  void labels
}

function setSZP(state, value) {
  const result = value & 0xff
  state.flags.S = (result & 0x80) ? 1 : 0
  state.flags.Z = result === 0 ? 1 : 0
  let bits = 0
  for (let i = 0; i < 8; i += 1) bits += (result >> i) & 1
  state.flags.P = bits % 2 === 0 ? 1 : 0
  return result
}

function addWithCarry(state, left, right, carryIn = 0) {
  const full = left + right + carryIn
  const result = full & 0xff
  state.flags.CY = full > 0xff ? 1 : 0
  state.flags.AC = ((left & 0x0f) + (right & 0x0f) + carryIn) > 0x0f ? 1 : 0
  return setSZP(state, result)
}

function subWithBorrow(state, left, right, borrow = 0) {
  const full = left - right - borrow
  const result = full & 0xff
  state.flags.CY = full < 0 ? 1 : 0
  state.flags.AC = ((left & 0x0f) - (right & 0x0f) - borrow) < 0 ? 1 : 0
  return setSZP(state, result)
}

function logicFlags(state, result) {
  state.flags.CY = 0
  state.flags.AC = 1
  return setSZP(state, result)
}

function pushWord(state, value) {
  state.regs.SP = (state.regs.SP - 2) & 0xffff
  state.memory[state.regs.SP] = value & 0xff
  state.memory[(state.regs.SP + 1) & 0xffff] = (value >> 8) & 0xff
}

function popWord(state) {
  const value = state.memory[state.regs.SP] | (state.memory[(state.regs.SP + 1) & 0xffff] << 8)
  state.regs.SP = (state.regs.SP + 2) & 0xffff
  return value & 0xffff
}

function packFlags(state) {
  return (
    (state.flags.S << 7)
    | (state.flags.Z << 6)
    | (1 << 5)
    | (state.flags.AC << 4)
    | (1 << 3)
    | (state.flags.P << 2)
    | (1 << 1)
    | state.flags.CY
  ) & 0xff
}

function unpackFlags(state, value) {
  state.flags.S = (value >> 7) & 1
  state.flags.Z = (value >> 6) & 1
  state.flags.AC = (value >> 4) & 1
  state.flags.P = (value >> 2) & 1
  state.flags.CY = value & 1
}

function decimalAdjust(state) {
  let value = state.regs.A
  let carry = state.flags.CY
  const aux = state.flags.AC

  if ((value & 0x0f) > 9 || aux) value += 6
  if (value > 0x9f || carry) {
    value += 0x60
    carry = 1
  } else {
    carry = 0
  }

  state.regs.A = setSZP(state, value)
  state.flags.CY = carry
  state.flags.AC = aux
}

function executeInstruction(state, instruction) {
  const { mnemonic, operands } = instruction
  const labels = state.program.labels
  const [a, b, c] = operands
  let jumped = false

  const jumpTo = (target) => {
    state.pc = parseNumber(target, labels)
    jumped = true
  }

  switch (mnemonic) {
    case 'MOV':
      writeOperand(state, a, readOperand(state, b, labels), labels)
      break
    case 'MVI':
      writeOperand(state, a, readOperand(state, b, labels), labels)
      break
    case 'LXI':
      setPair(state, a, readOperand(state, b, labels))
      break
    case 'LDA':
      state.regs.A = state.memory[parseNumber(a, labels) & 0xffff]
      break
    case 'STA':
      state.memory[parseNumber(a, labels) & 0xffff] = state.regs.A
      break
    case 'LDAX':
      state.regs.A = state.memory[pairValue(state, a)]
      break
    case 'STAX':
      state.memory[pairValue(state, a)] = state.regs.A
      break
    case 'LHLD': {
      const address = parseNumber(a, labels) & 0xffff
      state.regs.L = state.memory[address]
      state.regs.H = state.memory[(address + 1) & 0xffff]
      break
    }
    case 'SHLD': {
      const address = parseNumber(a, labels) & 0xffff
      state.memory[address] = state.regs.L
      state.memory[(address + 1) & 0xffff] = state.regs.H
      break
    }
    case 'XCHG': {
      const tempH = state.regs.H
      const tempL = state.regs.L
      state.regs.H = state.regs.D
      state.regs.L = state.regs.E
      state.regs.D = tempH
      state.regs.E = tempL
      break
    }
    case 'ADD':
      state.regs.A = addWithCarry(state, state.regs.A, readOperand(state, a, labels))
      break
    case 'ADI':
      state.regs.A = addWithCarry(state, state.regs.A, readOperand(state, a, labels))
      break
    case 'ADC':
      state.regs.A = addWithCarry(state, state.regs.A, readOperand(state, a, labels), state.flags.CY)
      break
    case 'ACI':
      state.regs.A = addWithCarry(state, state.regs.A, readOperand(state, a, labels), state.flags.CY)
      break
    case 'SUB':
      state.regs.A = subWithBorrow(state, state.regs.A, readOperand(state, a, labels))
      break
    case 'SUI':
      state.regs.A = subWithBorrow(state, state.regs.A, readOperand(state, a, labels))
      break
    case 'SBB':
      state.regs.A = subWithBorrow(state, state.regs.A, readOperand(state, a, labels), state.flags.CY)
      break
    case 'SBI':
      state.regs.A = subWithBorrow(state, state.regs.A, readOperand(state, a, labels), state.flags.CY)
      break
    case 'INR': {
      const old = readOperand(state, a, labels)
      const result = (old + 1) & 0xff
      writeOperand(state, a, result, labels)
      setSZP(state, result)
      state.flags.AC = (old & 0x0f) === 0x0f ? 1 : 0
      break
    }
    case 'DCR': {
      const old = readOperand(state, a, labels)
      const result = (old - 1) & 0xff
      writeOperand(state, a, result, labels)
      setSZP(state, result)
      state.flags.AC = (old & 0x0f) === 0 ? 1 : 0
      break
    }
    case 'INX':
      setPair(state, a, pairValue(state, a) + 1)
      break
    case 'DCX':
      setPair(state, a, pairValue(state, a) - 1)
      break
    case 'DAD': {
      const result = (pairValue(state, 'H') + pairValue(state, a)) & 0xffff
      state.flags.CY = result < pairValue(state, 'H') ? 1 : 0
      setPair(state, 'H', result)
      break
    }
    case 'DAA':
      decimalAdjust(state)
      break
    case 'CMA':
      state.regs.A = (~state.regs.A) & 0xff
      setSZP(state, state.regs.A)
      state.flags.AC = 1
      break
    case 'ANA':
      state.regs.A = logicFlags(state, state.regs.A & readOperand(state, a, labels))
      break
    case 'ANI':
      state.regs.A = logicFlags(state, state.regs.A & readOperand(state, a, labels))
      break
    case 'ORA':
      state.regs.A = logicFlags(state, state.regs.A | readOperand(state, a, labels))
      break
    case 'ORI':
      state.regs.A = logicFlags(state, state.regs.A | readOperand(state, a, labels))
      break
    case 'XRA':
      state.regs.A = logicFlags(state, state.regs.A ^ readOperand(state, a, labels))
      break
    case 'XRI':
      state.regs.A = logicFlags(state, state.regs.A ^ readOperand(state, a, labels))
      break
    case 'CMP':
      subWithBorrow(state, state.regs.A, readOperand(state, a, labels))
      break
    case 'CPI':
      subWithBorrow(state, state.regs.A, readOperand(state, a, labels))
      break
    case 'RLC': {
      const carry = (state.regs.A >> 7) & 1
      state.regs.A = ((state.regs.A << 1) | carry) & 0xff
      state.flags.CY = carry
      break
    }
    case 'RRC': {
      const carry = state.regs.A & 1
      state.regs.A = ((state.regs.A >> 1) | (carry << 7)) & 0xff
      state.flags.CY = carry
      break
    }
    case 'RAL': {
      const oldCarry = state.flags.CY
      state.flags.CY = (state.regs.A >> 7) & 1
      state.regs.A = ((state.regs.A << 1) | oldCarry) & 0xff
      break
    }
    case 'RAR': {
      const oldCarry = state.flags.CY
      state.flags.CY = state.regs.A & 1
      state.regs.A = ((state.regs.A >> 1) | (oldCarry << 7)) & 0xff
      break
    }
    case 'STC':
      state.flags.CY = 1
      break
    case 'CMC':
      state.flags.CY = state.flags.CY ? 0 : 1
      break
    case 'JMP':
      jumpTo(a)
      break
    case 'JZ':
      if (state.flags.Z) jumpTo(a)
      break
    case 'JNZ':
      if (!state.flags.Z) jumpTo(a)
      break
    case 'JC':
      if (state.flags.CY) jumpTo(a)
      break
    case 'JNC':
      if (!state.flags.CY) jumpTo(a)
      break
    case 'JP':
      if (!state.flags.S) jumpTo(a)
      break
    case 'JM':
      if (state.flags.S) jumpTo(a)
      break
    case 'JPE':
      if (state.flags.P) jumpTo(a)
      break
    case 'JPO':
      if (!state.flags.P) jumpTo(a)
      break
    case 'CALL':
      pushWord(state, state.pc + 1)
      jumpTo(a)
      break
    case 'CZ':
      if (state.flags.Z) {
        pushWord(state, state.pc + 1)
        jumpTo(a)
      }
      break
    case 'CNZ':
      if (!state.flags.Z) {
        pushWord(state, state.pc + 1)
        jumpTo(a)
      }
      break
    case 'CC':
      if (state.flags.CY) {
        pushWord(state, state.pc + 1)
        jumpTo(a)
      }
      break
    case 'CNC':
      if (!state.flags.CY) {
        pushWord(state, state.pc + 1)
        jumpTo(a)
      }
      break
    case 'RET':
      state.pc = popWord(state)
      jumped = true
      break
    case 'RZ':
      if (state.flags.Z) {
        state.pc = popWord(state)
        jumped = true
      }
      break
    case 'RNZ':
      if (!state.flags.Z) {
        state.pc = popWord(state)
        jumped = true
      }
      break
    case 'RC':
      if (state.flags.CY) {
        state.pc = popWord(state)
        jumped = true
      }
      break
    case 'RNC':
      if (!state.flags.CY) {
        state.pc = popWord(state)
        jumped = true
      }
      break
    case 'PUSH':
      pushWord(state, a === 'PSW' ? packFlags(state) : pairValue(state, a))
      break
    case 'POP': {
      const value = popWord(state)
      if (a === 'PSW') unpackFlags(state, value)
      else setPair(state, a, value)
      break
    }
    case 'SPHL':
      state.regs.SP = pairValue(state, 'H')
      break
    case 'PCHL':
      state.pc = pairValue(state, 'H')
      jumped = true
      break
    case 'XTHL': {
      const top = state.regs.SP & 0xffff
      const low = state.memory[top]
      const high = state.memory[(top + 1) & 0xffff]
      state.memory[top] = state.regs.L
      state.memory[(top + 1) & 0xffff] = state.regs.H
      state.regs.L = low
      state.regs.H = high
      break
    }
    case 'IN': {
      const port = parseNumber(a, labels) & 0xff
      state.regs.A = state.inputPorts[port] || 0
      state.lastPort = port
      break
    }
    case 'OUT': {
      const port = parseNumber(a, labels) & 0xff
      state.output.push(`OUT ${port.toString(16).toUpperCase().padStart(2, '0')}H = ${state.regs.A}`)
      state.lastPort = port
      break
    }
    case 'HLT':
      state.halted = true
      break
    case 'NOP':
      break
    case 'DI':
      state.interruptsEnabled = false
      break
    case 'EI':
      state.interruptsEnabled = true
      break
    case 'RIM':
      state.regs.A = state.interruptsEnabled ? 0x08 : 0x00
      break
    case 'SIM':
      state.interruptsEnabled = !(state.regs.A & 0x08)
      break
    case 'RST': {
      const vector = parseNumber(a, labels) & 0x07
      pushWord(state, state.pc + 1)
      jumpTo(String(vector * 8))
      break
    }
    default:
      state.error = `Unsupported instruction: ${mnemonic}`
      state.halted = true
  }

  void b
  void c
  return jumped
}

export function createMachine(item = {}) {
  const program = parseProgram(item.starter_code || '')
  const state = {
    program,
    pc: 0,
    regs: { A: 0, B: 0, C: 0, D: 0, E: 0, H: 0, L: 0, SP: 0xffff },
    flags: { S: 0, Z: 0, P: 0, AC: 0, CY: 0 },
    memory: new Uint8Array(0x10000),
    trace: [],
    output: [],
    inputPorts: {},
    halted: false,
    error: program.errors[0] || null,
    interruptsEnabled: false,
    lastPort: null,
  }

  const initial = item.initial_state || {}
  REGISTERS.forEach((register) => {
    if (initial[register] !== undefined) {
      state.regs[register] = parseContentValue(initial[register]) & 0xff
    }
  })
  if (initial.SP !== undefined) state.regs.SP = parseContentValue(initial.SP) & 0xffff
  if (initial.FLAGS) {
    Object.entries(initial.FLAGS).forEach(([flag, value]) => {
      if (Object.prototype.hasOwnProperty.call(state.flags, flag)) {
        state.flags[flag] = Number(value) ? 1 : 0
      }
    })
  }
  Object.entries(initial).forEach(([key, value]) => {
    if (!key.startsWith('memory:')) return
    const address = parseContentValue(key.slice(7)) & 0xffff
    state.memory[address] = parseContentValue(value) & 0xff
  })

  return state
}

export function stepMachine(state) {
  const next = cloneState(state)
  if (next.halted || next.error) return next

  const instruction = next.program.instructions[next.pc]
  if (!instruction) {
    next.halted = true
    return next
  }

  const before = {
    regs: { ...next.regs },
    flags: { ...next.flags },
  }
  const jumped = executeInstruction(next, instruction)
  if (!jumped && !next.halted) next.pc += 1

  next.trace.push({
    step: next.trace.length + 1,
    line: instruction.line,
    source: instruction.raw,
    before,
    after: { regs: { ...next.regs }, flags: { ...next.flags } },
    halted: next.halted,
  })

  return next
}

export function runMachine(state, maxSteps = 1000) {
  let current = state
  let steps = 0
  while (!current.halted && !current.error && steps < maxSteps) {
    current = stepMachine(current)
    steps += 1
  }
  if (steps >= maxSteps && !current.halted) {
    current = cloneState(current)
    current.error = `Execution stopped after ${maxSteps} steps (possible infinite loop).`
  }
  return current
}

export function simulateSource(source, initialState = {}, maxSteps = 1000) {
  return runMachine(createMachine({ starter_code: source, initial_state: initialState }), maxSteps)
}

function normalizeRegisterValue(value) {
  if (typeof value === 'number') return value & 0xff
  const token = String(value).trim().toUpperCase()
  // Expected-state values in content JSON are written as bare hexadecimal.
  if (/^[0-9A-F]+$/.test(token)) return parseInt(token, 16) & 0xff
  const parsed = parseNumber(token)
  return parsed & 0xff
}

export function compareState(state, expected = {}) {
  const failures = []

  REGISTERS.concat('SP').forEach((register) => {
    if (expected[register] === undefined) return
    const wanted = normalizeRegisterValue(expected[register])
    const actual = register === 'SP' ? state.regs.SP : state.regs[register]
    if (actual !== wanted) {
      failures.push(`${register}: expected ${wanted.toString(16).toUpperCase().padStart(2, '0')}, got ${actual.toString(16).toUpperCase().padStart(2, '0')}`)
    }
  })

  if (expected.FLAGS) {
    Object.entries(expected.FLAGS).forEach(([flag, value]) => {
      if (!Object.prototype.hasOwnProperty.call(state.flags, flag)) return
      const wanted = Number(value) ? 1 : 0
      if (state.flags[flag] !== wanted) {
        failures.push(`${flag}: expected ${wanted}, got ${state.flags[flag]}`)
      }
    })
  }

  Object.entries(expected).forEach(([key, value]) => {
    if (!key.startsWith('memory:')) return
    const address = parseContentValue(key.slice(7)) & 0xffff
    const wanted = normalizeRegisterValue(value)
    if (state.memory[address] !== wanted) {
      failures.push(`Memory[${address.toString(16).toUpperCase().padStart(4, '0')}]: expected ${wanted.toString(16).toUpperCase().padStart(2, '0')}, got ${state.memory[address].toString(16).toUpperCase().padStart(2, '0')}`)
    }
  })

  return { ok: failures.length === 0 && !state.error, failures }
}

export function checkConstraints(source, constraints = {}) {
  const { instructions } = parseProgram(source)
  const failures = []
  const limit = constraints.instructionLimit ?? constraints.instruction_limit
  const banned = constraints.bannedInstructions ?? constraints.banned_instructions ?? []

  if (limit && instructions.length > limit) {
    failures.push(`Instruction limit exceeded: ${instructions.length}/${limit}`)
  }

  banned.forEach((item) => {
    const name = String(item).toUpperCase()
    const used = instructions.find((instruction) =>
      instruction.mnemonic === name
      || (name === 'M' && instruction.operands.some((operand) => operand.toUpperCase() === 'M')),
    )
    if (used) failures.push(`Banned instruction used: ${name} (line ${used.line})`)
  })

  return { ok: failures.length === 0, failures, count: instructions.length, limit }
}

export const SUPPORTED_MNEMONICS = [
  'MOV', 'MVI', 'LXI', 'LDA', 'STA', 'LDAX', 'STAX', 'LHLD', 'SHLD', 'XCHG',
  'ADD', 'ADI', 'ADC', 'ACI', 'SUB', 'SUI', 'SBB', 'SBI', 'INR', 'DCR',
  'INX', 'DCX', 'DAD', 'DAA', 'CMA', 'ANA', 'ANI', 'ORA', 'ORI', 'XRA',
  'XRI', 'CMP', 'CPI', 'RLC', 'RRC', 'RAL', 'RAR', 'STC', 'CMC', 'JMP',
  'JZ', 'JNZ', 'JC', 'JNC', 'JP', 'JM', 'JPE', 'JPO', 'CALL', 'CZ', 'CNZ',
  'CC', 'CNC', 'RET', 'RZ', 'RNZ', 'RC', 'RNC', 'PUSH', 'POP', 'SPHL',
  'PCHL', 'XTHL', 'IN', 'OUT', 'HLT', 'NOP', 'DI', 'EI', 'RIM', 'SIM', 'RST',
]
