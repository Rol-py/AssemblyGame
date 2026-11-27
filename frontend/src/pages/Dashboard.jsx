import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  Award,
  Blocks,
  CalendarDays,
  ChevronRight,
  Clock3,
  Cpu,
  Flame,
  Search,
  Zap,
} from 'lucide-react'
import { MODE_CARDS, PRIMARY_MODE_CARDS } from '@/config/navigation'
import { useApp } from '@/state/AppContext'
import {
  Badge,
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Panel,
  PanelHeader,
  ProgressBar,
  SectionHeader,
  StatCard,
} from '@/components/ui'
import { AchievementCard, ModeCard } from '@/components/game'

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export default function Dashboard() {
  const { dashboard, profile, loading } = useApp()

  if (loading || !dashboard) return <LoadingState label="Booting arena systems..." />

  const stats = dashboard.stats || {}
  const achievements = dashboard.achievements || []
  const recent = dashboard.recent_activity || []
  const daily = dashboard.daily_challenges || []
  const modeStats = dashboard.mode_stats || []
  const modeProgress = (mode) =>
    modeStats.find((item) => item.mode === mode) || { completed: 0, total: 0 }

  return (
    <div>
      <PageHeader
        eyebrow="Primary console"
        title={`${greeting()}, ${profile?.display_name || 'Commander'}.`}
        description="Your 8085 workstation is online. Build real programs or investigate processor behaviour in the two primary games below."
        actions={
          <Link to="/gamemode">
            <Button variant="primary">
              <Blocks size={15} /> Enter GameMode
            </Button>
          </Link>
        }
      />

      <Panel style={{ marginBottom: 18 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(280px, 1.2fr) minmax(220px, 0.8fr)',
            gap: 24,
            padding: 22,
          }}
          className="dashboard-hero"
        >
          <div>
            <div className="eyebrow">Current learning level</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 8 }}>
              <span className="mono" style={{ fontSize: 42, fontWeight: 700 }}>
                {String(profile?.level || 1).padStart(2, '0')}
              </span>
              <span style={{ color: 'var(--text-2)', fontSize: 13 }}>
                {profile?.level >= 5 ? 'Systems Engineer' : profile?.level >= 3 ? 'Assembly Operator' : 'Trainee Programmer'}
              </span>
            </div>
            <ProgressBar value={profile?.level_progress_percent || 0} />
            <div className="progress-meta">
              <span>{profile?.current_level_xp || 0} / {profile?.next_level_xp || 100} XP to next level</span>
              <span>{profile?.xp || 0} total XP</span>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 10, alignContent: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--text-3)' }}>Daily streak</span>
              <span className="mono" style={{ color: 'var(--gold)' }}>
                {profile?.streak || 0} days
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--text-3)' }}>Activities completed</span>
              <span className="mono">{stats.completed_activities || 0}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: 'var(--text-3)' }}>Achievements</span>
              <span className="mono">
                {stats.achievements_unlocked || 0} / {stats.achievements_total || 0}
              </span>
            </div>
            <Link to="/progress">
              <Button variant="ghost" size="sm" style={{ width: '100%' }}>
                View progression report <ArrowRight size={13} />
              </Button>
            </Link>
          </div>
        </div>
      </Panel>

      <div className="grid grid-4" style={{ marginBottom: 8 }}>
        <StatCard icon={Zap} label="Total XP" value={profile?.xp || 0} note="Lifetime experience" />
        <StatCard
          icon={Blocks}
          label="GameMode"
          value={modeProgress('gamemode').completed}
          note={`${modeProgress('gamemode').total} missions available`}
        />
        <StatCard
          icon={Search}
          label="Detective cases"
          value={modeProgress('detective').completed}
          note={`${modeProgress('detective').total} cases available`}
        />
        <StatCard icon={Flame} label="Streak" value={profile?.streak || 0} note="Consecutive training days" />
      </div>

      <SectionHeader
        icon={Blocks}
        title="Primary games"
        hint="Construct programs or investigate the processor"
      />
      <div className="grid grid-2 primary-modes">
        {PRIMARY_MODE_CARDS.map((mode, index) => (
          <ModeCard
            key={mode.path}
            mode={mode}
            index={index}
            featured
            progress={modeProgress(mode.path === '/gamemode' ? 'gamemode' : 'detective')}
          />
        ))}
      </div>

      <SectionHeader
        icon={Cpu}
        title="Support systems"
        hint="Training, execution, competition, and reference tools"
      />
      <div className="grid grid-3">
        {MODE_CARDS.map((mode, index) => (
          <ModeCard key={mode.path} mode={mode} index={index} />
        ))}
      </div>

      <div className="split" style={{ marginTop: 30 }}>
        <div>
          <SectionHeader
            icon={CalendarDays}
            title="Daily challenges"
            hint="Fresh objectives for consistent practice"
            action={
              <Link to="/challenges">
                <Button variant="ghost" size="sm">
                  All challenges <ChevronRight size={13} />
                </Button>
              </Link>
            }
          />
          <Panel>
            {daily.length ? (
              <div className="list">
                {daily.map((challenge) => (
                  <Link
                    to="/challenges"
                    className="list-row"
                    key={challenge.slug || challenge.id}
                  >
                    <div className="list-row-main">
                      <div className="list-row-title">{challenge.title}</div>
                      <div className="list-row-sub">
                        <span className={`difficulty-dot difficulty-${challenge.difficulty}`} />
                        {challenge.difficulty} · {challenge.time_limit_seconds}s · {challenge.instruction_limit} instructions
                      </div>
                    </div>
                    <div className="list-row-side">
                      <Badge tone="gold">+{challenge.xp_reward} XP</Badge>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState title="No daily challenges" text="Daily objectives will appear here when seeded." />
            )}
          </Panel>

          <SectionHeader icon={Clock3} title="Recently attempted" hint="Your latest training activity" />
          <Panel>
            {recent.length ? (
              <div className="list">
                {recent.map((item) => (
                  <div className="list-row" key={`${item.content_type}-${item.content_id}-${item.completed_at}`}>
                    <div className="list-row-main">
                      <div className="list-row-title">{item.title}</div>
                      <div className="list-row-sub">
                        {item.status} · {item.mode || 'activity'} · {new Date(item.completed_at).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="list-row-side">
                      {item.status === 'completed' ? (
                        <Badge tone="success">Complete</Badge>
                      ) : (
                        <Badge>Attempted</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Activity}
                title="No activity yet"
                text="Complete your first exercise to start building your training history."
                action={
                  <Link to="/mnemonics">
                    <Button variant="primary" size="sm">Start training</Button>
                  </Link>
                }
              />
            )}
          </Panel>
        </div>

        <div>
          <SectionHeader icon={Award} title="Achievements" hint="Milestones and honors" />
          <div className="grid" style={{ gap: 12 }}>
            {achievements.slice(0, 4).map((achievement) => (
              <AchievementCard key={achievement.code} achievement={achievement} />
            ))}
          </div>
          <Link to="/progress" style={{ display: 'block', marginTop: 14 }}>
            <Button variant="ghost" style={{ width: '100%' }}>
              All achievements <ArrowRight size={14} />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
