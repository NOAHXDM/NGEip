const baseConfig = require('./karma.conf.js');

module.exports = function (config) {
  baseConfig(config, {
    browsers: ['ChromeHeadlessNoSandbox'],
    browserNoActivityTimeout: 120000,
    failOnEmptyTestSuite: true,
    client: {
      args: ['evaluationIntegration', process.env.FIRESTORE_EMULATOR_HOST],
      jasmine: { timeoutInterval: 30000 },
    },
  });
};
