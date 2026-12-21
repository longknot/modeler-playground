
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
  result.position=clip; result.world=world.xyz;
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
let p = vertex.world*3.125;
let camera = state.camera.xyz*3.125;
let look = p-camera;
let dist = length(look);
let d = look/max(0.0001,dist);
var n = normalize(vertex.normal+vec3<f32>(0.000001));
let base = vertex.color.rgb;
if (dot(n,d)>0.) { n = -n; }
let t = state.time;
let up = clamp(0.46+d.y*0.68,0.0,1.0);
let sun = normalize(vec3<f32>(-0.45,0.86,-0.36));
let sparkle = max(0.0,dot(sun,d));
var haze = mix(vec3<f32>(0.012,0.126,0.222),vec3<f32>(0.025,0.593,0.686),up*up*1.35);
haze += vec3<f32>(0.15,0.483,0.44)*pow(sparkle,9.0);
let right = normalize(cross(d,sun)+vec3<f32>(0.0001));
let u = 4.7*right.x+3.1*right.z+0.034*camera.x+0.028*camera.z+0.074*sin(t*0.4);
let bands = 0.5+0.5*sin(u*4.5+0.64*sin(u*13.4+t*0.5));
let beam = (0.063+0.46*bands*bands+0.265*pow(0.5+0.5*sin(u*17.82+sin(u*33.3-t*0.49)),4.)+0.11*sin(u*53.+sin(t*0.72+u*39.4)));
let mist = clamp((1.-exp(-dist*0.083))*beam*(0.24+0.88*up),0.,1.);
let shafts = vec3<f32>(0.171,0.356,0.36)*mist;
let sunlit = max(0.,dot(n,sun))*0.8+0.17;
let edge = 1.-clamp(abs(dot(n,d)),0.,1.);
let spec = pow(max(dot(reflect(d,n),sun),0.),26.);
let shine = pow(max(dot(reflect(d,n),normalize(vec3<f32>(0.64,0.62,0.48))),0.),44.);
let w = (p.xz+vec2<f32>(0.584,0.356)*p.y)*1.648;
let v = w+vec2<f32>(0.6*sin(w.y*1.22+t*0.65)+0.39*sin(w.x*2.7-t*0.59),0.42*sin(w.x*2.11+t*0.44)+0.32*sin(w.y*4.6-t*0.47));
let caustic = pow(max(0.,1.-abs(0.49*sin(v.x*2.)+0.5*sin(v.y*2.1)+0.26*sin(v.x*3.23+v.y*2.72-t*0.5))),7.);
let ao = 0.51+0.49*smoothstep(-0.84,1.8,p.y);
let glimmer = smoothstep(0.83,0.94,base.g)*smoothstep(0.72,0.93,base.b);
let gilded = smoothstep(0.48,0.78,base.r)*smoothstep(0.15,0.43,base.r-base.b);
var color = base*(vec3<f32>(0.138,0.25,0.294)+vec3<f32>(0.598,0.75,0.787)*sunlit+vec3<f32>(0.39*max(0.,dot(n,normalize(vec3<f32>(0.56,0.52,0.67))))))*ao;
color += (vec3<f32>(0.64,0.87,0.94)*spec+vec3<f32>(0.44,0.67,0.91)*shine)*0.83;
color += vec3<f32>(0.07,0.235,0.284)*edge*edge*(0.57+sunlit)*ao;
color += base*(vec3<f32>(0.29,0.544,0.51)*caustic*sunlit+vec3<f32>(0.11,0.231,0.267)*beam*ao);
color += vec3<f32>(0.38,0.178,0.044)*gilded;
color += glimmer*(vec3<f32>(0.066,0.158,0.17)+0.054*sin(2.84*p.y-t*2.8+length(p.xz))*vec3<f32>(0.3,1.,1.));
if (glimmer>0.25){
color = color*(0.978+0.097*sin(3.21*p.y+t*1.72)) + vec3<f32>(0.046,0.04,0.034)*glimmer*(1.-edge)*sin(11.*p.y+2.*p.x-t*3.);
}
if (p.y<-0.95){color = color*vec3<f32>(0.64,0.94,0.96)+vec3<f32>(0.03,0.13,0.14)*caustic;}
let radius = length(p.xz);
let gem = smoothstep(0.8,0.96,max(base.r,max(base.g,base.b)));
if (p.y>0.10 && p.y<0.14 && base.g>0.86){color+=vec3<f32>(0.08,0.716,0.875);}
if (p.y>-0.6){color+=base*gem*(0.22+0.12*sin(2.1*t+radius));}
if(p.y<-0.9 && radius<10.15){color = vec3<f32>(0.015,0.371,0.483)*(0.91+0.72*caustic);}
if(p.y>-0.92 && p.y<0.14 && radius<10.65){ color+=vec3<f32>(0.014,0.093,0.083);}
let depth = max(dist*1.00000-3.,0.);
let veil = 1.-exp(-0.019*depth-0.00021*depth*depth);
color = mix(color,haze,veil)+shafts;
if (dist>65.) {color=haze+shafts;}

 return vec4<f32>(color,1.0);
}