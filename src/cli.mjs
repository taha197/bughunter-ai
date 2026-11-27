#!/usr/bin/env node
// BugHunter AI — command line analyzer
// Usage: node src/cli.mjs <file> [file...] [--json]

import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { analyze } from './analyzer.mjs';

const EXT_LANG = {
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript',
  '.py': 'python',
  '.java': 'java',
  '.cpp': 'cpp', '.cc': 'cpp', '.cxx': 'cpp', '.h': 'cpp', '.hpp': 'cpp',
};

const SEVERITY_COLOR = {
  Critical: '\x1b[41m\x1b[97m',
  High: '\x1b[31m',
  Medium: '\x1b[33m',
  Low: '\x1b[36m',
  Informational: '\x1b[90m',
};
const RESET = '\x1b[0m';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const files = args.filter(a => !a.startsWith('--'));

if (!files.length) {
  console.error('Usage: bughunter <file> [file...] [--json]');
  console.error('Supported: .js .mjs .cjs .jsx .py .java .cpp .cc .cxx .h .hpp');
  process.exit(2);
}

let worstExit = 0;
const reports = [];

for (const file of files) {
  const lang = EXT_LANG[extname(file).toLowerCase()];
  if (!lang) {
    console.error(`Skipping ${file}: unsupported extension.`);
    worstExit = Math.max(worstExit, 2);
    continue;
  }

  let code;
  try {
    code = readFileSync(file, 'utf8');
  } catch (err) {
    console.error(`Cannot read ${file}: ${err.message}`);
    worstExit = Math.max(worstExit, 2);
    continue;
  }

  const result = analyze(code, lang, file);
  reports.push({ file, language: lang, ...result });

  if (asJson) continue;

  const counts = ['Critical', 'High', 'Medium', 'Low', 'Informational']
    .map(s => [s, result.issues.filter(i => i.severity === s).length])
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${s}`)
    .join(', ');

  console.log(`\n${file} (${lang})  quality ${result.quality_score}/100`);
  console.log(result.issues.length ? `  ${counts}` : '  no issues detected');

  for (const issue of result.issues) {
    const color = SEVERITY_COLOR[issue.severity] || '';
    const line = issue.line_number ? `L${issue.line_number}` : 'L-';
    console.log(`  ${color} ${issue.severity.padEnd(13)}${RESET} ${line.padEnd(5)} ${issue.title}  (${issue.confidence}%)`);
    console.log(`      ${issue.category}: ${issue.suggestion}`);
  }

  if (result.issues.some(i => i.severity === 'Critical' || i.severity === 'High')) {
    worstExit = Math.max(worstExit, 1);
  }
}

if (asJson) {
  console.log(JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2));
}

process.exit(worstExit);
