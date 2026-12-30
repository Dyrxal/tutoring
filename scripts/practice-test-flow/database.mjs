import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const loadTool = createRequire(import.meta.url);

const migrations = [
  '20261120091800_lesson_assignment_requirements',
  '20261214113223_tutor_students',
  '20261215001000_practice_tests',
  '20261215010000_practice_test_drive_links',
  '20261218213349_practice_test_handwritten_results',
  '20261218213607_practice_test_catalogue',
  '20261218213911_practice_test_interactive_publication',
  '20261222162148_practice_test_assignments',
  '20261223025634_unassign_practice_test',
  '20261223152234_practice_test_tutor_recipient',
  '20261223153457_tutor_roster_visibility',
];

export async function findPort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const {port} = server.address();
  await new Promise((accept, reject) => server.close(error => error ? reject(error) : accept()));
  return port;
}

export function startProcess(name, args, options = {}) {
  const child = spawn(name, args, {stdio: 'inherit', ...options});
  const stopped = new AbortController();
  const exit = new Promise(done => {
    child.once('error', error => { stopped.abort(error); done(); });
    child.once('exit', code => { stopped.abort(new Error(name + ' exited (' + code + ')')); done(); });
  });
  return {
    signal: stopped.signal,
    async stop(signal = 'SIGTERM') {
      if (child.pid && !stopped.signal.aborted) {
        try {
          process.kill(options.detached ? -child.pid : child.pid, signal);
        } catch (error) {
          if (error.code !== 'ESRCH') throw error;
        }
      }
      await exit;
    },
  };
}

export async function waitFor(label, check, timeout, signal) {
  const deadline = Date.now() + timeout;
  let lastError;
  do {
    signal.throwIfAborted();
    try {
      if (await check()) return;
    } catch (error) {
      lastError = error;
    }
    await delay(300, undefined, {signal});
  } while (Date.now() < deadline);
  throw new Error(label + ' did not become ready', {cause: lastError});
}

export function database() {
  const {Client} = loadTool('pg');
  const jwtSecret = randomBytes(32).toString('hex');
  const dbPassword = randomBytes(20).toString('hex');
  const authenticatorPassword = randomBytes(20).toString('hex');
  const pgBin = process.env.LMS_PG_BIN;
  const executable = file => pgBin ? resolve(pgBin, file) : file;
  const restEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PGRST_')));
  let work, postgres, rest;

  return {
    jwtSecret,
    async start(seed) {
      mkdirSync('.wrangler', {recursive: true});
      work = mkdtempSync(resolve('.wrangler', 'practice-flow-'));
      const data = join(work, 'postgres');
      const passwordFile = join(work, 'init-password');
      writeFileSync(passwordFile, dbPassword + '\n', {mode: 0o600});
      const initialized = spawnSync(executable('initdb'), [
        '-D', data, '--username=postgres', '--pwfile=' + passwordFile,
        '--auth=scram-sha-256', '--no-locale', '--encoding=UTF8', '--no-sync',
      ], {encoding: 'utf8', timeout: 60_000});
      rmSync(passwordFile, {force: true});
      if (initialized.error) throw initialized.error;
      assert.equal(initialized.status, 0, initialized.stderr || 'Could not initialize local Postgres');

      const pgPort = await findPort();
      postgres = startProcess(executable('postgres'), [
        '-D', data, '-h', '127.0.0.1', '-p', String(pgPort), '-k', '',
      ]);
      let client;
      await waitFor('Postgres', async () => {
        const connection = new Client({
          host: '127.0.0.1', port: pgPort, user: 'postgres', database: 'postgres',
          password: dbPassword, ssl: false, connectionTimeoutMillis: 1000,
        });
        try {
          await connection.connect();
          client = connection;
          return true;
        } catch (error) {
          await connection.end();
          throw error;
        }
      }, 30_000, postgres.signal);
      try {
        await client.query(readFileSync('scripts/practice-test-flow/fixture.sql', 'utf8'));
        await client.query("alter role authenticator password '" + authenticatorPassword + "';");
        await client.query(readFileSync('supabase/preview/bootstrap.sql', 'utf8'));
        for (const name of migrations) await client.query(readFileSync('supabase/migrations/' + name + '.sql', 'utf8'));
        await client.query(seed);
      } finally {
        await client.end();
      }

      const restPort = await findPort();
      rest = startProcess(process.env.LMS_POSTGREST_BIN || 'postgrest', [], {env: {
        ...restEnv,
        PGRST_DB_URI: 'postgres://authenticator:' + authenticatorPassword + '@127.0.0.1:' + pgPort + '/postgres',
        PGRST_DB_ANON_ROLE: 'anon',
        PGRST_JWT_SECRET: jwtSecret,
        PGRST_SERVER_HOST: '127.0.0.1',
        PGRST_SERVER_PORT: String(restPort),
      }});
      const url = 'http://127.0.0.1:' + restPort;
      await waitFor('PostgREST', async () => (await fetch(url + '/', {signal: AbortSignal.timeout(2000)})).ok,
        30_000, rest.signal);
      return {url, work};
    },

    async stop() {
      try {
        await rest?.stop();
      } finally {
        try {
          await postgres?.stop('SIGINT');
        } finally {
          if (work) rmSync(work, {recursive: true, force: true});
        }
      }
    },
  };
}
