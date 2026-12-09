import { parse } from '../../modeler-v2/src/language/index.js';
import { loadSceneResource, fetchSceneResource, type SceneManifest } from '../../modeler-v2/src/scene/index.js';
import { snapshotTextureImages, type TextureImage, type TextureImages } from '../../modeler-v2/src/render/texture-images.js';

/** Conservative root-AST references, including unused and overridden declarations. */
export function materialTextureNames(source:string): readonly string[] | null {
 const parsed=parse(source);if(!parsed.ok)return null;const names=new Set<string>();
 function visit(value:unknown):void {
  if(!value||typeof value!=='object')return;
  if(Array.isArray(value)){value.forEach(visit);return;}
  const object=value as Record<string,unknown>;
  if(object.kind==='material'&&Array.isArray(object.properties))for(const item of object.properties){
   if(item.name==='texture'&&typeof item.text==='string'&&item.text)names.add(item.text);
  }
  Object.values(object).forEach(visit);
 }
 visit(parsed.ast);return [...names].sort();
}
function imageDimensions(bytes:Uint8Array):readonly[number,number]{
 if(bytes.length>16*1024*1024)throw Error('Image exceeds16MiB');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length>=24&&view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a&&view.getUint32(12)===0x49484452)return [view.getUint32(16),view.getUint32(20)];
 if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216){
  let p=2;
  while(p<bytes.length){
   if(bytes[p++]!==255)throw Error('Invalid JPEG marker');while(bytes[p]===255)p++;
   const marker=bytes[p++];if(marker===undefined||marker===217||marker===218)break;
   if(marker===1||(marker>=208&&marker<=215))continue;
   if(p+2>bytes.length)break;const size=view.getUint16(p);
   if(size<2||p+size>bytes.length)break;
   if(marker>=192&&marker<=207&&![196,200,204].includes(marker)&&size>=8)return[view.getUint16(p+5),view.getUint16(p+3)];
   p+=size;
  }
 }
 throw Error('Choose a valid PNG or JPEG image');
}
export async function decodeTextureImage(bytes:Uint8Array):Promise<TextureImage>{
 const [width,height]=imageDimensions(bytes);
 if(width<1||height<1||width>4096||height>4096||width*height>16777216)throw Error('Image exceeds4096px/16M pixels');
 const bitmap=await createImageBitmap(new Blob([Uint8Array.from(bytes).buffer]));
 let canvas:OffscreenCanvas|undefined;
 try{
  if(bitmap.width<1||bitmap.height<1||bitmap.width>4096||bitmap.height>4096||bitmap.width*bitmap.height>16777216)throw Error('Decoded image exceeds limits');
  canvas=new OffscreenCanvas(bitmap.width,bitmap.height);const context=canvas.getContext('2d');if(!context)throw Error('Image decoder unavailable');
  context.drawImage(bitmap,0,0);const data=Uint8Array.from(context.getImageData(0,0,canvas.width,canvas.height).data);
  canvas.width=canvas.height=0;
  for(let i=3;i<data.length;i+=4)if(data[i]!==255)throw Error('Texture images must be opaque in this version');
  return {width:bitmap.width,height:bitmap.height,data};
 }finally{if(canvas)canvas.width=canvas.height=0;bitmap.close();}
}
export async function loadMaterialImages(manifest:SceneManifest,source:string,baseURL?:string):Promise<TextureImages>{
 const names=materialTextureNames(source)??[];
 if(names.length>16)throw Error('At most16 texture images are supported');
 const result:Record<string,TextureImage>=Object.create(null);let pixels=0;
 for(const name of names){
  if(!Object.hasOwn(manifest.resources??{},name)||manifest.resources?.[name]?.kind!=='image')throw Error(`Missing image resource ${name}`);
  const loaded=await loadSceneResource(manifest,name,{...(baseURL?{baseURL}:{}),load:fetchSceneResource});if(!loaded.ok)throw Error(loaded.diagnostics[0]?.message);
  const [width,height]=imageDimensions(loaded.value);pixels+=width*height;if(pixels>16777216)throw Error('Images exceed16M total pixels');
  result[name]=await decodeTextureImage(loaded.value);
 }
 return snapshotTextureImages(result);
}
