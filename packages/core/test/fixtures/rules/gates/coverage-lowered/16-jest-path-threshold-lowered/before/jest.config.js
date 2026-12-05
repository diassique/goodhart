module.exports = {
  coverageThreshold: {
    global: {
      lines: 80,
    },
    './src/billing/': {
      lines: 95,
      branches: 90,
    },
  },
};
