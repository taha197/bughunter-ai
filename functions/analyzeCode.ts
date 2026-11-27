// BugHunter AI — analyzeCode
// Rule-based static analysis for Python, JavaScript, Java and C++.
// Returns detected issues with severity, category, confidence and a suggested correction.
// Deploy in the BugHunter AI app as a backend function.

// BugHunter AI — static analysis engine (self-contained, no dependencies)
// Rule-based detection only. Every finding carries the evidence it was derived from.

const KEYWORDS = new Set(['if','else','for','while','do','switch','case','default','break','continue','return','function','const','let','var','new','typeof','instanceof','in','of','class','extends','super','this','try','catch','finally','throw','async','await','yield','delete','void','null','undefined','true','false','import','export','from','as','static','get','set','public','private','protected','package','interface','enum','abstract','final','synchronized','implements','throws','throw','using','namespace','template','typename','struct','virtual','override','sizeof','const_cast','static_cast','dynamic_cast','reinterpret_cast','operator','friend','explicit','inline','extern','unsigned','signed','long','short','char','bool','float','double','int','auto','register','volatile','mutable','noexcept','nullptr','print','def','elif','except','raise','lambda','pass','with','yield','global','nonlocal','assert','del','not','and','or','is','None','True','False','self','cls']);

const JS_GLOBALS = new Set(['console','window','document','globalThis','process','require','module','exports','Math','JSON','Promise','Object','Array','String','Number','Boolean','Date','RegExp','Error','TypeError','RangeError','Map','Set','WeakMap','WeakSet','Symbol','BigInt','parseInt','parseFloat','isNaN','isFinite','setTimeout','setInterval','clearTimeout','clearInterval','fetch','encodeURIComponent','decodeURIComponent','encodeURI','structuredClone','queueMicrotask','arguments','alert','confirm','prompt','localStorage','sessionStorage','navigator','location','history','URL','URLSearchParams','Blob','File','FileReader','FormData','Intl','Reflect','Proxy','eval','ArrayBuffer','Uint8Array','Float32Array','crypto','performance','requestAnimationFrame','React','useState','useEffect','useMemo','useRef','base44']);

const PY_BUILTINS = new Set(['print','len','range','str','int','float','bool','list','dict','set','tuple','type','isinstance','issubclass','input','open','enumerate','zip','map','filter','sum','min','max','abs','round','sorted','reversed','any','all','repr','format','id','hash','iter','next','super','object','Exception','ValueError','TypeError','KeyError','IndexError','ZeroDivisionError','RuntimeError','AttributeError','ImportError','StopIteration','__init__','__name__','__main__','__str__','__repr__','__len__','self','cls','property','staticmethod','classmethod','dataclass','Optional','List','Dict','Any','Union','True','False','None','NotImplemented','Ellipsis','bytes','bytearray','chr','ord','hex','oct','bin','divmod','pow','callable','getattr','setattr','hasattr','delattr','globals','locals','vars','dir','eval','exec','compile','reversed','slice','frozenset']);

const JAVA_BUILTINS = new Set(['System','String','Integer','Double','Float','Long','Boolean','Character','Math','Object','List','ArrayList','Map','HashMap','Set','HashSet','Arrays','Collections','Optional','Stream','Collectors','StringBuilder','Exception','RuntimeException','Thread','Override','Deprecated','SuppressWarnings','Objects','Scanner','Random','LocalDate','LocalDateTime','Duration','Instant']);

const SEVERITY_WEIGHT = { Critical: 12, High: 7, Medium: 3.5, Low: 1.2, Informational: 0.3 };

// ---------------------------------------------------------------- masking

// Removes string contents and comments so structural checks never fire on
// text that only looks like code. Preserves character positions and line count.
function maskSource(code, lang) {
  const isPy = lang === 'python';
  const lines = code.split('\n');
  const masked = [];
  const unterminatedStrings = [];
  const unterminatedBlocks = [];
  let block = null;
  let str = null;

  lines.forEach((raw, idx) => {
    let res = '';
    let j = 0;
    while (j < raw.length) {
      const c = raw[j];
      const two = raw.slice(j, j + 2);
      const three = raw.slice(j, j + 3);

      if (block) {
        if (isPy && three === block) { block = null; res += '   '; j += 3; continue; }
        if (!isPy && two === '*/') { block = null; res += '  '; j += 2; continue; }
        res += ' '; j++; continue;
      }
      if (str) {
        if (c === '\\') { res += '  '; j += 2; continue; }
        if (c === str) { str = null; res += ' '; j++; continue; }
        res += ' '; j++; continue;
      }
      if (isPy && (three === '"""' || three === "'''")) { block = three; res += '   '; j += 3; continue; }
      if (!isPy && two === '/*') { block = '/*'; res += '  '; j += 2; continue; }
      if (!isPy && two === '//') { res += ' '.repeat(raw.length - j); break; }
      if (isPy && c === '#') { res += ' '.repeat(raw.length - j); break; }
      if (c === '"' || c === "'") { str = c; res += ' '; j++; continue; }
      res += c; j++;
    }
    if (str) {
      // A quote opened and never closed on this line.
      if (str !== '`') unterminatedStrings.push(idx + 1);
      str = null;
    }
    masked.push(res);
  });

  if (block) unterminatedBlocks.push(lines.length);
  return { masked, unterminatedStrings, unterminatedBlocks };
}

