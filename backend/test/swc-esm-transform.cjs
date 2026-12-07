// Jest transformer for ESM-only packages in node_modules (see transformIgnorePatterns in
// jest.config.ts). ts-jest handles our own TypeScript; this only rewrites .js/.mjs to CommonJS.
const { transformSync } = require('@swc/core');

/** @type {import('@jest/transform').SyncTransformer} */
module.exports = {
  process(source, filename) {
    const { code, map } = transformSync(source, {
      filename,
      sourceMaps: 'inline',
      module: { type: 'commonjs' },
      jsc: {
        target: 'es2022',
        parser: {
          syntax: 'ecmascript',
          dynamicImport: true,
          jsx: filename.endsWith('.jsx'),
        },
      },
    });

    return { code, map };
  },
};
