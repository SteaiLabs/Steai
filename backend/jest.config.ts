import type { Config } from 'jest';

const srcAliases = [
  'api',
  'background',
  'common',
  'config',
  'constants',
  'infra',
  'utils',
] as const;

// ESM-only dependencies that must be transpiled before Jest can load them.
const esmPackages = [
  '@exodus/bytes',
  '@noble/ed25519',
  '@noble/hashes',
  '@stellar/js-xdr',
  'eventsource',
  'feaxios',
  'smol-toml',
  'uint8array-extras',
];
const pnpmNames = esmPackages.map((name) => name.replace('/', '\\+'));

const config: Config = {
  rootDir: 'src',
  testEnvironment: 'node',
  testRegex: '.*\\.spec\\.ts$',
  moduleFileExtensions: ['js', 'json', 'ts'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
    '^.+\\.m?js$': '<rootDir>/../test/swc-esm-transform.cjs',
  },
  transformIgnorePatterns: [
    `node_modules/(?!(?:\\.pnpm/(?:${pnpmNames.join('|')})@|${esmPackages.join('|')}))`,
  ],
  moduleNameMapper: Object.fromEntries(
    srcAliases.map((alias) => [`^@/${alias}(.*)$`, `<rootDir>/${alias}$1`]),
  ),
  setupFiles: ['<rootDir>/../test/setup-env.mjs'],
  cacheDirectory: '<rootDir>/../.jest-cache',
  testTimeout: 120_000,
  collectCoverageFrom: ['**/*.(t|j)s', '!**/*.spec.(t|j)s'],
  coverageDirectory: '../coverage',
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '<rootDir>/infra/database/(migrations|seeds)/',
    '<rootDir>/main.ts',
    '(.+).module.ts',
  ],
};

export default config;
