import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { getDashboard, recordAttempt } from '@/api/client'
import { buildLocalDashboard } from '@/lib/localProgress'

const AppContext = createContext(null)

export function AppProvider({ children }) {
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [notice, setNotice] = useState(null)

  const refreshDashboard = useCallback(async () => {
    setLoading(true)
    const result = await getDashboard()
    setDashboard(result.data || buildLocalDashboard())
    setOffline(result.offline)
    setLoading(false)
    return result
  }, [])

  useEffect(() => {
    refreshDashboard()
  }, [refreshDashboard])

  const recordCompletion = useCallback(async (payload) => {
    const result = await recordAttempt(payload)
    const data = result.data
    if (data?.dashboard) setDashboard(data.dashboard)
    else await refreshDashboard()
    if (data?.profile) {
      setDashboard((current) => ({
        ...(current || {}),
        profile: data.profile,
      }))
    }
    setOffline(result.offline)

    if (data?.newly_unlocked?.length) {
      setNotice({
        title: data.newly_unlocked.length === 1 ? 'Achievement unlocked' : 'Achievements unlocked',
        detail: data.newly_unlocked.map((item) => item.name).join(', '),
      })
    } else if (data?.xp_awarded) {
      setNotice({ title: `+${data.xp_awarded} XP`, detail: 'Progress saved.' })
    }

    return data
  }, [refreshDashboard])

  const value = {
    dashboard,
    profile: dashboard?.profile || null,
    loading,
    offline,
    notice,
    dismissNotice: () => setNotice(null),
    refreshDashboard,
    recordCompletion,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}
