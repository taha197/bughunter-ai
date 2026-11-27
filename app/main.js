// BugHunter AI — hosted demo
// The analyzer imported here is the exact same module the CLI and the test suite use,
// so what you see in the browser is what the assertions cover. Nothing is sent anywhere.

import { analyze } from '../src/analyzer.mjs';
import { fixtures } from '../test/fixtures.mjs';

const LANG_META = {
  javascript: { file: 'sample.js', defective: 'bad.js', clean: 'clean.js' },
  python: { file: 'sample.py', defective: 'bad.py', clean: 'clean.js' },
  java: { file: 'sample.java', defective: 'bad.java', clean: 'clean.js' },
  cpp: { file: 'sample.cpp', defective: 'bad.cpp', clean: 'clean.js' },
};

const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Informational'];
const SEV_CLASS = { Critical: 'critical', High: 'high', Medium: 'medium', Low: 'low', Informational: 'info' };

const el = (id) => document.getElementById(id);
const languageSelect = el('language');
const codeArea = el('code');
const gutter = el('gutter');
const fileLabel = el('fileLabel');
const charCount = el('charCount');
const analyzeBtn = el('analyzeBtn');
const editorError = el('editorError');
const resultsEmpty = el('resultsEmpty');
const resultsBody = el('resultsBody');

let current = null;          // last analysis result
let activeSeverities = new Set(SEVERITIES);

/* ---------------------------------------------------------------- editor */

function updateGutter() {
  const lines = codeArea.value.split('\n').length;
  let out = '';
  for (let i = 1; i <= lines; i += 1) out += i + '\n';
  gutter.textContent = out;
  charCount.textContent = `${codeArea.value.length.toLocaleString()} chars`;
}

function syncScroll() {
  gutter.scrollTop = codeArea.scrollTop;
}

function setCode(text) {
  codeArea.value = text;
  codeArea.scrollTop = 0;
  updateGutter();
  syncScroll();
}

function loadSample(kind) {
  const meta = LANG_META[languageSelect.value];
  fileLabel.textContent = meta.file;
  if (kind === 'empty') {
    setCode('');
    return;
  }
  const key = kind === 'clean' ? meta.clean : meta.defective;
  setCode(fixtures[key].code);
}

function showEditorError(message) {
  if (!message) {
    editorError.hidden = true;
    editorError.textContent = '';
    return;
  }
  editorError.textContent = message;
  editorError.hidden = false;
}

/* ---------------------------------------------------------------- results */

function scoreBand(score) {
  if (score === null || score === undefined) return '';
  if (score >= 80) return 'good';
  if (score >= 50) return 'warn';
  return 'bad';
}

function renderFilters(issues) {
  const host = el('sevFilters');
  host.innerHTML = '';
  for (const sev of SEVERITIES) {
    const count = issues.filter(i => i.severity === sev).length;
    if (count === 0) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sev-btn';
    btn.dataset.sev = sev;
    btn.setAttribute('aria-pressed', String(activeSeverities.has(sev)));
    btn.innerHTML = `${sev} <span class="n">${count}</span>`;
    btn.addEventListener('click', () => {
      if (activeSeverities.has(sev)) activeSeverities.delete(sev);
      else activeSeverities.add(sev);
      btn.setAttribute('aria-pressed', String(activeSeverities.has(sev)));
      renderIssues();
    });
    host.appendChild(btn);
  }
}

