/* Two-pass 8085 assembler. Ported from backend/apps/emulator/assembler.py.
 * Supports labels, ORG, DB, DS, EQU and END. Numeric expressions are
 * hex-first: bare "35", "35H" and "0x35" all resolve to 0x35.
 */
import { findVariant, operandError, VARIANTS_BY_MNEMONIC } from './specs.js'

export class AssemblyError extends Error {
  constructor(message, line = null) {
    super(line === null ? message : `Line ${line}: ${message}`)
    this.message = message
    this.line = line
  }
}

export function toHex(value, width = 2) {
  return (value & ((1 << (width * 4)) - 1)).toString(16).toUpperCase().padStart(width, '0')
}

export function stripComment(line) {
  let quoted = false
  let result = ''
  for (const character of line) {
    if (character === '"') quoted = !quoted
    if (character === ';' && !quoted) break
    result += character
  }
  return result.trimEnd()
}

export function splitOperands(text) {
  if (!String(text).trim()) return []
  let quoted = false
  let current = ''
  const parts = []
  for (const character of text) {
    if (character === '"') quoted = !quoted
    if (character === ',' && !quoted) {
      parts.push(current.trim())
      current = ''
    } else {
      current += character
    }
  }
  parts.push(current.trim())
  return parts.filter((part) => part.length > 0)
}

export function normalizeExpression(expression) {
  return String(expression)
    .replace(/\b([0-9A-Fa-f]+)H\b/g, (_, digits) => `0x${digits}`)
    .replace(/\b([01]+)B\b/g, (_, digits) => `0b${digits}`)
    .replace(/\b([0-9][0-9A-Fa-f]*)\b/g, (token) => `0x${token}`)
}

const BINOPS = {
  '+': (left, right) => left + right,
  '-': (left, right) => left - right,
  '*': (left, right) => left * right,
  '//': (left, right) => Math.floor(left / right),
  '%': (left, right) => left % right,
  '<<': (left, right) => left << right,
  '>>': (left, right) => left >> right,
  '&': (left, right) => left & right,
  '|': (left, right) => left | right,
  '^': (left, right) => left ^ right,
}
const PRECEDENCE = {
  '|': 6, '^': 7, '&': 8, '<<': 12, '>>': 12,
  '+': 15, '-': 15, '*': 20, '//': 20, '%': 20,
}

function tokenizeExpression(text) {
  const tokens = []
  let index = 0
  while (index < text.length) {
    const rest = text.slice(index)
    if (/^\s/.test(rest)) {
      index += 1
      continue
    }
    const number = rest.match(/^(0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)/)
    if (number) {
      const raw = number[0]
      const value = /^0[xX]/.test(raw)
        ? parseInt(raw.slice(2), 16)
        : /^0[bB]/.test(raw)
          ? parseInt(raw.slice(2), 2)
          : parseInt(raw, 10)
      tokens.push({ type: 'number', value })
      index += raw.length
      continue
    }
    const name = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/)
    if (name) {
      tokens.push({ type: 'name', value: name[0].toUpperCase() })
      index += name[0].length
      continue
    }
    const operator = rest.match(/^(\/\/|<<|>>|[+\-*/%&|^~()])/)
    if (operator) {
      tokens.push({ type: 'op', value: operator[0] })
      index += operator[0].length
      continue
    }
    throw new AssemblyError(`Unsupported expression syntax in '${text}'.`)
  }
  return tokens
}

export function evaluateExpression(expression, labels = {}, constants = {}, line = null) {
  const raw = String(expression ?? '').trim()
  if (!raw) throw new AssemblyError('Empty numeric expression.', line)
  const tokens = tokenizeExpression(normalizeExpression(raw))
  let position = 0

  const peek = () => tokens[position]
  const consume = () => tokens[position++]

  function parsePrefix() {
    const token = consume()
    if (!token) throw new AssemblyError(`Invalid numeric expression '${expression}'.`, line)
    if (token.type === 'number') return token.value
    if (token.type === 'name') {
      if (Object.prototype.hasOwnProperty.call(constants, token.value)) return constants[token.value]
      if (Object.prototype.hasOwnProperty.call(labels, token.value)) return labels[token.value]
      throw new AssemblyError(`Unknown symbol '${token.value}'.`, line)
    }
    if (token.type === 'op' && (token.value === '+' || token.value === '-' || token.value === '~')) {
      const value = parsePrefix()
      if (token.value === '-') return -value
      if (token.value === '~') return ~value
      return value
    }
    if (token.type === 'op' && token.value === '(') {
      const value = parseBinary(0)
      const closing = consume()
      if (!closing || closing.type !== 'op' || closing.value !== ')') {
        throw new AssemblyError(`Invalid numeric expression '${expression}'.`, line)
      }
      return value
    }
    throw new AssemblyError(`Unsupported expression syntax in '${expression}'.`, line)
  }

  function parseBinary(minPrecedence) {
    let left = parsePrefix()
    while (peek() && peek().type === 'op' && PRECEDENCE[peek().value] >= minPrecedence) {
      const operator = consume().value
      const right = parseBinary(PRECEDENCE[operator] + 1)
      left = BINOPS[operator](left, right)
    }
    return left
  }

  const result = parseBinary(0)
  if (position !== tokens.length) {
    throw new AssemblyError(`Unsupported expression syntax in '${expression}'.`, line)
  }
  return result
}

