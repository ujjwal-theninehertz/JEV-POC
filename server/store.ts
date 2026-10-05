// Append-only JSONL log of every test. The server keeps it in memory and also picks up
// lines appended by the CLI scripts, so the dashboard updates whichever side ran the test.

import fs from 'node:fs';
import path from 'node:path';
import type { Suite, TestRecord } from '../shared/types.ts';

export const DATA_DIR = path.resolve(import.meta.dirname, '../data');
export const RESULTS_FILE = path.join(DATA_DIR, 'results.jsonl');

export class ResultStore {
  private records: TestRecord[] = [];
  private ids = new Set<string>();
  private offset = 0;
  private listeners = new Set<(r: TestRecord) => void>();

  constructor(private file = RESULTS_FILE) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, '');
    this.readNew();
  }

  all(): TestRecord[] {
    return this.records;
  }

  add(record: TestRecord) {
    // The offset is left alone: the tail re-reads this line later and skips it by id.
    // Moving it here would skip lines another process appended in the meantime.
    fs.appendFileSync(this.file, JSON.stringify(record) + '\n');
    this.push(record);
  }

  clear(suite?: Suite) {
    this.records = suite ? this.records.filter((r) => r.suite !== suite) : [];
    this.ids = new Set(this.records.map((r) => r.id));
    fs.writeFileSync(this.file, this.records.map((r) => JSON.stringify(r) + '\n').join(''));
    this.offset = fs.statSync(this.file).size;
  }

  onExternal(fn: (r: TestRecord) => void) {
    this.listeners.add(fn);
  }

  /** Watch for lines appended by other processes (e.g. `npm run dataset`). */
  watch() {
    let timer: NodeJS.Timeout | undefined;
    fs.watch(this.file, () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const r of this.readNew()) for (const fn of this.listeners) fn(r);
      }, 120);
    });
  }

  private push(record: TestRecord) {
    if (this.ids.has(record.id)) return false;
    this.ids.add(record.id);
    this.records.push(record);
    return true;
  }

  private readNew(): TestRecord[] {
    const size = fs.statSync(this.file).size;
    if (size < this.offset) {
      // File was truncated by another process: reload everything.
      this.records = [];
      this.ids.clear();
      this.offset = 0;
    }
    if (size === this.offset) return [];
    const fd = fs.openSync(this.file, 'r');
    const buf = Buffer.alloc(size - this.offset);
    fs.readSync(fd, buf, 0, buf.length, this.offset);
    fs.closeSync(fd);
    const chunk = buf.toString('utf8');
    const lastNewline = chunk.lastIndexOf('\n');
    if (lastNewline === -1) return [];
    this.offset += Buffer.byteLength(chunk.slice(0, lastNewline + 1));
    const added: TestRecord[] = [];
    for (const line of chunk.slice(0, lastNewline).split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line) as TestRecord;
        if (this.push(r)) added.push(r);
      } catch {
        // skip a corrupt line rather than failing the whole log
      }
    }
    return added;
  }
}
