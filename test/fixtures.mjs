// Seeded-defect fixtures shared by the assertion suite and the report generator.
// Every fixture contains defects placed on known lines so assertions can check both
// that a rule fires and that it reports the correct line number.

export const fixtures = {
  'bad.js': { lang: 'javascript', code: `const API_KEY = "sk_live_9f8a7b6c5d4e";

function calculateTotal(items) {
  let total = 0;
  const discount = 10;
  total = items.length / 0;
  if (total == 0) {
    console.log("empty");
  }
  try {
    risky(items);
  } catch (e) {}
  return total;
  total = total + 1;
}

undeclared = 5;
` },
  'broken.js': { lang: 'javascript', code: `function f() {
  const x = "abc;
  return x;
` },
  'bad.py': { lang: 'python', code: `import os
from math import *

API_SECRET = "supersecretvalue"

def divide(a, b=[]):
    result = a / 0
    return result

def no_return(x):
    total = x + 1

def broken(x)
    return x

def risky():
    try:
        print("hi")
    except:
        pass

def run():
    data = [1, 2]
    return True
    print("never")
` },
  'bad.java': { lang: 'java', code: `import java.util.List;
import java.util.HashMap;

public class Calc {
    public int add(int a, int b) {
        try {
            return a + b;
        } catch (Exception e) {
        }
    }
    public String name() {
        System.out.println("calc");
    }
}
` },
  'bad.cpp': { lang: 'cpp', code: `#include <iostream>
#include <cstring>
using namespace std;

char* copyName(char* dest, const char* src) {
    strcpy(dest, src);
    return dest;
}

int compute(int n) {
    int* arr = new int[10];
    arr[n] = 5;
}
` },
  'oneline.js': { lang: 'javascript', code: `function f(){ try { return 1/0; } catch(e){} }\n` },
  'clean.js': { lang: 'javascript', code: `function add(a, b) {
  if (typeof a !== "number" || typeof b !== "number") {
    throw new TypeError("add expects numbers");
  }
  return a + b;
}

module.exports = { add };
` },
};

export const expectations = {
  'bad.js': [
    ['Hardcoded credential', 1, 'High'],
    ["Unused variable 'discount'", 5, 'Low'],
    ['Division by literal zero', 6, 'High'],
    ['Loose equality comparison', 7, 'Low'],
    ['Debug statement left in code', 8, 'Informational'],
    ['Empty catch block', 12, 'Medium'],
    ['Unreachable code', 14, 'Medium'],
    ["Assignment to undeclared variable 'undeclared'", 17, 'High'],
    ["Call to undefined function 'risky'", 11, 'Medium'],
  ],
  'broken.js': [
    ['Unterminated string literal', 2, 'Critical'],
  ],
  'bad.py': [
    ['Wildcard import', 2, 'Low'],
    ['Hardcoded credential', 4, 'High'],
    ['Mutable default argument', 6, 'High'],
    ['Division by literal zero', 7, 'High'],
    ['Missing colon after block statement', 13, 'Critical'],
    ['Bare except clause', 19, 'Medium'],
    ['Unreachable code', 25, 'Medium'],
    ['Print statement left in code', 18, 'Informational'],
  ],
  'bad.java': [
    ["Unused import 'List'", 1, 'Low'],
    ["Unused import 'HashMap'", 2, 'Low'],
    ['Empty catch block', 8, 'Medium'],
    ["Method 'name' has no return statement", 11, 'Critical'],
    ['System.out.println left in code', 12, 'Informational'],
  ],
  'bad.cpp': [
    ['using namespace std in a header-visible scope', 3, 'Informational'],
    ['Unsafe C string function', 6, 'High'],
    ['Possibly leaked allocation', null, 'Low'],
    ["Method 'compute' has no return statement", 10, 'Critical'],
  ],
  'oneline.js': [
    ['Division by literal zero', 1, 'High'],
    ['Empty catch block', 1, 'Medium'],
  ],
  'clean.js': [],
};
