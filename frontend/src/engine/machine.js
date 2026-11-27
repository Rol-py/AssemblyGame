/* Intel 8085 CPU model. Ported from backend/apps/emulator/machine.py.
 * Programs are assembled into a 64 KB memory image; the CPU fetches real
 * opcodes from memory exactly as hardware would.
 */
import { assemble, toHex } from './assembler.js'
import { OPCODE_TABLE, conditionMet } from './specs.js'

export const REGISTERS = ['A', 'B', 'C', 'D', 'E', 'H', 'L']
export const PAIRS = {
  B: ['B', 'C'],
  D: ['D', 'E'],
  H: ['H', 'L'],
  SP: ['SP'],
}
export const STACK_PAIRS = { ...PAIRS, PSW: ['A', 'flags'] }
export const FLAG_NAMES = ['S', 'Z', 'AC', 'P', 'CY']
const HEX_VALUE = /^[0-9A-Fa-f]+$/

export class MachineError extends Error {}

const MEMORY_KEY = /^memory:([0-9A-Fa-f]+)$/
const INPUT_KEY = /^(?:input|port):([0-9A-Fa-f]+)$/

export function parseContentNumber(value) {
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const text = value.trim()
  try {
    if (/^0x/i.test(text)) return parseInt(text.slice(2), 16)
    if (/h$/i.test(text)) return parseInt(text.slice(0, -1), 16)
    if (HEX_VALUE.test(text)) return parseInt(text, 16)
    const decimal = Number(text)
    return Number.isFinite(decimal) ? decimal : null
  } catch {
    return null
  }
}

export function setSZP(flags, value) {
  const masked = value & 0xff
  flags.S = masked & 0x80 ? 1 : 0
  flags.Z = masked === 0 ? 1 : 0
  let bits = 0
  for (let cursor = masked; cursor; cursor >>= 1) bits += cursor & 1
  flags.P = bits % 2 === 0 ? 1 : 0
}

export function addFlags(flags, left, right, carryIn = 0) {
  const total = (left & 0xff) + (right & 0xff) + carryIn
  const result = total & 0xff
  setSZP(flags, result)
  flags.CY = total > 0xff ? 1 : 0
  flags.AC = (left & 0x0f) + (right & 0x0f) + carryIn > 0x0f ? 1 : 0
  return result
}

export function subtractFlags(flags, left, right, borrowIn = 0) {
  const difference = (left & 0xff) - (right & 0xff) - borrowIn
  const result = difference & 0xff
  setSZP(flags, result)
  flags.CY = difference < 0 ? 1 : 0
  flags.AC = (left & 0x0f) < ((right & 0x0f) + borrowIn) ? 1 : 0
  return result
}

export function packFlags(flags) {
  return (
    (flags.S << 7) | (flags.Z << 6) | (flags.AC << 4) | (flags.P << 2) | (1 << 1) | flags.CY
  )
}

export function unpackFlags(value) {
  return {
    S: (value >> 7) & 1,
    Z: (value >> 6) & 1,
    AC: (value >> 4) & 1,
    P: (value >> 2) & 1,
    CY: value & 1,
  }
}

export class Machine {
  constructor(program = null) {
    this.program = program
    this.regs = Object.fromEntries(REGISTERS.map((name) => [name, 0]))
    this.regs.SP = 0xffff
    this.pc = program ? program.origin : 0
    this.flags = Object.fromEntries(FLAG_NAMES.map((name) => [name, 0]))
    this.memory = new Uint8Array(0x10000)
    this.output = []
    this.inputPorts = {}
    this.interruptsEnabled = false
    this.interruptMask = 0
    this.halted = false
    this.error = null
    this.trace = []
    this.cycles = 0
    this.steps = 0
    this.lastPort = null
    this.origin = program ? program.origin : 0

    if (program) {
      for (const [address, value] of Object.entries(program.memoryImage)) {
        this.memory[Number(address)] = value & 0xff
      }
    }
  }

  static fromSource(source, initialState = null, origin = 0) {
    const program = assemble(source, origin)
    const machine = new Machine(program)
    machine.applyInitialState(initialState || {})
    if (program.errors.length) machine.error = program.errors[0]
    return machine
  }

