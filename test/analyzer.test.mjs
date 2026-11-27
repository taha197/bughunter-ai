import { analyze } from '../src/analyzer.mjs';
import { fixtures, expectations } from './fixtures.mjs';

// Assertion suite. For each seeded defect it checks three things: the rule fires,
// it reports the real source line, and it assigns the intended severity.
// Run with: npm test

let pass = 0, fail = 0;
const failures = [];

for (const [file, spec] of Object.entries(fixtures)) {
  const result = analyze(spec.code, spec.lang, file);
  const found = result.issues;
  const expected = expectations[file];

  if (file === 'clean.js') {
    if (found.length === 0) { pass++; }
    else {
      fail++;
      failures.push(`${file}: expected 0 issues, got ${found.length}: ` + found.map(i => `${i.title}@${i.line_number}`).join(' | '));
    }
  } else {
    for (const [title, line, severity] of expected) {
      const hit = found.find(i => i.title === title);
      if (!hit) {
        fail++;
        failures.push(`${file}: MISSING "${title}"`);
      } else if (line !== null && hit.line_number !== line) {
        fail++;
        failures.push(`${file}: "${title}" wrong line: expected ${line}, got ${hit.line_number}`);
      } else if (severity && hit.severity !== severity) {
        fail++;
        failures.push(`${file}: "${title}" wrong severity: expected ${severity}, got ${hit.severity}`);
      } else {
        pass++;
      }
    }
  }

  console.log(`\n=== ${file} (${spec.lang}) — ${found.length} issues, quality ${result.quality_score}`);
  for (const i of found) {
    console.log(`  [${i.severity.padEnd(13)}] L${String(i.line_number ?? '-').padEnd(3)} ${i.title}  (${i.category}, ${i.confidence}%)`);
  }
  console.log('  metrics:', JSON.stringify(result.metrics));
}

console.log(`\n---- assertions: ${pass} passed, ${fail} failed`);
if (failures.length) {
  console.log('\nFAILURES:');
  failures.forEach(f => console.log(' - ' + f));
  process.exit(1);
}