function renderIssues() {
  if (!current) return;
  const host = el('issueList');
  host.innerHTML = '';

  const visible = current.issues.filter(i => activeSeverities.has(i.severity));

  if (visible.length === 0) {
    const p = document.createElement('p');
    p.className = 'muted-small';
    p.style.padding = '10px 2px';
    p.textContent = current.issues.length === 0
      ? 'No rule matched this source. That means no known pattern was found, not that the code is correct.'
      : 'No findings match the selected severities.';
    host.appendChild(p);
    return;
  }

  for (const issue of visible) {
    const card = document.createElement('article');
    card.className = `issue ${issue.severity}`;

    const top = document.createElement('div');
    top.className = 'issue-top';

    const title = document.createElement('span');
    title.className = 'issue-title';
    title.textContent = issue.title;

    const line = document.createElement('span');
    line.className = 'issue-line';
    line.textContent = issue.line_number ? `L${issue.line_number}` : 'file';

    const conf = document.createElement('span');
    conf.className = 'issue-conf';
    conf.textContent = `${issue.confidence}% confidence · ${issue.severity}`;

    top.append(title, line, conf);

    const cat = document.createElement('div');
    cat.className = 'issue-cat';
    cat.textContent = `${issue.bug_code} · ${issue.category}`;

    const desc = document.createElement('p');
    desc.className = 'issue-desc';
    desc.textContent = issue.description;

    const fix = document.createElement('p');
    fix.className = 'issue-fix';
    const strong = document.createElement('b');
    strong.textContent = 'Fix: ';
    fix.append(strong, document.createTextNode(issue.suggestion));

    card.append(top, cat, desc, fix);
    host.appendChild(card);
  }
}

function renderMetrics(metrics) {
  const grid = el('metricGrid');
  grid.innerHTML = '';
  const rows = [
    ['Lines', metrics.total_lines],
    ['Code lines', metrics.code_lines],
    ['Comment lines', metrics.comment_lines],
    ['Blank lines', metrics.blank_lines],
    ['Functions', metrics.function_count],
    ['Max nesting', metrics.max_nesting_depth],
    ['Avg fn length', metrics.average_function_length],
    ['Cyclomatic', metrics.cyclomatic_complexity],
  ];
  for (const [label, value] of rows) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = String(value);
    wrap.append(dt, dd);
    grid.appendChild(wrap);
  }
}

function renderResult(result) {
  current = result;
  resultsEmpty.hidden = true;
  resultsBody.hidden = false;

  const scoreEl = el('scoreValue');
  scoreEl.textContent = result.quality_score === null ? '—' : String(result.quality_score);
  const scoreBox = scoreEl.parentElement;
  scoreBox.className = 'score ' + scoreBand(result.quality_score);

  el('summaryLine').textContent = result.summary;
  activeSeverities = new Set(SEVERITIES);
  renderFilters(result.issues);
  renderIssues();
  renderMetrics(result.metrics);

  el('disclaimer').textContent =
    'Rule-based static analysis of the source text. Nothing was compiled or executed. ' +
    'Confidence is a heuristic weight, not a probability. Findings at or below 60% confidence ' +
    'are intent guesses and need human review before being called defects.';
}

/* ---------------------------------------------------------------- actions */

function runAnalysis() {
  showEditorError(null);
  const code = codeArea.value;
  const language = languageSelect.value;

  if (!code.trim()) {
    showEditorError('Nothing to analyze. Load a sample or paste some code first.');
    return;
  }
  if (new TextEncoder().encode(code).length > 200 * 1024) {
    showEditorError('Source exceeds the 200 KB analysis limit.');
    return;
  }

  analyzeBtn.disabled = true;
  analyzeBtn.textContent = 'Analyzing…';

  // Yield a frame so the loading state paints before the (synchronous) analysis runs.
  requestAnimationFrame(() => {
    try {
      const result = analyze(code, language, fileLabel.textContent);
      renderResult(result);
    } catch (err) {
      showEditorError('Analysis failed: ' + (err && err.message ? err.message : String(err)));
    } finally {
      analyzeBtn.disabled = false;
      analyzeBtn.textContent = 'Analyze code';
    }
  });
}

languageSelect.addEventListener('change', () => {
  fileLabel.textContent = LANG_META[languageSelect.value].file;
  loadSample('defective');
});

for (const btn of document.querySelectorAll('[data-sample]')) {
  btn.addEventListener('click', () => {
    showEditorError(null);
    loadSample(btn.dataset.sample);
  });
}

