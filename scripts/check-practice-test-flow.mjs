#!/usr/bin/env node
import assert from 'node:assert/strict';
import {createHmac, randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {database, findPort, startProcess, waitFor} from './practice-test-flow/database.mjs';
import preview from '../config/preview-public.json' with {type: 'json'};

const root = fileURLToPath(new URL('../', import.meta.url));
const loadTool = createRequire(import.meta.url);
const backend = preview.NEXT_PUBLIC_PREVIEW_SUPABASE_URL;
const testId = randomUUID();
const courseId = randomUUID();
const title = 'Chapter 1 Synthetic checkpoint';
const identities = ['Tutor', 'Student A', 'Student B'].map(name => ({
  id: randomUUID(),
  name: 'Synthetic ' + name,
  email: name.toLowerCase().replaceAll(' ', '-') + '@synthetic.invalid',
}));
const [tutor, student, other] = identities;
const sqlString = value => "'" + value.replaceAll("'", "''") + "'";

function fixture() {
  const identitiesSql = identities.map(({id, email, name}) =>
    [id, email, JSON.stringify({full_name: name, avatar_key: 'book'})].map(sqlString).join(', '));
  const parts = [
    {label: '1a', topic: 'Arithmetic', marks: 1, manual: true, display: {stem: '', prompt: 'What is two plus two?', response: 'short'}},
    {label: '1b', topic: 'Arithmetic', marks: 2, manual: true, display: {prompt: 'Explain your method.', response: 'long'}},
  ];
  return `
    insert into auth.users(id, email, raw_user_meta_data) values (${identitiesSql.join('), (')});
    update public.profiles set role = 'tutor' where id = '${tutor.id}';
    insert into public.courses(id, title) values ('${courseId}', 'Synthetic mathematics');
    insert into public.enrolments(student_id, course_id) values
      ('${student.id}', '${courseId}'), ('${other.id}', '${courseId}');
    insert into storage.objects(bucket_id, name) values ('practice-tests', '${tutor.id}/${testId}.pdf');
    insert into public.practice_tests(id, course_id, title, pdf_path, working_email, questions) values
      ('${testId}', '${courseId}', ${sqlString(title)}, '${tutor.id}/${testId}.pdf',
       'tutor@example.test', ${sqlString(JSON.stringify(parts))});
    insert into public.practice_test_keys(test_id, answers) values ('${testId}', array['', '']);
  `;
}

function session(identity, secret) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const jwt = encode({alg: 'HS256', typ: 'JWT'}) + '.' + encode({
    sub: identity.id, role: 'authenticated', aud: 'authenticated', exp: expires,
  });
  return {
    access_token: jwt + '.' + createHmac('sha256', secret).update(jwt).digest('base64url'),
    refresh_token: 'synthetic-' + identity.id,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expires,
    user: {
      id: identity.id, email: identity.email, aud: 'authenticated', role: 'authenticated',
      user_metadata: {full_name: identity.name}, app_metadata: {provider: 'email'},
    },
  };
}

function app(port, stateDirectory) {
  return startProcess(process.execPath, [
    '--import', './scripts/local-runtime.mjs', './node_modules/wrangler/bin/wrangler.js',
    'dev', '--config', 'dist/server/wrangler.json', '--local', '--ip', '127.0.0.1',
    '--port', String(port), '--inspector-port', '0', '--persist-to', stateDirectory,
  ], {
    cwd: root, detached: true,
    env: {...process.env, CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_SEND_METRICS: 'false'},
  });
}