function encodeVariant(variant, operands, labels, constants, line) {
  const bytes = [variant.opcode]
  let cursor = 0
  for (const kind of variant.sourceTypes) {
    const token = operands[cursor]
    if (kind === 'd8' || kind === 'port') {
      const value = evaluateExpression(token, labels, constants, line)
      if (value < 0 || value > 0xff) {
        throw new AssemblyError(`Value '${token}' is outside the 8-bit range 00H-FFH.`, line)
      }
      bytes.push(value & 0xff)
    } else if (kind === 'd16' || kind === 'addr') {
      const value = evaluateExpression(token, labels, constants, line)
      if (value < 0 || value > 0xffff) {
        throw new AssemblyError(`Address '${token}' is outside the 16-bit range 0000H-FFFFH.`, line)
      }
      bytes.push(value & 0xff, (value >> 8) & 0xff)
    }
    cursor += 1
  }
  if (bytes.length !== variant.size) {
    throw new AssemblyError(
      `Internal size mismatch for ${variant.mnemonic} (expected ${variant.size} bytes, built ${bytes.length}).`,
      line,
    )
  }
  return bytes
}

function parseDbValues(expression, line) {
  const values = []
  for (const token of splitOperands(expression)) {
    if (token.startsWith('"') && token.endsWith('"')) {
      for (const character of token.slice(1, -1)) values.push(character.charCodeAt(0) & 0xff)
      continue
    }
    const value = evaluateExpression(token, {}, {}, line)
    if (value < 0 || value > 0xff) throw new AssemblyError(`DB value '${token}' is outside 00H-FFH.`, line)
    values.push(value)
  }
  if (!values.length) throw new AssemblyError('DB requires at least one value.', line)
  return values
}

export class AssemblyProgram {
  constructor(source, origin) {
    this.source = source
    this.origin = origin
    this.records = []
    this.instructions = []
    this.labels = {}
    this.constants = {}
    this.memoryImage = {}
    this.listing = []
    this.errors = []
    this.endAddress = 0
  }

  get ok() { return this.errors.length === 0 }
  get size() { return Object.keys(this.memoryImage).length }
}

const LABEL_LINE = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/
const SYMBOL_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

