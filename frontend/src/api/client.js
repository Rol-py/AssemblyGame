import { CONTENT, filterByParams } from '@/lib/content'
import {
  applyLocalAttempt,
  buildLocalDashboard,
  getProfileKey,
} from '@/lib/localProgress'

const configuredBase = import.meta.env.VITE_API_BASE_URL
const API_BASE = (configuredBase && configuredBase.trim()) || '/api'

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
    return { data: [], offline: true }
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
    metadata: {
      mode: payload.metadata?.mode || '',
      title: payload.metadata?.title || '',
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
