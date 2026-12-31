// Writes the small files the app uses to recognise lessons. Run after changing a question bank.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createServer} from 'vite';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export async function lessonFingerprints(){
 const server=await createServer({configFile:false,root,logLevel:'silent',appType:'custom',server:{middlewareMode:true,ws:false,watch:null},optimizeDeps:{noDiscovery:true}});
 try{
  const source=await server.ssrLoadModule('/app/lesson-sections.ts');
  const {promptFingerprint}=await server.ssrLoadModule('/app/prompt-fingerprint.ts');
  const {practicePrompt}=await server.ssrLoadModule('/app/lesson-template.ts');
  const describe=({code,questions,exampleLabel,reminders,commonMistakes})=>{
   const prints=questions.map(question=>promptFingerprint(question.prompt));
   return {code,exampleLabel,core:prints.slice(0,8),more:prints.slice(8),
    reminders:Object.entries(reminders).map(([number,text])=>{
     const {prompt}=questions[Number(number)-1];
     // A reminder belongs to the unchanged prompt; one with a heading never matched.
     return prompt===practicePrompt(prompt)?{text,prompt:promptFingerprint(prompt)}:{text};
    }),...(commonMistakes?{commonMistakes}:{})};
  };
  const seedIds=new Map();
  for(const {seed_id} of source.year10TemplateSections.flatMap(section=>section.questions)){
   const prefix=seed_id.slice(0,-4);
   seedIds.set(prefix,[...(seedIds.get(prefix)??[]),seed_id.slice(-4)]);
  }
  for(const sections of [source.year9TemplateSections,source.year10TemplateSections]){
   const prompts=new Set(sections.flatMap(section=>section.questions.map(question=>practicePrompt(question.prompt))));
   if(new Set([...prompts].map(promptFingerprint)).size!==prompts.size)throw new Error('Two different prompts share a fingerprint.');
  }
  return {
   'app/lesson-fingerprints-year9.json':source.year9TemplateSections.map(describe),
   'app/lesson-fingerprints-year10.json':{seedIds:[...seedIds].map(([prefix,endings])=>[prefix,...endings]),sections:source.year10TemplateSections.map(describe)},
  };
 }finally{await server.close()}
}
export const serialise=value=>JSON.stringify(value)+'\n';

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for(const [file,value] of Object.entries(await lessonFingerprints()))fs.writeFileSync(path.join(root,file),serialise(value));
}
