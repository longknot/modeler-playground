import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {preview} from '../../../node_modules/vite/dist/node/index.js';
import {launchTestBrowser,withCleanup} from '../../../../modeler-v2/scripts/browser-session.mjs';
const server=await preview({root:fileURLToPath(new URL('../../../',import.meta.url)),configFile:fileURLToPath(new URL('../../../vite.config.ts',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'});
let session;
await withCleanup(async()=>{
 session=await launchTestBrowser();const context=await session.browser.newContext();await session.prepareContext(context);
 const page=await context.newPage();page.setDefaultTimeout(90000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?sample=mandala/04-astral-relief.mdg`);
 await page.waitForFunction(()=>document.querySelector('#source-state').textContent==='Compiled');
 assert.equal(await page.locator('#document-name').textContent(),'mandala/04-astral-relief.mdg');
 assert.equal(await page.locator('#backend').inputValue(),'webgl2');
 for(const name of ['06-silken-orbits','07-moonwater-lotus','08-rooted-spirals','09-branching-arabesque','10-wild-canopy','11-feral-rosette']) {
  await page.selectOption('#sample',`mandala/${name}.mdg`);
  await page.waitForFunction(name=>document.querySelector('#source-state').textContent==='Compiled' && document.querySelector('#document-name').textContent===`mandala/${name}.mdg`,name);
  assert.equal(await page.locator('#backend').inputValue(),'webgl2');console.log('PASS sample',name);
 }
 await page.selectOption('#sample','mandala/trace-05-astral-relief.mdg');
 await page.waitForFunction(()=>document.querySelector('#source-state').textContent==='Compiled' && document.querySelector('#backend').value==='pathtracer');
 await page.selectOption('#trace-resolution','128');await page.selectOption('#trace-samples','8');
 await page.waitForFunction(()=>document.querySelector('#source-state').textContent==='Compiled' && document.querySelector('#trace-progress').dataset.complete==='true');
 assert.deepEqual(errors,[]);console.log('PASS mandala raster/deep link/nested sample auto ray tracing/8sample convergence');
 await context.close();
},()=>withCleanup(async()=>session?.close(),()=>new Promise((yes,no)=>server.httpServer.close(e=>e?no(e):yes()))));
