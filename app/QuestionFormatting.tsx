import MathText from "./MathText";
import {questionFormat,type FormatQuestion} from "./question-format";

export function FormattedQuestionPrompt({question,text}:{question:FormatQuestion;text:string}){
 const format=questionFormat(question);
 if(!format?.lines?.length)return <MathText text={format?.displayPrompt??text}/>;

 return <>
  {format.intro&&<MathText text={format.intro}/>}
  <span className="question-equation-system">
   {format.lines.map((line,index)=>{
    const parts=line.split("=");
    return parts.length===2?<span className="question-equation-row" key={index}>
     <MathText text={parts[0].trimEnd()}/><span> = </span><MathText text={parts[1].trimStart()}/>
    </span>:<span className="question-equation-full-row" key={index}><MathText text={line}/></span>;
   })}
  </span>
  {format.outro&&<MathText text={format.outro}/>}
 </>;
}

export function FormattedQuestionDisplay({question}:{question:FormatQuestion}){
 const format=questionFormat(question);
 if(format?.table){
  const {label,headers,rows}=format.table;
  return <div className="question-visual question-formatted-visual">
   <figure className="question-data-figure">
    <table className="question-data-table" aria-label={label}>
     <thead><tr>{headers.map(heading=><th key={heading} scope="col"><MathText text={heading}/></th>)}</tr></thead>
     <tbody>{rows.map(([label,...values])=><tr key={label}>
      <th scope="row"><MathText text={label}/></th>
      {values.map((value,index)=><td key={index}><MathText text={value}/></td>)}
     </tr>)}</tbody>
    </table>
   </figure>
  </div>;
 }
 if(!format?.file||!format.alt)return null;
 return <div className="question-visual question-formatted-visual">
  <figure><img src={`/question-format-v1/${format.file}`} alt={format.alt} loading="lazy"/></figure>
 </div>;
}
