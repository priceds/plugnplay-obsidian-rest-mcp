import parser from '@typescript-eslint/parser';
import sonar from 'eslint-plugin-sonarjs';

export default [
  {
    files: ['src/**/*.ts', 'scripts/**/*.{ts,mjs}', 'tests/**/*.ts', 'bridge.cjs'],
    languageOptions: { parser },
    plugins: { sonar },
    rules: {
      curly: 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-unsafe-finally': 'error',
      'no-unreachable': 'error',
      'no-fallthrough': 'error',
      'sonar/cognitive-complexity': ['error', 12],
      'sonar/no-identical-functions': 'error',
      'sonar/no-all-duplicated-branches': 'error',
      'sonar/no-duplicated-branches': 'error',
      'sonar/no-redundant-boolean': 'error',
      'sonar/no-nested-switch': 'error',
    },
  },
];
