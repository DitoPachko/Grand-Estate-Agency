'use strict';

// Minimal local dev server: serves static files + /api/* serverless functions.
// Usage: node dev-server.js  (reads .env)
const http = require('http');
const fs = require('fs');
const path = require('path');

// Load .env
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#')) process.env[m[1]] = m[2];
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname.startsWith('/api/')) {
    let rel = url.pathname.replace(/^\/api\//, '');
    let filePath = path.join(__dirname, 'api', rel);
    const query = {};

    // Direct file match: /api/auth/login.js
    if (fs.existsSync(filePath + '.js')) {
      // use as-is
    } else {
      const parts = rel.split('/');
      if (parts.length > 1) {
        // /api/users/abc -> try api/users/[id].js
        const parent = path.join(__dirname, 'api', ...parts.slice(0, -1));
        const dynFile = path.join(parent, '[id].js');
        if (fs.existsSync(dynFile)) {
          query.id = decodeURIComponent(parts[parts.length - 1]);
          filePath = path.join(parent, '[id]');
        } else if (fs.existsSync(path.join(parent, 'index.js'))) {
          filePath = path.join(parent, 'index');
        } else {
          res.statusCode = 404;
          return res.end(JSON.stringify({ error: 'Not found' }));
        }
      } else {
        // /api/users -> try api/users/index.js
        if (fs.existsSync(path.join(filePath, 'index.js'))) {
          filePath = path.join(filePath, 'index');
        } else {
          res.statusCode = 404;
          return res.end(JSON.stringify({ error: 'Not found' }));
        }
      }
    }

    const jsFile = filePath + '.js';
    if (!fs.existsSync(jsFile)) {
      res.statusCode = 404;
      return res.end(JSON.stringify({ error: 'Not found' }));
    }
    try {
      delete require.cache[require.resolve(jsFile)];
      const handler = require(jsFile);
      req.query = query;
      console.log(`[API] ${req.method} ${url.pathname} -> ${jsFile}, query.id = ${query.id}`);
      await handler(req, res);
    } catch (err) {
      console.error(err);
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Server error' }));
    }
    return;
  }

  // Static files
  let filePath = path.join(__dirname, url.pathname === '/' ? 'index.html' : url.pathname);
  filePath = path.normalize(filePath);
  if (!filePath.startsWith(__dirname)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.statusCode = 404;
      return res.end('Not found');
    }
    res.setHeader('Content-Type', MIME[path.extname(filePath)] || 'application/octet-stream');
    res.end(data);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Dev server: http://localhost:${PORT}`));
