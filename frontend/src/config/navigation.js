import {
  Blocks,
  BookOpen,
  Bot,
  CalendarDays,
  Cpu,
  Dumbbell,
  LayoutDashboard,
  ListTree,
  Search,
  Swords,
  Trophy,
} from 'lucide-react'

export const NAV_ITEMS = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { path: '/mnemonics', label: 'Mnemonic Training', short: 'Mnemonics', icon: Dumbbell },
  { path: '/gamemode', label: 'GameMode', short: 'GameMode', icon: Blocks },
  { path: '/detective', label: 'Instruction Detective', short: 'Detective', icon: Search },
  { path: '/challenges', label: 'Challenge Arena', short: 'Challenges', icon: Swords },
  { path: '/bosses', label: 'Boss Challenges', short: 'Bosses', icon: Trophy },
  { path: '/library', label: 'Instruction Library', short: 'Library', icon: BookOpen },
  {
    path: '/progress',
    label: 'Progress & Practice Calendar',
    short: 'Progress',
    icon: CalendarDays,
  },
]

export const PRIMARY_MODE_CARDS = [
  {
    path: '/gamemode',
    title: 'GameMode',
    description:
      'Construct Intel 8085 assembly programs using mnemonic tiles, configure operands, assemble your solutions and execute them.',
    icon: Blocks,
    tag: 'CONSTRUCT',
    difficulty: 'Beginner → Advanced',
  },
  {
    path: '/detective',
    title: 'Instruction Detective',
    description:
      'Investigate assembly instructions, uncover programming errors, predict processor states and master Intel 8085 execution.',
    icon: Search,
    tag: 'INVESTIGATE',
    difficulty: '5 investigation stages',
  },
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
