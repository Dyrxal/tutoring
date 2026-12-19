#!/usr/bin/env python3
"""Extract auditable student-paper conversion candidates, with no publication step.

Use at most three paper keys per invocation. Candidates retain source excerpts and
source coordinates so ambiguous mathematics and diagram crops can be reviewed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import fitz

WORK = Path(__file__).resolve().parents[3]
AUDIT = WORK / "notation-test-audit"
REVISIONS = WORK / "notation-test-revisions"

CT_HEADING = re.compile(r"Question\s+(\d+)\s*\((\d+)\s+marks?\)\s*(.*)", re.I)
KC_HEADING = re.compile(r"(\d{1,2})\.\s*(.*?)(?:\s*\[(\d{1,2})\])?")
PART = re.compile(r"([a-z](?:\([ivxlc]+\))?)[.)](?:\s+(.+))?")
MARK = re.compile(r"(\d+)\s+marks?|\[(\d+)\]", re.I)
FOOTER = re.compile(
    r"(?:NOTATION EDUCATION|.*\bYEAR \d+ MATHEMATICS.*|\d+\s*/\s*\d+|"
    r"(?:PLEASE )?TURN OVER|(?:END OF .*)|(?:SECTION [A-Z] -.*)|Page \d+ of \d+)",
    re.I,
)
STATEMENT = re.compile(r"^(?:Working space|Show working|Sketch|Answer lines)$", re.I)
SUPER = str.maketrans("0123456789+-=()", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾")
SUB = str.maketrans("0123456789+-=()", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎")
SCRIPT = re.compile(r"^[0-9+\-−=()]+$")


@dataclass
class Line:
    page: int
    box: fitz.Rect
    raw: str
    text: str
    issues: tuple[str, ...] = ()

    def ref(self) -> dict:
        return {"page": self.page, "rect": [round(number, 2) for number in self.box], "text": self.raw}


def reconstruct_line(line: dict, page: int) -> Line:
    spans = line["spans"]
    output: list[str] = []
    issues: set[str] = set()
    raw = "".join(span["text"] for span in spans).strip()
    for index, span in enumerate(spans):
        value = span["text"]
        if not value.strip():
            output.append(value)
            continue
        previous = next((s for s in reversed(spans[:index]) if s["text"].strip()), None)
        if previous and span["size"] < previous["size"] * 0.8 and abs(previous["bbox"][2] - span["bbox"][0]) < 5:
            offset = previous["origin"][1] - span["origin"][1]
            if SCRIPT.fullmatch(value.strip()) and abs(offset) > 1.5:
                translation = SUPER if offset > 0 else SUB
                output.append(value.replace("−", "-").translate(translation))
                issues.add("script baseline inferred from positions")
                continue
            issues.add("mixed mathematical baselines")
        output.append(value)
    text = "".join(output).strip()
    if "\ufffd" in text:
        issues.add("unmapped PDF character")
    if "√" in text:
        issues.add("verify radical extent and index")
    return Line(page, fitz.Rect(line["bbox"]), raw, text, tuple(sorted(issues)))


def page_lines(document: fitz.Document) -> list[Line]:
    return [
        line
        for page in document
        for block in page.get_text("dict")["blocks"]
        for item in block.get("lines", [])
        if (line := reconstruct_line(item, page.number + 1)).raw
    ]


def student_source(paper: dict, revisions: dict) -> Path:
    """Use a locally verified revision when its Drive id matches the source."""
    revision = revisions.get(paper["id"])
    if revision and Path(revision["revised"]).is_file():
        source = Path(revision["revised"])
        if hashlib.sha256(source.read_bytes()).hexdigest() != revision["sha_after"]:
            raise ValueError(f"{paper['key']} revised PDF checksum differs from revision manifest")
        return source
    return Path(paper["path"])


def heading(line: Line, following: Line | None, kind: str) -> tuple[int, int | None, str, int] | None:
    if kind == "CT":
        match = CT_HEADING.fullmatch(line.raw)
        return (int(match[1]), int(match[2]), match[3].strip(), 1) if match else None
    match = KC_HEADING.fullmatch(line.raw)
    if match:
        if match[3]:
            return int(match[1]), int(match[3]), match[2], 1
        if following and following.page == line.page and (marks := MARK.fullmatch(following.raw)):
            return int(match[1]), int(marks[1] or marks[2]), match[2], 2
    return None


def question_regions(lines: list[Line], kind: str) -> list[tuple]:
    heads = []
    for i, line in enumerate(lines):
        if line.page == 1:
            continue
        parsed = heading(line, lines[i + 1] if i + 1 < len(lines) else None, kind)
        if parsed:
            heads.append((i, parsed))
    return [
        (number, marks, title, lines[offset], lines[offset + count:heads[i + 1][0] if i + 1 < len(heads) else len(lines)])
        for i, (offset, (number, marks, title, count)) in enumerate(heads)
    ]


def section_metadata(lines: list[Line], section_b_start: int | None) -> tuple[dict, set[int]]:
    cover = "\n".join(line.raw for line in lines if line.page == 1)
    metadata = {}
    for key, rx in {
        "readingMinutes": r"Reading time:?\s*(\d+)\s*min",
        "writingMinutes": r"Writing time:?\s*(\d+)\s*min",
        "totalMarks": r"Total marks:?\s*(\d+)",
        "questionCount": r"\nQuestions\s*\n(\d+)\b",
    }.items():
        match = re.search(rx, cover, re.I)
        if match:
            metadata[key] = int(match[1])
    if "\nInstructions\n" in cover:
        instruction_text = cover.split("\nInstructions\n", 1)[1]
        metadata["instructions"] = [
            re.sub(r"\s+", " ", item).strip()
            for item in re.split(r"(?m)^\d+\.\s*", instruction_text)
            if item.strip()
        ]
    schedule = re.search(r"Suggested writing time:[^\n]+", cover)
    if schedule:
        metadata.setdefault("instructions", []).insert(0, schedule[0])
    extension = set()
    limits = re.search(r"Questions\s+(\d+)\s*(?:[-–—]|and)\s*(\d+)\s+(?:assess|are)\s+extension", cover, re.I)
    if limits:
        extension.update(range(int(limits[1]), int(limits[2]) + 1))
    if section_b_start is not None:
        metadata["calculatorFromQuestion"] = section_b_start
    return metadata, extension


def text_of(lines: list[Line]) -> str:
    return re.sub(r"\s+", " ", " ".join(line.text for line in lines)).strip()


def informative(lines: list[Line]) -> list[Line]:
    clean = []
    for line in lines:
        if FOOTER.fullmatch(line.raw):
            # Normal section headings occur immediately before the next question.
            if re.fullmatch(r"Section [A-Z] - .+", line.raw) and line.box.y0 < 300:
                break
            continue
        if STATEMENT.fullmatch(line.raw):
            continue
        if MARK.fullmatch(line.raw) and not clean:
            continue
        clean.append(line)
    return clean


def parts_of(lines: list[Line], heading_x: float) -> tuple[list[Line], list[tuple[str, int | None, list[Line]]]]:
    part_starts = []
    for i, line in enumerate(lines):
        match = PART.fullmatch(line.raw)
        if match and line.box.x0 <= heading_x + 16:
            part_starts.append((i, match[1], match[2]))
    if not part_starts:
        return [], [("", None, lines)]
    parts = []
    for k, (offset, label, on_same_line) in enumerate(part_starts):
        stop = part_starts[k + 1][0] if k + 1 < len(part_starts) else len(lines)
        part_lines = []
        mark_values = []
        if on_same_line:
            prefix = re.compile(re.escape(label) + r"[.)]\s+")
            line = lines[offset]
            part_lines.append(Line(line.page, line.box, on_same_line, prefix.sub("", line.text, count=1), line.issues))
        for candidate in lines[offset + 1:stop]:
            match = MARK.fullmatch(candidate.raw)
            if match:
                mark_values.append(int(match[1] or match[2]))
            else:
                part_lines.append(candidate)
        parts.append((label, mark_values[0] if len(mark_values) == 1 else None, part_lines))
    return lines[:part_starts[0][0]], parts

def object_regions(page: fitz.Page) -> tuple[list[fitz.Rect], list[fitz.Rect]]:
    """Identify possible complex maths and artwork, avoiding answer rules and borders."""
    maths = []
    artwork = []
    for drawing in page.get_drawings():
        box = fitz.Rect(drawing["rect"])
        if box.height > page.rect.height * 0.82 or box.y0 < 58 or box.y1 > page.rect.height - 65:
            continue
        if box.height < 1.2:
            if drawing["type"] == "f" and 3 < box.width < 150:
                maths.append(box)
                continue
            if drawing["color"] and min(drawing["color"]) > 0.35 and box.width > 250:
                continue
            if box.width > page.rect.width * 0.8:
                continue
        if max(box.height, box.width) > 2:
            artwork.append(box)
    artwork.extend(image["bbox"] for image in page.get_image_info())
    # Expand narrow strokes before grouping nearby paths.
    groups = [fitz.Rect(art) + (-6, -6, 6, 6) for art in artwork]
    unique = []
    while groups:
        merged = groups.pop()
        former_count = -1
        while former_count != len(groups):
            former_count = len(groups)
            for group in groups[:]:
                if merged.intersects(group):
                    merged |= group
                    groups.remove(group)
        unique.append(merged + (6, 6, -6, -6))
    return maths, sorted((box for box in unique if box.height > 11 and box.width > 11), key=lambda box: (box.y0, box.x0))


def crop_candidates(document: fitz.Document, out: Path, key: str, checksum: str) -> tuple[list[dict], dict[int, list[fitz.Rect]]]:
    crops = []
    math = {}
    for page in document:
        if page.number == 0:
            continue
        math[page.number + 1], diagrams = object_regions(page)
        for number, diagram in enumerate(diagrams, 1):
            box = (diagram + (-29, -27, 29, 27)) & page.rect
            # Avoid nearly page-sized raster fallbacks.
            if box.width * box.height > page.rect.width * page.rect.height * 0.45:
                continue
            name = f"{key.lower().replace(' ', '-')}-{checksum[:8]}-p{page.number+1}-{number}.png"
            (out / "candidates").mkdir(parents=True, exist_ok=True)
            page.get_pixmap(matrix=fitz.Matrix(2.25, 2.25), clip=box, alpha=False).save(out / "candidates" / name)
            crops.append({"page": page.number + 1, "rect": list(box), "file": f"candidates/{name}"})
    return crops, math


def response_kind(text: str) -> str:
    if re.search(r"\b(?:draw|sketch|construct|plot|shade)\b", text, re.I):
        return "paper"
    if re.search(r"\b(?:explain|justify|describe|reason|why|comment|prove)\b", text, re.I):
        return "long"
    return "short"


def build_candidate(paper: dict, source: Path, output: Path) -> dict:
    key = paper["key"]
    kind = "CT" if " CT" in key else "KC"
    year, chapter, *_ = map(int, re.findall(r"\d+", key))
    checksum = hashlib.sha256(source.read_bytes()).hexdigest()
    output.mkdir(parents=True, exist_ok=True)
    with fitz.open(source) as document:
        lines = page_lines(document)
        questions = question_regions(lines, kind)
        section_b = None
        for i, line in enumerate(lines):
            if line.page > 1 and line.raw.startswith("Section B - "):
                item = next((heading(k, None, kind) for k in lines[i+1:] if heading(k, None, kind)), None)
                if item:
                    section_b = item[0]
                    break
        metadata, extension = section_metadata(lines, section_b)
        crops, math = crop_candidates(document, output, key, checksum)
        raw = []
        parts = []
        for n, expected, title, header, body in questions:
            stem, groups = parts_of(informative(body), header.box.x0)
            for k, (label, marks, prompt) in enumerate(groups):
                part_label = f"{n}{label}"
                if len(groups) == 1 and marks is None:
                    marks = expected
                prompt_value = text_of(prompt)
                display = {"prompt": prompt_value, "response": response_kind(prompt_value)}
                if k == 0:
                    display["stem"] = text_of(stem)
                    if section_b is not None:
                        display["calculator"] = n >= section_b
                    if n in extension or "extension" in title.lower():
                        display["extension"] = True
                    if n == 1:
                        display.update({k: metadata[k] for k in ("readingMinutes", "writingMinutes", "instructions") if k in metadata})
                issues = {issue for line in (*stem, *prompt) for issue in line.issues}
                for line in (*stem, *prompt):
                    if any((line.box + (-1, -5, 1, 5)).intersects(bar) for bar in math.get(line.page, [])):
                        issues.add("stacked formula or radical bar; transcribe from visual source")
                if not prompt_value:
                    issues.add("empty extracted question")
                if marks is None:
                    issues.add("missing or ambiguous part marks")
                page_set = {line.page for line in [header, *stem, *prompt]}
                possible_diagrams = [crop for crop in crops if crop["page"] in page_set]
                if possible_diagrams:
                    issues.add("verify associated diagram/table placement and description")
                parts.append({"label":part_label, "topic": None, "marks": marks, "manual":True, "display":display})
                raw.append({
                    "label": part_label,
                    "questionHeading": header.ref(),
                    "questionMarks": expected,
                    "source": [line.ref() for line in [*(stem if k == 0 else []), *prompt]],
                    "candidateDiagramFiles": [crop["file"] for crop in possible_diagrams],
                    "review": sorted(issues),
                })
        diagnostics = []
        counts = Counter(part["label"] for part in parts)
        if any(count > 1 for count in counts.values()):
            diagnostics.append("duplicate part labels")
        numbers = [q[0] for q in questions]
        if not numbers or numbers != list(range(1, len(numbers) + 1)) or metadata.get("questionCount", len(questions)) != len(questions):
            diagnostics.append("question headings missing or non-sequential")
        for number, expected, *_ in questions:
            related = [p for p in parts if re.match(r"\d+", p["label"])[0] == str(number)]
            if expected is not None and sum(p["marks"] or 0 for p in related) != expected:
                diagnostics.append(f"Question {number}: part marks do not reconcile to {expected}")
        total = sum(p["marks"] or 0 for p in parts)
        if total != metadata.get("totalMarks", total):
            diagnostics.append("paper total differs from cover")
        if kind == "KC" and not metadata.get("totalMarks"):
            diagnostics.append("verify original total and heading style manually")
        candidate = {
            "reviewRequired": True,
            "sourceId": paper["id"], "sourceSha256": checksum, "key": key,
            "kind": kind, "year": year, "chapter": chapter, "title": paper["title"],
            "questionCount": len(questions), "totalMarks": total, "questions": parts,
        }
        evidence = {
            "source": str(source), "sourceSha256": checksum, "metadata": metadata,
            "diagnostics": diagnostics, "parts": raw, "diagramCrops": crops,
        }
        for name, value in (("candidate.json", candidate), ("review.json", evidence)):
            (output / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")
        (output / "review.md").write_text(review_checklist(candidate, evidence))
    return {
        "key": key, "questions": len(questions), "parts": len(parts), "marks": total,
        "regionsToReview": len(crops), "diagnostics": diagnostics,
    }


def review_checklist(candidate: dict, evidence: dict) -> str:
    """Present the candidate compactly for visual and mathematical review."""
    output = [
        f"# {candidate['key']} extraction checklist", "",
        "Compare each part with the current student PDF and corresponding worked solution.",
        "Verify all maths and diagram placements before removing the review flag.", "",
    ]
    output.extend(f"- {issue}" for issue in evidence["diagnostics"])
    output.append("")
    for question, refs in zip(candidate["questions"], evidence["parts"]):
        label, marks, display = question["label"], question["marks"], question["display"]
        pages = ", ".join(str(p) for p in sorted({ref["page"] for ref in refs["source"]} or {refs["questionHeading"]["page"]}))
        if "stem" in display:
            output.extend(["", f"## Question {re.match('[0-9]+', label)[0]}", ""])
            if display["stem"]:
                output.extend([display["stem"], ""])
        output.append(f"- [ ] **{label}** ({marks if marks is not None else '?'} marks, PDF page {pages}) {display['prompt']}")
        if refs["review"]:
            output.append("  - " + "; ".join(refs["review"]))
        if refs["candidateDiagramFiles"]:
            output.append("  - Candidate crops: " + ", ".join(refs["candidateDiagramFiles"]))
    return "\n".join(output) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("keys", nargs="+", help='audit keys, such as "Y9 CT01"')
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--source", type=Path, help="explicit local source path, for a single paper")
    parser.add_argument("--audit-json", type=Path, default=AUDIT / "questions.json", help="source file catalogue")
    parser.add_argument("--revisions-json", type=Path, default=REVISIONS / "release-manifest.json", help="optional revision manifest")
    args = parser.parse_args()
    if len(args.keys) > 3 or (args.source and len(args.keys) > 1):
        parser.error("select at most three keys, or one with --source")
    if not args.audit_json.is_file():
        parser.error("source catalogue missing. Provide --audit-json")
    catalogue = json.loads(args.audit_json.read_text())
    revision_entries = json.loads(args.revisions_json.read_text()) if args.revisions_json.is_file() else []
    papers = {paper["key"]: paper for paper in catalogue}
    revisions = {paper["id"]: paper for paper in revision_entries}
    summaries = []
    for key in args.keys:
        if key not in papers:
            parser.error(f"unknown audit key: {key}")
        paper = papers[key]
        source = args.source or student_source(paper, revisions)
        summaries.append(build_candidate(paper, source, args.output / key.lower().replace(" ", "-")))
    print(json.dumps(summaries, indent=2))


if __name__ == "__main__":
    main()
