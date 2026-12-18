"""Validate a reviewed practice-test batch and write preview seed/rollback statements.

Input and output folders can contain private source references. Keep them outside Git.
The output must be executed by an administrator against the preview project.
"""
import argparse
from collections import Counter
import json
from pathlib import Path
import re
import uuid

PREVIEW_COURSES = {
    9: 'a2222222-2222-4222-8222-222222222229',
    10: 'a2222222-2222-4222-8222-222222222210',
}
CT01 = 'd5ea9c01-32da-4e90-86b9-a7b778b08f25'
DRIVE_URL = re.compile(r'https://drive\.google\.com/file/d/[A-Za-z0-9_-]{10,200}/view')
LABEL = re.compile(r'([1-9]\d*)(?:[a-z](?:\([ivx]+\))?)?')
VALID_RESPONSES = {None, 'short', 'long', 'single', 'multiple', 'paper', 'plot', 'table'}


def demand(condition, message):
    if not condition:
        raise ValueError(message)


def quoted(value):
    return "'" + value.replace("'", "''") + "'"


def literal(value):
    return quoted(json.dumps(value, ensure_ascii=False, separators=(',', ':'))) + '::jsonb'


def validate(paper, expected_hash, public_dir):
    demand(paper['sourceSha256'] == expected_hash, 'Source version changed')
    parts = paper['questions']
    checks = paper['verification']['parts']
    demand(1 <= len(parts) <= 150, 'Invalid answer part count')
    labels = [p['label'] for p in parts]
    demand(len(set(labels)) == len(labels), 'Duplicate answer labels')
    demand(labels == [c['label'] for c in checks], 'Verification labels do not match')
    seen = []
    for part, check in zip(parts, checks, strict=True):
        label = part['label']
        prefix = LABEL.fullmatch(label)
        demand(prefix, f'Bad label {label}')
        number = int(prefix[1])
        display = part['display']
        demand(set(part) <= {'label', 'topic', 'subchapter', 'marks', 'manual', 'display'}, f'Unexpected fields at {label}')
        demand(part['manual'] is True, f'Manual marking required at {label}')
        demand(0 < part['marks'] <= 100 and part['marks'] == check['marks'], f'Bad marks at {label}')
        demand(check['sourceFidelity'] == 'checked' and check['mathematicalCheck'] == 'checked', f'Unverified part {label}')
        demand(check['sourcePage'] > 0 and part['topic'].strip() and display['prompt'].strip(), f'Missing metadata at {label}')
        demand(display.get('response') in VALID_RESPONSES, f'Invalid response at {label}')
        if not seen or seen[-1] != number:
            demand(number == len(seen) + 1 and 'stem' in display, f'Bad question grouping at {label}')
            seen.append(number)
        else:
            demand('stem' not in display, f'Duplicate question start at {label}')
        for asset in display.get('assets', []) + display.get('groupAssets', []):
            demand(re.fullmatch(r'/practice-test-assets/[a-zA-Z0-9_-]+\.(?:webp|png|svg)', asset['src']), 'Invalid asset path')
            demand(asset['alt'].strip() and (public_dir / asset['src'][1:]).is_file(), f'Missing image at {label}')
    demand(sum(p['marks'] for p in parts) == paper['totalMarks'], 'Test mark total differs')
    return len(seen)


