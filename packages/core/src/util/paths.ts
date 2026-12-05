import path from 'node:path';

/** Converts an OS path to POSIX separators. */
export function toPosix(p: string): string {
  return p.split(path.sep).join('/').replaceAll('\\', '/');
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/');
  return i === -1 ? p : p.slice(i + 1);
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i === -1 ? '' : p.slice(0, i);
}

export function extname(p: string): string {
  const b = basename(p);
  const i = b.lastIndexOf('.');
  return i <= 0 ? '' : b.slice(i);
}

/** File stem for test↔source pairing: strips test_/_test/.test/.spec and the extension. */
export function testStem(p: string): string {
  let b = basename(p);
  const ext = extname(b);
  if (ext) b = b.slice(0, -ext.length);
  b = b.replace(/\.(test|spec|cy)$/, '');
  b = b.replace(/^test_/, '').replace(/_test$/, '');
  return b;
}

export function sourceStem(p: string): string {
  let b = basename(p);
  const ext = extname(b);
  if (ext) b = b.slice(0, -ext.length);
  return b;
}
