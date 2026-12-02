import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const image = { prompt: "Read the display.", file: "display.png", alt: "Labelled scale." };
const equations = { prompt: "Solve x+y=7 and x-y=3.", lines: ["x+y=7", "x-y=3"], intro: "Solve" };
const exports = {};
const compiled = ts.transpileModule(readFileSync(new URL("../app/question-format.ts", import.meta.url), "utf8"), {
 compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;
vm.runInNewContext(compiled, {
 exports,
 require: name => name === "./question-formats.json" ? { diagram: image, system: equations } : require(name),
});

test("question formatting follows the exact source prompt and defers to authored visuals", () => {
 const question = { id: "diagram", prompt: image.prompt, options: ["a", "b", "c", "d"] };
 assert.equal(exports.questionFormat(question)?.file, image.file);
 assert.equal(exports.questionFormat({ ...question, prompt: "Different question." }), undefined);
 assert.equal(exports.questionFormat({ ...question, image_path: "lesson/existing.png" }), undefined);
 assert.equal(exports.questionFormat({
  ...question,
  options: { kind: "graph_choice", choices: question.options, graph: { series: [] } },
 }), undefined);
 assert.equal(exports.questionFormat({ ...question, id: "missing" }), undefined);
 assert.equal(exports.questionFormat({ ...question, id: "system", prompt: equations.prompt })?.intro, "Solve");
});
