# Practice-test conversion

## Scope and source reconciliation

Drive title searches for CT, KC and expanded names, the source-folder listings and the earlier question audit agree on 54 original student papers with 54 corresponding worked solutions. The previously shared Year 9 Chapter Test 1 student copy is counted once. The local revision of each source PDF matched the current Drive SHA-256 checksum. No separate Year 10 Knowledge Checkpoint turned up in the Year 10 folder or the alternate search. The preview courses use shortened acceptance curricula. The source chapter coverage is tracked independently so the demo uses the correct year course even where a matching chapter lesson is absent.

| Assessment type | Originals |
| --- | ---: |
| Year 9 Chapter Tests | 10 |
| Year 9 Knowledge Checkpoints | 34 |
| Year 10 Chapter Tests | 10 |
| Year 10 Knowledge Checkpoints | 36 later supplied |

This is a public code repository. The working inventory with Drive IDs, private solution locations, reviewed question content, original row snapshots and generated SQL lives in the task workspace under `/workspace/work/practice-conversion`. Only student-facing diagram excerpts, scripts and verification metadata belong in Git.

The initial 54-paper release preceded the upload of 36 Year 10 Knowledge Checkpoints. The new student papers and handwritten solutions were matched by chapter and checkpoint. Their conversion begins at batch 19.

All 36 Year 10 Knowledge Checkpoints are published and verified on the demo across batches 19–30. They cover 432 questions, 837 answer parts and 2,160 marks. The final preview catalogue readback matched all 36 assessment IDs and tutor solution references.

## Import and verification

1. Select up to three papers from the inventory. Match each local PDF SHA-256 to Drive and review each question, table and diagram alongside the same-version worked solutions.
2. Preserve part labels, mark values, order and calculator conditions. Keep the shared text and diagram with the main question. Set `display.stem` on its first part, even when the stem is empty. Keep both response slots and scoring attached to the original parts. All generated records use manual marking.
3. Use a dedicated Drive folder and copy the student PDF. Confirm file checksum and folder scope first, then grant Anyone with the link Viewer for the verified copy. Check the download without credentials. Keep worked solution permissions restricted.
4. Save the existing rows, then generate an idempotent seed with `scripts/prepare-practice-test-batch.py`. The preview course IDs are explicit. Review candidate fixtures, run the generated import and exercise the submission and marking flow within a rolled-back transaction before publishing.
5. Publish to the preview project and verify the resulting test catalogue, role-specific visibility and asset URLs. Save the batch notes and update the inventory.
6. For an import rollback, use only its generated SQL with the recorded before snapshot. Existing rows restore their original question JSON if they still match the imported revision. Newly created papers are eligible for removal only if they have no attempts. For papers with attempts, retain their rows and plan a separate visibility change. Drive originals and public student copies are both retained.

## Current checkpoint

Batch 1 includes Year 9 Chapter Tests 1–3. The revised questions cover 42 main questions, 123 answer parts, 180 marks and 17 PDF diagram excerpts, including three handwritten response parts. Year 9 Chapter Test 1 retains its existing assessment ID, course, marks and response alignment. Its metadata snapshot is in the batch publish folder.

The preview database dry run submitted and marked all three papers online and recorded each by hand using rolled-back attempts. The tutor could access each solution reference and the enrolled student could access only the test and own attempts. The signed-out PDF downloads matched the originals.

### Batch 1 release

Cloudflare built commit `a525d97` successfully. The deployed static asset hash matched the workspace crop. All three papers were confirmed in the preview catalogue at 60 marks each, with three restricted tutor-only solution references. Local Chromium checked all 42 groups at 320 px and 1440 px. The broader response workflow passed at nine viewport widths. The Node regression suite passed all 182 tests. The fixture with 55 papers transferred 11,346 bytes of catalogue JSON, down from 1,021,419 bytes. Selected-paper content loads separately. Timings under shared CPU varied between runs.

### Batch 2 verification

Year 9 Chapter Tests 4–6 cover 42 main questions, 101 answer parts, 180 marks and 16 diagram excerpts. Chapter 4 includes two assessed plots. Three constructions across the batch use the paper workflow to preserve the skill the original asks students to demonstrate. No mathematical discrepancies were identified against the current student papers and matching solutions. Each of the 42 groups rendered in the LMS and the preview database dry run marked online and handwritten attempts for all three papers. All student Drive copies matched the current source bytes in a signed-out download. Solution references point to restricted source files.

