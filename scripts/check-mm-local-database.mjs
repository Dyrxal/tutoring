#!/usr/bin/env node
// Integration tests only: disposable, network-isolated Postgres with synthetic data.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chapter4Practice } from '../app/year9-ch4-practice.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const image = 'postgres@sha256:665dc7b37ac52a17e298511414c21d23ffa4e6a6ef6225b3e5d59c7afb35e994';
const db = 'mm_synthetic_rehearsal', label = 'mm.synthetic-rehearsal';
const env = { ...process.env };
for (const key of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete env[key];
const checks = [], created = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-synthetic-'));
const sha = value => createHash('sha256').update(value).digest('hex');
const docker = args => ['--host=unix:///var/run/docker.sock', ...args];
function run(args, input) {
    const r = spawnSync('docker', docker(args), { env, input, encoding: 'utf8', timeout: 60000, maxBuffer: 30 * 1024 * 1024 });
    if (r.error) throw r.error;
    return r;
}
function command(args, input) {
    const r = run(args, input);
    assert.equal(r.status, 0, r.stderr || 'Local Docker command failed');
    return r.stdout;
}
function owned(name) {
    assert(created.includes(name), 'Not a container created by this run');
    const info = JSON.parse(command(['inspect', name]))[0];
    assert.equal(info.Config.Labels[label], 'true');
    assert.equal(info.HostConfig.NetworkMode, 'none');
    assert(!info.HostConfig.PortBindings || Object.keys(info.HostConfig.PortBindings).length === 0, 'Unexpected published port');
}
function sql(name, query, expectSuccess = true) {
    owned(name);
    const r = run(['exec', '-i', name, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-U', 'postgres', '-d', db], query);
    if (expectSuccess) assert.equal(r.status, 0, r.stderr);
    return r;
}
function pass(id, detail) { checks.push({ id, status: 'passing', detail }); console.error('PASS ' + id); }
async function start() {
    const name = 'mm-synthetic-' + randomUUID();
    command(['run', '-d', '--name', name, '--label', label + '=true', '--network', 'none', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', image]);
    created.push(name);
    const deadline = Date.now() + 30000;
    // The entrypoint briefly starts a temporary server during initdb; wait for its final exec.
    while (run(['exec', name, 'sh', '-c', '[ "$(cat /proc/1/comm)" = postgres ] && pg_isready -U postgres']).status !== 0) {
        assert(Date.now() < deadline, 'Local Postgres startup timeout');
        await new Promise(resolve => setTimeout(resolve, 300));
    }
    owned(name);
    command(['exec', name, 'createdb', '-U', 'postgres', db]);
    sql(name, `COMMENT ON DATABASE ${db} IS 'MM_SYNTHETIC_ONLY_v1';`);
    return name;
}
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const ids = { student: 'e1111111-1111-4111-8111-000000000001', other: 'e1111111-1111-4111-8111-000000000002', tutor: 'e1111111-1111-4111-8111-000000000003', outside: 'e1111111-1111-4111-8111-000000000004' };
const course = 'a1111111-1111-4111-8111-111111111111', otherCourse = 'a1111111-1111-4111-8111-111111111112';
const lessonResourceMigration = 'supabase/migrations/20261230001500_lesson_resource_paths.sql';
const question = 'd1111111-1111-4111-8111-000000000001', otherQuestion = 'd1111111-1111-4111-8111-000000000010';
const lesson = 'c1111111-1111-4111-8111-111111111111';
function actor(role, id, statement) { return `BEGIN; SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claim.sub='${id || ''}'; ${statement}; ROLLBACK;`; }
function value(name, role, id, statement) { return sql(name, actor(role, id, statement)).stdout.trim(); }
function denied(name, role, id, statement) {
    const r = sql(name, actor(role, id, statement), false);
    assert.notEqual(r.status, 0, 'Expected a permission rejection');
    assert.match(r.stderr, /42501|permission denied|row-level security/);
}
function dump(name, flags) { owned(name); return command(['exec', name, 'pg_dump', '-U', 'postgres', '-d', db, ...flags]); }
function schema(name) { return dump(name, ['--schema-only']).split('\n').filter(l => !/^\\(?:un)?restrict /.test(l)).join('\n'); }
function baseline(name) {
    const tables = JSON.parse(sql(name, "SELECT json_agg(format('%I.%I',schemaname,tablename) ORDER BY schemaname,tablename) FROM pg_tables WHERE schemaname IN ('public','auth','storage')").stdout);
    return tables.map(table => ({ table, ...JSON.parse(sql(name, `SELECT json_build_object('rows',count(*),'digest',md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY to_jsonb(t)::text COLLATE "C"),''))) FROM ${table} t`).stdout) }));
}
function boundaries(name, phase, expectedConflict) {
    assert.equal(value(name, 'anon', '', 'SELECT count(*) FROM public.questions'), '0');
    assert.equal(value(name, 'anon', '', 'SELECT public.is_tutor()'), 'f');
    denied(name, 'anon', '', `SELECT public.note_mistake_review_help('${ids.student}','${question}')`);
    pass(phase + ':anonymous', 'No question rows or tutor status; privileged student action denied');
    assert.equal(value(name, 'authenticated', ids.outside, 'SELECT count(*) FROM public.questions'), '0');
    assert.equal(value(name, 'authenticated', ids.student, `SELECT count(*) FROM public.questions WHERE id='${question}'`), '1');
    assert.equal(value(name, 'authenticated', ids.student, `SELECT count(*) FROM public.questions WHERE id='${otherQuestion}'`), '0');
    pass(phase + ':enrolment-reads', 'Enrolled content visible; unenrolled course/actor denied');
    denied(name, 'authenticated', ids.student, `UPDATE public.profiles SET role='tutor' WHERE id='${ids.student}'`);
    denied(name, 'authenticated', ids.student, `INSERT INTO public.enrolments(student_id,course_id) VALUES('${ids.student}','${otherCourse}')`);
    assert.equal(value(name, 'authenticated', ids.student, 'SELECT count(*) FROM public.profiles'), '1');
    pass(phase + ':self-escalation', 'Role column update and self-enrolment rejected; cross-student profile hidden');
    denied(name, 'authenticated', ids.student, `SELECT public.note_mistake_review_help('${ids.other}','${question}')`);
    denied(name, 'authenticated', ids.student, `SELECT public.assign_student_lesson_tasks('${ids.tutor}','${ids.other}','[]'::jsonb)`);
    denied(name, 'authenticated', ids.student, `SELECT public._mistake_review_timezone('${ids.other}')`);
    pass(phase + ':actor-spoofing', 'Cross-account review, spoofed tutor action and private helper invocation denied');
    for (const statement of [
        `SELECT public.note_mistake_review_help('${ids.student}','${question}')`,
        `SELECT public.submit_mistake_review('f1111111-1111-4111-8111-000000000001','${ids.student}','${question}',0,'1',false,1,'{}'::jsonb)`
    ]) {
        const stale = sql(name, actor('authenticated', ids.student, statement), false);
        assert.notEqual(stale.status, 0);
        assert.match(stale.stderr, new RegExp(expectedConflict));
    }
    pass(phase + ':review-conflict', 'Both review RPCs return ' + expectedConflict + ' for an enrolled student with no schedule');
    for (const [revision, state] of [
        ['0', `(SELECT jsonb_build_object('prompt',prompt,'options',options,'correct_index',correct_index,'explanation',explanation) FROM public.questions WHERE id='${question}')`],
        ['1', "'{}'::jsonb"]
    ]) {
        const stale = sql(name, `BEGIN;
          INSERT INTO public.mistake_review_schedules(student_id,question_id,timezone,next_due)
            VALUES('${ids.student}','${question}','Australia/Melbourne',current_date);
          SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='${ids.student}';
          SELECT public.submit_mistake_review('f1111111-1111-4111-8111-000000000001','${ids.student}','${question}',0,'1',false,${revision},${state});
          ROLLBACK;`, false);
        assert.notEqual(stale.status, 0); assert.match(stale.stderr, new RegExp(expectedConflict));
    }
    pass(phase + ':review-stale-state', 'Stale revision and changed-question guards return ' + expectedConflict + '; each synthetic transaction rolls back');
    denied(name, 'authenticated', ids.student, `INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct,attempt_context) VALUES('${ids.student}','${question}',0,true,'review')`);
    denied(name, 'authenticated', ids.student, `INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct) VALUES('${ids.other}','${question}',0,true)`);
    pass(phase + ':attempt-boundaries', 'Direct review metadata and another student’s answer writes denied');
    assert.equal(value(name, 'anon', '', 'SELECT count(*) FROM storage.objects'), '0');
    assert.equal(value(name, 'authenticated', ids.outside, 'SELECT count(*) FROM storage.objects'), '0');
    assert.equal(value(name, 'authenticated', ids.student, 'SELECT count(*) FROM storage.objects'), '2');
    denied(name, 'authenticated', ids.student, `INSERT INTO storage.objects(bucket_id,name) VALUES('question-images','${question}/unauthorized.png')`);
    pass(phase + ':private-storage', 'Anonymous/unenrolled objects hidden; enrolled metadata visible; student upload denied (Storage service not emulated)');
    assert.equal(value(name, 'authenticated', ids.tutor, 'SELECT count(*) FROM public.courses'), '2');
    assert.equal(value(name, 'authenticated', ids.tutor, `UPDATE public.lessons SET objective='Synthetic tutor edit' WHERE id='${lesson}' RETURNING objective`), 'Synthetic tutor edit');
    pass(phase + ':tutor', 'Tutor can view both courses and edit; transaction rolled back');
}

function lessonResourceAccess(name) {
    const bucket = "bucket_id='lesson-resources'";
    const readable = `SELECT name FROM storage.objects WHERE ${bucket} ORDER BY name`;
    const malformed = 'legacy.pdf';
    const expected = lesson + '/synthetic.pdf';
    sql(name, `INSERT INTO storage.objects(bucket_id,name) VALUES('lesson-resources','${malformed}');`);
    const before = baseline(name);
    const legacyRead = sql(name, actor('authenticated', ids.student, readable), false);
    assert.notEqual(legacyRead.status, 0);
    assert.match(legacyRead.stderr, /22P02/);
    sql(name, read(lessonResourceMigration));
    assert.deepEqual(baseline(name), before);
    assert.equal(value(name, 'authenticated', ids.student, readable), expected);
    assert.equal(value(name, 'authenticated', ids.other, readable), '');
    assert.equal(value(name, 'authenticated', ids.outside, readable), '');
    assert.equal(value(name, 'anon', '', readable), '');
    assert.equal(value(name, 'authenticated', ids.tutor, readable), expected);
    assert.equal(sql(name, "SELECT public FROM storage.buckets WHERE id='lesson-resources'").stdout.trim(), 'f');
    const upload = path => `INSERT INTO storage.objects(bucket_id,name) VALUES('lesson-resources','${path}')`;
    denied(name, 'authenticated', ids.student, upload(lesson + '/student.pdf'));
    denied(name, 'authenticated', ids.tutor, upload('bad-folder/upload.pdf'));
    assert.equal(value(name, 'authenticated', ids.tutor, upload(lesson + '/tutor.pdf') + ' RETURNING name'), lesson + '/tutor.pdf');
    pass('lesson-resource-access', 'Existing PDF readable by an enrolled student and tutor. Other-course, unenrolled and anonymous accounts are denied. A malformed name no longer aborts reads, and upload remains tutor-only.');
}

function graphChoiceGrading(name) {
    const fixtures = chapter4Practice['4A'].filter(item => item.options.kind === 'graph_choice');
    assert.equal(fixtures.length, 3);
    const quote = text => "'" + text.replaceAll("'", "''") + "'";
    const questionIds = fixtures.map(() => randomUUID());
    const values = fixtures.map((item, i) =>
        `('${questionIds[i]}','${lesson}',${quote(item.prompt)},${quote(JSON.stringify(item.options))}::jsonb,${item.correct_index})`).join(',\n');
    const results = sql(name, `BEGIN;
      INSERT INTO public.questions(id,lesson_id,prompt,options,correct_index) VALUES ${values};
      INSERT INTO public.questions(id,lesson_id,prompt,options,correct_index) VALUES
       ('d1230000-0000-4000-8000-000000000001','${lesson}','Plain choices','["A","B","C","D"]',2),
       ('d1230000-0000-4000-8000-000000000002','${lesson}','Short answer','{"kind":"short_answer","accepted":["1/2"]}',0);
      SET LOCAL ROLE authenticated;
      SET LOCAL request.jwt.claim.sub='${ids.student}';
      DO $test$
      DECLARE
       q public.questions%rowtype;
       saved public.practice_attempts%rowtype;
       state jsonb;
       review jsonb;
       review_id uuid;
       wrong integer;
       revision bigint;
      BEGIN
       FOR q IN SELECT * FROM public.questions WHERE id IN (${questionIds.map(quote).join(',')}) LOOP
        wrong:=case when q.correct_index=3 then 2 else 3 end;
        INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct)
         VALUES ('${ids.student}',q.id,wrong,false);
        INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct)
         VALUES ('${ids.student}',q.id,q.correct_index,true) RETURNING * INTO saved;
        IF saved.selected_index IS DISTINCT FROM q.correct_index OR saved.is_correct IS DISTINCT FROM true
         OR NOT EXISTS(SELECT FROM public.practice_attempts WHERE question_id=q.id AND selected_index=wrong AND NOT is_correct)
        THEN RAISE EXCEPTION 'Graph lesson answer failed to round trip'; END IF;

        state:=jsonb_build_object('prompt',q.prompt,'options',q.options,'correct_index',q.correct_index,'explanation',q.explanation);
        SELECT s.revision INTO revision FROM public.mistake_review_schedules s WHERE question_id=q.id;
        review_id:=gen_random_uuid();
        review:=public.submit_mistake_review(review_id,'${ids.student}',q.id,wrong,null,false,revision,state);
        IF (review->'attempt'->>'selected_index')::int IS DISTINCT FROM wrong
         OR (review->'attempt'->>'is_correct')::boolean IS DISTINCT FROM false
        THEN RAISE EXCEPTION 'Wrong graph choice was not saved by review'; END IF;
        review:=public.submit_mistake_review(review_id,'${ids.student}',q.id,wrong,null,false,revision,state);
        IF (review->'attempt'->>'id')::uuid IS DISTINCT FROM review_id
         OR (SELECT count(*) FROM public.practice_attempts WHERE id=review_id)<>1
        THEN RAISE EXCEPTION 'Graph review retry was not idempotent'; END IF;
        BEGIN
         PERFORM public.submit_mistake_review(review_id,'${ids.student}',q.id,q.correct_index,null,false,revision,state);
         RAISE EXCEPTION 'A reused submission ID must reject a changed graph selection';
        EXCEPTION WHEN invalid_parameter_value THEN NULL;
        END;
        review:=public.submit_mistake_review(gen_random_uuid(),'${ids.student}',q.id,q.correct_index,null,false,
         (review->'schedule'->>'revision')::bigint,state);
        IF (review->'attempt'->>'selected_index')::int IS DISTINCT FROM q.correct_index
         OR (review->'attempt'->>'is_correct')::boolean IS DISTINCT FROM true
        THEN RAISE EXCEPTION 'Correct graph choice was not saved by review'; END IF;
       END LOOP;

       INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct) VALUES
        ('${ids.student}','d1230000-0000-4000-8000-000000000001',2,true) RETURNING * INTO saved;
       IF saved.selected_index<>2 OR NOT saved.is_correct THEN RAISE EXCEPTION 'Plain choice grading changed'; END IF;
       INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct,response_text) VALUES
        ('${ids.student}','d1230000-0000-4000-8000-000000000002',0,true,'0.5') RETURNING * INTO saved;
       IF saved.selected_index<>0 OR NOT saved.is_correct THEN RAISE EXCEPTION 'Short answer grading changed'; END IF;
      END $test$;
      ROLLBACK; `);
    assert.equal(results.status, 0);
    pass('graph-choice-grading', 'All three Year 9 4A graph choices round-trip in lesson and review. Retry, ordinary choice and short-answer grading preserved');
}

function verifiedProgress(name) {
    const moduleId = 'b1111111-1111-4111-8111-111111111111';
    const lessonId = randomUUID(), structuredId = randomUUID();
    const core = Array.from({length:8}, () => randomUUID());
    const optional = randomUUID(), structuredQuestion = randomUUID();
    const idsByPosition = [ ...core, optional ];
    sql(name, `BEGIN;
      INSERT INTO public.lessons(id,module_id,title,lesson_flow) VALUES
       ('${lessonId}','${moduleId}','Unregistered practice','{}'),
       ('${structuredId}','${moduleId}','Incomplete structured practice','{"template":{"version":1}}');
      INSERT INTO public.questions(id,lesson_id,prompt,options,correct_index,position) VALUES
       ${idsByPosition.map((id, position) => `('${id}','${lessonId}','Question ${position + 1}','["A","B","C","D"]',2,${position})`).join(',\n')},
       ('${structuredQuestion}','${structuredId}','A short answer','{"kind":"short_answer","accepted":["1/2"]}',0,0);
      SET LOCAL ROLE authenticated;
      SET LOCAL request.jwt.claim.sub='${ids.student}';
      DO $test$
      DECLARE saved public.lesson_progress%rowtype; recorded_at timestamptz;
      BEGIN
       INSERT INTO public.lesson_progress(student_id,lesson_id) VALUES ('${ids.student}','${lessonId}');
       BEGIN
        INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct)
         VALUES ('${ids.student}','${core[0]}',0,true);
        RAISE EXCEPTION 'Ungraded lesson accepted a mismatched result';
       EXCEPTION WHEN serialization_failure THEN NULL;
       END;
       INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct)
        SELECT '${ids.student}',question_id,0,false
        FROM unnest(ARRAY[${[...core.slice(0,7),core[0],optional].map(id => `'${id}'::uuid`).join(',')}]) AS question_id;
       BEGIN
        UPDATE public.lesson_progress SET completed_at=now() WHERE lesson_id='${lessonId}';
        RAISE EXCEPTION 'Completion accepted with a core question missing';
       EXCEPTION WHEN invalid_parameter_value THEN NULL;
       END;
       INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct)
        VALUES ('${ids.student}','${core[7]}',2,true);
       INSERT INTO public.lesson_progress(student_id,lesson_id,completed_at)
        VALUES ('${ids.student}','${lessonId}','2000-01-01T00:00:00Z')
        ON CONFLICT (student_id,lesson_id) DO UPDATE SET completed_at=excluded.completed_at
        RETURNING * INTO saved;
       IF saved.completed_at IS DISTINCT FROM now() THEN RAISE EXCEPTION 'Server completion time was not used'; END IF;
       recorded_at:=saved.completed_at;
       INSERT INTO public.lesson_progress(student_id,lesson_id,last_accessed_at)
        VALUES ('${ids.student}','${lessonId}',now())
        ON CONFLICT (student_id,lesson_id) DO UPDATE SET last_accessed_at=excluded.last_accessed_at
        RETURNING * INTO saved;
       IF saved.completed_at IS DISTINCT FROM recorded_at THEN RAISE EXCEPTION 'Reopening changed completion time'; END IF;

       INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct,response_text)
        VALUES ('${ids.student}','${structuredQuestion}',0,true,'0.5');
       BEGIN
        INSERT INTO public.lesson_progress(student_id,lesson_id,completed_at)
         VALUES ('${ids.student}','${structuredId}',now());
        RAISE EXCEPTION 'Incomplete structured lesson was marked complete';
       EXCEPTION WHEN invalid_parameter_value THEN NULL;
       END;
      END $test$;
      ROLLBACK;`);
    pass('verified-progress', 'Unregistered answers are graded. Completion requires each core question, uses server time and survives reopening');
}

// Exercise the staged owner-only package on the same disposable synthetic source.
function ownerPermissions(name) {
    const forward = read('docs/mm-launch/owner-content.forward.sql');
    const rollback = read('docs/mm-launch/owner-content.rollback.sql');
    const setup = `SELECT set_config('mm.owner_id','${ids.tutor}',false),
      set_config('mm.owner_email','tutor@synthetic.invalid',false),
      set_config('mm.expected_tutors','["${ids.tutor}","${ids.outside}"]',false);`;
    sql(name, `UPDATE public.profiles SET role='tutor' WHERE id='${ids.outside}';
      INSERT INTO public.enrolments(student_id,course_id) VALUES('${ids.outside}','${course}');
      INSERT INTO storage.objects(bucket_id,name) VALUES('lesson-images','${lesson}/synthetic.png');`);
    const before = baseline(name), originalSchema = schema(name);
    assert.equal(value(name,'authenticated',ids.outside,'SELECT public.is_tutor()'),'t');
    for (const prefix of ['',setup+`SELECT set_config('mm.owner_email','wrong@synthetic.invalid',false);`,setup+`SELECT set_config('mm.expected_tutors','["${ids.tutor}"]',false);`]) {
        assert.notEqual(sql(name,prefix+forward,false).status,0);
        assert.deepEqual(baseline(name),before); assert.equal(schema(name),originalSchema);
    }
    sql(name,'GRANT TRUNCATE ON public.courses TO PUBLIC;');
    assert.notEqual(sql(name,setup+forward,false).status,0);
    assert.deepEqual(baseline(name),before);
    sql(name,'REVOKE TRUNCATE ON public.courses FROM PUBLIC;');
    pass('owner-content:guards','Missing/wrong identity, tutor roster drift and inherited TRUNCATE bypass abort without partial role changes');
    sql(name, setup + forward);
    // Model the four historical production PUBLIC grants, absent from preview bootstrap.
    const publicHelpers='public.is_tutor(),public.enrolled_in(uuid),public.can_read_lesson(uuid),public.create_profile()';
    sql(name,`GRANT EXECUTE ON FUNCTION ${publicHelpers} TO PUBLIC;`);
    const securitySchema=schema(name), securityRows=baseline(name);
    sql(name,read('docs/mm-launch/security-privileges.forward.sql'));
    for (const table of ['courses','modules','lessons','questions','enrolments','lesson_progress','practice_attempts','profiles'])
        for (const role of ['anon','authenticated'])
            for (const privilege of ['TRIGGER','REFERENCES'])
                assert.equal(value(name,role,ids.student,`SELECT has_table_privilege('${role}','public.${table}','${privilege}')`),'f');
    const badForeignKey=sql(name,actor('authenticated',ids.tutor,`INSERT INTO public.enrolments(student_id,course_id) VALUES('${ids.student}','a9999999-9999-4999-8999-999999999999')`),false);
    assert.notEqual(badForeignKey.status,0); assert.match(badForeignKey.stderr,/23503/);
    pass('security:schema-grants','App roles lack TRIGGER/REFERENCES across eight tables; existing FK enforcement still rejects invalid owner writes');
    assert.equal(value(name,'authenticated',ids.student,"SELECT has_function_privilege('authenticated','public.create_profile()','EXECUTE')"),'f');
    for(const table of ['enrolments','lesson_progress','practice_attempts','profiles'])
        for(const role of ['anon','authenticated']) denied(name,role,ids.student,`TRUNCATE public.${table} CASCADE`);
    sql(name,`BEGIN; INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES('e1111111-1111-4111-8111-000000000098','security-trigger@synthetic.invalid','{"role":"tutor"}');
      DO $$ BEGIN IF (SELECT role FROM public.profiles WHERE id='e1111111-1111-4111-8111-000000000098') IS DISTINCT FROM 'student' THEN RAISE EXCEPTION 'Trigger failed'; END IF; END $$; ROLLBACK;`);
    assert.deepEqual(baseline(name),securityRows);
    assert.notEqual(sql(name,read('docs/mm-launch/security-privileges.forward.sql'),false).status,0);
    assert.deepEqual(baseline(name),securityRows);
    pass('security:trigger-and-truncate','Direct trigger EXECUTE denied and trigger still creates student; non-curriculum TRUNCATE denied for both app roles');

    assert.equal(value(name,'authenticated',ids.outside,'SELECT public.is_tutor()'),'f', 'Non-owner tutor must lose privileged access');
    assert.equal(value(name,'authenticated',ids.tutor,'SELECT public.is_tutor()'),'t');
    for (const table of ['courses','modules','lessons','questions']) {
        assert.equal(value(name,'authenticated',ids.outside,`WITH changed AS (UPDATE public.${table} SET id=id RETURNING 1) SELECT count(*) FROM changed`),'0');
        assert.equal(value(name,'authenticated',ids.outside,`WITH changed AS (DELETE FROM public.${table} RETURNING 1) SELECT count(*) FROM changed`),'0');
        assert(Number(value(name,'authenticated',ids.tutor,`WITH changed AS (UPDATE public.${table} SET id=id RETURNING 1) SELECT count(*) FROM changed`))>0);
        // Delete newly created content without existing review-setting references.
        const chain = `INSERT INTO public.courses(id,title) VALUES('a9999999-1111-4111-8111-111111111111','Delete test');
          INSERT INTO public.modules(id,course_id,title) VALUES('b9999999-1111-4111-8111-111111111111','a9999999-1111-4111-8111-111111111111','Delete test');
          INSERT INTO public.lessons(id,module_id,title) VALUES('c9999999-1111-4111-8111-111111111111','b9999999-1111-4111-8111-111111111111','Delete test');
          INSERT INTO public.questions(id,lesson_id,prompt,options,correct_index) VALUES('d9999999-1111-4111-8111-111111111111','c9999999-1111-4111-8111-111111111111','Delete test','["A","B"]',0);`;
        const targetId = {courses:'a',modules:'b',lessons:'c',questions:'d'}[table]+'9999999-1111-4111-8111-111111111111';
        assert.equal(value(name,'authenticated',ids.tutor,chain+`WITH removed AS (DELETE FROM public.${table} WHERE id='${targetId}' RETURNING 1) SELECT count(*) FROM removed`),'1');
        for (const role of ['anon','authenticated']) denied(name,role,ids.outside,`TRUNCATE public.${table} CASCADE`);
    }
    denied(name,'authenticated',ids.outside,"INSERT INTO public.courses(title) VALUES('Denied synthetic course')");
    for (const statement of [
        `INSERT INTO public.modules(course_id,title) VALUES('${course}','Owner module') RETURNING title`,
        `INSERT INTO public.lessons(module_id,title) SELECT id,'Owner lesson' FROM public.modules LIMIT 1 RETURNING title`,
        `INSERT INTO public.questions(lesson_id,prompt,options,correct_index) VALUES('${lesson}','Owner question','["A","B"]',0) RETURNING prompt`
    ]) assert.match(value(name,'authenticated',ids.tutor,statement),/^Owner /);
    assert.equal(value(name,'authenticated',ids.tutor,`UPDATE public.lessons SET objective='Owner edit' WHERE id='${lesson}' RETURNING objective`),'Owner edit');
    assert.equal(value(name,'authenticated',ids.tutor,"INSERT INTO public.courses(title) VALUES('Owner course') RETURNING title"),'Owner course');
    assert.equal(value(name,'authenticated',ids.outside,`SELECT count(*) FROM public.questions WHERE id='${question}'`),'1');
    assert.equal(value(name,'authenticated',ids.student,`INSERT INTO public.practice_attempts(student_id,question_id,selected_index,is_correct) VALUES('${ids.student}','${question}',0,true) RETURNING student_id`),ids.student);
    assert.equal(value(name,'authenticated',ids.student,`INSERT INTO public.lesson_progress(student_id,lesson_id) VALUES('${ids.student}','${lesson}') RETURNING student_id`),ids.student);
    assert.equal(value(name,'authenticated',ids.student,`UPDATE public.profiles SET full_name='Permitted profile edit' WHERE id='${ids.student}' RETURNING full_name`),'Permitted profile edit');
    denied(name,'authenticated',ids.outside,`UPDATE public.profiles SET role='tutor' WHERE id='${ids.outside}'`);
    denied(name,'authenticated',ids.outside,`SELECT public.assign_student_lesson_tasks('${ids.outside}','${ids.student}','[]'::jsonb)`);
    for (const [bucket,key] of [['question-images',question],['lesson-resources',lesson],['lesson-images',lesson]]) {
        denied(name,'authenticated',ids.outside,`INSERT INTO storage.objects(bucket_id,name) VALUES('${bucket}','${key}/nonowner.png')`);
        assert.equal(value(name,'authenticated',ids.outside,`WITH removed AS (DELETE FROM storage.objects WHERE bucket_id='${bucket}' RETURNING 1) SELECT count(*) FROM removed`),'0');
        assert.equal(value(name,'authenticated',ids.outside,`WITH changed AS (UPDATE storage.objects SET name=name WHERE bucket_id='${bucket}' RETURNING 1) SELECT count(*) FROM changed`),'0');
        assert.equal(value(name,'authenticated',ids.tutor,`WITH removed AS (DELETE FROM storage.objects WHERE bucket_id='${bucket}' RETURNING 1) SELECT count(*) FROM removed`),'1');
        assert.equal(value(name,'authenticated',ids.tutor,`INSERT INTO storage.objects(bucket_id,name) VALUES('${bucket}','${key}/owner.png') RETURNING bucket_id`),bucket);
    }
    assert.equal(value(name,'authenticated',ids.student,'SELECT count(*) FROM storage.objects'),'3');
    pass('owner-content:boundaries','Owner edits/uploads preserved; non-owner curriculum DML, tutor RPC/upload/delete and app-role TRUNCATE blocked; student answers/progress/profile/read access preserved');
    assert.equal(value(name,'authenticated',ids.student,`SELECT public.enrolled_in('${course}') AND public.can_read_lesson('${lesson}')`),'t');
    sql(name,read('docs/mm-launch/security-privileges.rollback.sql'));
    assert.equal(schema(name),securitySchema);assert.deepEqual(baseline(name),securityRows);
    assert.notEqual(sql(name,read('docs/mm-launch/security-privileges.rollback.sql'),false).status,0);
    assert.equal(schema(name),securitySchema);
    sql(name,`REVOKE EXECUTE ON FUNCTION ${publicHelpers} FROM PUBLIC;`);
    pass('security:rollback','Owner/student/content/Storage checks ran under narrowed privileges; exact original schema/ACL and rows restored before owner rollback');
    const after = baseline(name);
    assert.deepEqual(after.filter(x=>x.table!=='public.profiles'),before.filter(x=>x.table!=='public.profiles'));
    const repeated=sql(name,setup+forward,false); assert.notEqual(repeated.status,0);
    assert.deepEqual(baseline(name),after);
    const wrong=sql(name,setup+`SELECT set_config('mm.owner_id','${ids.student}',false);`+rollback,false);
    assert.notEqual(wrong.status,0); assert.deepEqual(baseline(name),after);
    sql(name,`UPDATE public.profiles SET role='tutor' WHERE id='${ids.student}';`);
    assert.notEqual(sql(name,setup+rollback,false).status,0);
    sql(name,`UPDATE public.profiles SET role='student' WHERE id='${ids.student}';`);
    sql(name,setup+rollback);
    assert.deepEqual(baseline(name),before); assert.equal(schema(name),originalSchema);
    assert.equal(value(name,'authenticated',ids.outside,'SELECT public.is_tutor()'),'t');
    pass('owner-content:rollback','Exact original rows and schema/grants restored; repeated forward and wrong-owner rollback abort without partial changes');
    // Leave the original fixture unchanged for the existing 37 checks.
    sql(name,`UPDATE public.profiles SET role='student' WHERE id='${ids.outside}'; DELETE FROM public.enrolments WHERE student_id='${ids.outside}'; DELETE FROM storage.objects WHERE bucket_id='lesson-images';`);
}

let output, failure;
try {
    assert.equal(fs.realpathSync(process.cwd()), fs.realpathSync(root), 'Run from repository root');
    const args = process.argv.slice(2);
    assert(args.length === 0 || args.length === 2 && args[0] === '--out', 'Only --out is supported; no database URL or external target accepted');
    const requestedOutput = args[1] && path.resolve(args[1]);
    if (requestedOutput) {
        assert(!fs.existsSync(requestedOutput), 'Use a new output path');
        assert(!['dist','public'].some(d => requestedOutput.startsWith(path.join(root, d) + path.sep)), 'Report must not be public');
        output = requestedOutput;
    }
    command(['image', 'inspect', image]); // Pull explicitly before running; no hidden network/package operations.
    const source = await start(), target = await start();
    pass('local-isolation', 'Two new labelled containers on fixed local Docker socket; network none; no published ports or mounted production inputs');
    sql(source, `CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
      CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL,raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
      CREATE TABLE storage.buckets(id text PRIMARY KEY,name text NOT NULL,public boolean DEFAULT false,file_size_limit bigint,allowed_mime_types text[]);
      CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text NOT NULL,metadata jsonb DEFAULT '{}'::jsonb,UNIQUE(bucket_id,name));
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated,service_role;`);
    sql(source, read('supabase/preview/bootstrap.sql'));
    sql(source, read('supabase/preview/seed-synthetic.sql'));
    sql(source, `INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ${Object.entries(ids).map(([key,id]) => `('${id}','${key}@synthetic.invalid','{"full_name":"Synthetic ${key}","year_level":"Year 9","role":"tutor"}')`).join(',')};
      UPDATE public.profiles SET role='tutor' WHERE id='${ids.tutor}';
      INSERT INTO public.enrolments(student_id,course_id) VALUES('${ids.student}','${course}'),('${ids.other}','${otherCourse}');
      INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('question-images','${question}/synthetic.png','{"mimetype":"image/png"}'),('lesson-resources','${lesson}/synthetic.pdf','{"mimetype":"application/pdf"}');`);
    assert.equal(sql(source, `SELECT role FROM public.profiles WHERE id='${ids.student}'`).stdout.trim(), 'student');
    assert.equal(sql(source, `SELECT count(*) FROM enrolments WHERE student_id='${ids.outside}'`).stdout.trim(), '0');
    pass('registration-metadata', 'User-supplied tutor role ignored; profile creation does not auto-enrol by year');
    ownerPermissions(source);
    boundaries(source, 'original', '40001');
    const original = baseline(source), originalSchema = schema(source);
    // These are the exact shipped files. No project guard is removed or repinned.
    sql(source, read('docs/mm-launch/review-conflicts.forward.sql'));
    assert.deepEqual(baseline(source), original);
    pass('forward-data-preservation', 'Exact guarded change applied locally; every synthetic table count/digest unchanged');
    const installedSchema = schema(source);
    const repeated = sql(source, read('docs/mm-launch/review-conflicts.forward.sql'), false);
    assert.notEqual(repeated.status, 0); assert.match(repeated.stderr, /Definition drift/);
    assert.equal(schema(source), installedSchema);
    pass('forward-drift-aborts', 'Applying forward package to the new definitions aborts without schema/data change');
    boundaries(source, 'prepared', 'PT409');
    sql(source, read('docs/mm-launch/review-conflicts.rollback.sql'));
    assert.equal(schema(source), originalSchema); assert.deepEqual(baseline(source), original);
    pass('rollback-exact', 'Exact guarded rollback restores original schema/ACL/owner/definition dump and preserves every synthetic row');
    const secondRollback = sql(source, read('docs/mm-launch/review-conflicts.rollback.sql'), false);
    assert.notEqual(secondRollback.status, 0); assert.match(secondRollback.stderr, /Definition drift/);
    pass('rollback-drift-aborts', 'Rollback against already-original definitions is rejected');
    sql(source, read('docs/mm-launch/review-conflicts.forward.sql'));
    const beforeRestore = baseline(source), schemaDump = dump(source, ['--schema-only']), dataDump = dump(source, ['--data-only']);
    const roles = command(['exec', source, 'pg_dumpall', '-U', 'postgres', '--roles-only', '--no-role-passwords']).split('\n').filter(l => !/^(?:CREATE|ALTER) ROLE postgres\b/.test(l)).join('\n');
    // Local-only adaptation: target already owns postgres; all synthetic app roles are restored.
    // pg_dump assumes the standard public schema already exists on a fresh database.
    sql(target, roles); sql(target, schemaDump);
    const normalRestore = sql(target, 'BEGIN;\n' + dataDump + '\nCOMMIT;', false);
    assert.notEqual(normalRestore.status, 0); assert.match(normalRestore.stderr, /23505|duplicate key/);
    assert.equal(sql(target, 'SELECT count(*) FROM auth.users').stdout.trim(), '0');
    pass('trigger-replay-negative-control', 'Without trigger suppression Auth replay duplicates profiles; stop-on-error transaction rolls back');
    sql(target, 'BEGIN; SET LOCAL session_replication_role=replica;\n' + dataDump + '\nCOMMIT;');
    assert.equal(sql(target, 'SHOW session_replication_role').stdout.trim(), 'origin');
    assert.deepEqual(baseline(target), beforeRestore); assert.equal(schema(target), schema(source));
    assert.equal(sql(target, 'SELECT count(*) FROM auth.users').stdout.trim(), '4');
    assert.equal(sql(target, 'SELECT count(*) FROM public.profiles').stdout.trim(), '4');
    pass('synthetic-restore', 'Role/schema/data restore preserves every synthetic table digest and schema definition; triggers return to origin; four users/four profiles');
    boundaries(target, 'restored', 'PT409');
    sql(target, `INSERT INTO auth.users(id,email) VALUES('e1111111-1111-4111-8111-000000000099','after-restore@synthetic.invalid');`);
    assert.equal(sql(target, "SELECT count(*) FROM public.profiles WHERE id='e1111111-1111-4111-8111-000000000099'").stdout.trim(), '1');
    pass('restored-trigger-active', 'Fresh synthetic user creates exactly one profile after restore');
    sql(target, read('docs/mm-launch/review-conflicts.rollback.sql'));
    pass('restored-rollback', 'Rollback guard and original definitions work on the restored synthetic database');
    const sourceBytes = path.join(dir, 'source-objects'), restoredBytes = path.join(dir, 'restored-objects');
    const objects = [['question-images', question + '/synthetic.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64')], ['lesson-resources', lesson + '/synthetic.pdf', Buffer.from('%PDF-1.4\n% Synthetic recovery byte sentinel only; no PDF decode claim.\n%%EOF')]];
    const manifest = objects.map(([bucket,key,bytes]) => { const f=path.join(sourceBytes,bucket,key);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,bytes);return {bucket,key,bytes:bytes.length,sha256:sha(bytes)}; });
    assert(!fs.existsSync(restoredBytes), 'Database dump cannot restore object bytes');
    fs.cpSync(sourceBytes, restoredBytes, { recursive: true });
    for (const o of manifest) assert.equal(sha(fs.readFileSync(path.join(restoredBytes,o.bucket,o.key))),o.sha256);
    pass('separate-storage-bytes', 'Database-only restore has no object files; separate synthetic byte copy matches paths/checksums (not a real Storage-service restore)');
    fs.appendFileSync(path.join(restoredBytes,manifest[0].bucket,manifest[0].key),'tamper');
    assert.notEqual(sha(fs.readFileSync(path.join(restoredBytes,manifest[0].bucket,manifest[0].key))),manifest[0].sha256);
    pass('storage-corruption-detected', 'Checksum comparison detects changed copied bytes');
    const beforeGraphGrading = baseline(source);
    sql(source, read('supabase/migrations/20261207081114_graph_choice_grading.sql'));
    assert.deepEqual(baseline(source), beforeGraphGrading);
    graphChoiceGrading(source);
    const beforeVerifiedProgress = baseline(source);
    sql(source, read('supabase/migrations/20261207082514_verify_student_practice_and_completion.sql'));
    assert.deepEqual(baseline(source), beforeVerifiedProgress);
    verifiedProgress(source);
    graphChoiceGrading(source);
    lessonResourceAccess(source);
    checks.push({ id: 'synthetic-manifest', status: 'passing', detail: manifest });
} catch (e) { failure = String(e.stack || e); checks.push({ id: 'exercise', status: 'failing', detail: failure }); }
finally {
    for (const name of created.reverse()) {
        try { owned(name); command(['rm','-f','-v',name]); } catch (e) { failure ||= String(e); checks.push({id:'cleanup',status:'failing',detail:String(e)}); }
    }
    fs.rmSync(dir,{recursive:true,force:true});
}
const report = { format:1,kind:'local-synthetic-database-rehearsal',observed_at:new Date().toISOString(),image,
    repository_head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    inputs_sha256:Object.fromEntries(['scripts/check-mm-local-database.mjs','supabase/preview/bootstrap.sql','supabase/preview/seed-synthetic.sql','docs/mm-launch/review-conflicts.forward.sql','docs/mm-launch/review-conflicts.rollback.sql','docs/mm-launch/owner-content.forward.sql','docs/mm-launch/owner-content.rollback.sql','docs/mm-launch/security-privileges.forward.sql','docs/mm-launch/security-privileges.rollback.sql',lessonResourceMigration].map(f=>[f,sha(read(f))])),
    ready:!failure,summary:{passing:checks.filter(x=>x.status==='passing').length,failing:checks.filter(x=>x.status==='failing').length},checks,
    production_access:false,hosted_preview_access:false,emails_sent:0,cleanup:checks.some(c=>c.id==='cleanup')?'Container cleanup failed; see failing checks. Temporary synthetic byte files removed.':'Run-created containers and volumes removed; temporary synthetic byte files removed',
    limitations:['Synthetic Auth/Storage schema stubs; no live Auth/Storage service or actual email/login/file rendering tested.','Raw local pg_dump is deliberately not the Supabase CLI production backup procedure.','No real data/secret export, managed-project restore or production backup verified.','No physical-device/time/quota acceptance implied.'] };
if (output) fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
if (failure) process.exitCode=1;
