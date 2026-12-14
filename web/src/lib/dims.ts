// Shared "dynamic question" model used by both the Intent analyzer and the Jev-vs-LLM
// comparison page, so the two stay identical in behaviour rather than drifting apart.

import type { Question, QuestionType } from '../../../shared/types.ts';

/** One editable question. `options` doubles as Choice options and Score levels, so switching type keeps them. */
export interface Dim {
  uid: string;
  title: string;
  type: QuestionType;
  instructions: string;
  options: string[];
  yes: string;
  no: string;
  color: number;
}

/** Distinct hue per question, readable on light and dark surfaces. */
export const PALETTE = ['#8b5cf6', '#06b6d4', '#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#d946ef', '#f97316', '#84cc16', '#14b8a6'];

export const TYPE_LABEL: Record<QuestionType, string> = { choice: 'Choice', score: 'Score', noul: 'Noul' };
export const TYPE_HINT: Record<QuestionType, string> = {
  choice: 'Pick one option from a list',
  score: 'Rate on ordered levels, lowest first',
  noul: 'Yes/no, returns the probability of yes',
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export const tint = (c: string, pct: number) => `color-mix(in srgb, ${c} ${pct}%, var(--surface))`;
/** A question's hue mixed toward the ink colour, so large text stays readable in both themes. */
export const textTone = (c: string) => `color-mix(in srgb, ${c} 72%, var(--ink))`;

/** The shared default scenario: one customer message, analysed on 7 dimensions. */
export const DEFAULT_MESSAGE = 'I urgently need to purchase a laptop for $500. I\'m really stressed because I need it as soon as possible for an important presentation tomorrow.';

export const EXAMPLE_MESSAGES = [
  'I want to purchase a laptop that is $500 and it is urgent.',
  'My brake pads order still has not arrived and I need my car for work tomorrow.',
  'Can you recommend a good stethoscope under $100 for nursing school?',
  'Please cancel my cement order, the price is far too high.',
  'How do I reset the WiFi router I bought last week? It keeps dropping.',
];

export function defaultDims(): Dim[] {
  return [
    {
      uid: uid(),
      title: 'Urgency',
      type: 'noul',
      instructions: "Is the customer's request urgent?",
      options: [],
      yes: 'The customer says it is urgent or needs it quickly',
      no: 'No time pressure is expressed',
      color: 0,
    },
    {
      uid: uid(),
      title: 'Primary intent',
      type: 'choice',
      instructions: 'What is the primary intent of the customer?',
      options: ['purchase', 'product_information', 'price_inquiry', 'product_recommendation', 'availability', 'delivery', 'return', 'refund', 'cancellation', 'technical_support'],
      yes: '',
      no: '',
      color: 1,
    },
    {
      uid: uid(),
      title: 'Product category',
      type: 'choice',
      instructions: 'Which category does the product belong to?',
      options: ['Mechanical', 'Electrical', 'Civil', 'Electronics', 'Automotive', 'Healthcare', 'Finance', 'Education', 'Construction'],
      yes: '',
      no: '',
      color: 2,
    },
    {
      uid: uid(),
      title: 'Customer Sentiment',
      type: 'choice',
      instructions: 'What overall sentiment does the customer express in this message?',
      options: ["Positive", "Negative", "Neutral", "Frustrated", "Angry", "Worried", "Sad", "Excited", "Confused", "Mixed"],
      yes: '',
      no: '',
      color: 3,
    },
    {
      uid: uid(),
      title: 'Product',
      type: 'choice',
      instructions: 'Which product is the customer talking about?',
      options: [
        'laptop', 'mobile_phone', 'tablet', 'desktop_pc', 'monitor', 'keyboard', 'mouse', 'headphones', 'earbuds',
        'smartwatch', 'ssd', 'hdd', 'RAM', 'graphics_card', 'processor', 'motherboard', 'printer', 'router', 'camera',
        'tv', 'other',
      ],
      yes: '',
      no: '',
      color: 4,
    },
    {
      uid: uid(),
      title: 'Currency',
      type: 'choice',
      instructions: 'Which currency is the price mentioned in?',
      options: ['USD — US Dollar', 'INR — Indian Rupee', 'EUR — Euro', 'GBP — British Pound', 'AED — UAE Dirham', 'CAD — Canadian Dollar', 'AUD — Australian Dollar',],
      yes: '',
      no: '',
      color: 5,
    },
  ];
}

const slug = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Question ids from titles, made unique. */
export function idsFor(dims: Dim[]): string[] {
  const used = new Set<string>();
  return dims.map((d, i) => {
    const base = slug(d.title) || `question_${i + 1}`;
    let id = base;
    let n = 2;
    while (used.has(id)) id = `${base}_${n++}`;
    used.add(id);
    return id;
  });
}

export function problemsOf(d: Dim): string[] {
  const out: string[] = [];
  if (!d.title.trim()) out.push('Add a title.');
  if (!d.instructions.trim()) out.push('Add an instruction.');
  if (d.type === 'choice' && d.options.length < 2) out.push('A Choice needs at least 2 options.');
  if (d.type === 'choice' && new Set(d.options.map((o) => o.toLowerCase())).size !== d.options.length) out.push('Options must be unique.');
  if (d.type === 'score' && d.options.length < 2) out.push('A Score needs at least 2 levels.');
  if (d.type === 'score' && d.options.length > 10) out.push('A Score allows at most 10 levels.');
  return out;
}

export function toQuestion(d: Dim): Question {
  if (d.type === 'choice') return { type: 'choice', instructions: d.instructions.trim(), criteria: Object.fromEntries(d.options.map((o) => [o, null])) };
  if (d.type === 'score') return { type: 'score', instructions: d.instructions.trim(), criteria: d.options };
  const criteria: { true?: string; false?: string } = {};
  if (d.yes.trim()) criteria.true = d.yes.trim();
  if (d.no.trim()) criteria.false = d.no.trim();
  return Object.keys(criteria).length ? { type: 'noul', instructions: d.instructions.trim(), criteria } : { type: 'noul', instructions: d.instructions.trim() };
}

/** A fresh question of the given type, picking a colour not already in use. */
export function blankDim(type: QuestionType, existing: Dim[]): Dim {
  const used = new Set(existing.map((d) => d.color));
  let color = PALETTE.findIndex((_, i) => !used.has(i));
  if (color === -1) color = existing.length % PALETTE.length;
  const base = {
    choice: { title: 'New choice', instructions: 'Which option fits the message best?', options: ['option_a', 'option_b', 'other'] },
    score: { title: 'New score', instructions: 'How strongly does the message show this?', options: ['Low', 'Medium', 'High'] },
    noul: { title: 'New yes/no', instructions: 'Is this true for the message?', options: [] },
  }[type];
  return { uid: uid(), type, yes: '', no: '', color, ...base };
}

export function duplicateDim(d: Dim): Dim {
  return { ...d, uid: uid(), title: `${d.title} copy`, options: [...d.options], color: (d.color + 5) % PALETTE.length };
}
