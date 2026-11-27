import { Route, Routes } from 'react-router-dom'
import AppShell from '@/components/layout/AppShell'
import { AppProvider } from '@/state/AppContext'
import { AudioProvider } from '@/state/AudioContext'
import Dashboard from '@/pages/Dashboard'
import MnemonicTraining from '@/pages/MnemonicTraining'
import GameMode from '@/pages/GameMode'
import InstructionDetective from '@/pages/InstructionDetective'
import ChallengeArena from '@/pages/ChallengeArena'
import ExecutionLab from '@/pages/ExecutionLab'
import BossChallenges from '@/pages/BossChallenges'
import InstructionLibrary from '@/pages/InstructionLibrary'
import Progress from '@/pages/Progress'
import NotFound from '@/pages/NotFound'

export default function App() {
  return (
    <AudioProvider>
      <AppProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/mnemonics" element={<MnemonicTraining />} />
            <Route path="/gamemode" element={<GameMode />} />
            <Route path="/detective" element={<InstructionDetective />} />
            <Route path="/challenges" element={<ChallengeArena />} />
            <Route path="/execution-lab" element={<ExecutionLab />} />
            <Route path="/bosses" element={<BossChallenges />} />
            <Route path="/library" element={<InstructionLibrary />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AppShell>
      </AppProvider>
    </AudioProvider>
  )
}