def prepare(reviewed, sources, links, prior, output, public_dir):
    output.mkdir(parents=True, exist_ok=True)
    demand(1 <= len(reviewed) <= 3, 'Use batches of one to three assessments')
    demand(len({p['sourceId'] for p in reviewed}) == len(reviewed), 'Duplicate source ID')
    statements = ['begin;', "set local lock_timeout = '5s';"]
    rollback = ['begin;']
    summary = []
    prior_by_id = {p['id']: p for p in prior}
    counts = Counter()
    for paper in reviewed:
        source = sources[paper['sourceId']]
        main_count = validate(paper, source['sha256'], public_dir)
        link = links[paper['sourceId']]
        demand(link['verified'] and DRIVE_URL.fullmatch(link['url']), 'Public PDF has not been verified')
        if source['key'] == 'Y9 CT01':
            test_id = CT01
        else:
            test_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"notation-practice:{paper['sourceId']}"))
        course_id = PREVIEW_COURSES[paper['year']]
        old = prior_by_id.get(test_id)
        title = paper['title']
        questions = paper['questions']
        test = quoted(test_id) + '::uuid'
        if old:
            # Keep all existing grading metadata and only add reviewed presentation fields.
            demand(old['course_id'] == course_id and old['drive_url'] == link['url'], 'Existing course or link differs')
            demand([(p['label'], p['marks']) for p in old['questions']] ==
                   [(p['label'], p['marks']) for p in questions], 'Existing answer alignment differs')
            title = old['title']
            questions = [{**before, 'display': after['display'], **({'subchapter': after['subchapter']} if after.get('subchapter') else {})}
                         for before, after in zip(old['questions'], questions, strict=True)]
            statements.append(f"update public.practice_tests set questions = {literal(questions)} "
                              f"where id = {test} and questions = {literal(old['questions'])};")
            rollback.append(f"update public.practice_tests set questions = {literal(old['questions'])} "
                            f"where id = {test} and questions = {literal(questions)};")
        else:
            statements.append(f"insert into public.practice_tests(id,course_id,title,drive_url,working_email,questions) "
                              f"values ({test},{quoted(course_id)},{quoted(title)},{quoted(link['url'])},"
                              f"'tutor@example.test',{literal(questions)}) on conflict (id) do nothing;")
            statements.append(f"insert into public.practice_test_keys(test_id,answers) "
                              f"select id, array_fill(''::text,array[jsonb_array_length(questions)]) from public.practice_tests "
                              f"where id = {test} and questions = {literal(questions)} on conflict (test_id) do nothing;")
            # Test is only removed by the rollback if no submissions depend on it.
            rollback.append(f"delete from public.practice_tests t where t.id = {test} and t.questions = {literal(questions)} "
                            f"and not exists (select 1 from public.practice_test_attempts a where a.test_id=t.id);")
        if link.get('privateSolutionVerified'):
            url = 'https://drive.google.com/file/d/' + source['solution']['id'] + '/view'
            statements.append(f"insert into public.practice_test_solutions(test_id,drive_url) select {test},{quoted(url)} "
                              f"where exists(select 1 from public.practice_tests where id={test}) on conflict (test_id) do nothing;")
            if old and old.get('solution_url') is None:
                rollback.append(f"delete from public.practice_test_solutions where test_id={test} and drive_url={quoted(url)};")
        statements.append(f"do $check$ begin if not exists (select 1 from public.practice_tests p "
                          f"where p.id={test} and p.course_id={quoted(course_id)} and p.drive_url={quoted(link['url'])} and p.questions={literal(questions)} "
                          f"and exists(select 1 from public.practice_test_keys k where k.test_id=p.id "
                          f"and cardinality(k.answers)=jsonb_array_length(p.questions))) "
                          "then raise exception 'Practice test import mismatch'; end if; end $check$;")
        summary.append({'key': source['key'], 'id': test_id, 'title': title, 'course_id': course_id, 'questions': questions, 'drive_url': link['url'],
                        'working_email': old['working_email'] if old else 'tutor@example.test',
                        'mainQuestions': main_count, 'answerParts': len(questions), 'marks': paper['totalMarks']})
        counts.update(tests=1, questions=main_count, answer_parts=len(questions), marks=paper['totalMarks'])
    for name, commands in [('seed', statements), ('rollback', rollback)]:
        (output / f'{name}.sql').write_text('\n'.join(commands + ['commit;', '']))
    (output / 'before.json').write_text(json.dumps(prior, indent=2, ensure_ascii=False) + '\n')
    for row in summary:
        (output / (row['key'].lower().replace(' ', '-') + '.json')).write_text(json.dumps(row, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(dict(counts)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--papers', nargs='+', required=True, type=Path)
    parser.add_argument('--inventory', required=True, type=Path)
    parser.add_argument('--links', required=True, type=Path)
    parser.add_argument('--before', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--public', type=Path, default=Path('public'))
    args = parser.parse_args()
    def load_json(path):
        return json.loads(path.read_text())
    prepare([load_json(path) for path in args.papers], {row['id']: row for row in load_json(args.inventory)},
            load_json(args.links), load_json(args.before), args.output, args.public)