  applyInitialState(state) {
    if (!state || typeof state !== 'object') return
    for (const [rawKey, rawValue] of Object.entries(state)) {
      const name = String(rawKey).toUpperCase()
      if (REGISTERS.includes(name) || name === 'SP' || name === 'PC') {
        const number = parseContentNumber(rawValue)
        if (number === null) continue
        if (name === 'PC') this.pc = number & 0xffff
        else this.regs[name] = number & (name === 'SP' ? 0xffff : 0xff)
        continue
      }
      if (name === 'FLAGS' && rawValue && typeof rawValue === 'object') {
        for (const [rawFlag, flagValue] of Object.entries(rawValue)) {
          const flagName = String(rawFlag).toUpperCase()
          if (FLAG_NAMES.includes(flagName)) {
            this.flags[flagName] = parseContentNumber(flagValue) ? 1 : 0
          }
        }
        continue
      }
      const memoryMatch = String(rawKey).match(MEMORY_KEY)
      if (memoryMatch) {
        const number = parseContentNumber(rawValue)
        const address = parseInt(memoryMatch[1], 16) & 0xffff
        if (number !== null) this.memory[address] = number & 0xff
        continue
      }
      const inputMatch = String(rawKey).match(INPUT_KEY)
      if (inputMatch) {
        const number = parseContentNumber(rawValue)
        const port = parseInt(inputMatch[1], 16) & 0xff
        if (number !== null) this.inputPorts[port] = number & 0xff
      }
    }
  }

  pair(name) {
    const upper = String(name).toUpperCase()
    if (upper === 'SP') return this.regs.SP
    const [high, low] = PAIRS[upper]
    return (this.regs[high] << 8) | this.regs[low]
  }

  setPair(name, value) {
    const upper = String(name).toUpperCase()
    const masked = value & 0xffff
    if (upper === 'SP') {
      this.regs.SP = masked
      return
    }
    const [high, low] = PAIRS[upper]
    this.regs[high] = (masked >> 8) & 0xff
    this.regs[low] = masked & 0xff
  }

  readRegister(name) {
    const upper = String(name).toUpperCase()
    if (upper === 'M') return this.memory[this.pair('H')]
    if (upper === 'SP') return this.regs.SP
    return this.regs[upper]
  }

  writeRegister(name, value) {
    const upper = String(name).toUpperCase()
    if (upper === 'M') {
      this.memory[this.pair('H')] = value & 0xff
      return
    }
    if (upper === 'SP') {
      this.regs.SP = value & 0xffff
      return
    }
    this.regs[upper] = value & 0xff
  }

  pushWord(value) {
    const masked = value & 0xffff
    let sp = (this.regs.SP - 1) & 0xffff
    this.memory[sp] = masked >> 8
    sp = (sp - 1) & 0xffff
    this.memory[sp] = masked & 0xff
    this.regs.SP = sp
  }

  popWord() {
    const low = this.memory[this.regs.SP]
    const high = this.memory[(this.regs.SP + 1) & 0xffff]
    this.regs.SP = (this.regs.SP + 2) & 0xffff
    return (high << 8) | low
  }

  decode() {
    const opcode = this.memory[this.pc]
    const variant = OPCODE_TABLE[opcode]
    if (!variant) throw new MachineError(`Invalid opcode ${toHex(opcode)}H at ${toHex(this.pc, 4)}H.`)
    const operands = []
    const values = {}
    let cursor = this.pc + 1
    variant.sourceTypes.forEach((kind, index) => {
      const fixed = index < variant.fixedOperands.length ? variant.fixedOperands[index] : null
      if (kind === 'r') {
        const name = String(fixed).toUpperCase()
        operands.push(name)
        values[name] = this.readRegister(name)
      } else if (kind === 'rp') {
        const name = String(fixed).toUpperCase()
        operands.push(name)
        values[name] = this.pair(name)
      } else if (kind === 'rp_stack' || kind === 'rp_bd') {
        operands.push(String(fixed).toUpperCase())
      } else if (kind === 'n') {
        const restart = Number(fixed)
        operands.push(String(restart))
        values.n = restart
      } else if (kind === 'd8' || kind === 'port') {
        const value = this.memory[cursor & 0xffff]
        cursor += 1
        operands.push(`${toHex(value)}H`)
        values[kind] = value
      } else if (kind === 'addr' || kind === 'd16') {
        const low = this.memory[cursor & 0xffff]
        const high = this.memory[(cursor + 1) & 0xffff]
        const value = low | (high << 8)
        cursor += 2
        operands.push(`${toHex(value, 4)}H`)
        values.addr = value
        values.d16 = value
      }
    })
    return { variant, operands, values }
  }

