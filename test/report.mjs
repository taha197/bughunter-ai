#!/usr/bin/env node
// Generates test/results.json — a real requirement traceability matrix built from an
// actual analysis run, not hand-written data. The hosted demo renders this file.
// Run with: npm run report

import { writeFileSync } from 'node:fs';
import { analyze } from '../src/analyzer.mjs';
import { fixtures, expectations } from './fixtures.mjs';
import requirementsDoc from './requirements.json' with { type: 'json' };

const requirements = requirementsDoc.requirements;
const ruleToReq = new Map();
for (const req of requirements) {
  for (const rule of req.rules) ruleToReq.set(rule, req.id);
}

const cases = [];
let caseNo = 0;

// --- assertion cases derived from the seeded-defect fixtures
for (const [file, list] of Object.entries(expectations)) {
  const spec = fixtures[file];
  const result = analyze(spec.code, spec.lang, file);

  for (const [title, expectedLine, expectedSeverity] of list) {
    caseNo += 1;
    const hit = result.issues.find(i => i.title === title);
    let outcome = 'Passed';
    let actual = '';

    if (!hit) {
      outcome = 'Failed';
      actual = 'Rule did not fire';
    } else {
      const problems = [];
      if (expectedLine !== null && hit.line_number !== expectedLine) problems.push(`line ${hit.line_number} instead of ${expectedLine}`);
      if (expectedSeverity && hit.severity !== expectedSeverity) problems.push(`severity ${hit.severity} instead of ${expectedSeverity}`);
      actual = `${hit.severity} at line ${hit.line_number}, confidence ${hit.confidence}%`;
      if (problems.length) { outcome = 'Failed'; actual += ' — ' + problems.join(', '); }
    }

    cases.push({
      test_case: `TC-${String(caseNo).padStart(3, '0')}`,
      requirement: ruleToReq.get(title) || 'R-00',
      rule: title,
      fixture: file,
      language: spec.lang,
      expected: expectedLine === null ? `${expectedSeverity} severity` : `${expectedSeverity} at line ${expectedLine}`,
      actual,
      result: outcome,
    });
  }
}

// --- R-10: clean code must produce no findings
caseNo += 1;
{
  const spec = fixtures['clean.js'];
  const result = analyze(spec.code, spec.lang, 'clean.js');
  cases.push({
    test_case: `TC-${String(caseNo).padStart(3, '0')}`,
    requirement: 'R-10',
    rule: 'Zero findings on clean source',
    fixture: 'clean.js',
    language: spec.lang,
    expected: '0 findings',
    actual: `${result.issues.length} finding(s)`,
    result: result.issues.length === 0 ? 'Passed' : 'Failed',
  });
}

// --- R-11: every asserted finding carries the intended line number
caseNo += 1;
{
  const lineCases = cases.filter(c => c.rule !== 'Zero findings on clean source' && c.expected.includes('line'));
  const wrong = lineCases.filter(c => c.result === 'Failed' && c.actual.includes('line'));
  cases.push({
    test_case: `TC-${String(caseNo).padStart(3, '0')}`,
    requirement: 'R-11',
    rule: 'Reported line matches the source line',
    fixture: `${lineCases.length} assertions across 6 fixtures`,
    language: 'all',
    expected: 'Every reported line matches the seeded line',
    actual: wrong.length === 0 ? `All ${lineCases.length} line assertions matched` : `${wrong.length} mismatched`,
    result: wrong.length === 0 ? 'Passed' : 'Failed',
  });
}

// --- R-12: all four languages produce findings
caseNo += 1;
{
  const langs = ['javascript', 'python', 'java', 'cpp'];
  const silent = [];
  for (const lang of langs) {
    const entry = Object.entries(fixtures).find(([name, s]) => s.lang === lang && name !== 'clean.js');
    if (!entry) { silent.push(`${lang}: no fixture`); continue; }
    const r = analyze(entry[1].code, lang, entry[0]);
    if (r.issues.length === 0) silent.push(`${lang}: 0 findings`);
  }
  cases.push({
    test_case: `TC-${String(caseNo).padStart(3, '0')}`,
    requirement: 'R-12',
    rule: 'Each language produces at least one finding',
    fixture: 'bad.js, bad.py, bad.java, bad.cpp',
    language: 'all',
    expected: '4 of 4 languages report findings',
    actual: silent.length === 0 ? '4 of 4 languages reported findings' : silent.join('; '),
    result: silent.length === 0 ? 'Passed' : 'Failed',
  });
}

// --- defects for failed cases
const defects = [];
cases.filter(c => c.result === 'Failed').forEach((c, i) => {
  defects.push({
    id: `BH-DEF-${String(i + 1).padStart(2, '0')}`,
    test_case: c.test_case,
    requirement: c.requirement,
    title: `Assertion failed: ${c.rule}`,
    severity: c.requirement === 'R-01' || c.requirement === 'R-02' ? 'Critical' : 'High',
    detail: `Expected ${c.expected}; observed ${c.actual}.`,
  });
});

const byReq = requirements.map(req => {
  const rc = cases.filter(c => c.requirement === req.id);
  const passed = rc.filter(c => c.result === 'Passed').length;
  return {
    id: req.id,
    title: req.title,
    criterion: req.criterion,
    cases: rc.map(c => c.test_case),
    passed,
    total: rc.length,
    status: rc.length === 0 ? 'Not Covered' : passed === rc.length ? 'Verified' : passed === 0 ? 'Failed' : 'Partially Verified',
    defects: defects.filter(d => d.requirement === req.id).map(d => d.id),
  };
});

const report = {
  generated_at: new Date().toISOString(),
  engine_version: '1.0.0',
  mode: 'static',
  disclaimer: 'Generated by running the engine against seeded-defect fixtures. Passed means the rule fired on the intended line with the intended severity. It does not mean any real program was compiled or executed.',
  totals: {
    test_cases: cases.length,
    passed: cases.filter(c => c.result === 'Passed').length,
    failed: cases.filter(c => c.result === 'Failed').length,
    requirements: requirements.length,
    verified: byReq.filter(r => r.status === 'Verified').length,
    defects: defects.length,
  },
  requirements: byReq,
  cases,
  defects,
};

writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(`results.json written — ${report.totals.test_cases} test cases, ${report.totals.passed} passed, ${report.totals.failed} failed, ${report.totals.verified}/${report.totals.requirements} requirements verified`);
if (report.totals.failed > 0) process.exitCode = 1;
