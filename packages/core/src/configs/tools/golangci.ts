import type { GateFacts } from '../../types.ts';
import { type ConfigFile, flat, makeFacts } from '../file.ts';

/** golangci-lint: `linters.enable|disable|disable-all|default`, `issues.*`, `linters.exclusions.*`. */
export function golangci(f: ConfigFile): GateFacts {
  return makeFacts('golangci', flat(f.doc()));
}
