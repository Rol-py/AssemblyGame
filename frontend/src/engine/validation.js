/* Final-state comparison and mission restriction checks.
 * Ported from backend/apps/emulator/validation.py.
 */
import { assemble, toHex } from './assembler.js'
import { Machine, parseContentNumber } from './machine.js'
import { SUPPORTED_MNEMONICS } from './specs.js'

const MEMORY_KEY = /^memory:([0-9A-Fa-f]+)$/i
const REGISTER_KEYS = new Set(['A', 'B', 'C', 'D', 'E', 'H', 'L', 'SP', 'PC'])
const FLAG_KEYS = new Set(['S', 'Z', 'AC', 'P', 'CY'])
const DIRECT_MEMORY_OPS = new Set(['LDA', 'STA', 'LHLD', 'SHLD'])
const IMPLICIT_ACCUMULATOR_OPS = new Set([
  'ADD', 'ADC', 'ADI', 'ACI', 'SUB', 'SBB', 'SUI', 'SBI',
  'INR', 'DCR', 'DAA', 'CMA', 'ANA', 'ANI', 'ORA', 'ORI',
  'XRA', 'XRI', 'CMP', 'CPI', 'RLC', 'RRC', 'RAL', 'RAR',
  'STC', 'CMC', 'IN', 'OUT', 'RIM', 'SIM',
])

function stateValue(state, key) {
  if (key === 'PC') return state.pc
  if (key in state.regs) return state.regs[key]
  if (key in state.flags) return state.flags[key]
  return null
}

function stateMemory(state, address) {
  return state.memory[address]
}

export function compareState(state, expected = {}) {
  const failures = []
  if (!expected || typeof expected !== 'object') expected = {}
  if (state.error) failures.push(`Execution error: ${state.error}`)

  for (const [rawKey, raw] of Object.entries(expected)) {
    const key = String(rawKey).toUpperCase()
    if (REGISTER_KEYS.has(key)) {
      const wanted = parseContentNumber(raw)
      const actual = stateValue(state, key)
      const mask = key === 'SP' || key === 'PC' ? 0xffff : 0xff
      if (wanted === null || actual === null) {
        failures.push(`Cannot compare ${key}: invalid expected value.`)
      } else if (actual !== (wanted & mask)) {
        const width = mask === 0xffff ? 4 : 2
        failures.push(`${key} expected ${toHex(wanted, width)}H, got ${toHex(actual, width)}H.`)
      }
      continue
    }
    if (key === 'FLAGS') {
      if (!raw || typeof raw !== 'object') {
        failures.push('FLAGS expectation must be an object.')
        continue
      }
      for (const [rawFlag, flagValue] of Object.entries(raw)) {
        const flag = String(rawFlag).toUpperCase()
        if (!FLAG_KEYS.has(flag)) continue
        const wanted = parseContentNumber(flagValue) ? 1 : 0
        const actual = state.flags[flag]
        if (actual !== wanted) failures.push(`Flag ${flag} expected ${wanted}, got ${actual}.`)
      }
      continue
    }
    const memoryMatch = String(rawKey).match(MEMORY_KEY)
    if (memoryMatch) {
      const address = parseInt(memoryMatch[1], 16) & 0xffff
      const wanted = parseContentNumber(raw)
      const actual = stateMemory(state, address)
      if (wanted === null || actual === null) {
        failures.push(`Cannot compare memory:${address.toString(16).toUpperCase()}.`)
      } else if (actual !== (wanted & 0xff)) {
        failures.push(`Memory ${toHex(address, 4)}H expected ${toHex(wanted)}H, got ${toHex(actual)}H.`)
      }
      continue
    }
    if (key === 'HALTED') {
      const wanted = Boolean(parseContentNumber(raw))
      if (state.halted !== wanted) failures.push(`HALTED expected ${wanted}, got ${state.halted}.`)
      continue
    }
    if (key === 'OUTPUT') {
      if (!Array.isArray(raw)) {
        failures.push('OUTPUT expectation must be a list.')
        continue
      }
      const actual = state.output.map((item) => item.value)
      const wanted = raw.map((item) => String(item).toUpperCase().replace(/H$/, ''))
      if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
        failures.push(`Output expected ${wanted.join(', ')}, got ${actual.join(', ')}.`)
      }
    }
  }

  return { ok: failures.length === 0, failures }
}

