// Expo config plugins run as CommonJS during prebuild.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { withAndroidManifest } = require('@expo/config-plugins');

// The local HRMS API currently uses HTTP. Persist this setting across prebuilds.
module.exports = function withLocalHttp(config) {
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return config;
  });
};
