// Loaded before anything reads process.env. Node's built-in .env parser, no dependency.
import fs from 'node:fs';
import path from 'node:path';

const file = path.resolve(import.meta.dirname, '../.env');
if (fs.existsSync(file)) process.loadEnvFile(file);
