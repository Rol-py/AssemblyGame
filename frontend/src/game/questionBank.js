const STORAGE_KEY = 'assembly-arena.question-bank.v1'

function uid() {
  return `qb-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function normalizeText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function slugify(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || uid()
}

function hashQuestion(text) {
  return normalizeText(text).toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function loadQuestionBank() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { imported: [], missions: [], publishedAt: null }
    const parsed = JSON.parse(raw)
    return {
      imported: Array.isArray(parsed.imported) ? parsed.imported : [],
      missions: Array.isArray(parsed.missions) ? parsed.missions : [],
      publishedAt: parsed.publishedAt || null,
    }
  } catch {
    return { imported: [], missions: [], publishedAt: null }
  }
}

export function saveQuestionBank(bank) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(bank))
  return bank
}

export function clearImportedDrafts(bank) {
  const next = { ...bank, imported: [] }
  saveQuestionBank(next)
  return next
}

function detectDifficulty(text) {
  const t = normalizeText(text).toLowerCase()
  if (/(advanced|complex|boss|hard|optimi[sz]e|16-bit|subroutine|stack|interrupt)/.test(t)) return 3
  if (/(intermediate|loop|flag|memory|address|pointer|compare|branch)/.test(t)) return 2
  return 1
}

function detectCategory(text, fallback = 'Imported') {
  const t = normalizeText(text).toLowerCase()
  if (/(memory|address|lda|sta|lhld|shld|ldax|stax|pointer)/.test(t)) return 'Memory'
  if (/(loop|jump|branch|flag|carry|zero|compare|jnz|jz|jc|jnc)/.test(t)) return 'Logic & Branching'
  if (/(add|sub|inr|dcr|daa|dad|arithmetic)/.test(t)) return 'Arithmetic'
  if (/(and|or|xor|rotate|rlc|rrc|ral|rar|mask)/.test(t)) return 'Logic'
  if (/(stack|push|pop|call|ret|subroutine)/.test(t)) return 'Stack & Subroutines'
  return fallback || 'Imported'
}

function parseHexBytes(text) {
  const matches = String(text || '').match(/\b[0-9A-F]{2,4}H\b/gi) || []
  return matches.map((m) => m.toUpperCase())
}

function buildMissionFromQuestion(q, index) {
  const number = q.number || index + 1
  const prompt = normalizeText(q.prompt || q.question || q.text)
  const title = normalizeText(q.title) || `Imported Mission ${number}`
  const category = normalizeText(q.category) || detectCategory(prompt)
  const difficulty = q.difficulty || detectDifficulty(prompt)
  const hexes = parseHexBytes(prompt)
  const objective = normalizeText(q.objective) || `Solve mission ${number}: ${prompt.slice(0, 90)}${prompt.length > 90 ? '…' : ''}`
  const instructionLimit = q.instructionLimit || (difficulty >= 3 ? 8 : difficulty === 2 ? 6 : 5)
  const xp = q.xp || (difficulty >= 3 ? 60 : difficulty === 2 ? 45 : 35)

  // Try to build a simple executable expected state if the prompt gives obvious register/value hints.
  const expectedState = q.expectedState && typeof q.expectedState === 'object' ? q.expectedState : {}
  const initialState = q.initialState && typeof q.initialState === 'object' ? q.initialState : {}
  const constraints = { instructionLimit, ...(q.constraints || {}) }

  // Heuristic: if prompt says "A = XXH", use as expected; "A=XXH initially" as initial.
  const assignRe = /\b([ABCDEHL]|SP|PC)\s*=\s*([0-9A-F]{2,4}H?)\b/gi
  let m
  while ((m = assignRe.exec(prompt)) !== null) {
    const reg = m[1].toUpperCase()
    const val = m[2].toUpperCase().endsWith('H') ? m[2].toUpperCase() : `${m[2].toUpperCase()}H`
    const before = prompt.slice(Math.max(0, m.index - 30), m.index).toLowerCase()
    if (/(initial|start|given|assume|loaded|with)/.test(before) && !initialState[reg]) {
      initialState[reg] = val.replace(/H$/i, '')
    } else if (!expectedState[reg]) {
      expectedState[reg] = val.replace(/H$/i, '')
    }
  }

  // If no executable expected state, make it a completion mission with a self-check marker.
  // We still make it playable by requiring HLT and providing a clear objective.
  const hasExecutableCheck = Object.keys(expectedState).length > 0 || Boolean(q.solution)

  return {
    id: q.id || `imported-${slugify(title)}-${number}`,
    mode: 'imported',
    title,
    chapter: `QUESTION BANK // ${category.toUpperCase()}`,
    briefing: prompt,
    objective,
    initialState,
    expectedState,
    constraints,
    hints: Array.isArray(q.hints) ? q.hints.filter(Boolean) : [],
    xp,
    difficulty,
    starter: q.starter || '; Write your program below\n',
    sourceFile: q.sourceFile || '',
    sourceNumber: number,
    category,
    imported: true,
    reviewStatus: q.reviewStatus || 'draft',
    solution: q.solution || '',
    hasExecutableCheck,
    raw: q,
  }
}

