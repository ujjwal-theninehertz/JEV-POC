// Types shared by the API proxy, the CLI scripts and the web client.
// Request/response shapes follow https://docs.typesafe.ai/api

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type QuestionType = 'choice' | 'noul' | 'score';

export interface ChoiceQuestion {
  type: 'choice';
  instructions: JsonValue;
  /** option key → description (null when the key says enough). Max 255 options. */
  criteria: Record<string, JsonValue | null>;
}

export interface NoulQuestion {
  type: 'noul';
  instructions: JsonValue;
  criteria?: { true?: JsonValue; false?: JsonValue };
}

export interface ScoreQuestion {
  type: 'score';
  instructions: JsonValue;
  /** Ordered level descriptions, lowest first. 2–10 levels. */
  criteria: JsonValue[];
}

export type Question = ChoiceQuestion | NoulQuestion | ScoreQuestion;
export type Questions = Record<string, Question>;

export interface ChoiceAnswer {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface NoulAnswer {
  type: 'noul';
  noul: number;
}

export interface ScoreAnswer {
  type: 'score';
  score: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

export type Answer = ChoiceAnswer | NoulAnswer | ScoreAnswer;

export interface Usage {
  input_tokens: number;
  output_tokens: number;
}

export interface SystemOneRequest {
  state: JsonValue;
  model: string;
  questions: Questions;
}

export interface SystemOneResponse {
  model: string;
  answers: Record<string, Answer>;
  usage: Usage;
}

export interface ModelCard {
  name: string;
  description: string;
  release_date: string;
}

/** What a test expects for one question. */
export type Expectation =
  /** Choice: the answer must be one of these option keys. */
  | { oneOf: string[] }
  /** Noul: yes/no after applying the threshold (default 0.5). */
  | { is: boolean; threshold?: number }
  /** Noul or Score: the raw value must land in [lo, hi]. */
  | { between: [number, number] };

export type Suite =
  | 'setup'
  | 'choice'
  | 'noul'
  | 'score'
  | 'multi'
  | 'inputs'
  | 'consistency'
  | 'dataset'
  | 'fanout'
  | 'intent'
  | 'compare';

export type Source = 'live' | 'simulated';

export interface QuestionEval {
  pass: boolean;
  expected: string;
  actual: string;
}

export interface ApiErrorInfo {
  /** e.g. authentication_error, validation_error, rate_limited, timeout, network_error */
  type: string;
  message: string;
  status?: number;
  detail?: JsonValue;
}

export interface TestRecord {
  id: string;
  createdAt: string;
  suite: Suite;
  source: Source;
  label?: string;
  /** Input category (short, long, ambiguous, …) or dataset inputType. */
  category?: string;
  caseId?: string;
  batchId?: string;
  repeatIndex?: number;
  /** Extra tags for grouping, e.g. paraphraseGroup, focus. */
  meta?: Record<string, string>;

  request: SystemOneRequest;
  status: 'success' | 'error';
  httpStatus?: number;
  requestId?: string;
  /** Time of the successful (or last) attempt, ms. */
  latencyMs: number;
  /** Wall time including retries, ms. */
  totalMs: number;
  retries: number;

  response?: SystemOneResponse;
  error?: ApiErrorInfo;
  usage?: Usage;
  /** Output tokens spent on hidden reasoning, where the provider reports it (e.g. OpenAI o-series/gpt-5-class models). Already included in usage.output_tokens. */
  reasoningTokens?: number;
  /** An LLM comparison record only: the model's own one-sentence justification per question id. Jev never produces this. */
  llmReasons?: Record<string, string>;
  costUsd?: number;
  model?: string;

  formatValid: boolean;
  formatIssues: string[];

  expected?: Record<string, Expectation>;
  thresholds?: Record<string, number>;
  evaluation?: Record<string, QuestionEval>;
  /** null when the test had no expectations. */
  pass: boolean | null;
}

export interface RunInput {
  suite: Suite;
  label?: string;
  category?: string;
  caseId?: string;
  meta?: Record<string, string>;
  state: JsonValue;
  questions: Questions;
  model?: string;
  expected?: Record<string, Expectation>;
  thresholds?: Record<string, number>;
}

export interface BatchItem extends Omit<RunInput, 'suite' | 'model'> {}

export interface BatchRequest {
  suite: Suite;
  name: string;
  model?: string;
  items: BatchItem[];
  repeats?: number;
  concurrency?: number;
}

export interface BatchStatus {
  id: string;
  suite: Suite;
  name: string;
  source: Source;
  total: number;
  done: number;
  passed: number;
  failed: number;
  errors: number;
  status: 'running' | 'completed' | 'cancelled';
  startedAt: string;
  finishedAt?: string;
  concurrency: number;
  repeats: number;
}

export interface ServerStatus {
  configured: boolean;
  keySource: 'env' | null;
  keyHint: string | null;
  mode: Source;
  baseUrl: string;
  defaultModel: string;
  priceInputPerMTok: number;
  priceOutputPerMTok: number;
  /** The LLM side of the Jev-vs-LLM comparison page. */
  llm: {
    configured: boolean;
    model: string;
    priceInputPerMTok: number;
    priceOutputPerMTok: number;
  };
}

/** Built-in dataset file format (data/dataset.json). */
export interface DatasetCase {
  id: string;
  focus: 'choice' | 'noul' | 'score' | 'multi';
  inputType: string;
  title: string;
  state: JsonValue;
  expected: Record<string, Expectation>;
  paraphraseGroup?: string;
  notes?: string;
}

export interface Dataset {
  name: string;
  version: number;
  description: string;
  noulThreshold: number;
  questionSets: Questions;
  cases: DatasetCase[];
}

export type ServerEvent =
  | { type: 'record'; record: TestRecord }
  | { type: 'batch'; batch: BatchStatus }
  | { type: 'cleared'; suite?: Suite }
  | { type: 'status'; status: ServerStatus };
