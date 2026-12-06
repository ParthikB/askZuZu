// ZuZu analytics — a local, read-only dashboard over the production database.
//
//   npm run analytics            → http://127.0.0.1:4321
//
// Connection: ANALYTICS_DATABASE_URL from .env.local if set (use a read-only
// role), otherwise the signed-in Neon CLI is asked for the askzuzu project's
// connection string. The string is kept in memory only and never sent to the
// browser. Every query runs inside a READ ONLY transaction, so this page can
// never change production data.
//
// The server listens on 127.0.0.1 only: the data includes the questions
// children type, so it must not be reachable from other machines.

import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const PORT = Number(process.env.ANALYTICS_PORT ?? 4321);
const NEON_PROJECT = 'long-rice-07829135';
const MAX_ROWS = 5000;

function connectionString() {
  const envFile = join(ROOT, '.env.local');
  if (existsSync(envFile)) {
    const line = readFileSync(envFile, 'utf8').split('\n').find((l) => l.startsWith('ANALYTICS_DATABASE_URL='));
    if (line) return line.slice('ANALYTICS_DATABASE_URL='.length).trim();
  }
  if (process.env.ANALYTICS_DATABASE_URL) return process.env.ANALYTICS_DATABASE_URL;
  try {
    return execFileSync('neon', ['connection-string', '--project-id', NEON_PROJECT, '--database-name', 'neondb'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    console.error('No database connection. Set ANALYTICS_DATABASE_URL in .env.local, or run `neon login`.');
    process.exit(1);
  }
}

const sql = neon(connectionString());

const RANGES = { '24h': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days', all: '100 years' };

async function load(range) {
  const since = RANGES[range] ?? RANGES['30d'];
  // One READ ONLY transaction: nothing here can write, whatever the role allows.
  const [questions, visits, firstVisits, feedback] = await sql.transaction(
    [
      sql.query(
        `SELECT id, session_token, user_age, device_type, timestamp, child_question, zuzu_response,
                was_redirected, time_spent_seconds, feedback_rating, feedback_tags, word_clicks
           FROM usage_logs WHERE timestamp > now() - $1::interval
          ORDER BY timestamp DESC LIMIT ${MAX_ROWS}`,
        [since],
      ),
      sql.query(
        `SELECT timestamp, device_type, is_repeat FROM session_opens
          WHERE timestamp > now() - $1::interval ORDER BY timestamp LIMIT ${MAX_ROWS}`,
        [since],
      ),
      sql.query(
        `SELECT timestamp, device_type FROM unique_opens
          WHERE timestamp > now() - $1::interval ORDER BY timestamp LIMIT ${MAX_ROWS}`,
        [since],
      ),
      sql.query(
        `SELECT rating, suggestions, created_at FROM zuzu_feedback
          WHERE created_at > now() - $1::interval ORDER BY created_at DESC LIMIT 500`,
        [since],
      ),
    ],
    { readOnly: true },
  );
  return { range, generatedAt: new Date().toISOString(), questions, visits, firstVisits, feedback };
}

const page = () => readFileSync(join(HERE, 'index.html'));

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  try {
    if (url.pathname === '/api/data') {
      const data = await load(url.searchParams.get('range') ?? '30d');
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(data));
      return;
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:",
      });
      res.end(page());
      return;
    }
    res.writeHead(404).end('Not found');
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Could not load data from the database.' }));
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`ZuZu analytics: http://127.0.0.1:${PORT}  (read-only, this computer only)`);
});
