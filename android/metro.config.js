const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const expoResolve = config.resolver.resolveRequest;

// expo-sqlite uses a WebAssembly asset for its web worker. Expo's default
// resolver does not include .wasm, so the web bundle fails before rendering.
config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'wasm'])];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'tslib') {
    // Metro's Node SSR transform cannot consume tslib's CommonJS-backed
    // modules entry; the package's ESM entry has the same exports.
    return {
      type: 'sourceFile',
      filePath: path.join(__dirname, 'node_modules', 'tslib', 'tslib.es6.mjs'),
    };
  }
  if (platform === 'web' && moduleName === '@fluentui-react-native/button') {
    return {
      type: 'sourceFile',
      filePath: path.join(__dirname, 'src', 'components', 'ui', 'fluent-native-button-web-compat.tsx'),
    };
  }
  if (
    moduleName === 'query-string' &&
    /[\\/]node_modules[\\/]expo-router[\\/]/.test(context.originModulePath)
  ) {
    return {
      type: 'sourceFile',
      filePath: path.join(__dirname, 'src', 'lib', 'router-query-string.ts'),
    };
  }
  return expoResolve
    ? expoResolve(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