codeArea.addEventListener('input', () => {
  updateGutter();
  showEditorError(null);
});
codeArea.addEventListener('scroll', syncScroll);
codeArea.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') {
    event.preventDefault();
    const start = codeArea.selectionStart;
    const end = codeArea.selectionEnd;
    codeArea.value = codeArea.value.slice(0, start) + '  ' + codeArea.value.slice(end);
    codeArea.selectionStart = codeArea.selectionEnd = start + 2;
    updateGutter();
  }
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault();
    runAnalysis();
  }
});

analyzeBtn.addEventListener('click', runAnalysis);

/* ---------------------------------------------------------------- V&V / RTM */

const BADGE = {
  'Verified': 'pass',
  'Partially Verified': 'partial',
  'Failed': 'fail',
  'Not Covered': 'none',
  'Passed': 'pass',
};

function badge(text) {
  const span = document.createElement('span');
  span.className = 'badge ' + (BADGE[text] || 'none');
  span.textContent = text;
  return span;
}

function cell(row, text, className) {
  const td = document.createElement('td');
  if (className) td.className = className;
  td.textContent = text;
  row.appendChild(td);
}

function renderTraceability(data) {
  const meta = el('rtmMeta');
  const when = new Date(data.generated_at);
  meta.textContent = `Generated from a real engine run on ${when.toLocaleString()} · engine v${data.engine_version} · ${data.mode} analysis`;

  const summary = el('rtmSummary');
  summary.innerHTML = '';
  const stats = [
    ['Requirements', data.totals.requirements, false],
    ['Verified', data.totals.verified, true],
    ['Test cases', data.totals.test_cases, false],
    ['Passed', data.totals.passed, true],
    ['Defects', data.totals.defects, false],
  ];
  for (const [label, value, ok] of stats) {
    const box = document.createElement('div');
    box.className = 'stat' + (ok ? ' ok' : '');
    const b = document.createElement('b');
    b.textContent = String(value);
    const s = document.createElement('span');
    s.textContent = label;
    box.append(b, s);
    summary.appendChild(box);
  }

  const body = el('rtmBody');
  body.innerHTML = '';
  for (const req of data.requirements) {
    const tr = document.createElement('tr');
    cell(tr, req.id, 'mono');
    cell(tr, req.title);
    cell(tr, req.cases.length ? `${req.cases.length} (${req.passed}/${req.total} passed)` : '—');
    const statusTd = document.createElement('td');
    statusTd.appendChild(badge(req.status));
    tr.appendChild(statusTd);
    cell(tr, req.defects.length ? req.defects.join(', ') : 'none', 'mono');
    body.appendChild(tr);
  }
  el('rtmTable').hidden = false;

  const caseBody = el('caseBody');
  caseBody.innerHTML = '';
  for (const c of data.cases) {
    const tr = document.createElement('tr');
    cell(tr, c.test_case, 'mono');
    cell(tr, c.requirement, 'mono');
    cell(tr, c.rule);
    cell(tr, `${c.fixture} (${c.language})`);
    cell(tr, c.expected);
    cell(tr, c.actual);
    const resultTd = document.createElement('td');
    resultTd.appendChild(badge(c.result));
    tr.appendChild(resultTd);
    caseBody.appendChild(tr);
  }
  el('caseCount').textContent = String(data.cases.length);
  el('vnvUnit').textContent = `${data.totals.test_cases} assertions`;

  const downloadBtn = el('downloadBtn');
  downloadBtn.disabled = false;
  downloadBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bughunter-results.json';
    a.click();
    URL.revokeObjectURL(url);
  });
}

async function loadTraceability() {
  const errorBox = el('rtmError');
  try {
    const response = await fetch('./test/results.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    renderTraceability(await response.json());
  } catch (err) {
    errorBox.hidden = false;
    errorBox.textContent =
      'Could not load test/results.json. Generate it with "npm run report" and reload. (' +
      (err && err.message ? err.message : String(err)) + ')';
    el('rtmMeta').textContent = 'No test run available.';
  }
}

/* ---------------------------------------------------------------- boot */

updateGutter();
loadSample('defective');
loadTraceability();
