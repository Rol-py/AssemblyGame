import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import instructions from '../data/instructions.json'

const CATEGORIES = ['ALL', 'DATA TRANSFER', 'ARITHMETIC', 'LOGICAL', 'BRANCHING', 'STACK']

export default function ReferenceSheet({ onClose }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [selected, setSelected] = useState(null)

  const results = useMemo(() => {
    const needle = query.trim().toUpperCase()
    return instructions.filter((item) => {
      const matchesCategory = category === 'ALL' ||
        String(item.category || '').toUpperCase().includes(category)
      const matchesQuery = !needle ||
        String(item.code).includes(needle) ||
        String(item.name || '').toUpperCase().includes(needle) ||
        String(item.description || '').toUpperCase().includes(needle)
      return matchesCategory && matchesQuery
    })
  }, [query, category])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="reference-sheet" onClick={(event) => event.stopPropagation()}>
        <header className="sheet-header">
          <div>
            <p className="eyebrow">INSTRUCTION REFERENCE</p>
            <h3>8085 OPCODES</h3>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close reference">
            <X size={18} />
          </button>
        </header>
        <label className="search-box">
          <Search size={16} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search mnemonic or effect"
            spellCheck="false"
          />
        </label>
        <div className="category-row">
          {CATEGORIES.map((item) => (
            <button
              type="button"
              key={item}
              className={category === item ? 'active' : ''}
              onClick={() => setCategory(item)}
            >
              {item === 'DATA TRANSFER' ? 'DATA' : item === 'ARITHMETIC' ? 'ARITH' : item}
            </button>
          ))}
        </div>
        <div className="reference-list">
          {results.slice(0, 40).map((item) => (
            <button
              type="button"
              key={item.code}
              className={`reference-item ${selected === item.code ? 'active' : ''}`}
              onClick={() => setSelected(selected === item.code ? null : item.code)}
            >
              <span className="ref-code">{item.code}</span>
              <span className="ref-name">{item.name}</span>
              <code>{item.syntax}</code>
              {selected === item.code && (
                <span className="ref-detail">
                  {item.description}
                  <small>{item.operands}</small>
                  <small>FLAGS: {(item.flags_affected || []).join(', ')}</small>
                </span>
              )}
            </button>
          ))}
          {!results.length && <p className="empty-note">No instructions match that search.</p>}
        </div>
      </section>
    </div>
  )
}
