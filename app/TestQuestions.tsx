import {useId} from "react";
import {Button} from "@/components/ui/button";
import MathText from "./MathText";
import {CoordinateGrid} from "./GraphPlotPractice";
import {coordinate, curveFromPlot, type Point} from "./graph-plot";
import type {TestAsset, TestPlot, TestQuestion} from "./practice-tests";

export function TestTable({rows}: {rows: string[][]}) {
  const [head, ...body] = rows;
  if (!head?.length) return null;
  return <div className="test-table" role="region" aria-label="Question table" tabIndex={0}>
    <table>
      <thead><tr>{head.map((cell, i) => <th scope="col" key={i}><MathText text={cell}/></th>)}</tr></thead>
      <tbody>{body.map((row, i) => <tr key={i}>
        {row.map((cell, j) => <td key={j}><MathText text={cell}/></td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function TestAssets({items}: {items: TestAsset[]}) {
  return items.map(({src, alt}) => /^\/practice-test-assets\/[-\w/]+\.(png|webp|svg)$/.test(src)
    ? <img className="test-asset" key={src} src={src} alt={alt} loading="lazy"/> : null);
}

function readPoints(plot: TestPlot, value: string) {
  try {
    const pairs: unknown = JSON.parse(value);
    if (Array.isArray(pairs) && pairs.length === plot.points.length &&
      pairs.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(item => typeof item === "string"))) {
      return pairs as [string, string][];
    }
  } catch { /* Empty or an older answer. */ }
  return plot.points.map((): [string, string] => ["", ""]);
}

function plottingPoints(pairs: [string, string][]): Point[] {
  return pairs.flatMap(([x, y]) => {
    const a = coordinate(x), b = coordinate(y);
    return a === null || b === null ? [] : [[a, b] as Point];
  });
}

function readEntries(count: number, value: string) {
  try {
    const cells: unknown = JSON.parse(value);
    if (Array.isArray(cells) && cells.length === count && cells.every(cell => typeof cell === "string")) {
      return cells as string[];
    }
  } catch { /* Empty or an older answer. */ }
  return Array.from({length: count}, () => "");
}

const entryCount = (rows: (string | null)[][]) => rows.flat().filter(cell => cell === null).length;

export function answered(part: TestQuestion, value: string) {
  const {plot, entryTable} = part.display ?? {};
  if (plot) return plottingPoints(readPoints(plot, value)).length === plot.points.length;
  if (entryTable) return readEntries(entryCount(entryTable), value).every(cell => !!cell.trim());
  return !!value.trim();
}

export function displayResponse(part: TestQuestion, value: string) {
  if (!value) return value;
  const {plot, entryTable} = part.display ?? {};
  if (plot) return readPoints(plot, value).map(([x, y], i) => `${plot.points[i]}: (${x || "—"}, ${y || "—"})`).join("\n");
  if (entryTable) {
    const entries = readEntries(entryCount(entryTable), value);
    let index = 0;
    return entryTable.map(row => row.map(cell => cell ?? (entries[index++] || "—")).join(" | ")).join("\n");
  }
  return value;
}

function TableResponse({rows, value, disabled, onChange}: {
  rows: (string | null)[][]; value: string; disabled: boolean; onChange: (value: string) => void
}) {
  const [head, ...body] = rows;
  const entries = readEntries(entryCount(rows), value);
  let nextIndex = 0;
  return <div className="test-table" role="region" aria-label="Complete the table" tabIndex={0}>
    <table>
      <thead><tr>{head.map((cell, i) => <th scope="col" key={i}><MathText text={cell ?? ""}/></th>)}</tr></thead>
      <tbody>{body.map((row, i) => <tr key={i}>{row.map((cell, j) => {
        if (cell !== null) return <td key={j}><MathText text={cell}/></td>;
        const index = nextIndex++;
        return <td key={j}><input type="text" aria-label={`Row ${i+1}, ${head[j] || "column " + (j+1)}`} maxLength={40}
          value={entries[index]} disabled={disabled} autoComplete="off" onChange={e => {
            const next = entries.map((previous, k) => k === index ? e.target.value : previous);
            const encoded = JSON.stringify(next);
            if (encoded.length <= 1000) onChange(next.some(entry => entry.trim()) ? encoded : "");
          }}/></td>;
      })}</tr>)}</tbody>
    </table>
  </div>;
}

function PlotResponse({plot, value, disabled, onChange}: {
  plot: TestPlot; value: string; disabled: boolean; onChange: (value: string) => void
}) {
  const pairs = readPoints(plot, value);
  const points = plottingPoints(pairs);
  // The textbook curve uses the last point as the vertex for a quadratic. Its
  // coefficients here only select a curve type and never supply an answer key.
  const studentCurve = points.length === pairs.length
    ? curveFromPlot({...plot, coefficients: [plot.curve === "quadratic" ? 1 : 0, 0, 0]}, points) : null;
  return <div className="test-plot">
    <CoordinateGrid plot={plot} points={points} studentCurve={studentCurve}/>
    <div className="graph-plot-inputs">
      <div className="graph-plot-inputHeader" aria-hidden="true"><span>Point</span><span>x</span><span>y</span></div>
      {plot.points.map((name, i) => <div className="graph-plot-inputRow" key={name}>
        <span>{name}</span>
        {["x", "y"].map((axis, j) => <input key={axis} aria-label={`${name} ${axis}`} maxLength={24}
          value={pairs[i][j]} disabled={disabled} autoComplete="off" onChange={e => {
            const next = pairs.map((pair, index) => index === i
              ? j === 0 ? [e.target.value, pair[1]] : [pair[0], e.target.value] : pair);
            onChange(next.some(pair => pair.some(item => item.trim())) ? JSON.stringify(next) : "");
          }}/>)}
      </div>)}
    </div>
  </div>;
}

export function TestPart({part, value, disabled, onChange}: {
  part: TestQuestion; value: string; disabled: boolean; onChange: (value: string) => void
}) {
  const id = useId();
  const {prompt, table, ratio, assets, response, options, plot, entryTable} = part.display!;
  const selected = value ? value.split(", ") : [];
  const choices = options?.length && (response === "single" || response === "multiple");
  const props = {id: id + "-answer", value, disabled, maxLength: 1000, autoComplete: "off",
    "aria-labelledby": id, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value)};
  return <div className="short-answer-form test-part" role="group" aria-labelledby={id}>
    <p id={id} className="test-part-prompt"><strong>{part.label}</strong> <MathText text={prompt}/>
      {" "}<small>({part.marks} {part.marks === 1 ? "mark" : "marks"})</small>
    </p>
    {table && <TestTable rows={table}/>}
    {assets && <TestAssets items={assets}/>}
    {ratio && <figure><div>{ratio.map((cell, i) => <span key={i} data-ratio={cell}>{cell}</span>)}</div>
      <figcaption>B = blue paint, W = white paint. Each box represents one equal part.</figcaption>
    </figure>}
    {choices ? <div className="test-choices">
      {options!.map(({id: choice, text}) => <label className="test-choice" key={choice}>
        <input type={response === "single" ? "radio" : "checkbox"} name={id} checked={selected.includes(choice)}
          disabled={disabled} onChange={e => {
            const next = e.target.checked ? [...selected, choice] : selected.filter(item => item !== choice);
            onChange(response === "single" ? choice : options!.map(option => option.id).filter(item => next.includes(item)).join(", "));
          }}/>
        <span><strong>{choice}</strong> <MathText text={text}/></span>
      </label>)}
      {response === "single" && value && <Button variant="ghost" disabled={disabled} onClick={() => onChange("")}>Clear choice</Button>}
    </div> : response === "paper" ? <>
      <p>Complete this part on paper and include it with your emailed working.</p>
      <label className="test-choice"><input type="checkbox" disabled={disabled} checked={!!value}
        onChange={e => onChange(e.target.checked ? "See emailed working" : "")}/> I answered this part on paper</label>
    </> : response === "plot" && plot ? <PlotResponse plot={plot} value={value} disabled={disabled} onChange={onChange}/>
    : response === "table" && entryTable ? <TableResponse rows={entryTable} value={value} disabled={disabled} onChange={onChange}/>
    : response === "long" ? <textarea {...props} rows={4} placeholder="Type your answer"/>
    : <input {...props} placeholder="Type your answer"/>}
  </div>;
}