export function assemble(source, origin = 0) {
  if (typeof source !== 'string') throw new AssemblyError('Source must be text.')
  if (origin < 0 || origin > 0xffff) throw new AssemblyError('ORG must be between 0000H and FFFFH.')

  const program = new AssemblyProgram(source, origin)
  let address = origin
  let stopped = false

  source.split(/\r?\n/).forEach((original, index) => {
    const lineNumber = index + 1
    if (stopped) return
    let text = stripComment(original).trim()
    if (!text) return

    let label = null
    const labelMatch = text.match(LABEL_LINE)
    if (labelMatch) {
      label = labelMatch[1].toUpperCase()
      text = labelMatch[2].trim()
      if (!text) {
        if (label in program.labels || label in program.constants) {
          program.errors.push(`Line ${lineNumber}: duplicate symbol '${label}'.`)
        } else {
          program.labels[label] = address
        }
        return
      }
    }
    if (!text) return

    const spaceIndex = text.indexOf(' ')
    const head = (spaceIndex === -1 ? text : text.slice(0, spaceIndex)).toUpperCase()
    const tail = (spaceIndex === -1 ? '' : text.slice(spaceIndex + 1)).trim()

    if (head === 'END') {
      stopped = true
      return
    }

    if (head === 'ORG') {
      if (!tail) {
        program.errors.push(`Line ${lineNumber}: ORG requires an address.`)
        return
      }
      try {
        const next = evaluateExpression(tail, program.labels, program.constants, lineNumber)
        if (next < 0 || next > 0xffff) {
          program.errors.push(`Line ${lineNumber}: ORG address outside 0000H-FFFFH.`)
        } else {
          address = next
        }
      } catch (error) {
        program.errors.push(error.message)
      }
      return
    }

    if (head === 'EQU' || tail.toUpperCase().startsWith('EQU ')) {
      let name
      let expression
      if (head === 'EQU') {
        const operands = splitOperands(tail)
        if (operands.length !== 2) {
          program.errors.push(`Line ${lineNumber}: EQU expects NAME, value.`)
          return
        }
        name = operands[0].toUpperCase()
        expression = operands[1]
      } else {
        expression = tail.split(/\s+/).slice(1).join(' ').trim()
        name = label || head
      }
      if (label && head !== 'EQU') name = label
      if (!SYMBOL_NAME.test(name)) {
        program.errors.push(`Line ${lineNumber}: invalid symbol name '${name}'.`)
        return
      }
      try {
        const value = evaluateExpression(expression, program.labels, program.constants, lineNumber)
        if (name in program.labels || name in program.constants) {
          program.errors.push(`Line ${lineNumber}: duplicate symbol '${name}'.`)
        } else {
          program.constants[name] = value & 0xffff
        }
      } catch (error) {
        program.errors.push(error.message)
      }
      return
    }

    if (head === 'DB') {
      let data
      try {
        data = parseDbValues(tail, lineNumber)
      } catch (error) {
        program.errors.push(error.message)
        return
      }
      if (label) {
        if (label in program.labels || label in program.constants) {
          program.errors.push(`Line ${lineNumber}: duplicate symbol '${label}'.`)
        } else {
          program.labels[label] = address
        }
      }
      program.records.push({ line: lineNumber, address, raw: text, kind: 'db', size: data.length, data })
      address += data.length
      return
    }

    if (head === 'DS') {
      let count
      try {
        count = evaluateExpression(tail, program.labels, program.constants, lineNumber)
      } catch (error) {
        program.errors.push(error.message)
        return
      }
      if (count < 0) {
        program.errors.push(`Line ${lineNumber}: DS count cannot be negative.`)
        return
      }
      if (label) {
        if (label in program.labels || label in program.constants) {
          program.errors.push(`Line ${lineNumber}: duplicate symbol '${label}'.`)
        } else {
          program.labels[label] = address
        }
      }
      program.records.push({ line: lineNumber, address, raw: text, kind: 'ds', size: count, data: new Array(count).fill(0) })
      address += count
      return
    }

    if (head.includes(',')) {
      program.errors.push(
        `Line ${lineNumber}: invalid syntax '${head}'. A mnemonic must be separated from its operands by whitespace.`,
      )
      return
    }

    if (!VARIANTS_BY_MNEMONIC[head]) {
      program.errors.push(`Line ${lineNumber}: unknown mnemonic '${head}'.`)
      return
    }

    const operands = splitOperands(tail)
    const variant = findVariant(head, operands)
    if (!variant) {
      program.errors.push(`Line ${lineNumber}: ${operandError(head, operands)}`)
      return
    }

    if (label) {
      if (label in program.labels || label in program.constants) {
        program.errors.push(`Line ${lineNumber}: duplicate symbol '${label}'.`)
      } else {
        program.labels[label] = address
      }
    }

    program.records.push({
      line: lineNumber,
      address,
      raw: text,
      kind: 'instruction',
      size: variant.size,
      variant,
      operands,
      expressions: operands,
    })
    address += variant.size
  })

  if (address > 0x10000) program.errors.push('Program extends past the 64 KB address space.')
  program.endAddress = address

  for (const record of program.records) {
    if (record.address + record.size > 0x10000) {
      program.errors.push(`Line ${record.line}: instruction extends past FFFFH.`)
      continue
    }
    let data
    if (record.kind === 'db' || record.kind === 'ds') {
      data = record.data
    } else {
      try {
        data = encodeVariant(record.variant, record.expressions, program.labels, program.constants, record.line)
      } catch (error) {
        program.errors.push(error.message)
        continue
      }
    }

    for (let offset = 0; offset < data.length; offset += 1) {
      const target = record.address + offset
      if (Object.prototype.hasOwnProperty.call(program.memoryImage, target)) {
        program.errors.push(`Line ${record.line}: overlapping definition at ${toHex(target, 4)}H.`)
        continue
      }
      program.memoryImage[target] = data[offset]
    }

    program.listing.push({
      line: record.line,
      address: toHex(record.address, 4),
      bytes: data.map((value) => toHex(value)),
      source: record.raw,
      mnemonic: record.variant ? record.variant.mnemonic : record.kind.toUpperCase(),
      operands: record.operands || [],
      cycles: record.variant ? record.variant.cycles : 0,
    })
    if (record.kind === 'instruction') {
      program.instructions.push({
        line: record.line,
        address: record.address,
        mnemonic: record.variant.mnemonic,
        operands: record.operands,
        raw: record.raw,
        size: record.size,
        cycles: record.variant.cycles,
        operation: record.variant.operation,
        flags: record.variant.flags,
      })
    }
  }

  return program
}
