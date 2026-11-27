function add(a, b) {
  if (typeof a !== "number" || typeof b !== "number") {
    throw new TypeError("add expects numbers");
  }
  return a + b;
}

module.exports = { add };
