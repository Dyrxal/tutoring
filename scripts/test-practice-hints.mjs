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