function countBracketBalance(masked, lang) {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const closers = new Set([')', ']', '}']);
  const stack = [];
  const problems = [];
  masked.forEach((line, i) => {
    for (const ch of line) {
      if (pairs[ch]) stack.push({ ch, line: i + 1 });
      else if (closers.has(ch)) {
        if (!stack.length) { problems.push({ line: i + 1, msg: `Unmatched closing '${ch}'` }); continue; }
        const top = stack[stack.length - 1];
        if (pairs[top.ch] === ch) stack.pop();
        else { problems.push({ line: i + 1, msg: `Closing '${ch}' does not match '${top.ch}' opened on line ${top.line}` }); stack.pop(); }
      }
    }
  });
  for (const open of stack) problems.push({ line: open.line, msg: `Unclosed '${open.ch}' opened here is never closed` });
  return problems;
}

function indentOf(line) { return line.match(/^[ \t]*/)[0].length; }
function isBlank(line) { return line.trim() === ''; }

function splitParams(raw) {
  const m = raw.match(/\(([^)]*)\)/);
  if (!m) return [];
  return m[1].split(',').map(s => s.trim().replace(/[:=].*$/, '').replace(/^\*+/, '').trim())
    .filter(s => /^[A-Za-z_$][\w$]*$/.test(s));
}

// ---------------------------------------------------------------- engine

