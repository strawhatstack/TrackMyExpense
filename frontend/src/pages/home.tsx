import { OLLAMA_MODEL, type HealthResponse } from '@trackmyexpense/shared';
import { Box, Cpu, Database, LockKeyhole, RefreshCw, Server, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useHealth } from '@/lib/health';
import { cn } from '@/lib/utils';

const states = {
  Connected: 'success',
  Available: 'success',
  Offline: 'destructive',
  'Not installed': 'warning',
  Checking: 'secondary',
  Unknown: 'secondary',
} as const;

type Status = keyof typeof states;

function connection(result: HealthResponse | null | undefined): Status {
  if (result === undefined) return 'Checking';
  if (result === null) return 'Unknown';
  return result.status === 'ok' ? 'Connected' : 'Offline';
}

function availability(available: boolean | null | undefined): Status {
  if (available == null) return 'Unknown';
  return available ? 'Available' : 'Not installed';
}

interface StatusRowProps {
  icon: LucideIcon;
  iconStyle: string;
  label: string;
  status: Status;
}

function StatusRow({ icon: Icon, iconStyle, label, status }: StatusRowProps) {
  return (
    <div className="flex items-center justify-between gap-2 py-3.5 sm:py-4">
      <dt className="flex items-center gap-3 text-sm font-medium sm:text-[15px]">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-md', iconStyle)}>
          <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
        </span>
        {label}
      </dt>
      <dd>
        <Badge variant={states[status]}>
          <span
            className={cn(
              'size-1.5 rounded-full bg-current',
              states[status] === 'success' && 'bg-emerald-500',
            )}
          />
          {status}
        </Badge>
      </dd>
    </div>
  );
}

export function HomePage() {
  const { data, refetch, isFetching, dataUpdatedAt } = useHealth();

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-[600px] flex-col justify-center gap-8 px-4 py-10 sm:gap-10 sm:px-6">
      <header className="text-center">
        <img
          src="/wallet.svg"
          alt=""
          width="64"
          height="64"
          className="mx-auto mb-5 size-14 rounded-[28%] shadow-lg shadow-teal-900/15 sm:size-16"
        />
        <h1 className="text-[clamp(2rem,7.6vw,2.75rem)] leading-tight font-semibold tracking-[-0.05em]">
          TrackMy<span className="text-primary">Expense</span>
        </h1>
        <p className="mt-2 text-[15px] text-muted-foreground sm:text-[17px]">
          Your personal expense intelligence dashboard
        </p>
      </header>

      <section
        aria-labelledby="system-status"
        className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-[0_12px_40px_-18px_rgba(33,64,63,0.16),0_2px_5px_rgba(33,64,63,0.025)]"
      >
        <div className="flex items-center justify-between gap-2 border-b px-5 py-4 sm:px-7 sm:py-5">
          <h2 id="system-status" className="text-[17px] font-semibold tracking-tight sm:text-lg">
            System status
          </h2>
          <Button
            className="bg-card text-[13px] text-secondary-foreground"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw
              className={cn(isFetching && 'motion-safe:animate-spin')}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
        <dl aria-live="polite" className="divide-y px-5 sm:px-7">
          <StatusRow
            label="Backend API"
            icon={Server}
            iconStyle="bg-teal-50 text-teal-700"
            status={data?.backend === null ? 'Offline' : connection(data?.backend)}
          />
          <StatusRow
            label="SQLite database"
            icon={Database}
            iconStyle="bg-blue-50 text-blue-700"
            status={connection(data?.database)}
          />
          <StatusRow
            label="Ollama"
            icon={Cpu}
            iconStyle="bg-violet-50 text-violet-700"
            status={connection(data?.ollama)}
          />
          <StatusRow
            label={OLLAMA_MODEL}
            icon={Box}
            iconStyle="bg-amber-50 text-amber-700"
            status={data ? availability(data.ollama?.modelAvailable) : 'Checking'}
          />
        </dl>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted px-5 py-4 text-xs text-muted-foreground sm:px-7 sm:text-[13px]">
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole className="size-3.5" aria-hidden="true" />
            Local only
          </span>
          <span className="tabular-nums">
            {dataUpdatedAt
              ? `Last checked ${new Date(dataUpdatedAt).toLocaleTimeString()}`
              : 'Checking services…'}
          </span>
        </footer>
      </section>
    </main>
  );
}
