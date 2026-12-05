import js from '@eslint/js';

export default [
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    rules: {
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
];
