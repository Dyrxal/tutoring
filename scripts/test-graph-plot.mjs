import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinate,curveFromPlot,decodePlot,encodePlot,evaluatePolynomial,fitGraphPlot,graphPlotOptions,plotTargets} from '../app/graph-plot.ts';
import {matchesShortAnswer} from '../app/question-types.ts';

const quadratic=fitGraphPlot([1,-1,-6]);

test('quadratic markers and reversed x-intercepts use the existing saved answer contract',()=>{
 const points=plotTargets(quadratic).map(target=>target.point);
 assert.deepEqual(points,[[-2,0],[3,0],[0,-6],[0.5,-6.25]]);
 const options=graphPlotOptions(quadratic);
 const response=encodePlot(quadratic,[points[1],points[0],...points.slice(2)]);
 assert(matchesShortAnswer(response,options.accepted,options.exact));
 assert.deepEqual(decodePlot(response,4),points);
 const wrong=encodePlot(quadratic,[[0,0],...points.slice(1)]);
 assert(!matchesShortAnswer(wrong,options.accepted,options.exact));
});

test('parabola is determined by the learner’s vertex and another point',()=>{
 const points=[[-2,0],[3,0],[0,-6],[0.5,-6.25]];
 assert.deepEqual(curveFromPlot(quadratic,points),[1,-1,-6]);
 const moved=[[-2,0],[3,0],[0,-6],[1,-8]];
 assert.equal(evaluatePolynomial(curveFromPlot(quadratic,moved),1),-8);
 assert.equal(curveFromPlot(quadratic,[[0,0],[0,0],[0,0],[0,0]]),null);
});

test('lines with coincident intercepts ask for a second distinct point',()=>{
 const line=fitGraphPlot([0,2,0]);
 const targets=plotTargets(line);
 assert.deepEqual(targets.map(({point})=>point),[[0,0],[0,0],[1,2]]);
 assert.deepEqual(curveFromPlot(line,targets.map(({point})=>point)),[0,2,0]);
 assert.equal(curveFromPlot(line,[[0,0],[0,4]]),null);
});

test('coordinate input accepts decimal and fractional entries and rejects incomplete inputs',()=>{
 assert.equal(coordinate('−25/4'),-6.25);
 assert.equal(coordinate('1/2'),0.5);
 for(const input of ['','-','1/0','2x','Infinity'])assert.equal(coordinate(input),null);
 assert.equal(decodePlot('[[0,0],[1,null]]',2),null);
});

test('automatic axis bounds contain the expected points and roles skip absent intercepts',()=>{
 for(const coefficients of [[1,-1,-6],[1,0,1],[1,-2,1],[0,0,-4],[0,-3,1]]){
  const graph=fitGraphPlot(coefficients);
  for(const {point:[x,y]} of plotTargets(graph)){
   assert(x>=graph.xRange[0]&&x<=graph.xRange[1]);
   assert(y>=graph.yRange[0]&&y<=graph.yRange[1]);
  }
 }
 assert.deepEqual(plotTargets(fitGraphPlot([1,0,1])).map(({label})=>label),['Y-intercept','Turning point']);
});
