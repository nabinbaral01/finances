import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import type { NextFunction, Request, Response } from 'express';

/**
 * Jinsi Khata (apps/jinsi, Next.js with basePath /jinsi) runs as its own process. This forwards
 * every /jinsi request to it, so both systems are one website: one address for the office and one
 * login cookie (pa_session), which Jinsi checks against the shared database.
 *
 * JINSI_URL: where Jinsi runs, e.g. http://127.0.0.1:3001. Unset = /jinsi is not served here
 * (for example on Vercel, where vercel.json forwards /jinsi instead).
 */
export function jinsiProxy(target: string) {
  const base = new URL(target);
  const send = base.protocol === 'https:' ? httpsRequest : httpRequest;
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.path !== '/jinsi' && !req.path.startsWith('/jinsi/')) return next();
    const headers = { ...req.headers };
    // Next checks that form saves (server actions) come from the same host: keep the browser's host.
    headers['x-forwarded-host'] = req.headers.host ?? '';
    headers['x-forwarded-proto'] = req.protocol;
    headers['x-forwarded-for'] = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
    const out = send(
      { protocol: base.protocol, hostname: base.hostname, port: base.port, method: req.method, path: req.originalUrl, headers },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.statusMessage, up.headers);
        up.on('error', () => res.destroy());
        up.pipe(res);
      },
    );
    // The browser went away (page closed, navigation): stop Jinsi's side too, so nothing is left open.
    res.on('close', () => {
      if (!res.writableFinished) out.destroy();
    });
    out.on('error', () => {
      if (res.headersSent) return res.destroy();
      res.status(502).type('text/html; charset=utf-8').send(
        '<!doctype html><meta charset="utf-8"><title>जिन्सी खाता</title><body style="font-family:sans-serif;padding:3rem">' +
          '<h1>जिन्सी खाता चलिरहेको छैन</h1><p>Jinsi Khata is not running. Start it (npm start from the main folder) and reload this page.</p><p><a href="/">← लेखा</a></p>',
      );
    });
    req.pipe(out);
  };
}