export function extractQuestionsFromRows(rows, sourceFile = '') {
  const questions = []
  const header = rows[0]?.map((c) => normalizeText(c).toLowerCase()) || []
  const hasHeader = header.some((h) => /question|prompt|statement|title|objective|number|no\b|#/.test(h))

  const colIndex = (...names) => header.findIndex((h) => names.some((n) => h.includes(n)))
  const idx = {
    number: colIndex('number', 'no', '#', 'id'),
    prompt: colIndex('question', 'prompt', 'statement', 'problem', 'task'),
    title: colIndex('title', 'name'),
    category: colIndex('category', 'topic', 'chapter', 'unit'),
    difficulty: colIndex('difficulty', 'level'),
    objective: colIndex('objective', 'expected', 'goal'),
    hint: colIndex('hint'),
    solution: colIndex('solution', 'answer', 'code'),
    initial: colIndex('initial', 'start state'),
    expected: colIndex('expected state', 'result state'),
    limit: colIndex('limit', 'max instruction'),
  }

  const dataRows = hasHeader ? rows.slice(1) : rows
  dataRows.forEach((row, i) => {
    const cells = row.map((c) => normalizeText(c))
    if (cells.every((c) => !c)) return
    const prompt = (idx.prompt >= 0 ? cells[idx.prompt] : '') || cells.find((c) => c.length > 15) || cells.join(' - ')
    if (!prompt || prompt.length < 3) return
    const numberRaw = idx.number >= 0 ? cells[idx.number] : ''
    const number = parseInt(numberRaw, 10) || i + 1
    questions.push({
      id: uid(),
      number,
      prompt,
      title: (idx.title >= 0 ? cells[idx.title] : '') || `Question ${number}`,
      category: idx.category >= 0 ? cells[idx.category] : '',
      difficulty: idx.difficulty >= 0 ? (parseInt(cells[idx.difficulty], 10) || detectDifficulty(prompt)) : detectDifficulty(prompt),
      objective: idx.objective >= 0 ? cells[idx.objective] : '',
      hints: idx.hint >= 0 && cells[idx.hint] ? [cells[idx.hint]] : [],
      solution: idx.solution >= 0 ? cells[idx.solution] : '',
      instructionLimit: idx.limit >= 0 ? parseInt(cells[idx.limit], 10) || undefined : undefined,
      sourceFile,
      reviewStatus: 'draft',
    })
  })
  return questions
}

export function extractQuestionsFromText(text, sourceFile = '') {
  const normalized = String(text || '').replace(/\r\n/g, '\n')
  const lines = normalized.split('\n').map((l) => l.trim()).filter(Boolean)
  const questions = []
  let current = null

  const flush = () => {
    if (current && normalizeText(current.prompt).length >= 3) {
      current.number = current.number || questions.length + 1
      current.title = current.title || `Question ${current.number}`
      current.category = current.category || detectCategory(current.prompt)
      current.difficulty = current.difficulty || detectDifficulty(current.prompt)
      questions.push(current)
    }
    current = null
  }

  for (const line of lines) {
    const m = line.match(/^(?:Q(?:uestion)?\s*)?(\d{1,4})[\).:\-]\s*(.+)$/i)
    if (m) {
      flush()
      current = { id: uid(), number: parseInt(m[1], 10), prompt: m[2].trim(), title: `Question ${m[1]}`, hints: [], sourceFile, reviewStatus: 'draft' }
      continue
    }
    if (/^(category|topic|chapter)\s*:/i.test(line) && current) {
      current.category = line.split(':').slice(1).join(':').trim()
      continue
    }
    if (/^(objective|expected|goal)\s*:/i.test(line) && current) {
      current.objective = line.split(':').slice(1).join(':').trim()
      continue
    }
    if (/^(hint)\s*:/i.test(line) && current) {
      current.hints = [...(current.hints || []), line.split(':').slice(1).join(':').trim()]
      continue
    }
    if (/^(answer|solution)\s*:/i.test(line) && current) {
      current.solution = line.split(':').slice(1).join(':').trim()
      continue
    }
    if (current) {
      current.prompt = `${current.prompt} ${line}`.trim()
    } else if (line.length > 20) {
      current = { id: uid(), number: questions.length + 1, prompt: line, title: `Question ${questions.length + 1}`, hints: [], sourceFile, reviewStatus: 'draft' }
    }
  }
  flush()

  if (questions.length === 0 && normalizeText(text).length > 10) {
    // Fallback: split by blank lines or treat whole as one.
    const blocks = normalized.split(/\n\s*\n/).map((b) => normalizeText(b)).filter((b) => b.length > 10)
    blocks.forEach((block, i) => {
      questions.push({ id: uid(), number: i + 1, prompt: block, title: `Question ${i + 1}`, category: detectCategory(block), difficulty: detectDifficulty(block), hints: [], sourceFile, reviewStatus: 'draft' })
    })
  }
  return questions
}

