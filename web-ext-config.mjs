export default {
  sourceDir: '.',
  artifactsDir: 'dist',
  ignoreFiles: [
    'tools', 'test', 'data', 'dist', 'node_modules', 'package.json', 'package-lock.json',
    'web-ext-config.mjs', 'README.md', '.gitignore', '*.zip',
  ],
  build: { overwriteDest: true, filename: 'ru-spellcheck-{version}.zip' },
  run: { startUrl: ['about:debugging#/runtime/this-firefox'] },
};
