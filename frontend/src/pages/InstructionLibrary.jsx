import { useEffect, useMemo, useState } from 'react'
import { BookOpen, Search, Terminal } from 'lucide-react'
import { getInstructionList } from '@/api/client'
import { useResource } from '@/api/useResource'
import {
  Badge,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
} from '@/components/ui'

const CATEGORIES = [
  'All',
  'Data Transfer',
  'Arithmetic',
  'Logical',
  'Branching',
  'Stack Operations',
  'I/O Operations',
  'Machine Control',
]

export default function InstructionLibrary() {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [activeCode, setActiveCode] = useState(null)

  const { data: instructions, loading, offline } = useResource(
    () => getInstructionList(),
    [],
  )

  const list = useMemo(() => instructions || [], [instructions])
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return list.filter((item) => {
      const matchesCategory = category === 'All' || item.category === category
      const matchesSearch = !needle || [item.code, item.name, item.description, item.syntax]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
      return matchesCategory && matchesSearch
    })
  }, [list, search, category])

  const selected = list.find((item) => item.code === activeCode) || filtered[0] || null

  useEffect(() => {
    if (filtered.length && !filtered.some((item) => item.code === activeCode)) {
      setActiveCode(filtered[0].code)
    }
  }, [filtered, activeCode])

  if (loading) return <LoadingState label="Loading instruction reference..." />

  return (
    <div>
      <PageHeader
        eyebrow="Reference system"
        title="Instruction Library"
        description="Searchable Intel 8085 reference with syntax, opcode, byte count, machine cycles, examples, and flag behavior."
        actions={
          <Badge tone={offline ? 'gold' : 'success'}>
            {list.length} instructions {offline ? '· offline' : '· API'}
          </Badge>
        }
      />

      <div className="filter-row" style={{ marginBottom: 14 }}>
        {CATEGORIES.map((item) => (
          <button
            type="button"
            key={item}
            className={`filter-chip ${category === item ? 'active' : ''}`}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="search-box" style={{ maxWidth: 420, marginBottom: 16 }}>
        <Search size={15} />
        <input
          className="search-input"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search mnemonic, description, or syntax..."
        />
      </div>

      <div className="split">
        <Panel>
          <PanelHeader
            icon={BookOpen}
            title="Instructions"
            action={<Badge>{filtered.length} results</Badge>}
          />
          {filtered.length ? (
            <div className="instruction-list">
              {filtered.map((item) => (
                <button
                  type="button"
                  key={item.code}
                  className={`instruction-item ${selected?.code === item.code ? 'active' : ''}`}
                  onClick={() => setActiveCode(item.code)}
                >
                  <div>
                    <div className="instruction-code">{item.code}</div>
                    <div className="instruction-cat">{item.category}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="instruction-cat">{item.byte_count}B · {item.cycle_count} cycles</div>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Search}
              title="No instructions found"
              text="Try a different mnemonic, category, or keyword."
            />
          )}
        </Panel>

        <Panel>
          <PanelHeader icon={Terminal} title={selected ? `${selected.code} — detail` : 'Detail'} />
          {selected ? (
            <div className="panel-body">
              <p className="muted" style={{ marginTop: 0 }}>{selected.description}</p>
              <div className="detail-grid">
                <div className="detail-field">
                  <div className="detail-label">Syntax</div>
                  <div className="detail-value">{selected.syntax}</div>
                </div>
                <div className="detail-field">
                  <div className="detail-label">Category</div>
                  <div className="detail-value">{selected.category}</div>
                </div>
                <div className="detail-field">
                  <div className="detail-label">Opcode</div>
                  <div className="detail-value">{selected.opcode || '--'}</div>
                </div>
                <div className="detail-field">
                  <div className="detail-label">Bytes / cycles</div>
                  <div className="detail-value">{selected.byte_count} / {selected.cycle_count}</div>
                </div>
              </div>
              <div className="detail-field" style={{ marginTop: 12 }}>
                <div className="detail-label">Operands</div>
                <div className="detail-value">{selected.operands || '--'}</div>
              </div>
              <div className="detail-field" style={{ marginTop: 12 }}>
                <div className="detail-label">Flags affected</div>
                <div className="card-meta" style={{ marginTop: 8 }}>
                  {(selected.flags_affected || []).map((flag) => (
                    <Badge key={flag} tone={flag === 'None' ? '' : 'crimson'}>{flag}</Badge>
                  ))}
                </div>
              </div>
              <div className="detail-field" style={{ marginTop: 12 }}>
                <div className="detail-label">Example</div>
                <div className="code-block" style={{ marginTop: 8 }}>{selected.example}</div>
                {selected.example_result && (
                  <div className="detail-value" style={{ marginTop: 8 }}>
                    <span className="text-crimson">Result:</span> {selected.example_result}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="Select an instruction"
              text="Choose a mnemonic from the list to inspect its full reference entry."
            />
          )}
        </Panel>
      </div>
    </div>
  )
}
