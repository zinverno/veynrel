// Reuse the pinned offline plugin extractors and parsers, substituting only the two generation profiles.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const prior=fs.readFileSync('scripts/r253/generation.mjs','utf8');
const code=prior.replace("const v=api.recallRoles(defaults[1],api.prepareRecallSource(text),opts);\n push('veynrel',v.system,v.user,'object');",`
 const variants={G0:api.groundedGeneration, G1:JSON.parse(fs.readFileSync('research/r255/candidate.json'))};
 for (const [arm,instructions] of Object.entries(variants)){
   const v=api.recallRoles(defaults[1],api.prepareRecallSource(text),{...opts,instructions});
   push(arm,v.system,v.user,'object');
 }`).replace('prompts.length,32','prompts.length,60').replace("if(arm==='veynrel')","if(/^G[0-3]$/.test(arm))");
assert(code.includes('variants=') && code.includes('60'));
fs.writeFileSync('/tmp/gen.mjs',code.replace('../r25/api.mjs','/work/scripts/r25/api.mjs'),{flag:'wx'});
await import('/tmp/gen.mjs');
