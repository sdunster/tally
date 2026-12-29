// Learn more https://docs.expo.dev/guides/customizing-metro
const path = require('path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// @tally/core, shared with the web app, is outside this folder. It has no node_modules of its
// own, so anything its compiled code needs (such as @babel/runtime) comes from ours.
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../core')];
config.resolver.nodeModulesPaths = [
  ...(config.resolver.nodeModulesPaths ?? []),
  path.resolve(__dirname, 'node_modules'),
];

// expo-sqlite's web build runs SQLite as WebAssembly in a worker, which needs the .wasm
// asset and SharedArrayBuffer (cross-origin isolation headers) on the dev server.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};

module.exports = config;
