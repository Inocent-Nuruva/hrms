/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugins run as CommonJS. */
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('@expo/config-plugins');

module.exports = function withPayslipDownloads(config) {
  config = withMainApplication(config, (next) => {
    const registration = 'add(PayslipDownloadsPackage())';
    if (!next.modResults.contents.includes(registration)) {
      const anchor = '// add(MyReactNativePackage())';
      if (!next.modResults.contents.includes(anchor)) {
        throw new Error('Cannot register the payslip Downloads module in MainApplication.');
      }
      next.modResults.contents = next.modResults.contents.replace(anchor, registration);
    }
    return next;
  });

  return withDangerousMod(config, ['android', async (next) => {
    const destination = path.join(
      next.modRequest.platformProjectRoot,
      'app/src/main/java/com/hrms/employee/PayslipDownloadsPackage.kt',
    );
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'native/PayslipDownloadsPackage.kt'), destination);
    return next;
  }]);
};
