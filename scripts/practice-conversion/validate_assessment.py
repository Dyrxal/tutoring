#!/usr/bin/env python3
"""Validate reviewed LMS assessment JSON against its source extraction.

Repository publishing code should consume only the reviewed assessment file.
Extraction candidates and private mathematical review notes stay out of the UI.
"""
from __future__ import annotations

import argparse
from collections import defaultdict
import hashlib
import json
from math import isfinite
from pathlib import Path
import re
import sys

RESPONSE_TYPES = {"short", "long", "single", "multiple", "paper", "plot", "table"}
FORBIDDEN_KEYS = {"answer", "answers", "correct", "correctanswer", "key", "solution", "solutions", "workedsolution"}


def check_asset(asset, roots, label, failures):
    if not isinstance(asset, dict) or not isinstance(asset.get("alt"), str) or not asset["alt"].strip():
        failures.append(f"{label}: diagram needs descriptive alternative text")
        return
    src = asset.get("src")
    if not isinstance(src, str) or not re.fullmatch(r"/practice-(?:test-)?assets/[a-zA-Z0-9_-]+[.](?:png|svg|webp|jpe?g)", src):
        failures.append(f"{label}: diagram path must name a local assessment asset")
        return
    if roots and not any((root / src.rsplit("/", 1)[1]).is_file() for root in roots):
        failures.append(f"{label}: missing file for {src}")