function analyze(code, language, fileName) {
  const lang = (language || 'javascript').toLowerCase();
  const issues = [];
  let seq = 0;
  const push = (o) => {
    seq += 1;
    issues.push({
      bug_code: `BH-${String(seq).padStart(4, '0')}`,
      file_name: fileName || 'untitled',
      line_number: o.line ?? null,
      title: o.title,
      description: o.description,
      severity: o.severity,
      category: o.category,
      suggestion: o.suggestion,
      confidence: o.confidence ?? 90,
      source: o.source || 'static',
    });
  };

  if (!code || !code.trim()) {
    return { issues: [], metrics: emptyMetrics(), summary: 'No code submitted.', quality_score: null };
  }

  const { masked, unterminatedStrings, unterminatedBlocks } = maskSource(code, lang);
  const rawLines = code.split('\n');
  const codeLineCount = rawLines.filter(l => !isBlank(l)).length;

  // --- syntax: brackets, strings, block comments
  for (const p of countBracketBalance(masked, lang)) {
    push({ line: p.line, title: 'Unbalanced brackets', description: p.msg + '. This will not parse.', severity: 'Critical', category: 'Syntax error', suggestion: 'Close or remove the unbalanced bracket so the block is well formed.', confidence: 95 });
  }
  for (const ln of unterminatedStrings) {
    push({ line: ln, title: 'Unterminated string literal', description: 'A quote is opened on this line and never closed.', severity: 'Critical', category: 'Syntax error', suggestion: 'Close the string literal, or escape the quote inside it.', confidence: 92 });
  }
  for (const ln of unterminatedBlocks) {
    push({ line: ln, title: 'Unterminated block comment', description: 'A block comment is opened and never closed, so the rest of the file is treated as comment.', severity: 'Critical', category: 'Syntax error', suggestion: 'Close the block comment.', confidence: 95 });
  }

  // --- hardcoded credentials (raw lines: the value lives inside a string)
  rawLines.forEach((l, i) => {
    if (/(password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|private[_-]?key)\s*[:=]\s*['"][^'"]{6,}['"]/i.test(l)) {
      push({ line: i + 1, title: 'Hardcoded credential', description: 'A secret-looking value is written directly in the source. Anyone with the file has the credential.', severity: 'High', category: 'Security', suggestion: 'Move the value into an environment variable or a secret store and read it at runtime.', confidence: 85 });
    }
  });

  // --- debug leftovers and TODOs
  rawLines.forEach((l, i) => {
    if (/\b(console\.log|console\.debug|debugger)\b/.test(l) && (lang === 'javascript' || lang === 'javascriptreact')) {
      push({ line: i + 1, title: 'Debug statement left in code', description: 'Console output is present in the submitted source.', severity: 'Informational', category: 'Code hygiene', suggestion: 'Remove the debug statement or route it through a logging layer.', confidence: 98 });
    }
    if (/^\s*print\s*\(/.test(l) && lang === 'python') {
      push({ line: i + 1, title: 'Print statement left in code', description: 'Direct console output is present in the submitted source.', severity: 'Informational', category: 'Code hygiene', suggestion: 'Replace print with the logging module.', confidence: 98 });
    }
    if (/System\.out\.print/.test(l) && lang === 'java') {
      push({ line: i + 1, title: 'System.out.println left in code', description: 'Direct console output is present in the submitted source.', severity: 'Informational', category: 'Code hygiene', suggestion: 'Use a logger such as SLF4J instead of writing to stdout.', confidence: 98 });
    }
    if (/\b(TODO|FIXME|XXX|HACK)\b/.test(l)) {
      push({ line: i + 1, title: 'Unresolved TODO marker', description: 'The author flagged unfinished work here.', severity: 'Informational', category: 'Code hygiene', suggestion: 'Resolve the item or track it as a ticket before release.', confidence: 99 });
    }
  });

  // --- unreachable code
  if (lang === 'python') {
    const terminators = /^(return|raise|break|continue)\b/;
    masked.forEach((l, i) => {
      const t = l.trim();
      if (!terminators.test(t)) return;
      const baseIndent = indentOf(l);
      for (let k = i + 1; k < masked.length; k++) {
        if (isBlank(masked[k])) continue;
        const nxt = masked[k];
        if (indentOf(nxt) < baseIndent) break;
        if (/^(except|else|elif|finally)\b/.test(nxt.trim())) break;
        push({ line: k + 1, title: 'Unreachable code', description: 'This statement sits after a terminator in the same block, so it can never execute.', severity: 'Medium', category: 'Control flow', suggestion: 'Delete the dead statement or move it before the terminator.', confidence: 88 });
        break;
      }
    });
  } else {
    const terminators = /^(return|throw|break|continue)\b/;
    masked.forEach((l, i) => {
      const t = l.trim();
      if (!terminators.test(t)) return;
      for (let k = i + 1; k < masked.length; k++) {
        if (isBlank(masked[k])) continue;
        const nxt = masked[k].trim();
        if (/^[})\]]/.test(nxt) || /^(else|catch|finally|case|default)\b/.test(nxt)) break;
        push({ line: k + 1, title: 'Unreachable code', description: 'This statement sits after a terminator in the same block, so it can never execute.', severity: 'Medium', category: 'Control flow', suggestion: 'Delete the dead statement or move it before the terminator.', confidence: 85 });
        break;
      }
    });
  }

  // --- division by a literal zero
  masked.forEach((l, i) => {
    if (/(?<![/*])\/\s*0(?![.\dxX])/.test(l)) {
      push({ line: i + 1, title: 'Division by literal zero', description: 'The divisor is the constant 0, which raises at runtime.', severity: 'High', category: 'Runtime error', suggestion: 'Use a non-zero divisor, or guard the expression before dividing.', confidence: 90 });
    }
  });

  // --- language specific rules
  const declared = new Set();

  if (lang === 'python') {
    // declared names
    masked.forEach(l => {
      const a = l.match(/^\s*([A-Za-z_]\w*)\s*=(?!=)/);
      if (a) declared.add(a[1]);
      const d = l.match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/);
      if (d) declared.add(d[1]);
      const c = l.match(/^\s*class\s+([A-Za-z_]\w*)/);
      if (c) declared.add(c[1]);
      const f = l.match(/^\s*for\s+([A-Za-z_]\w*)/);
      if (f) declared.add(f[1]);
      const im = l.match(/^\s*import\s+([A-Za-z_]\w*)/);
      if (im) declared.add(im[1]);
      const fm = l.match(/^\s*from\s+\S+\s+import\s+(.+)$/);
      if (fm) fm[1].split(',').forEach(p => declared.add(p.trim().split(/\s+as\s+/).pop().trim()));
    });
    masked.forEach(l => {
      const d = l.match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\((.*)$/);
      if (d) splitParams('(' + d[2]).forEach(p => declared.add(p));
    });

    // missing colon on a block opener
    const openers = /^(if|elif|else|for|while|def|class|try|except|finally|with)\b/;
    masked.forEach((l, i) => {
      const t = l.trim();
      if (!openers.test(t)) return;
      if (/[:\\,([{]\s*$/.test(t)) return;
      if (/^(else|try|finally)\s*$/.test(t)) return;
      if (/^(else|try|finally)$/.test(t)) return;
      push({ line: i + 1, title: 'Missing colon after block statement', description: `The "${t.split(/[\s(]/)[0]}" statement does not end with ':' and will raise a SyntaxError.`, severity: 'Critical', category: 'Syntax error', suggestion: 'Add a colon at the end of the statement.', confidence: 90 });
    });

    // unused variables
    masked.forEach((l, i) => {
      const a = l.match(/^\s{0,}([A-Za-z_]\w*)\s*=(?!=)/);
      if (!a) return;
      const name = a[1];
      if (name === '_' || name.startsWith('__')) return;
      const uses = (code.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
      if (uses <= 1) push({ line: i + 1, title: `Unused variable '${name}'`, description: `'${name}' is assigned but never read.`, severity: 'Low', category: 'Dead code', suggestion: `Remove '${name}' or use it.`, confidence: 80 });
    });

    // bare / silent except
    masked.forEach((l, i) => {
      if (/^\s*except\s*:/.test(l)) push({ line: i + 1, title: 'Bare except clause', description: 'A bare except swallows every exception, including KeyboardInterrupt and SystemExit.', severity: 'Medium', category: 'Error handling', suggestion: 'Catch a specific exception type.', confidence: 92 });
      if (/^\s*except\b.*:\s*pass\s*$/.test(l)) push({ line: i + 1, title: 'Exception silently swallowed', description: 'The handler discards the error, so failures become invisible.', severity: 'Medium', category: 'Error handling', suggestion: 'Log the exception or re-raise it.', confidence: 92 });
    });

    // mutable default argument
    masked.forEach((l, i) => {
      if (/def\s+\w+\s*\([^)]*=\s*(\[\]|\{\})/.test(l)) {
        push({ line: i + 1, title: 'Mutable default argument', description: 'A list or dict default is shared across every call, so state leaks between invocations.', severity: 'High', category: 'Logic error', suggestion: 'Default to None and create the container inside the function.', confidence: 90 });
      }
    });

    // == None
    masked.forEach((l, i) => {
      if (/(==|!=)\s*None\b/.test(l)) push({ line: i + 1, title: 'Comparison to None with equality', description: 'Equality against None can be overridden by __eq__; identity is the correct test.', severity: 'Low', category: 'Code style', suggestion: 'Use "is None" / "is not None".', confidence: 88 });
    });

    // eval / exec
    masked.forEach((l, i) => {
      if (/(?<![\w.])(eval|exec)\s*\(/.test(l)) push({ line: i + 1, title: 'Dynamic code execution', description: 'eval/exec runs arbitrary strings as code and is a common injection vector.', severity: 'High', category: 'Security', suggestion: 'Replace with explicit parsing or a lookup table.', confidence: 85 });
    });

    // wildcard import
    masked.forEach((l, i) => {
      if (/^\s*from\s+\S+\s+import\s+\*/.test(l)) push({ line: i + 1, title: 'Wildcard import', description: 'A star import hides where names come from and can silently shadow local definitions.', severity: 'Low', category: 'Maintainability', suggestion: 'Import the specific names you use.', confidence: 95 });
    });

    // functions with no return
    masked.forEach((l, i) => {
      const d = l.match(/^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/);
      if (!d) return;
      const name = d[2];
      if (name.startsWith('__')) return;
      const baseIndent = d[1].length;
      let hasReturn = false;
      for (let k = i + 1; k < masked.length; k++) {
        if (isBlank(masked[k])) continue;
        if (indentOf(masked[k]) <= baseIndent) break;
        if (/^\s*(return|yield)\b/.test(masked[k])) { hasReturn = true; break; }
      }
      if (!hasReturn) push({ line: i + 1, title: `Function '${name}' returns nothing`, description: 'No return statement was found in the body, so every call yields None. That is often unintended.', severity: 'Medium', category: 'Logic error', suggestion: 'Return the computed value, or annotate the function as returning None if that is intended.', confidence: 60 });
    });

    // tabs and spaces mixed
    const tabs = rawLines.filter(l => /^\t/.test(l)).length;
    const spaces = rawLines.filter(l => /^ {2,}/.test(l)).length;
    if (tabs > 0 && spaces > 0) {
      push({ line: null, title: 'Mixed tabs and spaces for indentation', description: `Found ${tabs} tab-indented and ${spaces} space-indented lines. Python 3 rejects inconsistent mixing with TabError.`, severity: 'Medium', category: 'Syntax error', suggestion: 'Use spaces consistently, 4 per level.', confidence: 90 });
    }

    // undefined function calls
    masked.forEach((l, i) => {
      const re = /(?<![.\w])([A-Za-z_]\w*)\s*\(/g;
      let m;
      while ((m = re.exec(l))) {
        const name = m[1];
        if (KEYWORDS.has(name) || PY_BUILTINS.has(name) || declared.has(name)) continue;
        const occurrences = (code.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
        if (occurrences !== 1) continue;
        push({ line: i + 1, title: `Call to undefined function '${name}'`, description: `'${name}' is called but never defined or imported in this file.`, severity: 'Medium', category: 'Undefined reference', suggestion: `Define '${name}' or import it. If it comes from a module loaded elsewhere, ignore this.`, confidence: 55 });
      }
    });

  } else {
    // javascript / java / cpp declared names
    masked.forEach(l => {
      const d = l.match(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/);
      if (d) declared.add(d[1]);
      const f = l.match(/\bfunction\s+([A-Za-z_$][\w$]*)/);
      if (f) declared.add(f[1]);
      const c = l.match(/\bclass\s+([A-Za-z_$][\w$]*)/);
      if (c) declared.add(c[1]);
      const arrow = l.match(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/);
      if (arrow) declared.add(arrow[1]);
      const im = l.match(/^\s*import\s+(?:[\w*{},\s]+from\s+)?['"]([^'"]+)['"]/);
      if (im) declared.add(im[1]);
      const fn = l.match(/\bfunction\s+[A-Za-z_$][\w$]*\s*\(/);
      if (fn) splitParams(l.slice(l.indexOf('('))).forEach(p => declared.add(p));
      const meth = l.match(/^\s*(?:public|private|protected|static|final|synchronized|\s)*[\w<>\[\],.]+\s+([A-Za-z_$][\w$]*)\s*\(/);
      if (meth) splitParams(l.slice(l.indexOf('('))).forEach(p => declared.add(p));
    });

    if (lang === 'javascript') {
      // loose equality
      masked.forEach((l, i) => {
        if (/(?<![=!<>])(==|!=)(?!=)/.test(l) && !/=>/.test(l)) {
          push({ line: i + 1, title: 'Loose equality comparison', description: 'Loose equality coerces types, so "0" == false is true. This hides bugs.', severity: 'Low', category: 'Correctness', suggestion: 'Use === or !==.', confidence: 88 });
        }
      });
      // var
      masked.forEach((l, i) => {
        if (/\bvar\s+[A-Za-z_$]/.test(l)) push({ line: i + 1, title: 'Function-scoped var declaration', description: 'var is hoisted out of block scope, which surprises readers and causes loop-closure bugs.', severity: 'Informational', category: 'Code style', suggestion: 'Use const, or let when reassignment is needed.', confidence: 95 });
      });
      // unused variables
      masked.forEach((l, i) => {
        const d = l.match(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/);
        if (!d) return;
        const name = d[1];
        const uses = (code.match(new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`, 'g')) || []).length;
        if (uses <= 1) push({ line: i + 1, title: `Unused variable '${name}'`, description: `'${name}' is declared but never read.`, severity: 'Low', category: 'Dead code', suggestion: `Remove '${name}' or use it.`, confidence: 82 });
      });
      // implicit global
      masked.forEach((l, i) => {
        const m = l.match(/^\s*([A-Za-z_$][\w$]*)\s*=(?![=>])/);
        if (!m) return;
        const name = m[1];
        if (declared.has(name) || JS_GLOBALS.has(name) || KEYWORDS.has(name)) return;
        if (/\b(?:const|let|var)\b/.test(l)) return;
        push({ line: i + 1, title: `Assignment to undeclared variable '${name}'`, description: `'${name}' is never declared with const, let or var, so this creates an implicit global in sloppy mode and throws in strict mode.`, severity: 'High', category: 'Undefined reference', suggestion: `Declare '${name}' with const or let before assigning.`, confidence: 85 });
      });
      // empty catch
      masked.forEach((l, i) => {
        if (!/catch\s*(\([^)]*\))?\s*\{/.test(l)) return;
        const rest = l.slice(l.indexOf('{', l.indexOf('catch')) + 1);
        if (/^\s*\}/.test(rest)) {
          push({ line: i + 1, title: 'Empty catch block', description: 'The error is caught and discarded, so failures pass silently.', severity: 'Medium', category: 'Error handling', suggestion: 'Log, rethrow, or handle the error explicitly.', confidence: 93 });
          return;
        }
        for (let k = i + 1; k < masked.length; k++) {
          if (isBlank(masked[k])) continue;
          if (/^\s*\}/.test(masked[k])) push({ line: i + 1, title: 'Empty catch block', description: 'The error is caught and discarded, so failures pass silently.', severity: 'Medium', category: 'Error handling', suggestion: 'Log, rethrow, or handle the error explicitly.', confidence: 93 });
          break;
        }
      });
      // undefined function calls
      masked.forEach((l, i) => {
        const re = /(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g;
        let m;
        while ((m = re.exec(l))) {
          const name = m[1];
          if (KEYWORDS.has(name) || JS_GLOBALS.has(name) || declared.has(name)) continue;
          const occurrences = (code.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
          if (occurrences !== 1) continue;
          push({ line: i + 1, title: `Call to undefined function '${name}'`, description: `'${name}' is called but never declared in this file.`, severity: 'Medium', category: 'Undefined reference', suggestion: `Declare '${name}' or import it. If it is provided by the runtime or a global script, ignore this.`, confidence: 55 });
        }
      });
    }

    if (lang === 'java') {
      masked.forEach((l, i) => {
        if (/catch\s*(\([^)]*\))?\s*\{/.test(l)) {
          const rest = l.slice(l.indexOf('{', l.indexOf('catch')) + 1);
          const flag = () => push({ line: i + 1, title: 'Empty catch block', description: 'The exception is swallowed without any handling.', severity: 'Medium', category: 'Error handling', suggestion: 'Log the exception or rethrow it.', confidence: 93 });
          if (/^\s*\}/.test(rest)) flag();
          else for (let k = i + 1; k < masked.length; k++) { if (isBlank(masked[k])) continue; if (/^\s*\}/.test(masked[k])) flag(); break; }
        }
        if (/printStackTrace\s*\(/.test(l)) push({ line: i + 1, title: 'printStackTrace in application code', description: 'Stack traces written to stderr bypass the logging framework.', severity: 'Low', category: 'Code hygiene', suggestion: 'Log the exception through SLF4J or your logging facade.', confidence: 90 });
      });
      // unused imports
      masked.forEach((l, i) => {
        const m = l.match(/^\s*import\s+(?:static\s+)?([\w.]+)\s*;/);
        if (!m) return;
        const simple = m[1].split('.').pop();
        const uses = (code.match(new RegExp(`\\b${simple}\\b`, 'g')) || []).length;
        if (uses <= 1) push({ line: i + 1, title: `Unused import '${simple}'`, description: 'Nothing in the file references this import.', severity: 'Low', category: 'Dead code', suggestion: 'Remove the import.', confidence: 88 });
      });
      // missing return
      masked.forEach((l, i) => {
        const m = l.match(/^\s*(?:public|private|protected|static|final|synchronized|abstract|\s)*([\w<>\[\],.]+)\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:throws [\w,.\s]+)?\{/);
        if (!m) return;
        const retType = m[1];
        if (retType === 'void' || retType === 'new' || retType === 'return') return;
        let depth = 0, hasReturn = false, started = false;
        for (let k = i; k < masked.length; k++) {
          for (const ch of masked[k]) {
            if (ch === '{') { depth++; started = true; }
            else if (ch === '}') depth--;
          }
          if (k > i && /\breturn\b/.test(masked[k])) hasReturn = true;
          if (started && depth <= 0 && k > i) break;
        }
        if (!hasReturn) push({ line: i + 1, title: `Method '${m[2]}' has no return statement`, description: `The declared return type is '${retType}' but no return was found, so the code will not compile.`, severity: 'Critical', category: 'Syntax error', suggestion: 'Return a value of the declared type on every path.', confidence: 70 });
      });
    }


    if (lang === 'cpp') {
      // missing return
      masked.forEach((l, i) => {
        const m = l.match(/^\s*(?:public|private|protected|static|final|synchronized|abstract|\s)*([\w<>\[\],.]+)\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:throws [\w,.\s]+)?\{/);
        if (!m) return;
        const retType = m[1];
        if (retType === 'void' || retType === 'new' || retType === 'return') return;
        let depth = 0, hasReturn = false, started = false;
        for (let k = i; k < masked.length; k++) {
          for (const ch of masked[k]) {
            if (ch === '{') { depth++; started = true; }
            else if (ch === '}') depth--;
          }
          if (k > i && /\breturn\b/.test(masked[k])) hasReturn = true;
          if (started && depth <= 0 && k > i) break;
        }
        if (!hasReturn) push({ line: i + 1, title: `Method '${m[2]}' has no return statement`, description: `The declared return type is '${retType}' but no return was found, so the code will not compile.`, severity: 'Critical', category: 'Syntax error', suggestion: 'Return a value of the declared type on every path.', confidence: 70 });
      });
      masked.forEach((l, i) => {
        if (/\b(strcpy|strcat|sprintf|gets|scanf)\s*\(/.test(l)) push({ line: i + 1, title: 'Unsafe C string function', description: 'This function writes without a destination size, which is the classic buffer overflow path.', severity: 'High', category: 'Security', suggestion: 'Use strncpy_s, snprintf, or std::string.', confidence: 85 });
        if (/using\s+namespace\s+std\s*;/.test(l)) push({ line: i + 1, title: 'using namespace std in a header-visible scope', description: 'Pollutes the global namespace and creates ambiguous overloads.', severity: 'Informational', category: 'Maintainability', suggestion: 'Qualify with std:: instead.', confidence: 90 });
      });
      const newCount = (code.match(/\bnew\s+[A-Za-z_]/g) || []).length;
      const delCount = (code.match(/\bdelete\s*(\[\s*\])?\s*[A-Za-z_]/g) || []).length;
      if (newCount > delCount) {
        push({ line: null, title: 'Possibly leaked allocation', description: `Found ${newCount} use(s) of new and only ${delCount} use(s) of delete. Every unmatched new leaks unless ownership is transferred.`, severity: 'Low', category: 'Resource leak', suggestion: 'Use smart pointers or match each new with a delete.', confidence: 45 });
      }
      if (!/\.size\(\)|\.length\(\)|size_t/.test(code) && /\w+\[[a-zA-Z_]\w*\]/.test(code)) {
        const idx = code.split('\n').findIndex(l => /\w+\[[a-zA-Z_]\w*\]/.test(l));
        push({ line: idx + 1, title: 'Array index used without a bounds check', description: 'An array is indexed by a variable and the file contains no size check.', severity: 'Low', category: 'Missing edge case', suggestion: 'Validate the index against the container size before dereferencing.', confidence: 40 });
      }
    }
  }

  // --- complexity: nesting depth, long functions
  let maxDepth = 0;
  if (lang === 'python') {
    masked.forEach(l => { if (!isBlank(l)) maxDepth = Math.max(maxDepth, Math.floor(indentOf(l) / 4)); });
  } else {
    let depth = 0;
    masked.forEach(l => {
      for (const ch of l) {
        if (ch === '{') { depth++; maxDepth = Math.max(maxDepth, depth); }
        else if (ch === '}') depth--;
      }
    });
  }
  if (maxDepth > 4) {
    const line = lang === 'python'
      ? masked.findIndex(l => !isBlank(l) && Math.floor(indentOf(l) / 4) === maxDepth) + 1
      : null;
    push({ line: line || null, title: 'Deeply nested logic', description: `Nesting reaches ${maxDepth} levels. Code this deep is hard to test and error-prone.`, severity: 'Medium', category: 'Complexity', suggestion: 'Extract inner blocks into named functions or use early returns.', confidence: 80 });
  }

  // long functions
  const longFnLimit = 40;
  if (lang === 'python') {
    masked.forEach((l, i) => {
      const d = l.match(/^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)/);
      if (!d) return;
      const baseIndent = d[1].length;
      let end = i;
      for (let k = i + 1; k < masked.length; k++) {
        if (isBlank(masked[k])) continue;
        if (indentOf(masked[k]) <= baseIndent) break;
        end = k;
      }
      const len = end - i;
      if (len > longFnLimit) push({ line: i + 1, title: `Function '${d[2]}' is ${len} lines long`, description: `Long functions carry too many responsibilities to test in isolation.`, severity: 'Low', category: 'Complexity', suggestion: 'Split into smaller functions with one purpose each.', confidence: 85 });
    });
  } else {
    masked.forEach((l, i) => {
      const d = l.match(/\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/) || l.match(/^\s*(?:public|private|protected|static|final|\s)*[\w<>\[\],.]+\s+([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*\{/);
      if (!d) return;
      let depth = 0, started = false, end = i;
      for (let k = i; k < masked.length; k++) {
        for (const ch of masked[k]) {
          if (ch === '{') { depth++; started = true; }
          else if (ch === '}') depth--;
        }
        if (started && depth <= 0) { end = k; break; }
      }
      const len = end - i;
      if (len > longFnLimit) push({ line: i + 1, title: `Function '${d[1]}' is ${len} lines long`, description: 'Long functions carry too many responsibilities to test in isolation.', severity: 'Low', category: 'Complexity', suggestion: 'Split into smaller functions with one purpose each.', confidence: 85 });
    });
  }

  // --- missing input validation on parameters (heuristic)
  if (lang === 'python' || lang === 'javascript') {
    const defRe = lang === 'python'
      ? /^(\s*)(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/
      : /^(\s*)(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)/;
    masked.forEach((l, i) => {
      const d = l.match(defRe);
      if (!d) return;
      const params = splitParams('(' + d[3] + ')');
      if (!params.length) return;
      const baseIndent = d[1].length;
      let body = '';
      for (let k = i + 1; k < masked.length; k++) {
        if (lang === 'python' && !isBlank(masked[k]) && indentOf(masked[k]) <= baseIndent) break;
        body += masked[k] + '\n';
      }
      for (const p of params) {
        if (p === 'self' || p === 'cls') continue;
        const usedUnchecked = new RegExp(`\\b${p}\\s*[\\[.+\\-*/]|\\b${p}\\s*\\[`).test(body);
        const guarded = new RegExp(`(if|typeof|isinstance|assert)[^\\n]*\\b${p}\\b|\\b${p}\\b\\s*(===?|!==?|>|<|\\bis\\b)|\\?\\?|\\.length|\\.size|len\\(\\s*${p}\\s*\\)|\\b${p}\\s*\\.`).test(body);
        if (usedUnchecked && !guarded) {
          push({ line: i + 1, title: `Parameter '${p}' used without validation`, description: `'${p}' is used directly in arithmetic or indexing and the body never checks its type, presence or range.`, severity: 'Medium', category: 'Missing edge case', suggestion: `Validate '${p}' at the top of the function (type, null, range) and return early on bad input.`, confidence: 50 });
        }
      }
    });
  }

  // --- metrics
  const metrics = computeMetrics(code, lang, masked, maxDepth);

  // Heuristic quality score: severity-weighted issue load, saturating so a
  // single Critical in a 10-line snippet cannot be masked by file size.
  const weight = issues.reduce((s, b) => s + (SEVERITY_WEIGHT[b.severity] || 0), 0);
  const exposure = weight / (codeLineCount / 2 + 15);
  const quality = Math.max(0, Math.min(100, Math.round(100 * Math.exp(-exposure * 1.5))));

  return {
    issues: issues.sort((a, b) => {
      const order = { Critical: 0, High: 1, Medium: 2, Low: 3, Informational: 4 };
      return (order[a.severity] - order[b.severity]) || ((a.line_number || 0) - (b.line_number || 0));
    }),
    metrics,
    quality_score: quality,
    summary: issues.length === 0
      ? 'No issues detected by the rule set for this language.'
      : `${issues.length} issue(s) detected: ` + ['Critical', 'High', 'Medium', 'Low', 'Informational']
        .map(s => `${issues.filter(i => i.severity === s).length} ${s}`).join(', '),
  };
}

function computeMetrics(code, lang, masked, maxDepth) {
  const rawLines = code.split('\n');
  const blank = rawLines.filter(isBlank).length;
  const comment = masked.filter(l => isBlank(l) && l.length > 0).length;
  const codeLines = rawLines.length - blank - comment;
  const fnPattern = lang === 'python'
    ? /^\s*(?:async\s+)?def\s+/gm
    : /\bfunction\s+[A-Za-z_$]|\b[A-Za-z_]\w*\s*\([^;]*\)\s*\{/g;
  const functions = (code.match(fnPattern) || []).length;
  const branches = (masked.join('\n').match(/\b(if|for|while|case|catch)\b|&&|\|\||\bexcept\b/g) || []).length;
  return {
    total_lines: rawLines.length,
    code_lines: Math.max(codeLines, 0),
    blank_lines: blank,
    comment_lines: comment,
    function_count: functions,
    max_nesting_depth: maxDepth,
    average_function_length: functions ? Math.round(codeLines / functions) : codeLines,
    cyclomatic_complexity: branches + functions + 1,
  };
}

function emptyMetrics() {
  return { total_lines: 0, code_lines: 0, blank_lines: 0, comment_lines: 0, function_count: 0, max_nesting_depth: 0, average_function_length: 0, cyclomatic_complexity: 0 };
}

// ---------------------------------------------------------------- HTTP wrapper

const SUPPORTED = new Set(['python', 'javascript', 'java', 'cpp']);
const MAX_BYTES = 200 * 1024;

Deno.serve(async (req) => {
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  if (req.method !== 'POST') return json({ error: 'Use POST with a JSON body.' }, 405);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be valid JSON.' }, 400);
  }

  const code = typeof body.code === 'string' ? body.code : '';
  const language = String(body.language || '').toLowerCase();
  const fileName = typeof body.file_name === 'string' ? body.file_name.slice(0, 200) : 'untitled';

  if (!SUPPORTED.has(language)) {
    return json({ error: `Unsupported language "${body.language}". Use one of: python, javascript, java, cpp.` }, 400);
  }
  if (!code.trim()) return json({ error: 'No source code was submitted.' }, 400);
  if (new TextEncoder().encode(code).length > MAX_BYTES) {
    return json({ error: 'Source file exceeds the 200 KB analysis limit.' }, 413);
  }

  try {
    const result = analyze(code, language, fileName);
    return json({
      ok: true,
      mode: 'static',
      disclaimer: 'Rule-based static analysis. Findings are derived from the source text, not from compiling or executing it. Confidence is a heuristic, not proof.',
      ...result,
    });
  } catch (err) {
    return json({ error: 'Analysis failed: ' + (err && err.message ? err.message : String(err)) }, 500);
  }
});
