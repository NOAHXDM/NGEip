const baseConfig = require('./karma.conf.js');

module.exports = function (config) {
  baseConfig(config, {
    browsers: ['ChromeHeadlessNoSandbox'],
    browserNoActivityTimeout: 120000,
    failOnEmptyTestSuite: true,
    client: {
      args: ['mealIntegration', process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST],
      jasmine: { timeoutInterval: 30000 },
    },
  });
};
