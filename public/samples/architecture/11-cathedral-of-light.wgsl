struct State {
  projection: mat4x4<f32>, camera: vec4<f32>,
  lightPositions: array<vec4<f32>,4>, lightColors: array<vec4<f32>,4>, count: vec3<f32>, time: f32,
}
@group(0) @binding(0) var<uniform> state: State;
@group(0) @binding(1) var<storage,read> bones:array<mat4x4<f32>>;
struct Vertex {
  @builtin(position) position: vec4<f32>,
  @location(0) normal: vec3<f32>, @location(1) world: vec3<f32>,
  @location(2) color: vec4<f32>, @location(3) weight: vec4<f32>,
}
@vertex fn vs(@location(0) position: vec4<f32>, @location(1) normal: vec3<f32>,
 @location(2) color: vec4<f32>, @location(3) weight: vec4<f32>, @location(4) boneIndex:u32) -> Vertex {
  let bone = bones[boneIndex];
  let world = bone * position;
  var clip = state.projection * world;
  clip.z = (clip.z + clip.w) * 0.5;
  var result: Vertex;
  let pm = state.projection; let fit = min(1.0,1.04*length(vec3<f32>(pm[0].y,pm[1].y,pm[2].y))/max(0.001,length(vec3<f32>(pm[0].x,pm[1].x,pm[2].x)))); result.position=vec4<f32>(clip.xy*fit,clip.zw); result.world=world.xyz;
  result.normal=mat3x3<f32>(bone[0].xyz,bone[1].xyz,bone[2].xyz)*normal;
  result.color=color; result.weight=weight; return result;
}
fn safeNormal(v:vec3<f32>) -> vec3<f32> {
  let magnitude=length(v); if(magnitude>0.0){return v/magnitude;} return vec3<f32>(0.0);
}

fn nativeTint(inputColor:vec3<f32>,hl:vec2<f32>)->vec3<f32>{
 let rgb=clamp(inputColor,vec3<f32>(0),vec3<f32>(1));
 if(fract(hl.x)==0.0 && hl.y==0.0){return rgb;}
 let hi=max(rgb.r,max(rgb.g,rgb.b));let lo=min(rgb.r,min(rgb.g,rgb.b));
 let d=hi-lo;var l=(hi+lo)*.5;var h=0.0;var s=0.0;
 if(d>0.0){s=d/max(d,d+2.0*min(lo,1.0-hi));
  if(hi==rgb.r){h=(rgb.g-rgb.b)/d;}else if(hi==rgb.g){h=(rgb.b-rgb.r)/d+2.0;}else{h=(rgb.r-rgb.g)/d+4.0;}h/=6.0;
 }
 h=fract(h+fract(hl.x));let a=clamp(hl.y,-1.0,1.0);
 if(a>=0.0){l=l+(1.0-l)*a;}else{l=l*(1.0+a);}
 let c=select(2.0*(1.0-l),2.0*l,l<=.5)*s;
 let p=clamp(abs(fract(vec3<f32>(h)+vec3<f32>(0,2.0/3.0,1.0/3.0))*6.0-3.0)-1.0,vec3<f32>(0),vec3<f32>(1));
 return vec3<f32>(l)+c*(p-.5);
}

