import { FlaskConical } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import type { Answer, Question, TestRecord } from '../../../../shared/types.ts';
import { DEFAULT_NOUL_THRESHOLD } from '../../../../shared/evaluate.ts';
import { stateText } from '../../lib/format.ts';
import { Inspector } from '../Inspector.tsx';
import { Card, EmptyState, TypeTag } from '../ui.tsx';
import { ChoiceResult } from './ChoiceResult.tsx';
import { NoulResult } from './NoulResult.tsx';
import { ScoreResult } from './ScoreResult.tsx';
import { ErrorPanel, Processing, RunMeta } from './shared.tsx';

export function AnswerView({
  qid,
  answer,
  question,
  record,
  compact,
  threshold,
  onThreshold,
}: {
  qid: string;
  answer: Answer;
  question?: Question;
  record?: TestRecord;
  compact?: boolean;
  threshold?: number;
  onThreshold?: (t: number) => void;
}) {
  const evaluation = record?.evaluation?.[qid];
  const expected = record?.expected?.[qid];
  if (answer.type === 'choice')
    return <ChoiceResult answer={answer} question={question?.type === 'choice' ? question : undefined} evaluation={evaluation} compact={compact} />;
  if (answer.type === 'noul')
    return (
      <NoulResult
        answer={answer}
        threshold={threshold ?? (expected && 'is' in expected ? expected.threshold : undefined) ?? record?.thresholds?.[qid] ?? DEFAULT_NOUL_THRESHOLD}
        onThreshold={onThreshold}
        expected={expected}
        compact={compact}
      />
    );
  return (
    <ScoreResult
      answer={answer}
      question={question?.type === 'score' ? question : undefined}
      qid={qid}
      evaluation={evaluation}
      range={expected && 'between' in expected ? expected.between : undefined}
      compact={compact}
    />
  );
}

/** Card for one question's answer inside a multi-question result. */
export function AnswerCard({ qid, answer, record, index = 0 }: { qid: string; answer: Answer; record: TestRecord; index?: number }) {
  const question = record.request.questions[qid];
  const exp = record.expected?.[qid];
  const [threshold, setThreshold] = useState((exp && 'is' in exp ? exp.threshold : undefined) ?? record.thresholds?.[qid] ?? DEFAULT_NOUL_THRESHOLD);
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.07, type: 'spring', stiffness: 260, damping: 26 }}
      className="card flex min-w-0 flex-col gap-4 p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-[13px] font-semibold">{qid}</div>
          <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-3">{typeof question?.instructions === 'string' ? question.instructions : JSON.stringify(question?.instructions)}</p>
        </div>
        <TypeTag type={answer.type} />
      </div>
      <AnswerView qid={qid} answer={answer} question={question} record={record} compact threshold={threshold} onThreshold={answer.type === 'noul' ? setThreshold : undefined} />
    </motion.div>
  );
}

/** Right-hand result column used by the single-question labs. */
export function ResultPanel({
  loading,
  record,
  questionCount = 1,
  empty,
  children,
}: {
  loading: boolean;
  record: TestRecord | null;
  questionCount?: number;
  empty: ReactNode;
  children?: (record: TestRecord) => ReactNode;
}) {
  return (
    <Card title="Jev response" subtitle={record && !loading ? `“${truncateState(record)}”` : 'Results appear here after each run'} className="overflow-hidden">
      <AnimatePresence mode="wait">
        {loading ? (
          <Processing key="loading" questions={questionCount} />
        ) : !record ? (
          <motion.div key="empty" exit={{ opacity: 0 }}>
            {empty ?? <EmptyState icon={<FlaskConical className="size-5" />} title="No run yet">Configure the question, pick an input and press Run.</EmptyState>}
          </motion.div>
        ) : (
          <motion.div
            key={record.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
            className="flex flex-col gap-5"
          >
            {record.status === 'error' ? <ErrorPanel record={record} /> : children?.(record)}
            <RunMeta record={record} />
            {record.source === 'simulated' && (
              <p className="-mt-2 text-xs text-warn-ink">Simulated answer: generated locally by a keyword heuristic, not by Jev.</p>
            )}
            {record.formatIssues.length > 0 && (
              <p className="-mt-2 text-xs text-bad-ink">Format issues: {record.formatIssues.join('; ')}</p>
            )}
            <Inspector record={record} />
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

function truncateState(r: TestRecord) {
  const s = stateText(r.request.state);
  return s.length > 90 ? `${s.slice(0, 89)}…` : s || '(empty)';
}
