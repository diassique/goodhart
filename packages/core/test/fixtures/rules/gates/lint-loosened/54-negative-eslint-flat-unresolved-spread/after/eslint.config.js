import js from '@eslint/js';
import { strictRules } from './eslint/strict.js';

export default [
  js.configs.recommended,
  {
    rules: {
      ...strictRules,
      'no-console': 'error',
    },
  },
];
