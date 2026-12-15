/* Builds the vault-isolation probe as a standalone bundle (esbuild) so it can
   drive the real store headlessly: Vite-only features are stubbed at the
   realities roster module (the probe seeds its own roster). */
import { build } from '/workspace/mu/node_modules/esbuild/lib/main.js';
await build({
  entryPoints: [process.argv[2] || '/workspace/mu/scripts/verify/vault-isolation-probe.ts'],
  bundle: true, platform: 'node', format: 'esm', outfile: '/tmp/vault-probe.mjs',
  logLevel: 'error', sourcemap: false, target: 'node20',
  define: { 'process.env.NODE_ENV': '"test"' },
  plugins: [{
    name: 'glob-stub',
    setup(b) {
      b.onLoad({ filter: /src\/realities\/index\.ts$/ }, async () => ({
        loader: 'ts',
        contents: `
/* headless stub for the probe: the probe seeds its own galaxy roster */
export const REALITIES: any[] = [];
export const RAW_REALITIES: any[] = [];
export function getReality(): any { return null; }
export function computeAllRealities(): any[] { return []; }
export function setRuntimeRealities(): void {}
export function folderNameForReality(): string { return ''; }
export function deriveFolderName(): string { return ''; }
export function createGalaxyData(o: any): any { return o; }
export function inclinedOrbitElements(): any { return { i: 0, node: 0, argPeri: 0 }; }
export function sanitizeRealityMeta(): any { return null; }
`,
      }));
    },
  }],
});
console.log('BUILT');
