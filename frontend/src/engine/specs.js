/* Intel 8085 instruction specifications.
 * Ported from backend/apps/emulator/specs.py so the game runs entirely in the
 * browser. Mnemonics and numeric encodings follow the Intel 8085 manual.
 */

export const REGISTER_CODES = {
  B: 0, C: 1, D: 2, E: 3, H: 4, L: 5, M: 6, A: 7,
}
export const PAIR_CODES = { B: 0, D: 1, H: 2, SP: 3 }
export const STACK_PAIR_CODES = { B: 0, D: 1, H: 2, PSW: 3 }
export const MEMORY_PAIR_CODES = { B: 0, D: 1 }
export const CONDITIONS = ['NZ', 'Z', 'NC', 'C', 'PO', 'PE', 'P', 'M']

export const ARITHMETIC_FLAGS = ['S', 'Z', 'AC', 'P', 'CY']
export const LOGIC_FLAGS = ['S', 'Z', 'P', 'CY', 'AC']
export const INCREMENT_FLAGS = ['S', 'Z', 'AC', 'P']
export const CARRY_ONLY_FLAGS = ['CY']
export const NO_FLAGS = []

export const VARIANTS = []

export function addVariant({
  mnemonic,
  opcode,
  operation,
  sourceTypes = [],
  fixedOperands = [],
  byteOperands = [],
  cycles = 4,
  flags = NO_FLAGS,
  condition = null,
  note = '',
}) {
  const operandBytes = sourceTypes.reduce((sum, kind) => {
    if (kind === 'd16' || kind === 'addr') return sum + 2
    if (kind === 'd8' || kind === 'port') return sum + 1
    return sum
  }, 0)
  const variant = {
    mnemonic,
    opcode: opcode & 0xff,
    size: 1 + operandBytes,
    cycles,
    operation,
    sourceTypes,
    fixedOperands,
    byteOperands,
    flags,
    condition,
    note,
  }
  VARIANTS.push(variant)
  return variant
}

Object.entries(REGISTER_CODES).forEach(([destination, dstCode]) => {
  Object.entries(REGISTER_CODES).forEach(([source, srcCode]) => {
    // 0x76 is HLT on the 8085; MOV M,M does not exist.
    if (destination === 'M' && source === 'M') return
    addVariant({
      mnemonic: 'MOV',
      opcode: 0x40 + (dstCode << 3) + srcCode,
      operation: 'MOV',
      sourceTypes: ['r', 'r'],
      fixedOperands: [destination, source],
      cycles: destination === 'M' || source === 'M' ? 7 : 4,
      note: 'Copy the source into the destination; M addresses memory at HL.',
    })
  })
})

Object.entries(REGISTER_CODES).forEach(([register, code]) => {
  addVariant({
    mnemonic: 'MVI',
    opcode: 0x06 + (code << 3),
    operation: 'MVI',
    sourceTypes: ['r', 'd8'],
    fixedOperands: [register, null],
    byteOperands: ['d8'],
    cycles: register === 'M' ? 10 : 7,
    note: 'Load an immediate 8-bit value.',
  })
})

Object.entries(PAIR_CODES).forEach(([pair, code]) => {
  addVariant({
    mnemonic: 'LXI',
    opcode: 0x01 + (code << 4),
    operation: 'LXI',
    sourceTypes: ['rp', 'd16'],
    fixedOperands: [pair, null],
    byteOperands: ['d16'],
    cycles: 10,
    note: 'Load a 16-bit immediate into a register pair.',
  })
})

addVariant({ mnemonic: 'LDA', opcode: 0x3a, operation: 'LDA', sourceTypes: ['addr'], fixedOperands: [null], byteOperands: ['addr'], cycles: 13 })
addVariant({ mnemonic: 'STA', opcode: 0x32, operation: 'STA', sourceTypes: ['addr'], fixedOperands: [null], byteOperands: ['addr'], cycles: 13 })
addVariant({ mnemonic: 'LHLD', opcode: 0x2a, operation: 'LHLD', sourceTypes: ['addr'], fixedOperands: [null], byteOperands: ['addr'], cycles: 16 })
addVariant({ mnemonic: 'SHLD', opcode: 0x22, operation: 'SHLD', sourceTypes: ['addr'], fixedOperands: [null], byteOperands: ['addr'], cycles: 16 })

