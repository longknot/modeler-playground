// Run: node --import ./modeler-v2/node_modules/tsx/dist/loader.mjs modeler-playground/public/samples/mandala/check-stochastic.ts [sample-basename]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parse,lowerProgram} from '../../../../modeler-v2/src/language/index.js';
import {evaluate} from '../../../../modeler-v2/src/evaluator/index.js';
import {createMulberry32} from '../../../../modeler-v2/src/api/rng.js';
const source=readFileSync(new URL(`./${process.argv[2]??'11-feral-rosette'}.mdg`,import.meta.url),'utf8');
assert.equal(source.replace(/\/\/[^\n]*/g,'').match(/\bVERTEX\b/g)?.length,1);
const parsed=parse(source);assert(parsed.ok);
const lowered=lowerProgram(parsed.ast,source);assert(lowered.ok);
function capture(seed:number){
 const result=evaluate(lowered.document.scene,{seed,t:0,rng:createMulberry32()});assert(result.ok);
 const segments=result.stream.commands.filter(c=>c.kind==='segment');
 return {segments:segments.length,sha256:createHash('sha256').update(JSON.stringify(segments)).digest('hex')};
}
const first=capture(0);assert.deepEqual(capture(0),first);
for(const seed of [1,7]){const other=capture(seed);assert.notEqual(other.sha256,first.sha256);console.log('PASS different seed',seed,other);}
console.log('PASS seed 0 repeats exactly; one VERTEX statement',first);
