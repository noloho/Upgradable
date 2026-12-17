// Runs tools/server-test.ts through Vite's module loader (same way as the balance simulation).
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const mod = await server.ssrLoadModule('/tools/server-test.ts');
const failed = await mod.main();
await server.close();
process.exit(failed ? 1 : 0);