Object.entries(MEMORY_PAIR_CODES).forEach(([pair, code]) => {
  addVariant({
    mnemonic: 'LDAX', opcode: 0x0a + (code << 4), operation: 'LDAX',
    sourceTypes: ['rp_bd'], fixedOperands: [pair], cycles: 7,
  })
  addVariant({
    mnemonic: 'STAX', opcode: 0x02 + (code << 4), operation: 'STAX',
    sourceTypes: ['rp_bd'], fixedOperands: [pair], cycles: 7,
  })
})

addVariant({ mnemonic: 'XCHG', opcode: 0xeb, operation: 'XCHG', cycles: 4 })

const REGISTER_ARITHMETIC = {
  ADD: 0x80, ADC: 0x88, SUB: 0x90, SBB: 0x98,
  ANA: 0xa0, XRA: 0xa8, ORA: 0xb0, CMP: 0xb8,
}

Object.entries(REGISTER_ARITHMETIC).forEach(([operation, base]) => {
  const isLogic = ['ANA', 'XRA', 'ORA'].includes(operation)
  const flags = isLogic ? LOGIC_FLAGS : ARITHMETIC_FLAGS
  Object.entries(REGISTER_CODES).forEach(([register, code]) => {
    addVariant({
      mnemonic: operation,
      opcode: base + code,
      operation,
      sourceTypes: ['r'],
      fixedOperands: [register],
      cycles: register === 'M' ? 7 : 4,
      flags,
    })
  })
})

const IMMEDIATE_ARITHMETIC = {
  ADI: 0xc6, ACI: 0xce, SUI: 0xd6, SBI: 0xde,
  ANI: 0xe6, XRI: 0xee, ORI: 0xf6, CPI: 0xfe,
}

Object.entries(IMMEDIATE_ARITHMETIC).forEach(([operation, opcode]) => {
  addVariant({
    mnemonic: operation,
    opcode,
    operation,
    sourceTypes: ['d8'],
    fixedOperands: [null],
    byteOperands: ['d8'],
    cycles: 7,
    flags: ['ANI', 'XRI', 'ORI'].includes(operation) ? LOGIC_FLAGS : ARITHMETIC_FLAGS,
  })
})

Object.entries(REGISTER_CODES).forEach(([register, code]) => {
  addVariant({
    mnemonic: 'INR', opcode: 0x04 + (code << 3), operation: 'INR',
    sourceTypes: ['r'], fixedOperands: [register],
    cycles: register === 'M' ? 10 : 4, flags: INCREMENT_FLAGS,
  })
  addVariant({
    mnemonic: 'DCR', opcode: 0x05 + (code << 3), operation: 'DCR',
    sourceTypes: ['r'], fixedOperands: [register],
    cycles: register === 'M' ? 10 : 4, flags: INCREMENT_FLAGS,
  })
})

Object.entries(PAIR_CODES).forEach(([pair, code]) => {
  addVariant({
    mnemonic: 'INX', opcode: 0x03 + (code << 4), operation: 'INX',
    sourceTypes: ['rp'], fixedOperands: [pair], cycles: 6,
  })
  addVariant({
    mnemonic: 'DCX', opcode: 0x0b + (code << 4), operation: 'DCX',
    sourceTypes: ['rp'], fixedOperands: [pair], cycles: 6,
  })
  addVariant({
    mnemonic: 'DAD', opcode: 0x09 + (code << 4), operation: 'DAD',
    sourceTypes: ['rp'], fixedOperands: [pair], cycles: 10, flags: CARRY_ONLY_FLAGS,
  })
})

addVariant({ mnemonic: 'DAA', opcode: 0x27, operation: 'DAA', cycles: 4, flags: ARITHMETIC_FLAGS })
addVariant({ mnemonic: 'CMA', opcode: 0x2f, operation: 'CMA', cycles: 4 })

;['RLC', 'RRC', 'RAL', 'RAR'].forEach((mnemonic, index) => {
  addVariant({
    mnemonic, opcode: [0x07, 0x0f, 0x17, 0x1f][index], operation: mnemonic,
    cycles: 4, flags: CARRY_ONLY_FLAGS,
  })
})
addVariant({ mnemonic: 'STC', opcode: 0x37, operation: 'STC', cycles: 4, flags: CARRY_ONLY_FLAGS })
addVariant({ mnemonic: 'CMC', opcode: 0x3f, operation: 'CMC', cycles: 4, flags: CARRY_ONLY_FLAGS })

