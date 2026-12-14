import clsx from 'clsx';
import {
  Activity,
  BookOpenCheck,
  Database,
  FlaskConical,
  Gauge,
  History,
  Layers,
  ListChecks,
  Menu,
  Moon,
  Send,
  Repeat,
  ScanSearch,
  Scale,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sun,
  ToggleRight,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../lib/api.ts';
import { navigate, type Route } from '../lib/router.ts';
import { useJev } from '../lib/store.ts';
import { useTheme } from '../lib/theme.ts';
import { Badge, Button, Dot, Field, IconButton, Modal, Segmented, Tooltip } from './ui.tsx';

interface NavItem {
  route: Route;
  label: string;
  icon: typeof Gauge;
  dot?: 'choice' | 'noul' | 'score';
}

const NAV: { group: string; items: NavItem[] }[] = [
  { group: '', items: [{ route: 'overview', label: 'Dashboard', icon: Gauge }] },
  { group: 'Get started', items: [{ route: 'playground', label: 'Request playground', icon: Send }] },
  {
    group: 'Capabilities',
    items: [
      { route: 'choice', label: 'Choice', icon: ListChecks, dot: 'choice' },
      { route: 'noul', label: 'Noul', icon: ToggleRight, dot: 'noul' },
      { route: 'score', label: 'Score', icon: SlidersHorizontal, dot: 'score' },
      { route: 'multi', label: 'Multi-question', icon: Layers },
      { route: 'intent', label: 'Intent analyzer', icon: ScanSearch },
      { route: 'compare', label: 'Jev vs GPT', icon: Scale },
    ],
  },
  {
    group: 'Evaluation',
    items: [
      { route: 'inputs', label: 'Input robustness', icon: Shuffle },
      { route: 'consistency', label: 'Consistency', icon: Repeat },
      { route: 'dataset', label: 'Dataset benchmark', icon: Database },
    ],
  },
  { group: 'Data', items: [{ route: 'history', label: 'Test history', icon: History }] },
];

export const ROUTE_TITLES: Record<Route, string> = {
  overview: 'Dashboard',
  playground: 'Request playground',
  choice: 'Choice',
  noul: 'Noul',
  score: 'Score',
  multi: 'Multi-question',
  intent: 'Intent analyzer',
  compare: 'Jev vs GPT',
  'compare-results': 'Jev vs GPT · results',
  inputs: 'Input robustness',
  consistency: 'Consistency',
  dataset: 'Dataset benchmark',
  history: 'Test history',
};

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex size-8 items-center justify-center rounded-[10px] bg-[linear-gradient(135deg,#6d5dfc,#2a78d6)] shadow-[0_6px_16px_-6px_#6d5dfc]">
        <svg viewBox="0 0 64 64" className="size-5" aria-hidden>
          <path d="M38 16v22a10 10 0 0 1-20 0" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
          <circle cx="38" cy="16" r="4" fill="#fff" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-semibold tracking-[-0.01em]">Jev Lab</div>
        <div className="text-[11px] text-ink-3">TypeSafe AI · POC</div>
      </div>
    </div>
  );
}

function NavList({ route, onPick }: { route: Route; onPick?: () => void }) {
  const counts = useJev((s) => s.records);
  const bySuite = counts.reduce<Record<string, number>>((acc, r) => ((acc[r.suite] = (acc[r.suite] ?? 0) + 1), acc), {});
  return (
    <nav className="flex flex-col gap-5" aria-label="Main">
      {NAV.map((g) => (
        <div key={g.group || 'root'} className="flex flex-col gap-0.5">
          {g.group && <div className="eyebrow mb-1 px-3">{g.group}</div>}
          {g.items.map((it) => {
            const active = it.route === route;
            const Icon = it.icon;
            const n = it.route === 'history' ? counts.length : bySuite[it.route];
            return (
              <a
                key={it.route}
                href={`#/${it.route}`}
                onClick={() => {
                  onPick?.();
                  navigate(it.route);
                }}
                aria-current={active ? 'page' : undefined}
                className={clsx(
                  'group relative flex h-9 items-center gap-2.5 rounded-[10px] px-3 text-[13.5px] font-medium transition-colors',
                  active ? 'text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-[10px] border border-line bg-surface shadow-soft"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <Icon className={clsx('relative size-4', active ? 'text-accent' : 'text-ink-3 group-hover:text-ink-2')} />
                <span className="relative flex-1">{it.label}</span>
                {it.dot && <span className={clsx('relative size-1.5 rounded-full', `bg-${it.dot}`)} />}
                {n ? <span className="relative text-[11px] text-ink-3 tnum">{n}</span> : null}
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function ConnectionCard({ onSettings }: { onSettings: () => void }) {
  const status = useJev((s) => s.status);
  const connected = useJev((s) => s.connected);
  const live = status?.mode === 'live';
  return (
    <button
      onClick={onSettings}
      className="w-full rounded-xl border border-line bg-surface p-3 text-left shadow-soft transition-colors hover:border-line-strong"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13px] font-semibold">
          <Dot tone={!status ? 'bad' : live ? (status.configured ? 'good' : 'bad') : 'warn'} pulse={connected} />
          {!status ? 'Proxy offline' : live ? 'Live · Jev API' : 'Simulator'}
        </span>
        <Settings className="size-3.5 text-ink-3" />
      </div>
      <div className="mt-1.5 truncate font-mono text-[11px] text-ink-3">
        {status ? `${status.defaultModel} · key ${status.keyHint ?? 'not set'}` : 'Start with npm run dev'}
      </div>
    </button>
  );
}

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const status = useJev((s) => s.status);

  const [model, setModel] = useState(status?.defaultModel ?? 'jev-latest');

  useEffect(() => {
    if (open) {
      setModel(status?.defaultModel ?? 'jev-latest');
    }
  }, [open, status?.defaultModel]);

  const save = async (patch: Parameters<typeof api.settings>[0], msg: string) => {
    try {
      useJev.setState({ status: await api.settings(patch) });
      toast.success(msg);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Settings"
      subtitle="The API key is set on the server in .env and shared by everyone."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-5">
        <Field label="Mode" hint="Simulator answers come from a local keyword heuristic so the UI can be explored without a key. They are always labelled.">
          <Segmented
            value={status?.mode ?? 'simulated'}
            onChange={(mode) => save({ mode }, mode === 'live' ? 'Live mode: requests go to the Jev API' : 'Simulator mode on')}
            options={[
              { value: 'live', label: 'Live · Jev API' },
              { value: 'simulated', label: 'Simulator' },
            ]}
          />
        </Field>
        <Field label="TypeSafe API key">
          <div className="flex items-center gap-2 rounded-[10px] border border-line bg-surface-2/60 px-3 py-2 text-[13px]">
            <Dot tone={status?.configured ? 'good' : 'bad'} />
            {status?.configured ? (
              <span>
                Shared key <span className="font-mono">{status.keyHint}</span> from the server's <code className="font-mono">.env</code>. Everyone using this app tests with it.
              </span>
            ) : (
              <span>
                No key on the server. Set <code className="font-mono">TYPESAFE_API_KEY</code> in <code className="font-mono">.env</code> and restart.
              </span>
            )}
          </div>
        </Field>
        <Field label="Default model" hint="jev-latest and jev-preview are aliases. The response reports the exact version that answered.">
          <div className="flex gap-2">
            <select className="field" value={model} onChange={(e) => setModel(e.target.value)}>
              {['jev-latest', 'jev-preview', 'jev-1.13.0'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <Button disabled={model === status?.defaultModel} onClick={() => save({ defaultModel: model }, `Default model: ${model}`)}>
              Apply
            </Button>
          </div>
        </Field>
        {status && (
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface-2/60 p-3 text-xs text-ink-2">
            <div>
              Endpoint
              <div className="font-mono text-ink">{status.baseUrl}/v1/systemone</div>
            </div>
            <div>
              Pricing used for cost
              <div className="text-ink">
                ${status.priceInputPerMTok}/M input · {status.priceOutputPerMTok ? `$${status.priceOutputPerMTok}/M output` : 'output free'}
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function Shell({ route, children }: { route: Route; children: ReactNode }) {
  const { theme, toggle } = useTheme();
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const status = useJev((s) => s.status);
  const connected = useJev((s) => s.connected);

  useEffect(() => setMenu(false), [route]);

  const sidebar = (
    <div className="flex h-full flex-col gap-6 px-3 py-5">
      <div className="px-2">
        <Logo />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <NavList route={route} onPick={() => setMenu(false)} />
      </div>
      <div className="flex flex-col gap-2">
        <ConnectionCard onSettings={() => setSettings(true)} />
        <div className="flex items-center justify-between px-1">
          <a href="https://docs.typesafe.ai/introduction" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-ink-3 hover:text-ink">
            <BookOpenCheck className="size-3.5" /> TypeSafe docs
          </a>
          <IconButton label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggle}>
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </IconButton>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-[256px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[256px] border-r border-line bg-bg/70 backdrop-blur-xl lg:block">{sidebar}</aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-bg/80 px-4 backdrop-blur-xl lg:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          <IconButton label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggle}>
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </IconButton>
          <IconButton label="Open menu" onClick={() => setMenu(true)}>
            <Menu className="size-5" />
          </IconButton>
        </div>
      </div>
      <AnimatePresence>
        {menu && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 38 }}
              className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-line bg-bg"
            >
              <div className="absolute top-4 right-3">
                <IconButton label="Close menu" onClick={() => setMenu(false)}>
                  <X className="size-4" />
                </IconButton>
              </div>
              {sidebar}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {status?.mode === 'simulated' && (
        <div className="border-b border-warn/30 bg-warn-soft px-4 py-2 text-[13px] text-warn-ink sm:px-8">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-3 gap-y-1">
            <FlaskConical className="size-4 shrink-0" />
            <span className="font-semibold">Simulator mode.</span>
            <span className="text-ink-2">Answers are generated locally, not by Jev. Set TYPESAFE_API_KEY in .env and restart to run real tests.</span>
          </div>
        </div>
      )}
      {!status && (
        <div className="border-b border-bad/30 bg-bad-soft px-4 py-2 text-[13px] text-bad-ink sm:px-8">
          <div className="mx-auto max-w-[1320px]">
            The local API proxy is not reachable. Start it with <code className="font-mono">npm run dev</code>.
          </div>
        </div>
      )}

      <div className="mx-auto max-w-[1320px] px-4 pt-6 pb-16 sm:px-8 sm:pt-8">
        <div className="mb-1 hidden items-center justify-end gap-3 lg:flex">
          <Tooltip content={connected ? 'Live updates connected: results stream in as tests run' : 'Live updates disconnected'}>
            <Badge tone={connected ? 'good' : 'neutral'} icon={<Activity className="size-3.5" />}>
              {connected ? 'Connected' : 'Offline'}
            </Badge>
          </Tooltip>
          <Button size="sm" variant="ghost" icon={<Settings className="size-4" />} onClick={() => setSettings(true)}>
            Settings
          </Button>
        </div>
        {children}
      </div>
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  accent,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  accent?: 'choice' | 'noul' | 'score';
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-3xl">
        {eyebrow && (
          <div className="mb-2 flex items-center gap-2">
            {accent && <span className={clsx('size-2 rounded-full', `bg-${accent}`)} />}
            <span className="eyebrow">{eyebrow}</span>
          </div>
        )}
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.025em] sm:text-[32px]">{title}</h1>
        {description && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
