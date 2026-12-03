import { build, parseSync } from 'vite';

// The private, portable preview includes every screen in one module.
// The regular production build keeps its on-demand chunks.
const { output } = await build({
  logLevel: 'silent',
  build: {
    write: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});

const chunks = output.filter((file) => file.type === 'chunk');
const styles = output.filter((file) => file.type === 'asset' && file.fileName.endsWith('.css'));
if (chunks.length !== 1 || styles.length !== 1) {
  throw new Error('The portable preview needs one self-contained script and one stylesheet.');
}

// The bundler lists an inlined lazy import as a reference to its own chunk.
// Check the actual emitted script for any import that would request another file.
const [entry] = chunks;
const parsed = parseSync(entry.fileName, entry.code);
if (parsed.errors.length || entry.imports.length || parsed.module.staticImports.length || parsed.module.dynamicImports.length) {
  throw new Error('The portable script must run without importing another file.');
}

process.stdout.write(JSON.stringify({
  js: entry.code,
  css: Buffer.from(styles[0].source).toString('utf8'),
}));