### Batch 3 release

Year 9 Chapter Tests 7–9 cover 42 questions, 106 answer parts and 180 marks. The 14 diagram excerpts include geometry figures and statistics scaffolds. The probability and statistics paper has four fill-in tables. Each paper passed checks against its current source and matching worked solutions. The offline rendering, preview database dry run, signed-out PDF check and asset hash comparisons passed. Chromium rendered every group at 320 px and 1440 px.

The demo tutor form accepts reviewed assessment JSON and allows tutors to type their own prompts and grouping. Legacy PDF and Drive publication paths still work. The new publication overload, tutor marking and data validation passed local PostgreSQL checks, and the form passed a 390 px Chromium check. The existing My Students list records tutors' personal selections. It cannot identify an authoritative mail recipient. Demo source papers open a draft and ask students to enter their tutor's address.

### Batch 4 release

Year 9 Chapter Test 10 and Year 10 Chapter Tests 1–2 are published. They add 42 questions, 100 parts, 180 marks and 21 diagram excerpts. The chapter tests use interactive plotting where compatible with the assessed task. Construction, shaded half-plane, and domain-specific sketches keep the printed scaffolds for students' own paper responses. The preview marking checks covered each paper. Every question group rendered in Chromium at 320 px and 1440 px. Cloudflare served copies of all 21 assets with matching hashes.

### Batch 5 release

Year 10 Chapter Tests 3–5 are published. They add 42 questions, 108 marked parts and 180 marks. The trigonometry paper preserves the original worked-angle data and the freehand sine sketch grid. Several original two-mark parts use more than one answer field, including the angle and root questions. Signed-out PDF hashes, the deployed diagrams and the preview tutor-marking workflows all checked out.

### Batch 6 release

Year 10 Chapter Tests 6–8 add 42 questions, 108 answer parts and 180 marks. Their 26 original diagram excerpts match the deployed preview assets. The graphing paper uses the original handwritten sketch grids because its instructions prohibit graphing tools. The probability paper includes 37 editable blank cells across five parts and preserves the original Venn and tree data. The preview test run exercised each paper's online submissions and handwritten marking.

The tutor resource index links to the two existing private source folders, where the original student and solution papers remain accessible under their existing Drive permissions. A tutor without Drive access can request it through Google Drive. Individual worked solution links remain restricted to LMS tutors.

### Batch 7 release

All 20 Chapter Tests are published to the demo. This batch includes Year 10 Chapter Tests 9 and 10 and Year 9 Chapter 1 Knowledge Checkpoint 1. Together they add 39 questions, 96 parts and 160 marks. The first checkpoint has a different printed layout, so its question groups and marks were reconciled directly against the PDF. Its three individually scored classification rows remain three distinct answer fields. All three assessments passed preview marking tests and their signed-out student PDFs match the current source bytes.

### Batch 8 release

Year 9 Chapter 1 Knowledge Checkpoints 2 and 3, and Chapter 2 Knowledge Checkpoint 4, add 45 questions, 94 parts and 180 marks. The printed checkpoint numbering carries across chapters. The finance paper keeps the source's progressive-tax table and grouped editable blanks. The Drive copies and restricted solution references, all rendered question groups and the preview marking transactions passed.

### Batch 9 release

Year 9 Chapter 2 Knowledge Checkpoints 5–7 add 44 questions, 68 parts, 180 marks and six checked source diagrams. The three papers preserve the printed checkpoint numbers, number-line scaffolds and simultaneous-equation reasoning. Source and maths checks, the rolled-back marking workflow, signed-out student PDF hashes and deployed asset hashes all passed.

### Batch 10 release

Year 9 Chapter 3 Knowledge Checkpoints 8–10 add 38 questions, 62 parts, 180 marks and 22 original diagrams. The source bearing axes, original triangle labels, precision, timing and calculator instructions were checked against the worked guides. The three signed-out PDF checks, exact diagram comparisons, interactive rendering and preview tutor-marking tests passed.

