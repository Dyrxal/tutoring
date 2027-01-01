import type {Activity} from "./lesson-template";
import {pilot1BQuestions} from "./year9-1b-practice";
import {pilot1CQuestions} from "./year9-1c-practice";
import {pilot1DQuestions} from "./year9-1d-practice";
import {pilot1EQuestions} from "./year9-1e-practice";
import {pilot1FQuestions} from "./year9-1f-practice";
import {pilot1GQuestions} from "./year9-1g-practice";
import {pilot1HQuestions} from "./year9-1h-practice";
import {pilot1IQuestions} from "./year9-1i-practice";
import {pilot1JQuestions} from "./year9-1j-practice";
import {pilot1KQuestions} from "./year9-1k-practice";
import {textbookChapters} from "./textbook-outline";
import {chapter2Practice} from "./year9-ch2-practice";
import {chapter3Practice} from "./year9-ch3-practice";
import {chapter4Practice} from "./year9-ch4-practice";
import {chapter5Practice} from "./year9-ch5-practice";
import {chapter6Practice} from "./year9-ch6-practice";
import {chapter7Practice} from "./year9-ch7-practice";
import {chapter8Practice} from "./year9-ch8-practice";
import {chapter8FurtherPractice} from "./year9-ch8-fk-practice";
import {chapter9Practice} from "./year9-ch9-practice";
import {chapter10Practice} from "./year9-ch10-practice";
import {year10Chapter1Practice} from "./year10-ch1-practice";
import {year10Chapter2Practice} from "./year10-ch2-practice";
import {year10Chapter3Practice} from "./year10-ch3-practice";
import {year10Chapter45Practice} from "./year10-ch45-practice";
import {year10Chapter67Practice} from "./year10-ch67-practice";
import {year10Chapter810Practice} from "./year10-ch8-10-practice";

// Source for lesson-fingerprints-*.json. The app loads only those files, so students
// never download the question banks. After changing a bank or anything below, run:
//   pnpm lesson-fingerprints
export type SourceSection={code:string;questions:{prompt:string;seed_id?:string}[];exampleLabel:string;reminders:Record<number,string>;commonMistakes?:Activity};

