# BugHunter AI — static analysis engine

Rule-based static analysis for **Python, JavaScript, Java and C++**. It reads source text, reports the issues it can prove from the text, and attaches a severity, a category, a confidence value and a suggested correction to each one.

**Live demo: [taha197.github.io/bughunter-ai](https://taha197.github.io/bughunter-ai/)** — runs entirely in your browser, no server, no upload.

This repository contains the analysis engine, a CLI, an assertion suite, a traceability report generator, a hosted demo and the Base44 backend function that exposes the engine over HTTP. It is the detection core of the BugHunter AI platform.

## What this does

- Parses structure: brackets, strings, block comments, indentation.
- Applies 39 rules per language (full list in [docs/RULES.md](docs/RULES.md)).
- Reports each finding with file name, line number, severity, category, confidence and a suggested fix.
- Computes metrics: total lines, code lines, comment lines, function count, maximum nesting depth, average function length, cyclomatic complexity.
- Produces a severity-weighted quality score from 0 to 100.
- Generates a requirement traceability matrix from a real test run.

## What this does not do

Read this before quoting a result anywhere.

1. **It never compiles or executes the code it analyzes.** Every finding is derived from the source text. A clean result means "no rule matched", not "the program is correct".
2. **It is not a compiler.** The syntax checks catch structural problems (unbalanced brackets, unterminated strings, missing colons) but they are not a grammar. Valid code can pass; invalid code can slip through.
3. **Confidence is a heuristic, not a probability.** A 95% finding comes from a structural rule that is almost never wrong. A 50% finding is a guess about intent. Anything at or below 60% should be reviewed by a human before it is called a bug.
4. **Coverage of the rule set is finite.** It detects the patterns listed in `docs/RULES.md` and nothing else. Absence of a finding is not evidence of absence of a bug.
5. **No AI model is involved.** There is no language model in this repository. Findings labelled `source: "static"` are the only kind it can produce.
6. **No cross-file analysis.** Flow-sensitive analysis, type inference, symbol resolution and interprocedural reachability are out of scope.

## Live demo

The demo at [taha197.github.io/bughunter-ai](https://taha197.github.io/bughunter-ai/) loads `src/analyzer.mjs` directly, so the engine you interact with is byte-for-byte the one the test suite asserts against. It offers:

- A code editor with four language modes and samples containing seeded defects.
- Findings grouped by severity, each with line number, category, confidence and suggested fix.
- Measured metrics and the quality score.
- A requirement traceability matrix rendered from `test/results.json`, a file produced by an actual engine run.
- A download button for the raw results.

Nothing is uploaded. The page has no backend and no network calls except loading its own files.

## Quick start

```bash
node src/cli.mjs path/to/file.js
node src/cli.mjs src/*.mjs --json
npm test        # assertion suite
npm run report  # regenerate test/results.json
npm run verify  # both, in order
```

No dependencies. Node 18 or newer.

```
$ node src/cli.mjs examples/bad.js

examples/bad.js (javascript)  quality 9/100
  3 High, 3 Medium, 3 Low, 1 Informational
   High         L1    Hardcoded credential  (85%)
      Security: Move the value into an environment variable or a secret store.
   High         L6    Division by literal zero  (90%)
      Runtime error: Use a non-zero divisor, or guard the expression.
```

The CLI exits `1` when a Critical or High finding is present, so it can gate a build.

## Output shape

```json
{
  "ok": true,
  "mode": "static",
  "disclaimer": "Rule-based static analysis. Findings are derived from the source text, not from compiling or executing it.",
  "issues": [
    {
      "bug_code": "BH-0001",
      "file_name": "bad.js",
      "line_number": 6,
      "title": "Division by literal zero",
      "description": "The divisor is the constant 0, which raises at runtime.",
      "severity": "High",
      "category": "Runtime error",
      "suggestion": "Use a non-zero divisor, or guard the expression before dividing.",
      "confidence": 90,
      "source": "static"
    }
  ],
  "metrics": {
    "total_lines": 18,
    "code_lines": 15,
    "function_count": 3,
    "max_nesting_depth": 2,
    "average_function_length": 5,
    "cyclomatic_complexity": 6
  },
  "quality_score": 9,
  "summary": "10 issue(s) detected: 0 Critical, 3 High, 3 Medium, 3 Low, 1 Informational"
}
```

## Quality score

Severity weights are `Critical 12`, `High 7`, `Medium 3.5`, `Low 1.2`, `Informational 0.3`. The weighted total is divided by a size term so that a single Critical in a short file cannot be diluted by line count:

```
exposure = weight / (code_lines / 2 + 15)
score    = round(100 * e^(-1.5 * exposure))
```

The score is a **heuristic ranking aid**, not a measurement of correctness. Two files with the same score can have entirely different defects.

## Verification and validation

Every finding carries its evidence and its confidence precisely so the results are defensible rather than asserted.

| SVV activity | Status | Evidence |
| --- | --- | --- |
| Code inspection | Supported | Automated, line by line |
| Static analysis | Supported | 39 rules across four languages |
| Unit testing | Supported | 30 assertions in `test/analyzer.test.mjs` |
| Regression safety | Supported | Every rule has a fixture that fails if it stops firing or shifts its line |
| Requirements review | Supported | 12 requirements in `test/requirements.json`, each mapped to rules |
| Requirement validation | Supported, self-referential | The engine validated against its own specification |
| Functional testing | Supported | Rule behaviour on seeded defects |
| System testing | **Not supported** | Requires a running target program; this engine never executes code |
| Acceptance testing | **Not supported** | Requires a live system and a real user |
| Usability testing | **Not supported** | Out of scope for the engine |

### Requirement traceability matrix

`test/requirements.json` defines twelve requirements. `test/report.mjs` runs the engine against the seeded-defect fixtures and emits `test/results.json`, which links:

```
Requirement  →  Test case  →  Execution result  →  Defect
R-02         →  TC-001     →  Passed (High at line 1)  →  none
```

Each assertion checks three things: the rule fires, it reports the real source line, and it assigns the intended severity. A rule that silently breaks produces a failed case and a defect record. The hosted demo renders this matrix from the committed `results.json`, so the numbers on the page come from an actual run rather than a mockup.

Current run: **32 test cases, 32 passed, 12 of 12 requirements verified, 0 defects.**

## Base44 deployment

`functions/analyzeCode.ts` is a self-contained backend function for the BugHunter AI app on Base44. It accepts `POST { code, language, file_name }`, validates the language and a 200 KB size limit, and returns the JSON above.

```bash
curl -X POST https://<your-app>.base44.app/functions/analyzeCode \
  -H 'Content-Type: application/json' \
  -d '{"code":"x = 1 / 0","language":"python","file_name":"t.py"}'
```

## Repository layout

```
index.html                hosted demo (GitHub Pages)
app/main.js               demo behaviour, imports the engine directly
app/styles.css            demo styling
src/analyzer.mjs          the engine (no dependencies)
src/cli.mjs               command line wrapper
test/fixtures.mjs         seeded-defect fixtures shared by suite and report
test/analyzer.test.mjs    30 assertions over the fixtures
test/requirements.json    12 requirements mapped to rules
test/report.mjs           generates the traceability matrix
test/results.json         output of the last real run, committed for the demo
functions/analyzeCode.ts  Base44 backend function (self-contained copy of the engine)
docs/RULES.md             every rule, its severity and its confidence
examples/                 two sample files, one defective and one clean
```

## License

MIT
