import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, FileUp, Trash2, Upload, AlertTriangle, Library, Eye } from 'lucide-react'
import {
  clearImportedDrafts,
  clearQuestionBank,
  detectDuplicates,
  getImportedMissions,
  loadQuestionBank,
  parseQuestionFile,
  publishQuestions,
  removeImportedMission,
  saveQuestionBank,
} from '../game/questionBank.js'
import { useAudio } from '../state/AudioContext.jsx'

function fileLabel(name) {
  return String(name || '').toLowerCase()
}

export default function QuestionBankScreen({ onBack }) {
  const audio = useAudio()
  const inputRef = useRef(null)
  const [bank, setBank] = useState(() => loadQuestionBank())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState({})

  const imported = bank.imported || []
  const published = useMemo(() => (bank.missions || []).filter((m) => m.reviewStatus === 'published'), [bank.missions])

  const selectedIds = useMemo(() => Object.keys(selected).filter((id) => selected[id]), [selected])
  const selectedQuestions = useMemo(() => imported.filter((q) => selected[q.id]), [imported, selected])

  const refresh = (nextBank) => {
    setBank(nextBank)
    const nextSelected = {}
    ;(nextBank.imported || []).forEach((q) => { if (selected[q.id]) nextSelected[q.id] = true })
    setSelected(nextSelected)
  }

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || [])
    if (!files.length) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const all = []
      for (const file of files) {
        const parsed = await parseQuestionFile(file)
        parsed.forEach((q) => all.push({ ...q, sourceFile: file.name }))
      }
      const withDupes = detectDuplicates([...(bank.imported || []), ...(bank.missions || [])], all)
      const next = { ...bank, imported: [...(bank.imported || []), ...withDupes] }
      saveQuestionBank(next)
      refresh(next)
      const dupes = withDupes.filter((q) => q.duplicateOf).length
      setNotice(`Imported ${withDupes.length} question${withDupes.length === 1 ? '' : 's'} from ${files.length} file${files.length === 1 ? '' : 's'}${dupes ? ` (${dupes} possible duplicates flagged)` : ''}.`)
      audio.playSfx('xp')
    } catch (err) {
      setError(err?.message || 'Failed to import file.')
      audio.playSfx('error')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const toggleAll = (checked) => {
    const next = {}
    imported.forEach((q) => { next[q.id] = checked })
    setSelected(next)
  }

  const publishSelected = () => {
    const questions = selectedQuestions.length ? selectedQuestions : imported
    if (!questions.length) return
    const result = publishQuestions(bank, questions)
    refresh(result.bank)
    setSelected({})
    setNotice(`Published ${result.added} mission${result.added === 1 ? '' : 's'}. Duplicates were skipped.`)
    audio.playSfx('success')
  }

  const removeDraft = (id) => {
    const next = { ...bank, imported: (bank.imported || []).filter((q) => q.id !== id) }
    saveQuestionBank(next)
    refresh(next)
  }

  const removePublished = (id) => {
    refresh(removeImportedMission(bank, id))
  }

  return (
    <main className="screen bank-screen">
      <header className="screen-header">
        <button type="button" className="icon-button" onClick={() => { audio.playSfx('click'); onBack() }} aria-label="Back">
          <ArrowLeft size={19} />
        </button>
        <div>
          <p className="eyebrow">MISSION MANAGEMENT</p>
          <h2>QUESTION BANK</h2>
        </div>
        <div className="header-actions">
          <span className="header-count">{published.length} LIVE</span>
        </div>
      </header>

      <section className="bank-panel">
        <div className="bank-panel-head">
          <div>
            <strong><FileUp size={15} /> Import Question Files</strong>
            <p>Upload Excel, Word, PDF, JSON, CSV, or text files. Extracted questions are reviewed before publishing.</p>
          </div>
          <button type="button" className="primary-button" onClick={() => inputRef.current?.click()} disabled={busy}>
            <Upload size={16} /> {busy ? 'IMPORTING...' : 'IMPORT'}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.docx,.pdf,.json,.csv,.txt"
            multiple
            className="sr-only"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>
        {error && <p className="bank-message error"><AlertTriangle size={14} /> {error}</p>}
        {notice && <p className="bank-message ok"><CheckCircle2 size={14} /> {notice}</p>}
        <div className="bank-stats">
          <span className="data-chip">DRAFTS <b>{imported.length}</b></span>
          <span className="data-chip">PUBLISHED <b>{published.length}</b></span>
          <span className="data-chip">SELECTED <b>{selectedIds.length}</b></span>
        </div>
      </section>

      <section className="bank-panel">
        <div className="bank-panel-head">
          <div>
            <strong><Eye size={15} /> Review Drafts</strong>
            <p>Review extracted questions before publishing them as playable missions.</p>
          </div>
          <div className="bank-inline-actions">
            <button type="button" className="secondary-button" onClick={() => toggleAll(selectedIds.length !== imported.length)} disabled={!imported.length}>
              {selectedIds.length === imported.length ? 'CLEAR' : 'SELECT ALL'}
            </button>
            <button type="button" className="primary-button" onClick={publishSelected} disabled={!imported.length}>
              PUBLISH
            </button>
          </div>
        </div>

        {imported.length === 0 ? (
          <p className="empty-note">No draft questions. Import a file to begin.</p>
        ) : (
          <div className="bank-list">
            {imported.map((q) => (
              <article key={q.id} className={`bank-item ${q.duplicateOf ? 'duplicate' : ''}`}>
                <label className="bank-item-select">
                  <input type="checkbox" checked={Boolean(selected[q.id])} onChange={(e) => setSelected((s) => ({ ...s, [q.id]: e.target.checked }))} />
                </label>
                <div className="bank-item-body">
                  <div className="bank-item-meta">
                    <span className="data-chip">#{q.number}</span>
                    {q.category && <span className="data-chip">{q.category}</span>}
                    {q.sourceFile && <span className="data-chip">{fileLabel(q.sourceFile)}</span>}
                    {q.duplicateOf && <span className="rule-chip">POSSIBLE DUPLICATE</span>}
                  </div>
                  <strong>{q.title || `Question ${q.number}`}</strong>
                  <p>{q.prompt}</p>
                  {q.objective && <p className="bank-item-sub"><span>OBJECTIVE</span> {q.objective}</p>}
                </div>
                <button type="button" className="line-action-btn danger" onClick={() => removeDraft(q.id)} aria-label="Remove draft">
                  <Trash2 size={14} />
                </button>
              </article>
            ))}
          </div>
        )}
        {imported.length > 0 && (
          <div className="bank-footer-actions">
            <button type="button" className="ghost-button" onClick={() => refresh(clearImportedDrafts(bank))}>CLEAR DRAFTS</button>
          </div>
        )}
      </section>

      <section className="bank-panel">
        <div className="bank-panel-head">
          <div>
            <strong><Library size={15} /> Published Missions</strong>
            <p>Published questions become playable missions in the Question Bank mode.</p>
          </div>
          {published.length > 0 && (
            <button type="button" className="ghost-button" onClick={() => { if (window.confirm('Clear all imported drafts and published missions?')) { refresh(clearQuestionBank()); setSelected({}) } }}>
              CLEAR ALL
            </button>
          )}
        </div>
        {published.length === 0 ? (
          <p className="empty-note">No published imported missions yet.</p>
        ) : (
          <div className="bank-list">
            {published.map((m) => (
              <article key={m.id} className="bank-item published">
                <div className="bank-item-body">
                  <div className="bank-item-meta">
                    <span className="data-chip">#{m.sourceNumber || '—'}</span>
                    <span className="data-chip">{m.category || 'Imported'}</span>
                  </div>
                  <strong>{m.title}</strong>
                  <p>{m.briefing}</p>
                </div>
                <button type="button" className="line-action-btn danger" onClick={() => removePublished(m.id)} aria-label="Remove mission">
                  <Trash2 size={14} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