async function actor(browser, identity, base, databaseUrl, sessionData) {
  const context = await browser.newContext({
    viewport: {width: 1440, height: 1000},
    serviceWorkers: 'block',
  });
  const issues = [];
  const backendErrors = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === base) return route.continue();
    if (url.origin !== backend) return route.abort('blockedbyclient');

    try {
      if (url.pathname === '/auth/v1/token' && request.method() === 'POST') {
        assert.equal(request.postDataJSON().email, identity.email);
        return await route.fulfill({json: sessionData});
      }
      if (url.pathname === '/auth/v1/user') return await route.fulfill({json: sessionData.user});
      if (!url.pathname.startsWith('/rest/v1/')) return await route.abort('blockedbyclient');

      const forwarded = await request.allHeaders();
      const outgoing = new Headers();
      for (const name of ['accept', 'authorization', 'content-type', 'prefer', 'range', 'range-unit', 'x-client-info']) {
        const value = forwarded[name];
        if (value) outgoing.set(name, value);
      }
      const response = await fetch(databaseUrl + url.pathname.slice('/rest/v1'.length) + url.search, {
        method: request.method(), headers: outgoing, body: request.postData() ?? undefined,
        redirect: 'error', signal: AbortSignal.timeout(10_000),
      });
      const headers = {};
      for (const name of ['content-type', 'content-range', 'range-unit']) {
        if (response.headers.has(name)) headers[name] = response.headers.get(name);
      }
      const body = Buffer.from(await response.arrayBuffer());
      if (!response.ok) backendErrors.push(url.pathname + ': ' + body.toString());
      await route.fulfill({status: response.status, headers, body});
    } catch (error) {
      issues.push(error.message);
      await route.abort('failed');
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(45_000);
  page.on('pageerror', error => issues.push(error.message));
  await page.goto(base + '/?view=practice-tests', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => {
    const form = document.querySelector('form.auth-card');
    return form && Object.keys(form).some(key => key.startsWith('__reactProps$'));
  });
  await page.getByLabel('Email', {exact: true}).fill(identity.email);
  await page.getByLabel('Password', {exact: true}).fill('a-local-synthetic-password');
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  return {page, issues, backendErrors, identity};
}

async function library(page) {
  await page.getByRole('heading', {name: 'Practice tests', exact: true}).waitFor();
  const chapter = page.getByText('Chapter 1', {exact: true});
  await chapter.click();
  return page.getByRole('article').filter({has: page.getByRole('heading', {name: title, exact: true})});
}

