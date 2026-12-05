#!/usr/bin/env node
// Entry point: checks the Node.js version before loading anything else.
const major = Number(process.versions.node.split('.')[0]);
if (!Number.isFinite(major) || major < 22) {
  process.stderr.write(`goodhart requires Node.js 22 or newer (found ${process.versions.node}).\n`);
  process.exit(2);
}
const { main } = await import('./main.ts');
process.exitCode = await main(process.argv.slice(2));
