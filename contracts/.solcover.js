module.exports = {
  istanbulReporter: ["html", "lcov"],
  skipFiles: ["test"],
  // instrumented FHE tests run several times slower, more so on a CI runner
  mocha: { timeout: 300000 },
};
