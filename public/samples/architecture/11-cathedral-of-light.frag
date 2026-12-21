#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPosition;
in vec4 vColor;
in vec4 vWeight;
in vec3 vCameraPos;

uniform vec3 uLightPosition[4];
uniform vec3 uLightColor[4];
uniform int uLightCount;
uniform float uTime;

out vec4 outColor;
void main(){
vec3 p = vWorldPosition*5.;
vec3 camera = vCameraPos*5.;
vec3 look = p-camera;
float dist = length(look);
vec3 d = look/max(.0001,dist);
vec3 n = normalize(vNormal+vec3(.000001));
if(dot(n,d)>0.){n = -n;}
vec3 base = vColor.rgb+0.00001*vWeight.rgb;
float t = uTime;
float rays = uLightColor[3].x;
vec2 slant = vec2(.277*cos(t*.176+.43),-.59-.168*sin(t*.286-.83));
vec3 sun = normalize(vec3(-slant,sign(uLightPosition[3].z)));
float edge = 1.-clamp(abs(dot(n,d)),0.,1.);
float glint = pow(max(dot(reflect(d,n),sun),0.),26.);
float x = abs(p.x);
float z = p.z;
float y = p.y;
float px = x-6.4;
float bz = z-6.*floor(z/6.+.5);
float az = z-3.*floor((z-5.5)/3.+.5)-5.5;
float side = max(0.,dot(n,normalize(vec3(-p.x,.7,3.-z))));
float key = max(0.,dot(n,sun));
float flicker = .93+.07*sin(8.*t+floor(z/3.)*1.78)+.04*sin(13.*t);
float lamp = flicker/(.29+dot(vec3(x-3.09,y-1.6,az),vec3(x-3.09,y-1.6,az)));
float gold = smoothstep(.69,.85,base.r)*(1.-smoothstep(.2,.38,base.b));
float glass = smoothstep(.931,.974,max(base.b,max(base.g,base.r)));
float radial = length(p.xy-vec2(0.,10.));
float aureole = exp(-.28*max(radial-5.2,0.)-.175*abs(z));
float ao = .45+.55*smoothstep(-.4,1.25,y);
float nearPier = 1.-.7*exp(-1.6*max(length(vec2(px,bz))-.76,0.));
float sky = max(0.,dot(n,normalize(vec3(p.x,9.-y,-bz))));
float veins = sin(6.7*y+7.13*p.x+3.1*z+3.*sin(z*1.7-p.x*2.7+3.*y));
float grit = fract(sin(dot(floor(p*95.),vec3(3.21,17.41,26.99)))*2513.67);
float textureAmt = .941+.019*veins+.083*grit;
vec3 color = base*(vec3(.176,.174,.322)+vec3(.483,.374,.274)*side+vec3(.127,.219,.384)*sky+vec3(.24,.175,.1)*key)*textureAmt*ao;
color += base*(vec3(.274,.17,.08)*lamp+vec3(.22,.25,.563)*aureole);
color += vec3(.092,.123,.22)*edge*edge*(sky+.34);
color += vec3(1.,.638,.292)*gold*(.183+.29*side+.79*glint+.16*lamp);
if (z<0. && x<6.45 && radial>5.1) {
float joint = min(abs(fract(y*2.)-.5),abs(fract(p.x*.87+.5*floor(y*2.+.5))-.5));
color *= .72+.28*smoothstep(.002,.016,joint);
}
if(glass>.1) {
float cut = .92+.072*sin(12.21*y+7.3*z+5.*p.x)*sin(11.45*p.x+3.86*z+sin(y*14.3))+.09*grit;
float light = .81+.215*cos(.76*p.x+.48*y-.381*t);
vec3 pane = pow(max(base,vec3(0.)),vec3(1.33))*cut*light;
color = mix(color,pane+base*.184,glass);
if (x<5.2 && z<.5 && radial<5.15) {color *= 1.04;}
if (x<4.2 && z>1. && base.g>.79 && base.b<.56) {color = vec3(1.,.89,.48)*1.24*flicker;}
}
if (y<.014 && y>-.05) {
vec2 tiles = fract(p.xz*.847+vec2(.5,.0));
float grout = min(min(tiles.x,1.-tiles.x),min(tiles.y,1.-tiles.y));
float checker = fract(.5*(floor(p.x*.847+.5)+floor(z*.847)));
color = (color*1.42+vec3(.028,.035,.058))*(.45+.55*smoothstep(0.,.011,grout))*(.741+checker*.64);
color += vec3(.014,.019,.027)*veins;
float streak = exp(-5.*abs(x-3.09));
color += vec3(.869,.386,.088)*(.75*streak+.53*lamp)*(.905+.095*veins);
vec2 mirror = vec2(p.x,-y)+vec2(d.x,-d.y)*(z/max(.01,-d.z));
float rmirror = length(mirror-vec2(0.,10.));
color += vec3(.099,.276,.611)*exp(-.235*rmirror);
color += vec3(.34,.096,.073)*exp(-.389*abs(rmirror-3.));
color *= nearPier;
}
// Intersect a sun ray with the plane of the rose window.
vec2 entry = p.xy-z*slant-vec2(0.,10.);
float radius = length(entry);
float sweep = 1.-smoothstep(4.97,5.23,radius);
if (z>.07 && sweep>.001) {
float ang = atan(entry.y,entry.x);
float s12 = abs(fract(ang*1.909859+.5)-.5);
float s24 = abs(fract(ang*3.819719+.5)-.5);
float leaves = s12*.524*radius;
float diamond = abs(radius-4.107)*1.277+s24*radius*.535;
float tongue = leaves*1.64+abs(radius-2.22)*.76;
float fleuron = length(vec2(radius-3.16,leaves));
vec3 tint = mix(vec3(.028,.172,1.),vec3(.116,.85,1.),smoothstep(.29,.418,s12));
if(tongue<1.) {tint = mix(vec3(1.,.457,.028),vec3(1.,.032,.126),smoothstep(.48,.62,tongue));}
if(fleuron<.63){tint = mix(vec3(.218,.388,1.),vec3(1.,.64,.134),smoothstep(.408,.527,fleuron));}
if(radius>3.74){tint = mix(vec3(1.,.081,.059),vec3(.064,.825,1.),smoothstep(.34,.54,diamond))*(.924-.65*smoothstep(.92,1.,diamond));}
if(radius<1.17){tint = mix(vec3(1.,.741,.17),vec3(1.,.085,.06),smoothstep(.16,.3,s12));}
float bars = (.197+.803*smoothstep(.022,.114,min(abs(radius-3.76),abs(radius-1.14))))*(.22+.78*smoothstep(.004,.048,abs(fleuron-.6)));
color += tint*bars*sweep*rays*(.37+.65*key)*(.74+.26*veins*veins)*nearPier;
}
// Analytic integration through a soft cone with narrow shafts from the tracery.
vec2 eyeEntry = camera.xy-camera.z*slant-vec2(0.,10.);
vec2 slope = d.xy-d.z*slant;
float along = clamp(-dot(eyeEntry,slope)/max(.000001,dot(slope,slope)),0.,dist);
vec2 impact = eyeEntry+slope*along;
float span = length(impact);
float optical = smoothstep(.0,4.2,along)*(.29+.71*smoothstep(.0,4.2,dist-along))*(1.-smoothstep(1.5,5.6,span));
float scatter = .665+.28*sin(span*4.86+sin(span*6.93))+.128*sin(span*23.42)+.074*sin(span*47.7);
float veil = (1.-exp(-.011*dist));
color = mix(color,vec3(.132,.157,.277),veil*.67);
color += (vec3(.969,.664,.435)+vec3(.025,.176,.47)*sin(span*2.4))*rays*optical*scatter*.36;
color += vec3(.114,.162,.31)*aureole*.57;
float spot = length(cross(d,vec3(0.,10.,0.)-camera));
color += vec3(1.,.619,.174)*rays*(.16*exp(-spot*.933)+.46*exp(-spot*3.74));
float cdist = abs(x-3.09);
color += vec3(.231,.115,.029)*lamp*exp(-1.17*abs(y-1.648))*exp(-cdist);
if (x>4. && z>.94 && y<2.1) {color *= .79;}
if (x>4.8 && y>1.3 && z>.84 && glass<.4) {color += vec3(.122,.082,.036)*max(.0,n.z)*(.21+.79*edge);}
color = pow(max(color,vec3(0.)),vec3(1.087));

outColor=vec4(color+uLightColor[0]*float(uLightCount)*.00001,1.);
}