export async function parseQuestionFile(file) {
  const name = file.name || 'upload'
  const lower = name.toLowerCase()
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const XLSX = await import('xlsx')
    const buffer = await file.arrayBuffer()
    const workbook = XLSX.read(buffer, { type: 'array' })
    const all = []
    workbook.SheetNames.forEach((sheetName) => {
      const sheet = workbook.Sheets[sheetName]
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' })
      all.push(...extractQuestionsFromRows(rows, name).map((q) => ({ ...q, category: q.category || sheetName })))
    })
    return all
  }
  if (lower.endsWith('.docx')) {
    const mammoth = await import('mammoth/mammoth.browser')
    const buffer = await file.arrayBuffer()
    const result = await mammoth.extractRawText({ arrayBuffer: buffer })
    return extractQuestionsFromText(result.value || '', name)
  }
  if (lower.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist')
    try {
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    } catch {
      // fallback: let pdfjs try without explicit worker
    }
    const buffer = await file.arrayBuffer()
    const doc = await pdfjs.getDocument({ data: buffer }).promise
    let text = ''
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum)
      const content = await page.getTextContent()
      let lastY = null
      let line = ''
      const lines = []
      for (const item of content.items) {
        const str = String(item.str || '')
        if (!str) continue
        const y = Array.isArray(item.transform) ? item.transform[5] : null
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
          if (line.trim()) lines.push(line.trim())
          line = str
        } else if (item.hasEOL) {
          line += (line && !line.endsWith(' ') ? ' ' : '') + str
          if (line.trim()) lines.push(line.trim())
          line = ''
        } else {
          line += (line && !line.endsWith(' ') ? ' ' : '') + str
        }
        if (y !== null) lastY = y
      }
      if (line.trim()) lines.push(line.trim())
      text += lines.join('\n') + '\n'
    }
    return extractQuestionsFromText(text, name)
  }
  if (lower.endsWith('.json')) {
    const text = await file.text()
    const parsed = JSON.parse(text)
    const arr = Array.isArray(parsed) ? parsed : [parsed]
    return arr.map((q, i) => ({
      id: uid(),
      number: q.number || i + 1,
      prompt: normalizeText(q.prompt || q.question || q.briefing || q.text),
      title: normalizeText(q.title) || `Question ${q.number || i + 1}`,
      category: normalizeText(q.category || q.chapter || ''),
      difficulty: q.difficulty || detectDifficulty(q.prompt || q.question || ''),
      objective: normalizeText(q.objective || ''),
      hints: Array.isArray(q.hints) ? q.hints : [],
      solution: q.solution || '',
      initialState: q.initialState || q.initial_state || {},
      expectedState: q.expectedState || q.expected_state || {},
      constraints: q.constraints || {},
      sourceFile: name,
      reviewStatus: 'draft',
    })).filter((q) => q.prompt)
  }
  // fallback: plain text/csv
  const text = await file.text()
  if (lower.endsWith('.csv')) {
    const rows = text.split(/\r?\n/).map((line) => line.split(',').map((c) => c.replace(/^"|"$/g, '').trim()))
    return extractQuestionsFromRows(rows, name)
  }
  return extractQuestionsFromText(text, name)
}

export function detectDuplicates(existingQuestions, incomingQuestions) {
  const seen = new Map()
  existingQuestions.forEach((q) => {
    const key = hashQuestion(q.prompt || q.question || q.briefing || q.text)
    if (key) seen.set(key, q)
  })
  return incomingQuestions.map((q) => {
    const key = hashQuestion(q.prompt)
    const dup = key ? seen.get(key) : null
    if (key && !dup) seen.set(key, q)
    return { ...q, duplicateOf: dup ? (dup.title || dup.prompt || dup.id) : null }
  })
}

export function publishQuestions(bank, questionsToPublish) {
  const existingMissions = Array.isArray(bank.missions) ? bank.missions : []
  const existingHashes = new Set(existingMissions.map((m) => hashQuestion(m.briefing || m.prompt || m.title)))
  const newMissions = []
  questionsToPublish.forEach((q, i) => {
    const mission = buildMissionFromQuestion(q, existingMissions.length + newMissions.length)
    const key = hashQuestion(mission.briefing)
    if (key && existingHashes.has(key)) return
    if (key) existingHashes.add(key)
    mission.reviewStatus = 'published'
    newMissions.push(mission)
  })
  const next = {
    ...bank,
    missions: [...existingMissions, ...newMissions],
    imported: (bank.imported || []).filter((q) => !questionsToPublish.some((p) => p.id === q.id)),
    publishedAt: Date.now(),
  }
  saveQuestionBank(next)
  return { bank: next, added: newMissions.length }
}

export function getImportedMissions() {
  return loadQuestionBank().missions.filter((m) => m && m.reviewStatus === 'published')
}

export function removeImportedMission(bank, missionId) {
  const next = { ...bank, missions: (bank.missions || []).filter((m) => m.id !== missionId) }
  saveQuestionBank(next)
  return next
}

export function clearQuestionBank() {
  const next = { imported: [], missions: [], publishedAt: null }
  saveQuestionBank(next)
  return next
}
