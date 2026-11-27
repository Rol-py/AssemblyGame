import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, Terminal } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { NAV_ITEMS } from '@/config/navigation'
import { useApp } from '@/state/AppContext'
import { NoticeBanner, OfflineBanner } from '@/components/ui'
import AudioControls from '@/components/layout/AudioControls'

function Brand() {
  return (
    <Link to="/" className="brand">
      <div className="brand-mark">85</div>
      <div>
        <div className="brand-name">8085 ASSEMBLY ARENA</div>
        <div className="brand-sub">engineering simulator</div>
      </div>
    </Link>
  )
}

export default function AppShell({ children }) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const location = useLocation()
  const { profile, offline, notice, dismissNotice } = useApp()

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname])

  const current = NAV_ITEMS.find((item) =>
    item.end ? location.pathname === item.path : location.pathname.startsWith(item.path),
  ) || NAV_ITEMS[0]

  const mobileItems = [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[3], NAV_ITEMS[4]]

  return (
    <div className="app-shell">
      {drawerOpen && (
        <div className="sidebar-backdrop" onClick={() => setDrawerOpen(false)} />
      )}

      <aside className={`sidebar ${drawerOpen ? 'open' : ''}`}>
        <Brand />
        <div className="nav-label">Training Systems</div>
        <nav className="nav-list">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <item.icon size={17} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-footer-label">Session</div>
          <div className="sidebar-footer-value">LOCAL GUEST · NO ACCOUNT</div>
          <div className="sidebar-footer-value" style={{ marginTop: 4, color: 'var(--gold)' }}>
            {profile ? `LV ${profile.level} · ${profile.xp} XP` : 'INITIALIZING...'}
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-title">
            <button
              className="btn btn-ghost btn-icon mobile-topbar-button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <Terminal size={16} style={{ color: 'var(--crimson)' }} />
            <div style={{ minWidth: 0 }}>
              <div className="topbar-kicker">Current module</div>
              <div className="topbar-name">{current.label}</div>
            </div>
          </div>
          <div className="topbar-actions">
            <AudioControls compact />
            <span className="xp-chip">{profile ? `${profile.xp} XP` : '-- XP'}</span>
            <span className="level-chip">
              <span>LV</span>
              {profile ? profile.level : '--'}
            </span>
          </div>
        </header>

        <main className="page">
          <OfflineBanner offline={offline} />
          <NoticeBanner notice={notice} onDismiss={dismissNotice} />
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {mobileItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.end}
            className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
          >
            <item.icon size={17} />
            {item.short || item.label.split(' ')[0]}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
