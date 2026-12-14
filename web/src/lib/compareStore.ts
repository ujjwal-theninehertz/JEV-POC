// Shared state for the Jev-vs-LLM comparison: the builder (message + questions) and the last
// run live here, outside any one page's component tree, so clicking "Compare" can navigate to
// a dedicated results page (not a modal) while the request that's already in flight keeps going
// and streams its answer in when it lands.

import { create } from 'zustand';
import { toast } from 'sonner';
import type { Answer, Questions, QuestionType, TestRecord } from '../../../shared/types.ts';
import { api } from './api.ts';
import { DEFAULT_MESSAGE, defaultDims, type Dim, idsFor, PALETTE, toQuestion } from './dims.ts';
import { navigate } from './router.ts';

export const JEV_COLOR = '#14b8a6';
export const LLM_COLOR = '#f59e0b';

/** Same decision-level agreement the Multi-question lab uses: same choice, same yes/no at 0.5, same nearest level. */
export function agree(a?: Answer, b?: Answer): boolean | null {
  if (!a || !b || a.type !== b.type) return null;
  if (a.type === 'choice' && b.type === 'choice') return a.choice === b.choice;
  if (a.type === 'noul' && b.type === 'noul') return a.noul >= 0.5 === b.noul >= 0.5;
  if (a.type === 'score' && b.type === 'score') return Math.round(a.score) === Math.round(b.score);
  return null;
}

export interface CompareConfig {
  message: string;
  dims: Dim[];
}

export interface CompareRunSnapshot {
  jev: TestRecord;
  llm: TestRecord;
  dims: { id: string; title: string; color: string; type: QuestionType }[];
}

export function freshCompareConfig(): CompareConfig {
  return { message: DEFAULT_MESSAGE, dims: defaultDims() };
}

interface CompareStoreState {
  cfg: CompareConfig;
  setCfg: (next: CompareConfig | ((c: CompareConfig) => CompareConfig)) => void;
  run: CompareRunSnapshot | null;
  loading: boolean;
  /** Builds the request from the current cfg, navigates to the results page, and streams the answer in when it lands. */
  runCompare: () => void;
}

export const useCompareStore = create<CompareStoreState>((set, get) => ({
  cfg: freshCompareConfig(),
  setCfg: (next) => set((s) => ({ cfg: typeof next === 'function' ? (next as (c: CompareConfig) => CompareConfig)(s.cfg) : next })),
  run: null,
  loading: false,

  runCompare: () => {
    const { cfg } = get();
    if (!cfg.message.trim() || !cfg.dims.length) return;
    const ids = idsFor(cfg.dims);
    const questions: Questions = Object.fromEntries(cfg.dims.map((d, i) => [ids[i], toQuestion(d)]));
    const snapshot = cfg.dims.map((d, i) => ({ id: ids[i], title: d.title, color: PALETTE[d.color], type: d.type }));
    const label = `Compare · ${cfg.message.slice(0, 48)}${cfg.message.length > 48 ? '…' : ''}`;

    set({ loading: true, run: null });
    navigate('compare-results');

    api
      .compare({ state: cfg.message.trim(), questions, label })
      .then(({ jev, llm }) => set({ run: { jev, llm, dims: snapshot } }))
      .catch((e) => {
        set({ run: null });
        toast.error((e as Error).message || 'Could not start the comparison.');
      })
      .finally(() => set({ loading: false }));
  },
}));