@fragment fn fs(vertex:Vertex,@builtin(front_facing) front:bool) -> @location(0) vec4<f32> {
let p = vertex.world*5.;
let camera = state.camera.xyz*5.;
let look = p-camera;
let dist = length(look);
let d = look/max(0.0001,dist);
var n = normalize(vertex.normal+vec3<f32>(0.000001));
if(dot(n,d)>0.){n = -n;}
let base = vertex.color.rgb;
let t = state.time;
let rays = state.lightColors[3].x;
let slant = vec2<f32>(0.277*cos(t*0.176+0.43),-0.59-0.168*sin(t*0.286-0.83));
let sun = normalize(vec3<f32>(-slant,sign(state.lightPositions[3].z)));
let edge = 1.-clamp(abs(dot(n,d)),0.,1.);
let glint = pow(max(dot(reflect(d,n),sun),0.),26.);
let x = abs(p.x);
let z = p.z;
let y = p.y;
let px = x-6.4;
let bz = z-6.*floor(z/6.+0.5);
let az = z-3.*floor((z-5.5)/3.+0.5)-5.5;
let side = max(0.,dot(n,normalize(vec3<f32>(-p.x,0.7,3.-z))));
let key = max(0.,dot(n,sun));
let flicker = 0.93+0.07*sin(8.*t+floor(z/3.)*1.78)+0.04*sin(13.*t);
let lamp = flicker/(0.29+dot(vec3<f32>(x-3.09,y-1.6,az),vec3<f32>(x-3.09,y-1.6,az)));
let gold = smoothstep(0.69,0.85,base.r)*(1.-smoothstep(0.2,0.38,base.b));
let glass = smoothstep(0.931,0.974,max(base.b,max(base.g,base.r)));
let radial = length(p.xy-vec2<f32>(0.,10.));
let aureole = exp(-0.28*max(radial-5.2,0.)-0.175*abs(z));
let ao = 0.45+0.55*smoothstep(-0.4,1.25,y);
let nearPier = 1.-0.7*exp(-1.6*max(length(vec2<f32>(px,bz))-0.76,0.));
let sky = max(0.,dot(n,normalize(vec3<f32>(p.x,9.-y,-bz))));
let veins = sin(6.7*y+7.13*p.x+3.1*z+3.*sin(z*1.7-p.x*2.7+3.*y));
let grit = fract(sin(dot(floor(p*95.),vec3<f32>(3.21,17.41,26.99)))*2513.67);
let textureAmt = 0.941+0.019*veins+0.083*grit;
var color = base*(vec3<f32>(0.176,0.174,0.322)+vec3<f32>(0.483,0.374,0.274)*side+vec3<f32>(0.127,0.219,0.384)*sky+vec3<f32>(0.24,0.175,0.1)*key)*textureAmt*ao;
color += base*(vec3<f32>(0.274,0.17,0.08)*lamp+vec3<f32>(0.22,0.25,0.563)*aureole);
color += vec3<f32>(0.092,0.123,0.22)*edge*edge*(sky+0.34);
color += vec3<f32>(1.,0.638,0.292)*gold*(0.183+0.29*side+0.79*glint+0.16*lamp);
if (z<0. && x<6.45 && radial>5.1) {
let joint = min(abs(fract(y*2.)-0.5),abs(fract(p.x*0.87+0.5*floor(y*2.+0.5))-0.5));
color *= 0.72+0.28*smoothstep(0.002,0.016,joint);
}
if(glass>0.1) {
let cut = 0.92+0.072*sin(12.21*y+7.3*z+5.*p.x)*sin(11.45*p.x+3.86*z+sin(y*14.3))+0.09*grit;
let light = 0.81+0.215*cos(0.76*p.x+0.48*y-0.381*t);
let pane = pow(max(base,vec3<f32>(0.)),vec3<f32>(1.33))*cut*light;
color = mix(color,pane+base*0.184,glass);
if (x<5.2 && z<0.5 && radial<5.15) {color *= 1.04;}
if (x<4.2 && z>1. && base.g>0.79 && base.b<0.56) {color = vec3<f32>(1.,0.89,0.48)*1.24*flicker;}
}
if (y<0.014 && y>-0.05) {
let tiles = fract(p.xz*0.847+vec2<f32>(0.5,0.0));
let grout = min(min(tiles.x,1.-tiles.x),min(tiles.y,1.-tiles.y));
let checker = fract(0.5*(floor(p.x*0.847+0.5)+floor(z*0.847)));
color = (color*1.42+vec3<f32>(0.028,0.035,0.058))*(0.45+0.55*smoothstep(0.,0.011,grout))*(0.741+checker*0.64);
color += vec3<f32>(0.014,0.019,0.027)*veins;
let streak = exp(-5.*abs(x-3.09));
color += vec3<f32>(0.869,0.386,0.088)*(0.75*streak+0.53*lamp)*(0.905+0.095*veins);
let mirror = vec2<f32>(p.x,-y)+vec2<f32>(d.x,-d.y)*(z/max(0.01,-d.z));
let rmirror = length(mirror-vec2<f32>(0.,10.));
color += vec3<f32>(0.099,0.276,0.611)*exp(-0.235*rmirror);
color += vec3<f32>(0.34,0.096,0.073)*exp(-0.389*abs(rmirror-3.));
color *= nearPier;
}
// Intersect a sun ray with the plane of the rose window.
let entry = p.xy-z*slant-vec2<f32>(0.,10.);
let radius = length(entry);
let sweep = 1.-smoothstep(4.97,5.23,radius);
if (z>0.07 && sweep>0.001) {
let ang = atan2(entry.y,entry.x);
let s12 = abs(fract(ang*1.909859+0.5)-0.5);
let s24 = abs(fract(ang*3.819719+0.5)-0.5);
let leaves = s12*0.524*radius;
let diamond = abs(radius-4.107)*1.277+s24*radius*0.535;
let tongue = leaves*1.64+abs(radius-2.22)*0.76;
let fleuron = length(vec2<f32>(radius-3.16,leaves));
var tint = mix(vec3<f32>(0.028,0.172,1.),vec3<f32>(0.116,0.85,1.),smoothstep(0.29,0.418,s12));
if(tongue<1.) {tint = mix(vec3<f32>(1.,0.457,0.028),vec3<f32>(1.,0.032,0.126),smoothstep(0.48,0.62,tongue));}
if(fleuron<0.63){tint = mix(vec3<f32>(0.218,0.388,1.),vec3<f32>(1.,0.64,0.134),smoothstep(0.408,0.527,fleuron));}
if(radius>3.74){tint = mix(vec3<f32>(1.,0.081,0.059),vec3<f32>(0.064,0.825,1.),smoothstep(0.34,0.54,diamond))*(0.924-0.65*smoothstep(0.92,1.,diamond));}
if(radius<1.17){tint = mix(vec3<f32>(1.,0.741,0.17),vec3<f32>(1.,0.085,0.06),smoothstep(0.16,0.3,s12));}
let bars = (0.197+0.803*smoothstep(0.022,0.114,min(abs(radius-3.76),abs(radius-1.14))))*(0.22+0.78*smoothstep(0.004,0.048,abs(fleuron-0.6)));
color += tint*bars*sweep*rays*(0.37+0.65*key)*(0.74+0.26*veins*veins)*nearPier;
}
// Analytic integration through a soft cone with narrow shafts from the tracery.
let eyeEntry = camera.xy-camera.z*slant-vec2<f32>(0.,10.);
let slope = d.xy-d.z*slant;
let along = clamp(-dot(eyeEntry,slope)/max(0.000001,dot(slope,slope)),0.,dist);
let impact = eyeEntry+slope*along;
let span = length(impact);
let optical = smoothstep(0.0,4.2,along)*(0.29+0.71*smoothstep(0.0,4.2,dist-along))*(1.-smoothstep(1.5,5.6,span));
let scatter = 0.665+0.28*sin(span*4.86+sin(span*6.93))+0.128*sin(span*23.42)+0.074*sin(span*47.7);
let veil = (1.-exp(-0.011*dist));
color = mix(color,vec3<f32>(0.132,0.157,0.277),veil*0.67);
color += (vec3<f32>(0.969,0.664,0.435)+vec3<f32>(0.025,0.176,0.47)*sin(span*2.4))*rays*optical*scatter*0.36;
color += vec3<f32>(0.114,0.162,0.31)*aureole*0.57;
let spot = length(cross(d,vec3<f32>(0.,10.,0.)-camera));
color += vec3<f32>(1.,0.619,0.174)*rays*(0.16*exp(-spot*0.933)+0.46*exp(-spot*3.74));
let cdist = abs(x-3.09);
color += vec3<f32>(0.231,0.115,0.029)*lamp*exp(-1.17*abs(y-1.648))*exp(-cdist);
if (x>4. && z>0.94 && y<2.1) {color *= 0.79;}
if (x>4.8 && y>1.3 && z>0.84 && glass<0.4) {color += vec3<f32>(0.122,0.082,0.036)*max(0.0,n.z)*(0.21+0.79*edge);}
color = pow(max(color,vec3<f32>(0.)),vec3<f32>(1.087));

 return vec4<f32>(color,1.0);
}