def verify(paper, expected, roots):
    failures = []
    warnings = []
    questions = paper.get("questions")
    if paper.get("reviewRequired") or not isinstance(questions, list) or not questions:
        return ["publish only reviewed assessment JSON with question parts"], warnings
    if len(questions) > 150:
        failures.append("paper exceeds the 150-part publishing limit")
    if not isinstance(paper.get("title"), str) or not 0 < len(paper["title"].strip()) <= 140:
        failures.append("title must be 1–140 characters")
    if not isinstance(paper.get("sourceId"), str) or not paper["sourceId"].strip():
        failures.append("missing source PDF ID")
    if not re.fullmatch(r"[0-9a-f]{64}", str(paper.get("sourceSha256", ""))):
        failures.append("missing source PDF checksum")
    if paper.get("year") not in (9, 10) or paper.get("kind") not in ("CT", "KC"):
        failures.append("unknown year or assessment type")
    marks = 0
    numbers = []
    known = set()
    topic_keys = defaultdict(set)
    for q in questions:
        label = q.get("label", "")
        match = re.fullmatch(r"(\d+)(?:[a-z](?:\([ivxlc]+\))?)?", label)
        if match is None or len(label) > 16 or label in known:
            failures.append(f"{label!r}: invalid or duplicated question part")
        known.add(label)
        topic = q.get("topic")
        if not isinstance(topic, str) or not 0 < len(topic.strip()) <= 80:
            failures.append(f"{label}: missing or invalid marking topic")
        else:
            topic_keys[topic.casefold().strip()].add(topic)
        if q.get("manual") is not True:
            failures.append(f"{label}: use tutor marking for converted papers")
        if type(q.get("marks")) is int and 0 < q["marks"] <= 100:
            marks += q["marks"]
        else:
            failures.append(f"{label}: invalid mark allocation")
        display = q.get("display")
        if not isinstance(display, dict) or not isinstance(display.get("prompt"), str) or not display["prompt"].strip():
            failures.append(f"{label}: missing question prompt")
            continue
        if "\ufffd" in display["prompt"]:
            failures.append(f"{label}: unmapped PDF glyph in prompt")
        if match:
            n = int(match[1])
            new_group = not numbers or numbers[-1] != n
            if new_group:
                numbers.append(n)
            if new_group and not isinstance(display.get("stem"), str):
                failures.append(f"{label}: main question must begin with a stem, which may be empty")
            if not new_group and "stem" in display:
                failures.append(f"{label}: stem repeats within a question")
        response = display.get("response", "short")
        if response not in RESPONSE_TYPES:
            failures.append(f"{label}: unknown response type {response!r}")
        if response == "plot":
            plot = display.get("plot", {})
            if plot.get("curve") not in ("line", "quadratic"):
                failures.append(f"{label}: unsupported curve type")
            for axis in "xy":
                axis_range = plot.get(axis + "Range", [])
                step = plot.get(axis + "Step", 1)
                if (not isinstance(axis_range, list) or len(axis_range) != 2
                        or not all(type(value) in (int, float) and isfinite(value) for value in axis_range)
                        or axis_range[0] >= axis_range[1] or not isinstance(step, (int, float))
                        or not isfinite(step) or step <= 0 or (axis_range[1] - axis_range[0]) / step > 200):
                    failures.append(f"{label}: invalid or excessively dense {axis} axis")
            points = plot.get("points", [])
            if (not isinstance(points, list) or not all(isinstance(point, str) and point.strip() for point in points)
                    or len(points) < (3 if plot.get("curve") == "quadratic" else 2)
                    or len(points) != len(set(points))):
                failures.append(f"{label}: plot needs distinct point labels")
        if response == "table":
            table = display.get("entryTable", [])
            if (len(table) < 2 or not table[0] or None in table[0]
                    or any(len(row) != len(table[0]) for row in table)
                    or not any(None in row for row in table[1:])):
                failures.append(f"{label}: response table needs headers and blank body cells")
        if response in ("single", "multiple"):
            options = display.get("options", [])
            ids = [option.get("id") for option in options]
            if len(ids) < 2 or len(ids) != len(set(ids)) or any(not option.get("text", "").strip() for option in options):
                failures.append(f"{label}: missing or duplicate choices")
        for key in ("assets", "groupAssets"):
            for asset in display.get(key, []):
                check_asset(asset, roots, label, failures)
        for key in ("table", "groupTable"):
            if key in display:
                table = display[key]
                if not table or not table[0] or any(len(row) != len(table[0]) for row in table):
                    failures.append(f"{label}: invalid table dimensions")
        stack = [q]
        while stack:
            item = stack.pop()
            if isinstance(item, dict):
                for k, v in item.items():
                    if re.sub(r"[_ -]", "", k.lower()) in FORBIDDEN_KEYS:
                        failures.append(f"{label}: answer material found under {k}")
                    stack.append(v)
            elif isinstance(item, list):
                stack.extend(item)
    if numbers != list(range(1, len(numbers) + 1)):
        failures.append("main question numbering is not sequential")
    if marks != paper.get("totalMarks"):
        failures.append(f"part marks total {marks} disagrees with declared total")
    if "questionCount" in paper and len(numbers) != paper["questionCount"]:
        failures.append(f"main question count {len(numbers)} disagrees with declared count")
    for variants in topic_keys.values():
        if len(variants) > 1:
            warnings.append("inconsistent topic labels: " + ", ".join(sorted(variants)))
    if expected:
        if paper.get("sourceSha256") != expected["sourceSha256"] or paper.get("sourceId") != expected["sourceId"]:
            failures.append("reviewed assessment source differs from the extraction source")
        if [(q["label"], q["marks"]) for q in questions] != [(q["label"], q["marks"]) for q in expected["questions"]]:
            warnings.append("parts or marks differ from machine extraction. Reconcile directly against the PDF")
    return failures, warnings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("papers", type=Path, nargs="+")
    parser.add_argument("--source-extraction", type=Path, help="candidate.json to check, with exactly one paper")
    parser.add_argument("--source-pdf", type=Path, help="source student PDF to hash, with exactly one paper")
    parser.add_argument("--assets", type=Path, action="append", default=[], help="directory containing referenced diagrams. Repeatable")
    args = parser.parse_args()
    if len(args.papers) > 3 or (len(args.papers) != 1 and (args.source_pdf or args.source_extraction)):
        parser.error("check at most three papers at once, or one with --source-extraction/--source-pdf")
    expected = json.loads(args.source_extraction.read_text()) if args.source_extraction else None
    summaries = []
    for path in args.papers:
        paper = json.loads(path.read_text())
        failures, warnings = verify(paper, expected, args.assets)
        if args.source_pdf and hashlib.sha256(args.source_pdf.read_bytes()).hexdigest() != paper.get("sourceSha256"):
            failures.append("source PDF bytes do not match recorded checksum")
        summaries.append({"paper": str(path), "parts":len(paper.get("questions", [])), "failures":failures, "warnings":warnings})
    print(json.dumps(summaries, ensure_ascii=False, indent=2))
    if any(item["failures"] for item in summaries):
        sys.exit(1)


if __name__ == "__main__":
    main()
