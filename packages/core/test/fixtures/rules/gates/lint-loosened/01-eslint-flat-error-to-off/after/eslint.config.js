import js from '@eslint/js';

export default [
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    rules: {
      'no-console': 'off',
      eqeqeq: ['error', 'always'],
    },
  },
];
