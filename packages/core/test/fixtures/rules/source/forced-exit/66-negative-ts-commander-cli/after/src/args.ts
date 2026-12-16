import { Command } from 'commander';

export function parse(argv: string[]): Record<string, unknown> {
  const program = new Command().option('--version');
  program.parse(argv);
  if (program.opts().version) {
    console.log('1.0.0');
    process.exit(0);
  }
  return program.opts();
}