  lineForAddress(address) {
    if (!this.program) return null
    const entry = this.program.listing.find((item) => parseInt(item.address, 16) === address)
    return entry ? entry.line : null
  }

  step() {
    if (this.halted || this.error) return null
    if (this.pc < 0 || this.pc > 0xffff) {
      this.error = `Program counter ${toHex(this.pc, 4)}H is outside memory.`
      return null
    }

    const address = this.pc
    let decoded
    try {
      decoded = this.decode()
    } catch (error) {
      this.error = error.message
      return null
    }
    const { variant, operands, values } = decoded
    const beforeRegs = { ...this.regs, PC: this.pc }
    const beforeFlags = { ...this.flags }

    // Fetch advances PC before execution, matching the hardware.
    this.pc = (this.pc + variant.size) & 0xffff
    this.cycles += variant.cycles
    this.steps += 1

    try {
      this.execute(variant, operands, values, address)
    } catch (error) {
      this.error = error.message || 'Instruction failed.'
      return null
    }

    const afterRegs = { ...this.regs, PC: this.pc }
    const afterFlags = { ...this.flags }
    const entry = {
      step: this.steps,
      address: toHex(address, 4),
      line: this.lineForAddress(address),
      source: [variant.mnemonic, ...operands].join(' ').trim(),
      mnemonic: variant.mnemonic,
      operands,
      opcode: Array.from(this.memory.slice(address, address + variant.size)).map((byte) => toHex(byte)),
      cycles: variant.cycles,
      before: { regs: formatRegs(beforeRegs), flags: beforeFlags },
      after: { regs: formatRegs(afterRegs), flags: afterFlags },
      halted: this.halted,
    }
    this.trace.push(entry)
    return entry
  }