// Bounded rollout metadata, not new learning content. Match the existing source
// questions only within the original pilot's module; lesson/course renames work.
// Reminders bind to unchanged prompts, never to an arbitrary question position.
export const chapter1TemplateSections:SourceSection[]=[
 {code:"1B",questions:pilot1BQuestions,exampleLabel:"Rounding and significant figures",reminders:{1:"Find the requested place, then check the next digit.",3:"Keep every requested decimal place in your written answer.",4:"Start counting at the first non-zero digit.",7:"Round the factors before multiplying."},commonMistakes:{prompt:"Common slips are counting leading zeros as significant figures and rounding digits repeatedly.",solution:"Start counting significant figures at the first non-zero digit. To round, keep the last required digit and look only at the next digit. Preserve trailing zeros when the question asks for a fixed number of decimal places or significant figures."}},
 {code:"1C",questions:pilot1CQuestions,exampleLabel:"Rational numbers and fractions",reminders:{2:"Consider whether the decimal terminates or repeats.",3:"Divide the numerator and denominator by the same factor.",8:"Use a common representation to compare the values."},commonMistakes:{prompt:"A decimal that repeats forever can still be rational, and an equivalent fraction must keep the same value.",solution:"A terminating or recurring decimal is rational. When simplifying or making an equivalent fraction, divide or multiply the numerator and denominator by the same non-zero number. For addition or comparison, use a common denominator or another shared representation."}},
 {code:"1D",questions:pilot1DQuestions,exampleLabel:"Fraction operations",reminders:{3:"Match denominators before adding.",5:"Check whether the fractional part makes another whole.",6:"Look for common factors before multiplying.",8:"Identify the divisor before taking its reciprocal."},commonMistakes:{prompt:"The most common fraction-operation slips are adding denominators and dividing by the wrong fraction.",solution:"For addition and subtraction, first use a common denominator; do not add the denominators. For division, keep the first fraction, change division to multiplication, and take the reciprocal of the second fraction. Simplify the result when possible."}},
 {code:"1E",questions:pilot1EQuestions,exampleLabel:"Ratios, rates and best buys",reminders:{1:"Keep the quantities in the stated order.",3:"Convert both quantities to the same units first.",5:"Count all the ratio parts before sharing the total.",8:"Compare prices for the same quantity."},commonMistakes:{prompt:"Ratio and best-buy answers can go wrong when the order, units or comparison quantity changes partway through.",solution:"Keep ratio terms in the order given and scale every term by the same factor. Convert quantities to matching units before calculating a rate. For best buys, compare the cost for the same quantity and include the relevant units in your result."}},
 {code:"1F",questions:pilot1FQuestions,exampleLabel:"Percentages and money",reminders:{5:"Use the same units and identify the whole.",7:"Check which group the question asks you to count.",8:"Identify the amount representing 100%."},commonMistakes:{prompt:"A frequent percentage mistake is using the wrong amount as the whole or confusing a discount with the sale price.",solution:"Identify the amount that represents 100% before calculating. A discount is the amount taken off; the sale price is the original price minus that discount. Convert percentages carefully, and keep money amounts in consistent units."}},
 {code:"1G",questions:pilot1GQuestions,exampleLabel:"Percentage change",reminders:{3:"Distinguish the increase from the new total.",5:"Compare the change with the original amount.",6:"Use the original amount as the percentage base.",7:"Identify the multiplier linking the original and final amounts."},commonMistakes:{prompt:"Percentage change is often calculated using the final amount as the base, or successive changes are added as if they use the same base.",solution:"Calculate the change as final amount minus original amount, then divide by the original amount. For repeated percentage changes, apply each multiplier to the updated amount; do not simply add the percentages."}},
 {code:"1H",questions:pilot1HQuestions,exampleLabel:"Profits and discounts",reminders:{3:"Identify the cost price before calculating percentage profit.",5:"Decide whether you need the saving or the sale price.",7:"Identify what percentage of the marked price remains.",8:"Calculate the loss before expressing it as a percentage."},commonMistakes:{prompt:"Profit, loss and discount questions can be mixed up by using the wrong starting price or reporting the change instead of the final price.",solution:"Profit or loss is the difference between the selling price and cost price. Calculate percentage profit or loss using the cost price as the base. For a discount, find the reduction from the marked price, then subtract it if the question asks for the sale price."}},
 {code:"1I",questions:pilot1IQuestions,exampleLabel:"Income and deductions",reminders:{3:"Check how many pay periods are in a year.",5:"Calculate each pay category separately, then combine them.",7:"Separate fixed pay from commission.",8:"Distinguish income before and after deductions."},commonMistakes:{prompt:"Income calculations often mix pay periods or confuse gross income with take-home income.",solution:"Convert weekly, fortnightly, monthly and annual amounts using the correct number of periods. Add each income component once, then subtract the stated deductions to find net income. Check whether a rate applies to all income or only to the amount specified in the question."}},
 {code:"1J",questions:pilot1JQuestions,exampleLabel:"Simple interest",reminders:{4:"Match the rate's time period to the time used.",6:"Convert months to years before using an annual rate.",7:"Check whether the question asks for interest or final balance.",8:"Find the interest earned per year first."},commonMistakes:{prompt:"Simple interest is sometimes calculated on a changing balance, or the interest amount is mistaken for the final balance.",solution:"Simple interest is calculated on the original principal each period. Match the time units to the quoted rate, then distinguish interest earned from the total balance: add the interest to the principal only when the balance is requested."}},
 {code:"1K",questions:pilot1KQuestions,exampleLabel:"Compound interest",reminders:{2:"Count the compounding periods.",4:"Identify the balance at the start of this year.",7:"Distinguish the final balance from the interest earned.",8:"Work backwards through the growth multipliers."},commonMistakes:{prompt:"Compound-interest errors include using simple interest, counting the wrong number of periods, and reporting the balance when asked for interest.",solution:"Apply the growth multiplier to the current balance once for each compounding period. Use the number of periods as the exponent. The final balance includes the original principal; subtract the principal to find the interest earned. When reversing growth, divide by the multiplier for each period."}},
];

