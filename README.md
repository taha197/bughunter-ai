# BugHunter AI — static analysis engine

Rule-based static analysis for **Python, JavaScript, Java and C++**. It reads source text, reports the issues it can prove from the text, and attaches a severity, a category, a confidence value and a suggested correction to each one.

This repository contains the analysis engine, a CLI, a test suite and the Base44 backend function that exposes the engine over HTTP. It is the detection core of the BugHunter AI platform.

## What this does

- Parses structure: brackets, strings, block comments, indentation.
- Applies a rule set per language (full list in [docs/RULES.md](docs/RULES.md)).
- Reports each finding with file name, line number, severity, category, confidence and a suggested fix.
- Computes metrics: total lines, code lines, comment lines, function count, maximum nesting depth, average function length, cyclomatic complexity.
- Produces a severity-weighted quality score from 0 to 100.

## What this does not do

Read this before quoting a result anywhere.

1. **It never compiles or executes the code it analyzes.** Every finding is derived from the source text. A clean result means "no rule matched", not "the program is correct".
2. **It is not a compiler.** The syntax checks catch structural problems (unbalanced brackets, unterminated strings, missing colons) but they are not a grammar. Valid code can pass; invalid code can slip through.
3. **Confidence is a heuristic, not a probability.** A 95% finding comes from a structural rule that is almost never wrong. A 50% finding is a guess about intent. Anything at or below 60% should be reviewed by a human before it is called a bug.
4. **Coverage of the rule set is finite.** It detects the patterns listed in `docs/RULES.md` and nothing else. Absence of a finding is not evidence of absence of a bug.
5. **No AI model is involved.** There is no language model in this repository. Findings labelled `source: "static"` are the only kind it can produce.

## Quick start

```bash
node src/cli.mjs path/to/file.js
node src/cli.mjs src/*.mjs --json
npm test
```

No dependencies. Node 18 or newer.

Example:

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

## Base44 deployment

`functions/analyzeCode.ts` is a self-contained backend function for the BugHunter AI app on Base44. It accepts `POST { code, language, file_name }`, validates language and a 200 KB size limit, and returns the JSON above.

```bash
curl -X POST https://<your-app>.base44.app/functions/analyzeCode \
  -H 'Content-Type: application/json' \
  -d '{"code":"x = 1 / 0","language":"python","file_name":"t.py"}'
```

## Verification and validation relevance

The engine is designed to be defensible in an SVV context, which is why every finding carries its evidence and its confidence:

| SVV activity | How this repository supports it |
| --- | --- |
| Code inspection | Automated inspection of the submitted source, line by line |
| Static analysis | The rule set in `docs/RULES.md` |
| Unit testing | `npm test` — 30 assertions over six fixtures with seeded defects plus a clean-code fixture |
| Regression safety | Each rule has a fixture that fails if the rule stops firing or shifts its line number |

The test suite asserts three things per rule: that the finding appears, that its line number is the real line, and that its severity is the intended one. A rule that silently breaks fails the suite.

## Repository layout

```
src/analyzer.mjs          the engine (no dependencies)
src/cli.mjs               command line wrapper
test/analyzer.test.mjs    assertion suite with seeded-defect fixtures
functions/analyzeCode.ts  Base44 backend function (self-contained copy of the engine)
docs/RULES.md             every rule, its severity and its confidence
```

## License

MIT
