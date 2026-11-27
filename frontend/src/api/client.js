import { CONTENT, filterByParams } from '@/lib/content'
import {
  applyLocalAttempt,
  buildLocalDashboard,
  getProfileKey,
} from '@/lib/localProgress'

const configuredBase = import.meta.env.VITE_API_BASE_URL
const API_BASE = (configuredBase && configuredBase.trim()) || '/api'

const FALLBACK_STAGES = [
  { stage: 1, label: 'Instruction Identification' },
  { stage: 2, label: 'Find the Culprit' },
  { stage: 3, label: 'Predict the Processor' },
  { stage: 4, label: 'Execution Detective' },
  { stage: 5, label: 'Master Detective' },
]

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-Profile-Key': getProfileKey(),
      ...(options.headers || {}),
    },
    ...options,
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      message = body.detail || body.error || message
    } catch {
      // Keep the generic message when the error body is not JSON.
    }
    throw new Error(message)
  }

  return response.json()
}

function buildQuery(params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value)
  })
  const serialized = query.toString()
  return serialized ? `?${serialized}` : ''
}

// Offline tile configuration metadata is derived from the same instruction
// content that seeds Django. It describes the UI only; assembly and validation
// always come from the authoritative emulator API.
function buildFallbackSchemas() {
  const registerChoices = ['A', 'B', 'C', 'D', 'E', 'H', 'L', 'M']
  const schemas = {}

  CONTENT.instructions.forEach((item) => {
    const syntax = String(item.syntax || '').trim()
    if (!syntax) return
    const tokens = syntax.split(/\s+/)
    const mnemonic = tokens.shift().toUpperCase()
    const operands = tokens.join(' ').split(',').map((part) => part.trim()).filter(Boolean)

    const fields = operands.map((token) => {
      const type = token.toLowerCase()
      if (type === 'r' || type === 'rd' || type === 'rs' || type === 'src' || type === 'dst') {
        return { kind: 'select', type: 'r', label: 'Register', choices: registerChoices }
      }
      if (type === 'rp') {
        let choices = ['B', 'D', 'H', 'SP']
        if (['LDAX', 'STAX'].includes(mnemonic)) choices = ['B', 'D']
        if (['PUSH', 'POP'].includes(mnemonic)) choices = ['B', 'D', 'H', 'PSW']
        return { kind: 'select', type: 'rp', label: 'Register pair', choices }
      }
      if (type === 'n') {
        return {
          kind: 'select',
          type: 'n',
          label: 'Restart',
          choices: ['0', '1', '2', '3', '4', '5', '6', '7'],
        }
      }
      const bits = ['d8', 'port'].includes(type) ? 8 : 16
      return {
        kind: 'number',
        type,
        label: type === 'addr' ? 'Address' : `${bits}-bit value`,
        bits,
        min: 0,
        max: (1 << bits) - 1,
      }
    })

    const sizeMatch = String(item.byte_count || '').match(/\d+/)
    const cycleMatch = String(item.cycle_count || '').match(/\d+/)
    schemas[mnemonic] = {
      mnemonic,
      operands: fields,
      size: sizeMatch ? Number(sizeMatch[0]) : 1,
      cycles: cycleMatch ? Number(cycleMatch[0]) : 4,
      note: item.description || '',
    }
  })

  return schemas
}

export async function getInstructionList(params = {}) {
  try {
    return { data: await request(`/content/instructions/${buildQuery(params)}`), offline: false }
  } catch {
    return { data: filterByParams(CONTENT.instructions, params), offline: true }
  }
}

export async function getInstructionDetail(code) {
  try {
    return { data: await request(`/content/instructions/${encodeURIComponent(code)}/`), offline: false }
  } catch {
    return {
      data: CONTENT.instructions.find((item) => item.code === code) || null,
      offline: true,
    }
  }
}

export async function getInstructionSchemas() {
  try {
    const response = await request('/emulator/instruction-schemas/')
    return { data: response.schemas || {}, supported: response.supportedMnemonics || [], offline: false }
  } catch {
    const schemas = buildFallbackSchemas()
    return { data: schemas, supported: Object.keys(schemas), offline: true }
  }
}

export async function validateInstruction(source) {
  return action('/emulator/instruction/', { source })
}

export async function getExerciseList(params = {}) {
  try {
    return { data: await request(`/content/exercises/${buildQuery(params)}`), offline: false }
  } catch {
    return { data: filterByParams(CONTENT.exercises, params), offline: true }
  }
}

export async function getChallengeList(params = {}) {
  try {
    return { data: await request(`/content/challenges/${buildQuery(params)}`), offline: false }
  } catch {
    return { data: filterByParams(CONTENT.challenges, params), offline: true }
  }
}

export async function getAchievementList() {
  try {
    return { data: await request('/content/achievements/'), offline: false }
  } catch {
    return { data: CONTENT.achievements, offline: true }
  }
}

export async function getDetectiveCases(params = {}) {
  try {
    return { data: await request(`/content/detective/cases/${buildQuery(params)}`), offline: false }
  } catch {
    return { data: filterByParams(CONTENT.detectiveCases, params), offline: true }
  }
}

export async function getDetectiveStages() {
  try {
    const response = await request('/content/detective/stages/')
    return { data: response.stages || FALLBACK_STAGES, offline: false }
  } catch {
    return { data: FALLBACK_STAGES, offline: true }
  }
}

export async function checkDetectiveCase(slug, payload) {
  return action(`/content/detective/cases/${encodeURIComponent(slug)}/check/`, payload)
}

export async function getDashboard() {
  try {
    return {
      data: await request(`/progress/dashboard/${buildQuery({ key: getProfileKey() })}`),
      offline: false,
    }
  } catch {
    return { data: buildLocalDashboard(), offline: true }
  }
}

export async function updateProfile(displayName) {
  try {
    return await request(
      `/progress/profile/${buildQuery({ key: getProfileKey() })}`,
      { method: 'PATCH', body: JSON.stringify({ display_name: displayName }) },
    )
  } catch {
    return null
  }
}

function action(path, body) {
  return request(path, {
    method: 'POST',
    body: JSON.stringify(body || {}),
  })
}

export async function getQuestionList(params = {}) {
  try {
    return { data: await request(`/content/questions/${buildQuery(params)}`), offline: false }
  } catch {
    return { data: filterByParams(CONTENT.questions, params), offline: true }
  }
}

export async function checkQuestion(slug, payload) {
  return action(`/content/questions/${encodeURIComponent(slug)}/check/`, payload)
}

export async function assembleProgram(payload) {
  return action('/emulator/assemble/', payload)
}

export async function executeProgram(payload) {
  return action('/emulator/execute/', payload)
}

export async function stepEmulator(payload) {
  return action('/emulator/step/', payload)
}

export async function inspectMemory(payload) {
  return action('/emulator/memory/', payload)
}

export async function validateSubmission(payload) {
  return action('/emulator/validate/', payload)
}

export async function recordAttempt(payload) {
  const body = {
    content_type: payload.contentType,
    content_id: Number(payload.contentId),
    status: payload.status,
    score: payload.score || 0,
    time_taken_seconds: payload.timeTakenSeconds ?? null,
    bonus_xp: payload.bonusXp ?? payload.bonus_xp ?? 0,
    metadata: {
      mode: '',
      title: '',
      ...(payload.metadata || {}),
    },
  }

  try {
    return {
      data: await request(`/progress/attempts/${buildQuery({ key: getProfileKey() })}`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
      offline: false,
    }
  } catch {
    return { data: applyLocalAttempt(payload), offline: true }
  }
}
