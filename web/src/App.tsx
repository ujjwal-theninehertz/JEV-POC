import { AnimatePresence, motion } from 'motion/react';
import { useEffect } from 'react';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Shell } from './components/Shell.tsx';
import { useRoute } from './lib/router.ts';
import { useJev } from './lib/store.ts';
import { useTheme } from './lib/theme.ts';
import { ChoiceLab } from './pages/ChoiceLab.tsx';
import { ConsistencyLab } from './pages/ConsistencyLab.tsx';
import { DatasetLab } from './pages/DatasetLab.tsx';
import { HistoryPage } from './pages/History.tsx';
import { InputsLab } from './pages/InputsLab.tsx';
import { CompareLab } from './pages/CompareLab.tsx';
import { CompareResultsPage } from './pages/CompareResultsPage.tsx';
import { IntentLab } from './pages/IntentLab.tsx';
import { MultiLab } from './pages/MultiLab.tsx';
import { NoulLab } from './pages/NoulLab.tsx';
import { Overview } from './pages/Overview.tsx';
import { PlaygroundPage } from './pages/Playground.tsx';
import { ScoreLab } from './pages/ScoreLab.tsx';

const PAGES = {
  overview: Overview,
  playground: PlaygroundPage,
  choice: ChoiceLab,
  noul: NoulLab,
  score: ScoreLab,
  multi: MultiLab,
  intent: IntentLab,
  compare: CompareLab,
  'compare-results': CompareResultsPage,
  inputs: InputsLab,
  consistency: ConsistencyLab,
  dataset: DatasetLab,
  history: HistoryPage,
};

export function App() {
  const route = useRoute();
  const init = useJev((s) => s.init);
  const { theme } = useTheme();
  useEffect(() => init(), [init]);
  const Page = PAGES[route];

  return (
    <Shell route={route}>
      <AnimatePresence mode="wait">
        <motion.main
          key={route}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
        >
          <ErrorBoundary resetKey={route}>
            <Page />
          </ErrorBoundary>
        </motion.main>
      </AnimatePresence>
      <Toaster
        theme={theme}
        position="bottom-right"
        richColors
        closeButton
        toastOptions={{ style: { fontFamily: 'var(--font-sans)', borderRadius: 12 } }}
      />
    </Shell>
  );
}
