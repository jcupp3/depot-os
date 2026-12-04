// Serves the built site from dist/, as server.mjs did: SPA fallback, long cache for hashed assets,
// and noindex unless ALLOW_INDEXING=1 (the demo stays out of search results).
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

async function isFile(path: string) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export function staticSite(dir: string, noindex: boolean) {
  const root = resolve(dir);
  return async (pathname: string, head: boolean): Promise<Response> => {
    let rel: string;
    try {
      rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
    } catch {
      return new Response('Bad path', { status: 400 });
    }
    const asked = join(root, rel);
    const inside = asked === root || asked.startsWith(root + sep);
    // Anything that isn't a real file gets the app, so links into the site still load.
    const path = inside && (await isFile(asked)) ? asked : join(root, 'index.html');
    let body: Buffer;
    try {
      body = await readFile(path);
    } catch {
      return new Response('The site is not built yet. Run npm run build.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const headers: Record<string, string> = {
      'content-type': TYPES[extname(path)] ?? 'application/octet-stream',
      'cache-control': path.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (noindex) headers['x-robots-tag'] = 'noindex, nofollow';
    return new Response(head ? null : new Uint8Array(body), { status: 200, headers });
  };
}
