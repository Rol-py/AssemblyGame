import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, Machine, checkConstraints, compareState, evaluateSubmission } from './index.js'

test('assembles hex-first immediates and labels', () => {
  const program = assemble('START: MVI A, 3CH\nLXI H, 2050H\nJMP START\nHLT')
  assert.deepEqual(program.errors, [])
  assert.deepEqual(program.listing.map((row) => row.address), ['0000', '0002', '0005', '0008'])
  assert.equal(program.labels.START, 0)
  assert.deepEqual(Object.values(program.memoryImage).slice(0, 6), [0x3e, 0x3c, 0x21, 0x50, 0x20, 0xc3])
})

test('reports useful assembler errors', () => {
  const unknown = assemble('FOO A')
  assert.match(unknown.errors[0], /unknown mnemonic/)
  const badRegister = assemble('MOV X, A')
  assert.match(badRegister.errors[0], /MOV/)
  const badValue = assemble('MVI A, 100H')
  assert.match(badValue.errors[0], /8-bit range/)
  const movMM = assemble('MOV M, M')
  assert.match(movMM.errors[0], /MOV M,M is invalid/)
})

test('adds three registers', () => {
  const machine = Machine.fromSource('ADD B\nADD C\nHLT', { A: '0A', B: '14', C: '1E' })
  machine.run(100)
  assert.equal(machine.regs.A, 0x3c)
  assert.equal(machine.halted, true)
  assert.deepEqual(machine.error, null)
})

test('runs a DCR/JNZ counted loop', () => {
  const machine = Machine.fromSource('LOOP: ADD B\nDCR B\nJNZ LOOP\nHLT', { A: '00', B: '04' })
  machine.run(200)
  assert.equal(machine.regs.A, 0x0a)
  assert.equal(machine.regs.B, 0)
  assert.equal(machine.steps, 13)
})

test('writes through the HL pointer', () => {
  const machine = Machine.fromSource('MVI A, 5AH\nLXI H, 2500H\nMOV M, A\nHLT')
  machine.run(100)
  assert.equal(machine.memory[0x2500], 0x5a)
  assert.equal(machine.regs.A, 0x5a)
})

test('handles DAA, carry and flags', () => {
  const machine = Machine.fromSource('ADD B\nDAA\nHLT', { A: '15', B: '27' })
  machine.run(100)
  assert.equal(machine.regs.A, 0x42)
  assert.equal(machine.flags.CY, 0)
  const carryMachine = Machine.fromSource('ADD B\nHLT', { A: 'FF', B: '01' })
  carryMachine.run(100)
  assert.equal(carryMachine.regs.A, 0)
  assert.equal(carryMachine.flags.CY, 1)
  assert.equal(carryMachine.flags.Z, 1)
  assert.equal(compareState(carryMachine, { A: '00', FLAGS: { CY: 1 } }).ok, true)
})

test('uses the stack correctly', () => {
  const machine = Machine.fromSource('PUSH H\nPOP D\nHLT', { H: 'AB', L: 'CD', SP: '2000' })
  machine.run(100)
  assert.equal(machine.pair('D'), 0xabcd)
  assert.equal(machine.regs.SP, 0x2000)
  assert.equal(machine.memory[0x1ffe], 0xcd)
  assert.equal(machine.memory[0x1fff], 0xab)
})

test('supports CALL and RET', () => {
  const machine = Machine.fromSource('CALL ADDUP\nHLT\nADDUP: ADD B\nRET', { A: '05', B: '03', SP: '2000' })
  machine.run(100)
  assert.equal(machine.regs.A, 8)
  assert.equal(machine.regs.SP, 0x2000)
})

test('supports indirect memory and XCHG', () => {
  const machine = Machine.fromSource(
    'LXI H, 3000H\nMVI M, 42H\nMOV A, M\nLXI D, 3000H\nLDAX D\nXCHG\nHLT',
  )
  machine.run(100)
  assert.equal(machine.regs.A, 0x42)
  assert.equal(machine.pair('D'), 0x3000)
  assert.equal(machine.pair('H'), 0x3000)
})

test('checks restrictions without matching source text', () => {
  const constraints = checkConstraints('MVI A, 01H\nINR A\nHLT', {
    instruction_limit: 3,
    banned_instructions: ['ADD'],
  })
  assert.equal(constraints.ok, true)
  assert.equal(constraints.count, 3)
  assert.equal(checkConstraints('ADD B\nHLT', { banned_instructions: ['ADD'] }).ok, false)
  assert.equal(checkConstraints('NOP\nNOP\nNOP\nNOP', { instruction_limit: 3 }).ok, false)
})

test('validates final state through the shared evaluator', () => {
  const mission = {
    initialState: { A: 'FF', B: '01' },
    expectedState: { A: '00', FLAGS: { CY: 1 } },
    constraints: { instruction_limit: 3 },
  }
  const success = evaluateSubmission('ADD B\nHLT', mission)
  assert.equal(success.ok, true)
  const wrong = evaluateSubmission('SUB B\nHLT', mission)
  assert.equal(wrong.ok, false)
  assert.ok(wrong.failures.some((failure) => failure.includes('A expected')))
})

test('stops runaway programs with an explicit error', () => {
  const machine = Machine.fromSource('HERE: JMP HERE', {})
  machine.run(50)
  assert.match(machine.error, /infinite loop/)
})