const JUMP_OPCODES = {
  JMP: [0xc3, null], JNZ: [0xc2, 'NZ'], JZ: [0xca, 'Z'], JNC: [0xd2, 'NC'],
  JC: [0xda, 'C'], JPO: [0xe2, 'PO'], JPE: [0xea, 'PE'], JP: [0xf2, 'P'], JM: [0xfa, 'M'],
}
const CALL_OPCODES = {
  CALL: [0xcd, null], CNZ: [0xc4, 'NZ'], CZ: [0xcc, 'Z'], CNC: [0xd4, 'NC'],
  CC: [0xdc, 'C'], CPO: [0xe4, 'PO'], CPE: [0xec, 'PE'], CP: [0xf4, 'P'], CM: [0xfc, 'M'],
}
const RETURN_OPCODES = {
  RET: [0xc9, null], RNZ: [0xc0, 'NZ'], RZ: [0xc8, 'Z'], RNC: [0xd0, 'NC'],
  RC: [0xd8, 'C'], RPO: [0xe0, 'PO'], RPE: [0xe8, 'PE'], RP: [0xf0, 'P'], RM: [0xf8, 'M'],
}

Object.entries(JUMP_OPCODES).forEach(([mnemonic, [opcode, condition]]) => {
  addVariant({
    mnemonic, opcode, operation: 'JMP', sourceTypes: ['addr'], fixedOperands: [null],
    byteOperands: ['addr'], cycles: 10, condition,
  })
})
Object.entries(CALL_OPCODES).forEach(([mnemonic, [opcode, condition]]) => {
  addVariant({
    mnemonic, opcode, operation: 'CALL', sourceTypes: ['addr'], fixedOperands: [null],
    byteOperands: ['addr'], cycles: 18, condition,
  })
})
Object.entries(RETURN_OPCODES).forEach(([mnemonic, [opcode, condition]]) => {
  addVariant({
    mnemonic, opcode, operation: 'RET', cycles: condition ? 12 : 10, condition,
  })
})
for (let restart = 0; restart < 8; restart += 1) {
  addVariant({
    mnemonic: 'RST', opcode: 0xc7 + (restart << 3), operation: 'RST',
    sourceTypes: ['n'], fixedOperands: [restart], cycles: 12,
  })
}

Object.entries(STACK_PAIR_CODES).forEach(([pair, code]) => {
  addVariant({
    mnemonic: 'PUSH', opcode: 0xc5 + (code << 4), operation: 'PUSH',
    sourceTypes: ['rp_stack'], fixedOperands: [pair], cycles: 12,
  })
  addVariant({
    mnemonic: 'POP', opcode: 0xc1 + (code << 4), operation: 'POP',
    sourceTypes: ['rp_stack'], fixedOperands: [pair], cycles: 10,
  })
})

addVariant({ mnemonic: 'XTHL', opcode: 0xe3, operation: 'XTHL', cycles: 18 })
addVariant({ mnemonic: 'SPHL', opcode: 0xf9, operation: 'SPHL', cycles: 6 })
addVariant({ mnemonic: 'PCHL', opcode: 0xe9, operation: 'PCHL', cycles: 6 })

addVariant({ mnemonic: 'IN', opcode: 0xdb, operation: 'IN', sourceTypes: ['port'], fixedOperands: [null], byteOperands: ['port'], cycles: 10 })
addVariant({ mnemonic: 'OUT', opcode: 0xd3, operation: 'OUT', sourceTypes: ['port'], fixedOperands: [null], byteOperands: ['port'], cycles: 10 })

addVariant({ mnemonic: 'NOP', opcode: 0x00, operation: 'NOP', cycles: 4 })
addVariant({ mnemonic: 'HLT', opcode: 0x76, operation: 'HLT', cycles: 7 })
addVariant({ mnemonic: 'DI', opcode: 0xf3, operation: 'DI', cycles: 4 })
addVariant({ mnemonic: 'EI', opcode: 0xfb, operation: 'EI', cycles: 4 })
addVariant({ mnemonic: 'RIM', opcode: 0x20, operation: 'RIM', cycles: 4 })
addVariant({ mnemonic: 'SIM', opcode: 0x30, operation: 'SIM', cycles: 4 })

export const VARIANTS_BY_MNEMONIC = {}
VARIANTS.forEach((variant) => {
  if (!VARIANTS_BY_MNEMONIC[variant.mnemonic]) VARIANTS_BY_MNEMONIC[variant.mnemonic] = []
  VARIANTS_BY_MNEMONIC[variant.mnemonic].push(variant)
})

