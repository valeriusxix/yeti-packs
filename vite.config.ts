import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Runs the same handlers locally that Vercel runs in production. */
const api = (): Plugin => ({
  name: 'yeti-api',
  configureServer(server) {
    server.middlewares.use('/api', async (req, res) => {
      const name = (req.url ?? '').split('?')[0]!.replace(/^\//, '');
      const { routes } = (await server.ssrLoadModule('/server/app.ts')) as typeof import('./server/app.js');
      const route = routes[name];
      if (!route || route.method !== req.method) {
        res.statusCode = 404;
        return res.end();
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const headers = new Headers(Object.entries(req.headers).flatMap(([key, value]) => (typeof value === 'string' ? [[key, value] as [string, string]] : [])));
      const answer = await route.handle(
        new Request(`http://localhost/api/${name}`, { method: req.method, headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }),
      );
      res.statusCode = answer.status;
      answer.headers.forEach((value, key) => res.setHeader(key, value));
      res.end(await answer.text());
    });
  },
});

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return { plugins: [react(), api()], test: { include: ['test/**/*.test.{ts,tsx}'] } } as never;
});
