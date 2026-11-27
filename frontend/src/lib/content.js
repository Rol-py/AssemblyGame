import instructions from '@content-data/instructions.json'
import exercises from '@content-data/exercises.json'
import challenges from '@content-data/challenges.json'
import achievements from '@content-data/achievements.json'
import questions from '@content-data/questions.json'
import detectiveCases from '@content-data/detective_cases.json'

// The seed command inserts content in file order, so the fallback snapshot uses
// the same 1-based ids as the database. Answers and explanations stay on the
// server so the bundled client cannot reveal them before a submission.
const withoutAnswers = ({ answer, explanation, ...item }) => item
const withoutDetectiveAnswers = ({
  answer,
  correction,
  culprit_line,
  expected_state,
  explanation,
  ...item
}) => item
const withIds = (items, transform = withoutAnswers) => items.map((item, index) => ({
  ...transform(item),
  id: index + 1,
}))

export const CONTENT = {
  instructions: withIds(instructions),
  exercises: withIds(exercises),
  challenges: withIds(challenges),
  achievements: withIds(achievements),
  questions: withIds(questions),
  detectiveCases: withIds(detectiveCases, withoutDetectiveAnswers),
}

export function filterByParams(items = [], params = {}) {
  let result = [...items]
  const { search, category, mode, difficulty, daily, stage } = params

  if (search) {
    const needle = String(search).toLowerCase()
    result = result.filter((item) =>
      [item.title, item.code, item.name, item.description, item.prompt, item.slug]
        .some((value) => String(value || '').toLowerCase().includes(needle)),
    )
  }
  if (category) result = result.filter((item) => item.category === category)
  if (mode) result = result.filter((item) => item.mode === mode)
  if (difficulty) result = result.filter((item) => item.difficulty === difficulty)
  if (stage) result = result.filter((item) => String(item.stage) === String(stage))
  if (daily) result = result.filter((item) => Boolean(item.is_daily))
  return result
}

export function findBySlug(items = [], slug) {
  return items.find((item) => item.slug === slug) || null
}
