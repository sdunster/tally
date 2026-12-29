// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const eslintPluginPrettierRecommended = require('eslint-plugin-prettier/recommended');

module.exports = defineConfig([
  expoConfig,
  // Runs Prettier as a lint rule, so unformatted code fails `npm run lint` (and CI).
  eslintPluginPrettierRecommended,
  {
    ignores: ['dist/*', 'coverage/*', 'src/**/__generated__/*'],
  },
]);