// Registry metadata only. Source questions identify the saved group structure;
// they are never inserted, replaced or used instead of database questions.
const year9Banks={...chapter2Practice,...chapter3Practice,...chapter4Practice,...chapter5Practice,...chapter6Practice,...chapter7Practice,...chapter8Practice,...chapter8FurtherPractice,...chapter9Practice,...chapter10Practice};
// These brief cues bind only to the unchanged original prompt. Tutor-saved
// configuration always wins; edited questions never acquire positional hints.
const year9Reminders:Record<string,Record<number,string>>={
 "2G":{6:"Check what happens to the inequality when dividing by a negative number."},
 "3A":{8:"Convert the lengths to the same units first."},
 "3F":{1:"Check that your calculator uses degrees."},
 "3J":{5:"Measure bearings clockwise from north."},
 "4B":{1:"At the y-intercept, x is zero."},
 "4J":{7:"Check which input values make sense in this situation."},
 "7D":{6:"Match corresponding vertices in the stated order."},
 "8B":{3:"Expand both brackets; remember the middle term."},
 "8H":{5:"Factor first, then cancel common factors—not separate terms."},
 "9B":{2:"Count the overlap only once."},
 "9G":{2:"Put the values in order before finding the median."},
 "10B":{4:"Check both positive and negative possibilities."},
 "10D":{2:"Check whether each solution makes sense for a length."},
};
export const year9TemplateSections:SourceSection[]=[...chapter1TemplateSections,...Object.entries(year9Banks).map(([code,questions])=>{
 const match=/^(\d+)([A-Z])$/.exec(code)!;
 const section=textbookChapters[Number(match[1])-1].sections[match[2].charCodeAt(0)-65];
 return {code,questions,exampleLabel:section.name,reminders:year9Reminders[code]||{}};
})];


// Metadata for existing banks, never replacement learning content. Stable seed
// IDs locate the course even after tutors rename it; ambiguous courses fail closed.
const year10Banks={...year10Chapter1Practice,...year10Chapter2Practice,...year10Chapter3Practice,...year10Chapter45Practice,...year10Chapter67Practice,...year10Chapter810Practice};
const year10Labels=[
 "Algebra|Multiplying and dividing algebraic fractions|Adding and subtracting algebraic fractions|Linear equations|Inequalities|Linear graphs|Equations of lines|Midpoint and distance|Parallel and perpendicular lines|Substitution|Elimination|Simultaneous equation applications|Graphing inequalities",
 "Angles|Congruence|Quadrilateral properties|Similarity and scale|Triangle similarity|Chords|Central and circumference angles|Cyclic quadrilaterals|Tangents|Circle geometry",
 "Rational numbers and surds|Adding and subtracting surds|Multiplying surds|Rationalising denominators|Index laws|Negative indices|Scientific notation|Fractional indices|Exponential equations|Exponential graphs|Growth and decay|Compound interest|Simple and compound interest",
 "Trigonometric ratios|Finding angles|Elevation and depression|Bearings|Three-dimensional trigonometry|Sine rule|Cosine rule|Triangle area|Unit circle|Trigonometric graphs",
 "Expanding expressions|Common factors|Monic trinomials|Non-monic trinomials|Perfect squares|Quadratic equations|Quadratic applications|Completing the square|Quadratic formula",
 "Length and perimeter|Pythagoras’ theorem|Area|Prism surface area|Pyramid surface area|Prism volume|Pyramid volume|Spheres|Measurement bounds",
 "Parabolas|Turning-point form|Factorised form|Completing the square|Quadratic formula|Quadratic modelling|Graph intersections|Circles|Hyperbolas|Graph translations",
 "Probability and sample spaces|Set notation|Addition rule|Conditional probability|Two-step outcomes|Tree diagrams|Independent events",
 "Data and sampling|Frequency displays|Centre and spread|Box plots|Standard deviation|Time series|Scatter plots|Lines of best fit|Regression",
 "Logarithms|Logarithm laws|Exponential equations|Polynomials|Polynomial expansion|Polynomial division|Remainder theorem|Polynomial equations|Polynomial graphs",
].map(chapter=>chapter.split("|"));
const year10Reminders:Record<string,Record<number,string>>={
 "1A":{1:"Combine coefficients of like terms."},
 "1B":{1:"Cancel common factors, not separate terms."},
 "1C":{1:"Use a common denominator before adding."},
 "1H":{1:"Average the x-coordinates and y-coordinates separately."},
 "2B":{2:"Match vertices in the stated order."},
 "3B":{1:"Combine only surds with the same radical part."},
 "3D":{1:"Multiply numerator and denominator by the same expression."},
 "4B":{2:"Use degree mode and round only the final result."},
 "5G":{2:"Check that your solutions give positive dimensions."},
 "6C":{1:"Square the length conversion factor for area."},
 "7E":{1:"Keep the signs attached to the coefficients."},
 "8D":{2:"Use the group after the condition as your denominator."},
 "9C":{2:"Check the data are ordered before finding the median."},
 "10I":{2:"Use brackets when substituting a negative value."},
};
export const year10TemplateSections:SourceSection[]=Object.entries(year10Banks).map(([code,questions])=>{
 const match=/^(\d+)([A-Z])$/.exec(code)!;
 return {code,questions,exampleLabel:year10Labels[Number(match[1])-1][match[2].charCodeAt(0)-65],reminders:year10Reminders[code]||{}};
});
