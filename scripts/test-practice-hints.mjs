import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPracticeHint} from '../app/practice-hints.ts';

test('a matching term with a flipped sign gets a sign-specific hint without the answer',()=>{
 const hint=buildPracticeHint({prompt:'Expand -3(x - 2)',response:'-3x - 6',expected:'-3x + 6'});
 assert.match(hint.first,/sign/i);
 assert.match(hint.next,/negative/i);
 assert(!JSON.stringify(hint).includes('-3x + 6'));
});

test('unrecognised mistakes get a general next step without guessing a cause',()=>{
 const hint=buildPracticeHint({prompt:'Find the median.',response:'41',expected:'29'});
 assert.match(hint.first,/order/i);
 assert(!JSON.stringify(hint).includes('29'));
});

test('mentioning a median does not give away the definition or suggest the wrong calculation',()=>{
 const definition=buildPracticeHint({prompt:'For an even number of data values, the median is…',response:'the smallest value',expected:'the mean of the two middle ordered values'});
 const range=buildPracticeHint({prompt:'The values have median 12. Find its range.',response:'12',expected:'25'});
 assert.doesNotMatch(JSON.stringify(definition),/middle values/i);
 assert.doesNotMatch(JSON.stringify(range),/middle values/i);
});