  execute(variant, operands, values, address) {
    const operation = variant.operation
    switch (operation) {
      case 'MOV': {
        this.writeRegister(operands[0], this.readRegister(operands[1]))
        break
      }
      case 'MVI':
        this.writeRegister(operands[0], values.d8)
        break
      case 'LXI':
        this.setPair(operands[0], values.d16)
        break
      case 'LDA':
        this.regs.A = this.memory[values.addr]
        break
      case 'STA':
        this.memory[values.addr] = this.regs.A
        break
      case 'LHLD':
        this.regs.L = this.memory[values.addr]
        this.regs.H = this.memory[(values.addr + 1) & 0xffff]
        break
      case 'SHLD':
        this.memory[values.addr] = this.regs.L
        this.memory[(values.addr + 1) & 0xffff] = this.regs.H
        break
      case 'LDAX':
        this.regs.A = this.memory[this.pair(operands[0])]
        break
      case 'STAX':
        this.memory[this.pair(operands[0])] = this.regs.A
        break
      case 'XCHG': {
        const oldHL = this.pair('H')
        const oldDE = this.pair('D')
        this.setPair('H', oldDE)
        this.setPair('D', oldHL)
        break
      }
      case 'ADD':
      case 'ADC':
      case 'ADI':
      case 'ACI': {
        const registerForm = operation === 'ADD' || operation === 'ADC'
        const source = registerForm ? operands[0] : 'd8'
        const right = registerForm ? this.readRegister(source) : values.d8
        const carryIn = operation === 'ADC' || operation === 'ACI' ? this.flags.CY : 0
        this.regs.A = addFlags(this.flags, this.regs.A, right, carryIn)
        break
      }
      case 'SUB':
      case 'SBB':
      case 'SUI':
      case 'SBI':
      case 'CMP':
      case 'CPI': {
        const registerForm = ['SUB', 'SBB', 'CMP'].includes(operation)
        const right = registerForm ? this.readRegister(operands[0]) : values.d8
        const borrowIn = operation === 'SBB' || operation === 'SBI' ? this.flags.CY : 0
        const result = subtractFlags(this.flags, this.regs.A, right, borrowIn)
        if (operation !== 'CMP' && operation !== 'CPI') this.regs.A = result
        break
      }
      case 'INR':
      case 'DCR': {
        const target = operands[0]
        const old = this.readRegister(target)
        const carry = this.flags.CY
        const result = operation === 'INR' ? (old + 1) & 0xff : (old - 1) & 0xff
        if (operation === 'INR') this.flags.AC = (old & 0x0f) === 0x0f ? 1 : 0
        else this.flags.AC = (old & 0x0f) === 0 ? 1 : 0
        setSZP(this.flags, result)
        this.flags.CY = carry
        this.writeRegister(target, result)
        break
      }
      case 'INX':
      case 'DCX': {
        const pair = operands[0]
        const old = this.pair(pair)
        this.setPair(pair, operation === 'INX' ? old + 1 : old - 1)
        break
      }
      case 'DAD': {
        const result = this.pair('H') + this.pair(operands[0])
        this.setPair('H', result)
        this.flags.CY = result > 0xffff ? 1 : 0
        break
      }
      case 'DAA': {
        const old = this.regs.A
        const oldCarry = this.flags.CY
        const oldAC = this.flags.AC
        let correction = 0
        if ((old & 0x0f) > 9 || oldAC) correction += 0x06
        if (old > 0x99 || oldCarry) correction += 0x60
        const result = (old + correction) & 0xff
        setSZP(this.flags, result)
        this.flags.CY = oldCarry || old > 0x99 ? 1 : 0
        this.flags.AC = (old & 0x0f) > 9 || oldAC ? 1 : 0
        this.regs.A = result
        break
      }
      case 'CMA':
        this.regs.A = (~this.regs.A) & 0xff
        break
      case 'ANA':
      case 'ANI':
      case 'ORA':
      case 'ORI':
      case 'XRA':
      case 'XRI': {
        const registerForm = ['ANA', 'ORA', 'XRA'].includes(operation)
        const right = registerForm ? this.readRegister(operands[0]) : values.d8
        if (operation === 'ANA' || operation === 'ANI') this.regs.A &= right
        else if (operation === 'ORA' || operation === 'ORI') this.regs.A |= right
        else this.regs.A ^= right
        this.regs.A &= 0xff
        setSZP(this.flags, this.regs.A)
        this.flags.CY = 0
        this.flags.AC = 0
        break
      }
      case 'RLC':
      case 'RRC':
      case 'RAL':
      case 'RAR': {
        const old = this.regs.A
        const oldCarry = this.flags.CY
        if (operation === 'RLC') {
          this.flags.CY = old & 0x80 ? 1 : 0
          this.regs.A = ((old << 1) | (old >> 7)) & 0xff
        } else if (operation === 'RRC') {
          this.flags.CY = old & 1 ? 1 : 0
          this.regs.A = ((old >> 1) | ((old & 1) << 7)) & 0xff
        } else if (operation === 'RAL') {
          this.flags.CY = old & 0x80 ? 1 : 0
          this.regs.A = ((old << 1) | oldCarry) & 0xff
        } else {
          this.flags.CY = old & 1 ? 1 : 0
          this.regs.A = ((old >> 1) | (oldCarry << 7)) & 0xff
        }
        break
      }
      case 'STC':
        this.flags.CY = 1
        break
      case 'CMC':
        this.flags.CY ^= 1
        break
      case 'JMP': {
        const taken = conditionMet(variant.condition, this.flags)
        if (taken) this.pc = values.addr
        break
      }
      case 'CALL': {
        if (conditionMet(variant.condition, this.flags)) {
          this.pushWord(this.pc)
          this.pc = values.addr
        }
        break
      }
      case 'RET':
        if (conditionMet(variant.condition, this.flags)) this.pc = this.popWord()
        break
      case 'RST':
        this.pushWord(this.pc)
        this.pc = values.n * 8
        break
      case 'PUSH': {
        const value = operands[0] === 'PSW'
          ? (this.regs.A << 8) | packFlags(this.flags)
          : this.pair(operands[0])
        this.pushWord(value)
        break
      }
      case 'POP': {
        const value = this.popWord()
        if (operands[0] === 'PSW') {
          this.regs.A = (value >> 8) & 0xff
          Object.assign(this.flags, unpackFlags(value & 0xff))
        } else {
          this.setPair(operands[0], value)
        }
        break
      }
      case 'XTHL': {
        const sp = this.regs.SP
        const low = this.memory[sp]
        const high = this.memory[(sp + 1) & 0xffff]
        this.memory[sp] = this.regs.L
        this.memory[(sp + 1) & 0xffff] = this.regs.H
        this.regs.L = low
        this.regs.H = high
        break
      }
      case 'SPHL':
        this.regs.SP = this.pair('H')
        break
      case 'PCHL':
        this.pc = this.pair('H')
        break
      case 'IN':
        this.lastPort = values.port
        this.regs.A = this.inputPorts[values.port] || 0
        break
      case 'OUT': {
        this.lastPort = values.port
        const value = this.regs.A
        this.output.push({
          port: toHex(values.port),
          value: toHex(value),
          text: `OUT ${toHex(values.port)}H = ${toHex(value)}H`,
        })
        break
      }
      case 'NOP':
        break
      case 'HLT':
        this.halted = true
        break
      case 'DI':
        this.interruptsEnabled = false
        break
      case 'EI':
        this.interruptsEnabled = true
        break
      case 'RIM':
        this.regs.A = this.interruptMask | (this.interruptsEnabled ? 0x08 : 0)
        break
      case 'SIM':
        this.interruptMask = this.regs.A & 0x07
        this.interruptsEnabled = Boolean(this.regs.A & 0x08)
        break
      default:
        throw new MachineError(`Unsupported operation '${operation}'.`)
    }
    // `address` is intentionally unused today but kept to mirror the Python engine.
    void address
  }

