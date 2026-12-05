import type { GateFacts } from '../../types.ts';
import { type ConfigFile, flat, makeFacts } from '../file.ts';

/** tsconfig / jsconfig: `compilerOptions.*`, `include`, `exclude`, `files`, `extends`. */
export function tsconfig(f: ConfigFile): GateFacts {
  return makeFacts('tsconfig', flat(f.json()));
}
