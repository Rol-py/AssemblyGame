import {
  Activity,
  Award,
  Flame,
  Gauge,
  Target,
  Trophy,
  Zap,
} from 'lucide-react'
import { useApp } from '@/state/AppContext'
import {
  Badge,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
  ProgressBar,
  SectionHeader,
  StatCard,
} from '@/components/ui'
import { AchievementCard } from '@/components/game'

const MODE_LABELS = {
  mnemonic: 'Mnemonic Training',
  gamemode: 'GameMode',
  detective: 'Instruction Detective',
  execution: 'Execution Lab',
  challenge: 'Challenge Arena',
  boss: 'Boss Challenges',
}

export default function Progress() {
  const { dashboard, profile, loading } = useApp()

  if (loading || !dashboard) return <LoadingState label="Loading progression report..." />

  const stats = dashboard.stats || {}
  const modeStats = dashboard.mode_stats || []
  const achievements = dashboard.achievements || []
  const recent = dashboard.recent_activity || []

  return (
    <div>
      <PageHeader
        eyebrow="Player progression"
        title="Progress Report"
        description="Experience, streaks, activity history, and achievement status for this guest profile."
      />

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <StatCard icon={Zap} label="Total XP" value={profile?.xp || 0} note="Lifetime experience" />
        <StatCard icon={Gauge} label="Level" value={profile?.level || 1} note={`${profile?.current_level_xp || 0} / ${profile?.next_level_xp || 100} XP in level`} />
        <StatCard icon={Flame} label="Current streak" value={profile?.streak || 0} note={`Best: ${profile?.longest_streak || 0} days`} />
        <StatCard icon={Trophy} label="Achievements" value={`${stats.achievements_unlocked || 0}/${stats.achievements_total || 0}`} note="Unlocked milestones" />
      </div>

      <div className="split">
        <div>
          <Panel>
            <PanelHeader icon={Target} title="Level progression" />
            <div className="panel-body">
              <ProgressBar value={profile?.level_progress_percent || 0} />
              <div className="progress-meta">
                <span>Level {profile?.level || 1}</span>
                <span>{profile?.next_level_xp || 100} XP required for next level</span>
              </div>
            </div>
          </Panel>

          <SectionHeader icon={Gauge} title="Mode completion" hint="Exercises and challenges completed by module" />
          <Panel>
            <div className="panel-body" style={{ display: 'grid', gap: 16 }}>
              {modeStats.map((item) => {
                const percent = item.total ? (item.completed / item.total) * 100 : 0
                return (
                  <div key={item.mode}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 7 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>{MODE_LABELS[item.mode] || item.mode}</span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--text-3)' }}>
                        {item.completed}/{item.total}
                      </span>
                    </div>
                    <ProgressBar value={percent} animated={false} />
                  </div>
                )
              })}
            </div>
          </Panel>

          <SectionHeader icon={Activity} title="Activity log" hint="Most recent six events" />
          <Panel>
            {recent.length ? (
              <div className="list">
                {recent.map((item) => (
                  <div className="list-row" key={`${item.id}-${item.completed_at}`}>
                    <div className="list-row-main">
                      <div className="list-row-title">{item.title}</div>
                      <div className="list-row-sub">
                        {item.mode || item.content_type} · {new Date(item.completed_at).toLocaleString()}
                      </div>
                    </div>
                    <div className="list-row-side">
                      <Badge tone={item.status === 'completed' ? 'success' : ''}>
                        {item.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <div className="empty-icon"><Activity size={20} /></div>
                <div className="empty-title">No activity recorded</div>
                <div className="empty-text">Complete an exercise to start your training log.</div>
              </div>
            )}
          </Panel>
        </div>

        <div>
          <SectionHeader icon={Award} title="Achievements" hint="Milestones across all modes" />
          <div className="grid" style={{ gap: 12 }}>
            {achievements.map((achievement) => (
              <AchievementCard achievement={achievement} key={achievement.code} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
