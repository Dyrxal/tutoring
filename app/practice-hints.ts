export function buildPracticeHint({prompt,response,expected}:{prompt:string;response:string;expected:string}){
 const normalize=(value:string)=>value.replace(/[−–]/g,"-").replace(/[\s$]/g,"").toLowerCase();
 const answer=normalize(response),target=normalize(expected);
 const expansion=/\b(expand|distribute)\b/i.test(prompt);
 const terms=(value:string)=>/^[+-]?\d*[a-z]?(?:[+-]\d*[a-z]?)*$/.test(value)?value.match(/[+-]?[^+-]+/g):null;
 const actualTerms=terms(answer),expectedTerms=terms(target);

 if(expansion&&actualTerms&&expectedTerms&&actualTerms.length===expectedTerms.length&&
  actualTerms.every((term,index)=>term.replace(/^[+-]/,"")===expectedTerms[index].replace(/^[+-]/,""))&&
  actualTerms.some((term,index)=>term.startsWith("-")!==expectedTerms[index].startsWith("-"))){
  return {first:"Check the sign of each term after multiplying through the brackets.",next:/[-−]\s*\d*\s*\([^)]*[-−]/.test(prompt)?"Write each multiplication separately. What sign do you get when you multiply two negatives?":"Write each multiplication separately. Check the signs of its two factors."};
 }
 if(expansion)return {first:"Multiply the number or term outside the brackets by each term inside.",next:"Write the products separately and check their signs before combining like terms."};
 if(/\b(?:find|calculate|work out|enter|what is)\s+(?:the\s+)?median\b(?![’\x27])/i.test(prompt))return {first:"Put the values in order from smallest to largest.",next:"Find the middle position. If there are two middle values, find their average."};
 if(/\b(?:solve for|solve the equation|find the solution)\b/i.test(prompt)||(/\bsolve\b/i.test(prompt)&&prompt.includes("=")))return {first:"Find the operation that will move you one step closer to isolating the unknown.",next:"Apply that operation to both sides. You can check your result by substituting it into the original equation."};
 if(/\b(graph|plot|intercept)\b/i.test(prompt))return {first:"Check the axes and read the scale before plotting or comparing points.",next:"If you have an equation, substitute the x-coordinate and compare the resulting y-value with the graph."};
 return {first:"Reread what the question asks you to find and write down the information it gives you.",next:"Work through a similar example, then check your first step against the question."};
}