  run(maxSteps = 1000) {
    if (maxSteps < 1 || maxSteps > 100000) {
      throw new MachineError('Execution limit must be between 1 and 100000 steps.')
    }
    for (let index = 0; index < maxSteps; index += 1) {
      if (this.halted || this.error) return
      this.step()
    }
    if (!this.halted && !this.error) {
      this.error = `Execution stopped after ${maxSteps} steps (possible infinite loop).`
    }
  }

  memorySnapshot(addresses = null) {
    const targets = addresses || Array.from(this.memory).map((value, index) => [index, value]).filter(([, value]) => value).map(([index]) => index)
    const snapshot = {}
    for (const address of targets) snapshot[toHex(address, 4)] = toHex(this.memory[address])
    return snapshot
  }

  serialize(includeTrace = true) {
    const regs = {}
    for (const name of [...REGISTERS, 'SP']) regs[name] = toHex(this.regs[name], name === 'SP' ? 4 : 2)
    regs.PC = toHex(this.pc, 4)
    const labels = {}
    if (this.program) {
      for (const [name, value] of Object.entries(this.program.labels)) labels[name] = toHex(value, 4)
    }
    const data = {
      regs,
      regsDecimal: Object.fromEntries(Object.entries(regs).map(([key, value]) => [key, parseInt(value, 16)])),
      flags: { ...this.flags },
      pc: this.pc,
      sp: this.regs.SP,
      memory: this.memorySnapshot(),
      output: [...this.output],
      inputPorts: Object.fromEntries(Object.entries(this.inputPorts).map(([port, value]) => [toHex(Number(port)), toHex(value)])),
      halted: this.halted,
      error: this.error,
      steps: this.steps,
      cycles: this.cycles,
      lastPort: this.lastPort === null ? null : toHex(this.lastPort),
      currentLine: this.lineForAddress(this.pc),
      instructions: this.program ? this.program.instructions : [],
      labels,
      source: this.program ? this.program.source : '',
      origin: this.origin,
      assemblerErrors: this.program ? [...this.program.errors] : [],
    }
    if (includeTrace) data.trace = [...this.trace]
    return data
  }
}

function formatRegs(regs) {
  return Object.fromEntries(
    Object.entries(regs).map(([key, value]) => [key, toHex(value, key === 'PC' || key === 'SP' ? 4 : 2)]),
  )
}
