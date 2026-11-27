import instructions from '@content-data/instructions.json'
import exercises from '@content-data/exercises.json'
import challenges from '@content-data/challenges.json'
import achievements from '@content-data/achievements.json'

// The seed command inserts content in file order, so the fallback snapshot uses
// the same 1-based ids as the database. Answers and explanations stay on the
// server so the bundled client cannot reveal them before a submission.
const withoutAnswers = ({ answer, explanation, ...item }) => item
const withIds = (items) => items.map((item, index) => ({
  ...withoutAnswers(item),
  id: index + 1,
}))

export const CONTENT = {
  instructions: withIds(instructions),
  exercises: withIds(exercises),
  challenges: withIds(challenges),
  achievements: withIds(achievements),
}

export function filterByParams(items, params = {}) {
  let result = [...items]
  const { search, category, mode, difficulty, daily } = params

  if (search) {
    const needle = String(search).toLowerCase()
    result = result.filter((item) =>
      [item.code, item.name, item.description, item.syntax, item.title]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle)),
    )
  }
  if (category) result = result.filter((item) => item.category === category)
  if (mode) result = result.filter((item) => item.mode === mode)
  if (difficulty) result = result.filter((item) => item.difficulty === difficulty)
  if (daily === 'true' || daily === true) result = result.filter((item) => item.is_daily)

  return result
}

export function findBySlug(items, slug) {
  return items.find((item) => item.slug === slug) || null
}
