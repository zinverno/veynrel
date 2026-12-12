import {buildSync} from "esbuild";
import {createHash} from "node:crypto";
import fs from "node:fs";
export const sha=data=>createHash("sha256").update(data).digest("hex");
export const write=(file,result)=>fs.writeFileSync(file,JSON.stringify(result,null,2)+"\n",{flag:"wx",mode:0o600});
const build=buildSync({stdin:{contents:`
 export * from "./recall/pairs";
 export * from "./recall/pairAdvice";
 export * from "./recall/authoring";
 export {createRecallCandidate} from "./recall/domain/identity";
`,resolveDir:process.cwd()},bundle:true,format:"esm",platform:"node",write:false});
const code=build.outputFiles[0].contents;
export const runtime=sha(code);
export const api=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
export const card=({question,answer},i)=>api.createRecallCandidate({path:"Index"+i+".md",question,answer});
export const defaults=[...fs.readFileSync("i18n.ts","utf8").matchAll(/^  "@flashcards_prompt": (".*"),$/gm)].map(x=>JSON.parse(x[1]));
