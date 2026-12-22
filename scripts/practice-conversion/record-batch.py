"""Update the private inventory and its public status summary from a verified batch."""
import argparse
import csv
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('batch', type=int)
    parser.add_argument('workspace', type=Path)
    parser.add_argument('--status', required=True)
    parser.add_argument('--public-inventory', type=Path, required=True)
    args = parser.parse_args()
    publish = args.workspace / f'batch{args.batch}' / 'publish'
    batch = {
        data['key']: data
        for path in publish.glob('y*-*.json')
        if (data := json.loads(path.read_text())).get('key')
    }
    if not 1 <= len(batch) <= 3:
        raise ValueError('Use at most three papers per batch')
    original = args.workspace / 'inventory-local.json'
    rows = json.loads(original.read_text())
    found = set()
    for row in rows:
        if row['key'] not in batch:
            continue
        record = batch[row['key']]
        found.add(row['key'])
        first = record['questions'][0].get('display', {})
        row.update({
            'batch': args.batch, 'status': args.status, 'year': int(row['key'].split()[0][1:]),
            'testId': record['id'], 'driveUrl': record['drive_url'],
            'readingMinutes': first.get('readingMinutes'), 'writingMinutes': first.get('writingMinutes'),
            'calculatorConditions': sorted({q['display']['calculator'] for q in record['questions']
                                             if 'calculator' in q.get('display', {})}),
            'subchapters': sorted({q['subchapter'] for q in record['questions'] if q.get('subchapter')}),
            **{k: record[k] for k in ('mainQuestions', 'answerParts', 'marks')},
        })
    if found != set(batch):
        raise ValueError('Missing staged paper in inventory')
    staged = original.with_suffix('.new')
    staged.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + '\n')
    staged.replace(original)
    columns = ['key', 'year', 'type', 'chapter', 'title', 'chapterCodes', 'status',
               'mainQuestions', 'answerParts', 'marks', 'batch']
    with args.public_inventory.open('w', newline='') as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction='ignore', lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


if __name__ == '__main__':
    main()
