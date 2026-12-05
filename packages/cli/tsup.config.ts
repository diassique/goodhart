import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { cli: 'src/cli.ts', index: 'src/index.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  splitting: true,
  sourcemap: false,
  metafile: true,
  minify: false,
  treeshake: false,
  noExternal: [/.*/],
  dts: {
    entry: { index: 'src/index.ts' },
    resolve: ['@goodhart/core'],
    compilerOptions: {
      composite: false,
      allowImportingTsExtensions: true,
      rewriteRelativeImportExtensions: true,
      emitDeclarationOnly: true,
      paths: { '@goodhart/core': ['../core/src/index.ts'] },
    },
  },
  banner: {
    js: "import { createRequire as __goodhartCreateRequire } from 'node:module'; const require = __goodhartCreateRequire(import.meta.url);",
  },
});
