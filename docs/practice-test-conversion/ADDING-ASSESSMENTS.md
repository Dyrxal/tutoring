# Add an interactive assessment

1. Copy the approved student PDF into its own Drive folder. Grant **Anyone with the link → Viewer** to the student file and open its download in a signed-out session. Keep worked solutions in the restricted tutor folders.
2. In the tutor workspace open **Practice tests → Add test**. Select the course and enter the title and email address students should use to send handwritten working. Choose **Google Drive link** for the student paper and paste the verified PDF link.
3. Select **Show questions beside answers**. Enter parts in the printed order or use **Import prepared assessment JSON**. Start each main question once, then place related parts below it. Include each printed label, mark allocation and topic. Keep the original calculator rules and timing. Mark the response as handwritten where the paper asks students to draw or construct something that the on-screen input cannot preserve.
4. Check the full paper and every interactive question. Confirm the part labels, shared setup, units, correct source diagrams and total marks. Use the tutor-only Drive copies to verify marking. Keep the checked assessment JSON free of any answer key or worked solution.
5. Publish to the selected course. With a demo student, check that the online attempt can be submitted and that the paper-only email link opens a draft. With a demo tutor, verify that both online and handwritten marks produce the expected score and topic breakdown.

## Preparing assessments from original PDFs

Use [the conversion helpers](../../scripts/practice-conversion/README.md) to extract and validate a candidate. Check any extracted equation against the visual PDF. Confirm the assessment version against Drive and the matched worked guide before publication.

The import accepts a JSON object with a `questions` array. Each question part has a `label`, `topic`, `marks` and a `display.prompt`. The first part of each main question has a `display.stem` field. For a question with no shared text, use an empty string there. The first part can also carry the paper instructions and reading and writing time. Use verified same-site assets with alt text for supporting diagrams. A construction that the student must produce starts with the original blank scaffold.

The structured workflow uses tutor marking. Group answers and subchapters consistently so marks remain comparable. Keep existing question order and marks with any assessment that has recorded attempts.
