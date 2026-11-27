import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Button, EmptyState, PageHeader, Panel } from '@/components/ui'

export default function NotFound() {
  return (
    <div>
      <PageHeader eyebrow="Signal lost" title="Module not found." />
      <Panel>
        <EmptyState
          icon={Compass}
          title="This address is outside the arena"
          text="Return to the dashboard to select a valid training module."
          action={
            <Link to="/">
              <Button variant="primary">Back to dashboard</Button>
            </Link>
          }
        />
      </Panel>
    </div>
  )
}
