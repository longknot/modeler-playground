import type { Obstacle } from './movement';

// Bake the deck contact mask once. Its top row corresponds to negative Z.
export function deckMask(obstacles: readonly Obstacle[]) {
  const shade = document.createElement('canvas');
  shade.width = 768;
  shade.height = 1152;
  const g = shade.getContext('2d');
  if (!g) throw Error('Contact mask canvas unavailable');
  g.fillStyle = 'white';
  g.fillRect(0, 0, 768, 1152);
  for (const [a, b, x, z] of [
    [-7, -10, 7, -8.7],
    [-7, 8.7, 7, 10],
    [-7, -9, -5.7, 9],
    [5.7, -9, 7, 9],
    ...obstacles,
  ] as const) {
    g.shadowColor = '#000';
    g.shadowBlur = 42;
    g.fillStyle = '#101010';
    g.fillRect((a + 6) * 64, (b + 9) * 64, (x - a) * 64, (z - b) * 64);
  }
  const { width, height } = shade;
  return { width, height, data: new Uint8Array(g.getImageData(0, 0, width, height).data.buffer) };
}

// The reflection is projected in world coordinates before the final screen treatment.
export const surfaceShader = `
 float sq(float x){return x*x;}
 // Sample along the longest texture footprint to preserve labels at grazing angles.
 vec3 panelColor(){
   vec2 uv=vWeight.xy*uUVTransform.xy+uUVTransform.zw;
   uv.y=1.-uv.y;
   vec2 dx=dFdx(uv),dy=dFdy(uv);
   vec2 size=vec2(textureSize(uMaterialImage,0));
   float width=length(dx*size),height=length(dy*size);
   vec2 axis=width>height?dx:dy;
   float lod=log2(max(.01,max(min(width,height),max(width,height)*.25)))-.35;
   vec3 color=vec3(0.);
   for(int i=0;i<4;i++){
     color+=textureLod(uMaterialImage,uv+axis*((float(i)-1.5)*.25),lod).rgb;
   }
   return encodeSRGB(color*.25);
 }
 vec4 shadeSurface(vec4 shaded, vec3 base, vec3 normal, vec3 eye){
   int layer=int(round(vWeight.z))-1;
   vec3 paint=layer<0?base:panelColor();
   if(layer==14)return vec4(paint,1.);
   if(reflectionPass() && vWorldPosition.y < .023*.24)discard;
   vec3 glow=uEmissionMetal.rgb;
   vec3 local=vWorldPosition/.24;
   vec3 view=(vWorldPosition-vCameraPos)/.24;
   vec3 V=normal,N=normal,E=eye;
   vec3 p=local;
   bool floorPanel=layer==1;
   bool display=layer>=7 && layer<=11;
   float ao=aux_deck(p.xz/vec2(12.,18.)+.5).r;
   float h=clamp(p.y/1.1,0.,1.);
   float ceiling=clamp((4.-p.y)*2.1,0.,1.);
   float side=abs(p.x)-3.75;
   float row=mod(p.z+1.5,3.)-1.5;
   float led=exp(-2.2*(sq(side*.84)+sq(row)+sq((p.y-3.68)*.78)));
   float linearLed=exp(-4.*(sq(abs(side)-1.9)+sq(p.y)));
   float rim=exp(-1.3*(sq(abs(side)-1.94)+sq(p.y-1.82)+sq(abs(row)-1.5)));
   float nearWall=min(6.-abs(p.x),9.-abs(p.z));
   vec3 ambient=vec3(.31,.41,.58)*(.65+.35*h);
   vec3 spec=vec3(0);
   vec3 refl=reflect(-E,V);
   for(int i=0;i<uLightCount;i++){
     vec3 L=(uLightPosition[i]-vWorldPosition)/.24;
     float fall=1./(1.+.117*dot(L,L));
     L=normalize(L);
     float hl=max(0.,dot(refl,L));
     ambient+=uLightColor[i]*fall*(.11+max(0.,dot(L,V)))*.83;
     spec+=fall*uLightColor[i]*(.14*pow(hl,12.)+.37*pow(hl,86.));
   }
   ambient+=vec3(.86,.95,1.)*led+(.13+.7*rim)*vec3(.04,.31,.52);
   ambient+=vec3(.94,.41,.17)*max(0.,dot(N,normalize(vec3(.58,.42,-.75))))*.65;
   ambient+=vec3(.035,.27,.39)*linearLed;
   ambient+=vec3(.13,.21,.23)*exp(-.8*sq(row))*(.5+.5*max(N.y,0.));
   float shadow=mix(.34+.66*ao,1.,h)*(.69+.31*ceiling);
   vec3 rgb=paint*ambient*shadow + spec*(.25+.75*shadow);
   rgb+=vec3(.034,.12,.205)*rim+vec3(.16,.047,.006)*exp(-3.*sq(nearWall-.22));
   if(floorPanel){
     float fres=pow(1.-abs(dot(E,V)),2.);
     vec4 bounce=planarReflection(vWorldPosition,vec2(.001,-.003)*(paint.r-.26));
     rgb=paint*ambient*(.32+.68*ao)*.78+spec*.42+bounce.rgb*bounce.a*(.115+.41*fres)*(.26+.74*ao);
     rgb+=vec3(.015,.16,.19)*linearLed;
   }
   if(display)rgb=paint*1.03+vec3(.01,.023,.02);
   if(layer==4 || layer==5)rgb*=vec3(1.34,1.02,.92);
   if(dot(glow,glow)>0.)rgb=sqrt(glow)*1.12;
   float haze=1.-exp(-.0014*dot(view,view));
   rgb=mix(rgb,vec3(.132,.225,.327),haze);
   return vec4(rgb,shaded.a);
 }`;

// Directional edge smoothing, multiscale glow, contrast and vignette.
export const postShader = `
 vec4 postProcess(vec2 uv,vec2 size,float time){
   vec2 px=1./size;
   vec3 rgb=sceneColor(uv,0.).rgb;
   vec3 around=sceneColor(uv+vec2(.5,.5)*px,0.).rgb+
    sceneColor(uv+vec2(.5,-.5)*px,0.).rgb+
    sceneColor(uv+vec2(-.5,.5)*px,0.).rgb+
    sceneColor(uv-vec2(.5,.5)*px,0.).rgb;
   vec3 lum=vec3(.21,.72,.07);
   float n=dot(lum,sceneColor(uv+vec2(0.,px.y),0.).rgb),s=dot(lum,sceneColor(uv-vec2(0.,px.y),0.).rgb);
   float l=dot(lum,sceneColor(uv-vec2(px.x,0.),0.).rgb),r=dot(lum,sceneColor(uv+vec2(px.x,0.),0.).rgb);
   vec2 along=vec2(n-s,l-r);
   if(dot(along,along)>.019){
     vec2 stride=normalize(along)*px;
     vec3 line=sceneColor(uv-stride*.68,0.).rgb+sceneColor(uv+stride*.68,0.).rgb;
     rgb=rgb*.31+around*.05+line*.245;
   } else rgb=mix(rgb,around*.25,.14);
   vec3 halo=.38*sceneColor(uv,2.1).rgb+.36*sceneColor(uv,3.8).rgb+.26*sceneColor(uv,5.4).rgb;
   rgb+=max(halo-.245,0.)*.29+halo*.066;
   rgb=(rgb-.066)*1.087+.035;
   rgb*=1.-.47*dot(uv-.5,uv-.5);
   return vec4(rgb,1.);
 }`;