export const OPCODE_TABLE = {}
VARIANTS.forEach((variant) => {
  const existing = OPCODE_TABLE[variant.opcode]
  if (existing && existing.mnemonic !== variant.mnemonic) {
    throw new Error(`Opcode collision at 0x${variant.opcode.toString(16)}`)
  }
  OPCODE_TABLE[variant.opcode] = variant
})

export const SUPPORTED_MNEMONICS = Object.keys(VARIANTS_BY_MNEMONIC).sort()

function parseRestNumber(token) {
  const text = String(token).toUpperCase()
  if (/[ABCDEF]/.test(text)) return parseInt(text, 16)
  const value = Number(text)
  return Number.isFinite(value) ? value : NaN
}

export function validateOperandTypes(variant, operands) {
  if (operands.length !== variant.sourceTypes.length) {
    const expected = variant.sourceTypes.length
    return `${variant.mnemonic} expects ${expected} operand${expected === 1 ? '' : 's'}; got ${operands.length}.`
  }
  for (let index = 0; index < variant.sourceTypes.length; index += 1) {
    const kind = variant.sourceTypes[index]
    const token = String(operands[index] ?? '').toUpperCase()
    if (kind === 'r' && !(token in REGISTER_CODES)) return `Invalid register '${operands[index]}' for ${variant.mnemonic}.`
    if (kind === 'rp' && !(token in PAIR_CODES)) return `Invalid register pair '${operands[index]}' for ${variant.mnemonic}.`
    if (kind === 'rp_stack' && !(token in STACK_PAIR_CODES)) return `Invalid stack operand '${operands[index]}' for ${variant.mnemonic}.`
    if (kind === 'rp_bd' && !(token in MEMORY_PAIR_CODES)) return `${variant.mnemonic} only accepts B or D, not '${operands[index]}'.`
    if (kind === 'n') {
      const value = parseRestNumber(token)
      if (!Number.isFinite(value) || value < 0 || value > 7) return `RST number must be 0 through 7; got '${operands[index]}'.`
    }
  }
  return null
}

export function findVariant(mnemonic, operands) {
  const candidates = VARIANTS_BY_MNEMONIC[String(mnemonic).toUpperCase()] || []
  for (const variant of candidates) {
    if (validateOperandTypes(variant, operands)) continue
    let matches = true
    for (let index = 0; index < variant.fixedOperands.length; index += 1) {
      const fixed = variant.fixedOperands[index]
      const token = operands[index]
      if (fixed === null || fixed === undefined) continue
      if (typeof fixed === 'number') {
        if (parseRestNumber(token) !== fixed) {
          matches = false
          break
        }
      } else if (String(fixed).toUpperCase() !== String(token).toUpperCase()) {
        matches = false
        break
      }
    }
    if (matches) return variant
  }
  return null
}

export function operandError(mnemonic, operands) {
  const candidates = VARIANTS_BY_MNEMONIC[String(mnemonic).toUpperCase()]
  if (!candidates || !candidates.length) return `Unknown mnemonic '${mnemonic}'.`
  if (String(mnemonic).toUpperCase() === 'MOV' && operands.length === 2 &&
      operands[0].toUpperCase() === 'M' && operands[1].toUpperCase() === 'M') {
    return 'MOV M,M is invalid on the 8085 (opcode 0x76 is HLT).'
  }
  if (operands.length !== candidates[0].sourceTypes.length) {
    const expected = candidates[0].sourceTypes.length
    return `${mnemonic} expects ${expected} operand${expected === 1 ? '' : 's'}; got ${operands.length}.`
  }
  return `Invalid operand combination for ${mnemonic}: ${operands.join(', ')}.`
}

export function conditionMet(condition, flags) {
  if (!condition) return true
  return {
    NZ: flags.Z === 0,
    Z: flags.Z === 1,
    NC: flags.CY === 0,
    C: flags.CY === 1,
    PO: flags.P === 0,
    PE: flags.P === 1,
    P: flags.S === 0,
    M: flags.S === 1,
  }[condition]
}

export const OPCODE_SCHEMAS = Object.fromEntries(
  Object.entries(VARIANTS_BY_MNEMONIC).map(([mnemonic, variants]) => {
    const representative = variants[0]
    return [mnemonic, {
      mnemonic,
      size: representative.size,
      cycles: representative.cycles,
      note: representative.note,
      operandTypes: representative.sourceTypes,
    }]
  }),
)
