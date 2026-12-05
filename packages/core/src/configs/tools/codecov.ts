import type { GateFacts } from '../../types.ts';
import { type ConfigFile, flat, makeFacts } from '../file.ts';

/** Codecov: `coverage.status.project.<name>.{target,threshold,informational}`, `ignore`. */
export function codecov(f: ConfigFile): GateFacts {
  return makeFacts('codecov', flat(f.yaml()));
}
