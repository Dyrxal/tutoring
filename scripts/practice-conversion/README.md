# Practice-test conversion helpers

These programs use Python 3.10 or later. The extractor also needs PyMuPDF.
Keep generated review files, worked solutions and private source references
outside public directories.

## Extract one batch

Run the extractor with up to three keys from the source catalogue.

```sh
python extract_assessment.py --output ../batch1/generated 'Y9 CT01' 'Y9 CT02' 'Y9 CT03'
```

The default catalogue and revision manifest come from the assessment audit in
the shared workspace. Use `--audit-json` and `--revisions-json` to supply other
catalogues, or `--source` to inspect a specific local student PDF for one key.
Check the selected PDF hash against the current Drive metadata before use.

For each paper, the extractor writes:

- `candidate.json` with draft student question fields and an explicit review flag.
- `review.md` with a compact question-by-question review checklist.
- `review.json` with exact PDF source coordinates, line excerpts and diagnostics.
- `candidates/` with possible diagram regions for visual inspection and recropping.

The extractor recognises chapter-test question headings and certain checkpoint
heading styles. Question and part marks come from the printed marks. It flags
maths baselines and narrow vector bars that can change the meaning of extracted
text. It leaves topic labels empty for mapping to the actual course.

## Review and reconcile

Compare each prompt, shared stem, value, mark allocation and calculator
condition with the rendered student PDF. Verify the corresponding worked
solution and check the mathematics independently. Complex fractions, stacked
equations, roots, diagrams, tables and checkpoint heading variations require
visual review. Use a narrowly cropped original diagram where necessary and
add meaningful alternative text. Include only reviewed assets in the LMS.

Store the reviewed paper separately from the extraction and record your
question-level verification alongside it.

```sh
python validate_assessment.py ../batch1/y9-ct01.json \
  --source-extraction ../batch1/generated/y9-ct01/candidate.json \
  --assets ../batch1/assets
```

The validator checks labels, ordering, totals, grouping, answer components,
asset paths and required fields. When an independently verified transcription
differs from heuristic label or mark extraction, document the difference
against the PDF. The validator checks structure and recognisable answer-key
fields. Mathematical correctness and actual sharing permissions require
separate evidence.

## Check the assembled question deck

Run `node scripts/practice-conversion/check-rendered-papers.cjs <payload-directory>`
against the generated local paper payloads after copying only the checked diagrams
to the public asset directory. This renders each main question with a resumed
draft and checks the part metadata, asset paths and maths markup.