export function checkConstraints(source, constraints = {}) {
  constraints = constraints || {}
  const program = assemble(source || '')
  const instructions = program.instructions
  const count = instructions.length
  const failures = []
  const errors = [...program.errors]

  let limit = constraints.instruction_limit ?? constraints.instructionLimit
  if (limit !== undefined && limit !== null) {
    limit = Number(limit)
    if (!Number.isFinite(limit)) errors.push('Invalid instruction limit in challenge data.')
    else if (count > limit) failures.push(`Instruction limit: used ${count}, maximum ${limit}.`)
  }

  let minimum = constraints.minimum_instructions ?? constraints.minimumInstructions
  if (minimum !== undefined && minimum !== null) {
    minimum = Number(minimum)
    if (!Number.isFinite(minimum)) errors.push('Invalid minimum instruction count in challenge data.')
    else if (count < minimum) failures.push(`Shortest-program rule: used ${count}, minimum ${minimum}.`)
  }

  const banned = constraints.banned_instructions ?? constraints.bannedInstructions ?? []
  const allowed = constraints.allowed_instructions ?? constraints.allowedInstructions ?? []
  const used = instructions.map((item) => item.mnemonic)
  for (const rawName of banned) {
    const name = String(rawName).toUpperCase()
    if (name === 'M') {
      if (instructions.some((item) => item.operands.includes('M'))) {
        failures.push('Memory operand M is banned for this challenge.')
      }
    } else if (used.includes(name)) {
      failures.push(`Instruction ${name} is banned for this challenge.`)
    }
  }
  if (allowed.length) {
    const allowedSet = new Set(allowed.map((item) => String(item).toUpperCase()))
    const unknown = used.filter((name) => !allowedSet.has(name))
    if (unknown.length) failures.push(`Instructions not allowed here: ${[...new Set(unknown)].sort().join(', ')}.`)
  }

  let maxAccumulator = constraints.max_accumulator_uses ?? constraints.maxAccumulatorUses
  if (maxAccumulator !== undefined && maxAccumulator !== null) {
    maxAccumulator = Number(maxAccumulator)
    if (!Number.isFinite(maxAccumulator)) {
      errors.push('Invalid accumulator-use limit in challenge data.')
    } else {
      const uses = instructions.filter((item) =>
        item.operands.includes('A') || IMPLICIT_ACCUMULATOR_OPS.has(item.mnemonic)).length
      if (uses > maxAccumulator) {
        failures.push(`Accumulator used ${uses} times; maximum is ${maxAccumulator}.`)
      }
    }
  }

  if (constraints.no_temporary_memory ?? constraints.noTemporaryMemory) {
    const offenders = instructions
      .filter((item) => item.operands.includes('M') || DIRECT_MEMORY_OPS.has(item.mnemonic))
      .map((item) => item.mnemonic)
    if (offenders.length) {
      failures.push(`Temporary memory is not allowed; found ${[...new Set(offenders)].sort().join(', ')}.`)
    }
  }

  const requiredPairs = constraints.required_pairs ?? constraints.requiredPairs ?? []
  if (requiredPairs.length) {
    const operands = instructions.flatMap((item) => item.operands)
    for (const rawPair of requiredPairs) {
      const pair = String(rawPair).toUpperCase()
      if (!operands.includes(pair)) failures.push(`Register pair ${pair} must be used.`)
    }
  }

  failures.push(...errors)
  return {
    ok: failures.length === 0,
    failures,
    count,
    limit,
    errors,
    supportedMnemonics: SUPPORTED_MNEMONICS,
  }
}

export function evaluateSubmission(source, mission) {
  const machine = Machine.fromSource(source, mission.initialState || {}, mission.origin || 0)
  if (!machine.error) machine.run(mission.maxSteps || 1000)
  const state = machine.serialize()
  const constraints = checkConstraints(source, mission.constraints || {})
  const result = compareState(machine, mission.expectedState || {})
  return {
    ok: state.assemblerErrors.length === 0 && !state.error && constraints.ok && result.ok,
    state,
    constraints,
    result,
    failures: [...state.assemblerErrors, ...(state.error ? [state.error] : []), ...constraints.failures, ...result.failures],
  }
}
