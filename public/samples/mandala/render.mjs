// Run from workspace root: node modeler-playground/public/samples/mandala/render.mjs
// Authoring utility only; does not run in the application.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {withBrowser} from '../../../../modeler-v2/spikes/webgpu-pathtracer/browser-harness.mjs';
const root=new URL('./',import.meta.url);
const names=process.argv.slice(2).length?process.argv.slice(2):['01-angular-seed','02-counterpoint','03-astral-filigree','04-astral-relief','trace-05-astral-relief','trace-05-astral-relief-front'];
await withBrowser(async({browser,url})=>{
 const page=await browser.newPage();page.setDefaultTimeout(120000);
 await page.route('**/mandala-capture.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
 await page.goto(new URL('/mandala-capture.html',url).href);
 for(const name of names){
  const source=await readFile(new URL(`${name}.mdg`,root),'utf8');
  console.log('Begin',name);
  const result=await page.evaluate(async({source,name})=>{
   const {createModeler}=await import('/src/index.ts');const {createWebGL2Backend,createWebGPUPathTracerBackend}=await import('/src/render/index.ts');
   const pixels=name.startsWith('trace-')?512:1024;
   const canvas=document.createElement('canvas');canvas.width=pixels;canvas.height=pixels;
   const backend=name.startsWith('trace-')?await createWebGPUPathTracerBackend(canvas,{features:['shadows'],captureSamples:32,previewSamples:1,maxSurfaceInteractions:5,environment:[.02,.024,.035],seed:0,photonMapping:{mode:'off'},reflectionSampling:{mode:'ordinary'},indirectLighting:{mode:'stochastic'}}):createWebGL2Backend(canvas);let triangles=0;
   const bridge={getCapabilities:()=>backend.getCapabilities(),resize:(...a)=>backend.resize(...a),upload:g=>{triangles=g.bones.length/3;backend.upload(g)},render:f=>backend.render(f),isAvailable:()=>backend.isAvailable(),capturePixels:(...a)=>backend.capturePixels(...a),dispose:()=>backend.dispose()};
   const view=createModeler({backend:bridge});
   try{view.resize(pixels,pixels,1);const r=view.compile(source);if(!r.ok)throw Error(name+': '+JSON.stringify(r.diagnostics));

    const first=view.exportSTL();view.seek(0);const next=view.exportSTL();if(first.length!==next.length || first.some((v,i)=>v!==next[i]))throw Error('Nondeterministic geometry');
    const blob=await view.exportPNG(pixels,pixels);return {png:Array.from(new Uint8Array(await blob.arrayBuffer())),triangles,stlBytes:first.length};
   }finally{view.dispose();}
  },{source,name});
  const png=Buffer.from(result.png);await writeFile(new URL(`${name}.png`,root),png);
  let manifest;try{manifest=JSON.parse(await readFile(new URL('renders.json',root),'utf8'));}catch{manifest={captures:{}};}
  manifest.browser=browser.version();
  manifest.adapter=await page.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter();return a?{vendor:a.info.vendor,architecture:a.info.architecture,fallback:a.info.isFallbackAdapter??false}:null;});
  manifest.captures[name]={source:`${name}.mdg`,sourceSha256:createHash('sha256').update(source).digest('hex'),image:`${name}.png`,imageSha256:createHash('sha256').update(png).digest('hex'),width:png.readUInt32BE(16),height:png.readUInt32BE(20),triangles:result.triangles,stlBytes:result.stlBytes,deterministicSTLAfterSeek:true,backend:name.startsWith('trace-')?'WebGPU path tracer':'WebGL2 native',seed:0,time:0,samples:name.startsWith('trace-')?32:1,options:name.startsWith('trace-')?{maxSurfaceInteractions:5,environment:[.02,.024,.035],shadows:true,indirect:'stochastic',reflections:'ordinary',photons:'off'}:{lights:'authored in source',shader:'engine native'}};
  await writeFile(new URL('renders.json',root),JSON.stringify(manifest,null,2)+'\n');
  console.log(name,JSON.stringify({triangles:result.triangles,stlBytes:result.stlBytes,sha256:createHash('sha256').update(png).digest('hex')}));
 }
 await page.close();
});
