# Rule reference

Every rule the engine can fire. Confidence is a heuristic weight attached to the finding, not a probability that the code is wrong. Rules at or below 60% are intent guesses and need human review.

## Common to all languages

| Rule | Severity | Confidence | Basis |
| --- | --- | --- | --- |
| Unbalanced brackets | Critical | 95 | Bracket stack over masked source |
| Unterminated string literal | Critical | 92 | Quote opened, never closed on the line |
| Unterminated block comment | Critical | 95 | Comment opened, never closed before EOF |
| Hardcoded credential | High | 85 | `password` / `secret` / `api_key` / `token` assigned a 6+ character string literal |
| Division by literal zero | High | 90 | `/ 0` where the divisor is the constant, not a variable |
| Unreachable code | Medium | 85 (JS/Java/C++), 88 (Python) | Statement after `return` / `throw` / `break` / `continue` in the same block |
| Unresolved TODO marker | Informational | 99 | `TODO` / `FIXME` / `XXX` / `HACK` |
| Deeply nested logic | Medium | 80 | Nesting depth greater than 4 |
| Function longer than 40 lines | Low | 85 | Function body span |
| Parameter used without validation | Medium | 50 | Parameter used in arithmetic or indexing, with no type, null or range guard in the body |

## JavaScript

| Rule | Severity | Confidence | Basis |
| --- | --- | --- | --- |
| Assignment to undeclared variable | High | 85 | `name =` with no `const` / `let` / `var` and no other declaration |
| Empty catch block | Medium | 93 | `catch (...) {}` with no statement in the body |
| Call to undefined function | Medium | 55 | Name is called, declared nowhere, and appears exactly once in the file |
| Unused variable | Low | 82 | Declared with `const` / `let` / `var`, referenced once in total |
| Loose equality comparison | Low | 88 | `==` or `!=` without a third `=` |
| Function-scoped `var` declaration | Informational | 95 | `var` present |
| Debug statement left in code | Informational | 98 | `console.log`, `console.debug`, `debugger` |

## Python

| Rule | Severity | Confidence | Basis |
| --- | --- | --- | --- |
| Missing colon after block statement | Critical | 90 | `if` / `for` / `while` / `def` / `class` / `try` / `with` line not ending in `:` |
| Mutable default argument | High | 90 | `def f(x=[])` or `def f(x={})` |
| Dynamic code execution | High | 85 | `eval(` or `exec(` |
| Bare except clause | Medium | 92 | `except:` with no exception type |
| Exception silently swallowed | Medium | 92 | `except ...: pass` |
| Function returns nothing | Medium | 60 | `def` body with no `return` and no `yield` |
| Mixed tabs and spaces | Medium | 90 | Both indentation styles present in one file |
| Unused variable | Low | 80 | Assigned at statement start, referenced once in total |
| Comparison to None with equality | Low | 88 | `== None` or `!= None` |
| Wildcard import | Low | 95 | `from x import *` |
| Call to undefined function | Medium | 55 | Called, not defined, not imported, appears once |
| Print statement left in code | Informational | 98 | `print(` at statement start |

## Java

| Rule | Severity | Confidence | Basis |
| --- | --- | --- | --- |
| Method has no return statement | Critical | 70 | Non-void return type, no `return` in the body span |
| Empty catch block | Medium | 93 | `catch (...) {}` with no statement |
| Unused import | Low | 88 | Imported simple name referenced once in total |
| `printStackTrace` in application code | Low | 90 | Direct call present |
| `System.out.println` left in code | Informational | 98 | Direct call present |

## C++

| Rule | Severity | Confidence | Basis |
| --- | --- | --- | --- |
| Method has no return statement | Critical | 70 | Non-void return type, no `return` in the body span |
| Unsafe C string function | High | 85 | `strcpy`, `strcat`, `sprintf`, `gets`, `scanf` |
| Possibly leaked allocation | Low | 45 | Count of `new` exceeds count of `delete` |
| Array index used without a bounds check | Low | 40 | Variable index with no `.size()`, `.length()` or `size_t` anywhere in the file |
| `using namespace std` | Informational | 90 | Present at file scope |

## Why some rules carry low confidence

`Call to undefined function` cannot see other files, so a helper imported by a build step or defined globally looks undefined. `Parameter used without validation` cannot know whether the caller already validated. `Possibly leaked allocation` counts occurrences instead of tracking ownership. `Array index used without a bounds check` cannot prove the index is unchecked, only that no size reference exists in the file.

These rules are useful as review prompts. They are not safe to report as confirmed defects, and the UI must not present them that way.

## Rules deliberately not implemented

Flow-sensitive analysis, type inference, cross-file symbol resolution, data-flow taint tracking and interprocedural reachability are all out of scope. Each would require a real parser and a symbol table, which would make this a different project.
