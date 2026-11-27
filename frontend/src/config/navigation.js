import {
  BookOpen,
  Bot,
  Boxes,
  Cpu,
  Dumbbell,
  Gauge,
  LayoutDashboard,
  ListTree,
  Swords,
  Trophy,
} from 'lucide-react'

export const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { path: '/mnemonics', label: 'Mnemonic Training', icon: Dumbbell },
  { path: '/builder', label: 'Assembly Builder', icon: Boxes },
  { path: '/challenges', label: 'Challenge Arena', icon: Swords },
  { path: '/execution-lab', label: 'Execution Lab', icon: Cpu },
  { path: '/bosses', label: 'Boss Challenges', icon: Trophy },
  { path: '/library', label: 'Instruction Library', icon: BookOpen },
  { path: '/progress', label: 'Progress', icon: Gauge },
]

export const MODE_CARDS = [
  {
    path: '/mnemonics',
    title: 'Mnemonic Training',
    description: 'Drill opcodes, flags, addressing modes, and instruction behavior.',
    icon: Dumbbell,
    tag: 'LEARN',
  },
  {
    path: '/builder',
    title: 'Assembly Builder',
    description: 'Compose programs from instruction blocks and verify final state.',
    icon: Boxes,
    tag: 'CONSTRUCT',
  },
  {
    path: '/challenges',
    title: 'Challenge Arena',
    description: 'Solve timed problems with strict instruction budgets.',
    icon: Swords,
    tag: 'COMPETE',
  },
  {
    path: '/execution-lab',
    title: 'Execution Lab',
    description: 'Step through machine state, flags, memory, and I/O output.',
    icon: Cpu,
    tag: 'OBSERVE',
  },
  {
    path: '/bosses',
    title: 'Boss Challenges',
    description: 'Advanced engineered problems with hard restrictions.',
    icon: Bot,
    tag: 'ELITE',
  },
  {
    path: '/library',
    title: 'Instruction Library',
    description: 'Search the full 8085 reference with opcodes and cycle counts.',
    icon: ListTree,
    tag: 'REFERENCE',
  },
]