### Batch 11 release

Year 9 Chapter 4 Knowledge Checkpoints 11–13 are published. This batch adds 36 questions, 98 marked parts, 180 marks and 19 checked diagrams. Verification covered the printed line coordinates, slopes, intercepts, scales and original graph construction scaffolds. The demo retained the paper sketches where appropriate and passed both submission methods for every imported paper.

### Batch 12 release

Knowledge Checkpoints 14–16 add 36 questions, 101 parts, 180 marks and 27 diagrams. The originals' graph scales, labelled dimensions, unit conversions and precision instructions were verified. The preview catalogue, online and handwritten marking transactions, signed-out student PDFs and exact deployed asset bytes passed.

### Batch 13 release

Knowledge Checkpoints 17–19 add 36 questions, 83 marked parts, 180 marks and 17 original diagrams. The source PDFs and worked solution files verified the signs, powers, diagrams and units. The index-laws paper preserves its question-level calculator exceptions. Preview enrolment, submissions, handwritten marking, signed-out PDF downloads and deployed diagram byte checks all passed.

### Batch 14 release

Knowledge Checkpoints 20–22 add 36 questions, 87 marked parts and 180 marks. Visual comparison restored negative exponents, signs, fraction bars and π omitted by PDF text extraction. The private worked guides agreed with the verified maths. The online and handwritten marking check passed for all three papers, along with signed-out PDF and exact deployed asset checks.

### Batch 15 release

Knowledge Checkpoints 23–25 add 36 questions, 94 marked parts, 180 marks and 24 diagram excerpts. The geometry papers retain original labelled figures and construction instructions. The no-calculator algebra paper preserves its original marks and answer fields. Enrolment, marking, public student copies and deployed diagram bytes were verified. One worked-guide naming convention is documented separately in the private tutor review.

### Batch 16 release

Knowledge Checkpoints 26, 29 and 30 add 36 questions, 99 marked parts, 180 marks and nine diagrams. Exact independent set and probability calculations matched the current worked guides. The interactive versions retain the original labelled outcomes, Venn and tree figures and use blank editable cells where the paper asks students to complete a table. Online and handwritten preview marking, signed-out PDF checks and deployed asset checks passed.

### Batch 17 release

Knowledge Checkpoints 31–33 add 36 questions, 97 marked parts, 180 marks and ten diagrams. The statistics papers preserve the original keys, bins and axes. Students can enter stem leaves and table values online and use original blank scaffolds for graph construction. The plotted histograms and box plots were independently checked against the printed data. The quadratic-equations paper preserves exact roots and the original denominator restrictions. All three passed online and handwritten marking, signed-out PDF and deployed diagram checks.

### Batch 18 and final reconciliation

Knowledge Checkpoints 34–36 add 36 questions, 102 marked parts, 180 marks and ten original diagrams. Contextual root constraints, transformations and exact plot coordinates were independently checked against the current source and worked guides. The original hand-drawn graphing requirements and blank grids remain available. The signed-out PDF checks, preview submission and marking transactions, Cloudflare build, deployed asset hashes and Chromium checks at 320 px and 1440 px passed.

All 54 discovered source assessments are published to the demo. The catalogue has 20 Chapter Tests and 34 Year 9 Knowledge Checkpoints. The 54 assessments contain 706 questions, 1,727 marked parts, 3,220 marks and 265 original diagram assets, in addition to structured tables and figures. Every assessment rendered in the final application. TypeScript and all 182 existing regression tests passed. A Year 9 preview enrollee could read all 44 Year 9 assessments, with zero solution links or keys visible. The tutor role could read all 54 restricted solution references.

For the same 54 papers, compact catalogue JSON is 15,537 bytes and the equivalent full-row JSON is 579,977 bytes. The measured reduction is about 97.3% before compression. Opening a paper loads its details separately. The question JSON occupies 215,852 bytes in the preview database, excluding other records and overhead. All 54 student PDFs are in Google Drive.

The substantive demo build is commit `9a02e66`. Every import has a scoped before-state and rollback in its private batch folder. See [Adding assessments](ADDING-ASSESSMENTS.md) for the tutor workflow. Worked solutions and the marking exception are in the restricted resources and private review notes.