async function run() {
  assert.equal(process.argv.length, 2, 'This check takes no hosted URL or credentials');
  process.chdir(root);
  assert(existsSync('dist/server/wrangler.json'), 'Build the current preview first with NEXT_PUBLIC_LMS_TARGET=preview pnpm build.');
  const {chromium} = loadTool('playwright');
  const localDb = database();
  let localApp, browser;
  const actors = [];
  let stage = 'start disposable Postgres and PostgREST';
  async function check(name, action) {
    stage = name;
    await action();
    console.log('PASS ' + name);
  }

  try {
    console.log('Starting disposable Postgres and PostgREST');
    const {url: databaseUrl, work} = await localDb.start(fixture());
    console.log('PASS ' + stage);
    stage = 'start local preview app';
    const port = await findPort();
    const base = 'http://127.0.0.1:' + port;
    localApp = app(port, join(work, 'worker'));
    await waitFor('Preview app', async () => (await fetch(base, {signal: AbortSignal.timeout(10_000)})).ok,
      180_000, localApp.signal);
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args: ['--no-sandbox'],
    });
    async function open(identity) {
      const opened = await actor(browser, identity, base, databaseUrl, session(identity, localDb.jwtSecret));
      actors.push(opened);
      return opened.page;
    }
    async function readAs(identity, resource) {
      const headers = {authorization: 'Bearer ' + session(identity, localDb.jwtSecret).access_token};
      const response = await fetch(databaseUrl + resource, {headers, signal: AbortSignal.timeout(10_000)});
      assert.equal(response.status, 200);
      return response.json();
    }

    const emptyLibrary = 'No assigned tests or past submissions for this course.';
    let tutorPage, studentPage, otherPage;
    await check('both enrolled students start without an assignment', async () => {
      [studentPage, otherPage] = await Promise.all([open(student), open(other)]);
      await Promise.all([studentPage, otherPage].map(page => page.getByText(emptyLibrary, {exact: true}).waitFor()));
    });

    await check('tutor assigns the checkpoint to one student', async () => {
      tutorPage = await open(tutor);
      const paper = await library(tutorPage);
      await paper.getByRole('button', {name: 'View paper'}).click();
      await tutorPage.getByText('Manage assignments', {exact: true}).click();
      await tutorPage.locator('.test-assignment-controls').getByRole('combobox').selectOption(student.id);
      await tutorPage.getByRole('button', {name: 'Assign test', exact: true}).click();
      await tutorPage.getByText('Test assigned.', {exact: true}).waitFor();
    });

    let attemptId;
    await check('student reloads and resumes the same saved draft', async () => {
      await studentPage.reload();
      const paper = await library(studentPage);
      await paper.getByRole('button', {name: 'Start', exact: true}).click();
      const answer = studentPage.getByRole('textbox', {name: /What is two plus two/});
      await answer.fill('4');
      await studentPage.getByText('Draft saved on this device', {exact: true}).waitFor();
      const storageKey = 'practice-test:' + student.id + ':' + testId;
      const storedDraft = () => studentPage.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
      const draft = await storedDraft();
      attemptId = draft.id;
      await studentPage.reload();
      const reopened = await library(studentPage);
      await reopened.getByRole('button', {name: 'Resume', exact: true}).click();
      await answer.waitFor();
      assert.equal(await answer.inputValue(), '4');
      assert.deepEqual(await storedDraft(), draft);
    });

    await check('student submits the resumed draft and sees pending marks', async () => {
      await studentPage.getByRole('textbox', {name: /Explain your method/}).fill('I counted four objects.');
      await studentPage.getByRole('button', {name: 'Review answers', exact: true}).click();
      await studentPage.getByRole('button', {name: 'Confirm submission', exact: true}).click();
      await studentPage.getByRole('heading', {name: 'Awaiting tutor marks'}).waitFor();
      await studentPage.getByRole('link', {name: 'Email my working'}).waitFor();
      assert.match(await studentPage.getByRole('link', {name: 'Email my working'}).getAttribute('href'),
        /^mailto:tutor@synthetic\.invalid\?/);
      assert.equal(await studentPage.evaluate(key => localStorage.getItem(key), 'practice-test:' + student.id + ':' + testId), null);
      assert.deepEqual(await readAs(student, '/practice_test_attempts?select=id&test_id=eq.' + testId), [{id: attemptId}]);
    });

    await check('tutor sees the submitted response and saves marks', async () => {
      await tutorPage.reload();
      const paper = await library(tutorPage);
      await paper.getByText('Submissions', {exact: true}).click();
      await paper.getByRole('button', {name: /Mark answers/}).click();
      await tutorPage.getByText('I counted four objects.', {exact: true}).waitFor();
      await tutorPage.getByLabel('Marks for 1a', {exact: true}).fill('1');
      await tutorPage.getByLabel('Marks for 1b', {exact: true}).fill('1');
      await tutorPage.getByRole('button', {name: 'Save marks', exact: true}).click();
      await tutorPage.getByRole('heading', {name: 'Practice tests', exact: true}).waitFor();
    });

    await check('student opens their marked score after reload', async () => {
      await studentPage.reload();
      const paper = await library(studentPage);
      await paper.getByRole('button', {name: 'View result', exact: true}).click();
      await studentPage.getByRole('heading', {name: /2\s*\/\s*3.*67%/}).waitFor();
      await studentPage.getByText('Review answers', {exact: true}).click();
      await studentPage.getByText('I counted four objects.', {exact: true}).waitFor();
    });

    await check('other student cannot see the paper, assignment, or result', async () => {
      await otherPage.reload();
      await otherPage.getByText(emptyLibrary, {exact: true}).waitFor();
      for (const resource of [
        '/practice_tests?id=eq.' + testId,
        '/practice_test_assignments?test_id=eq.' + testId,
        '/practice_test_attempts?test_id=eq.' + testId,
      ]) {
        assert.deepEqual(await readAs(other, resource), [], resource.split('?')[0] + ' leaked to an unassigned student');
      }
      for (const actor of actors) assert.deepEqual(actor.issues, [], actor.identity.name + ' browser errors');
    });
  } catch (error) {
    for (const actor of actors) {
      for (const issue of [...actor.issues, ...actor.backendErrors]) console.error(actor.identity.name + ': ' + issue);
    }
    throw new Error('Practice-test workflow failed while attempting to ' + stage, {cause: error});
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        await localApp?.stop();
      } finally {
        await localDb.stop();
        console.log('PASS disposable preview resources removed');
      }
    }
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
