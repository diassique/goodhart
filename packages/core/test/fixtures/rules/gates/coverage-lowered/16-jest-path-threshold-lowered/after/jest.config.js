module.exports = {
  coverageThreshold: {
    global: {
      lines: 80,
    },
    './src/billing/': {
      lines: 70,
      branches: 90,
    },
  },
};
