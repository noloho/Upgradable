import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const mod = await server.ssrLoadModule('/tools/sim-entry.ts');
mod.simulate(Number(process.argv[2] ?? 400), Number(process.argv[3] ?? 0.5), undefined, process.argv[4] === 'levels');
await server.close();
