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
vec3 p = vWorldPosition*3.125;
vec3 camera = vCameraPos*3.125;
vec3 look = p-camera;
float dist = length(look);
vec3 d = look/max(0.0001,dist);
vec3 n = normalize(vNormal+vec3(0.000001));
vec3 base = vColor.rgb+0.00001*vWeight.rgb;
if (dot(n,d)>0.) { n = -n; }
float t = uTime;
float up = clamp(0.46+d.y*0.68,0.0,1.0);
vec3 sun = normalize(vec3(-0.45,0.86,-0.36));
float sparkle = max(0.0,dot(sun,d));
vec3 haze = mix(vec3(0.012,0.126,0.222),vec3(0.025,0.593,0.686),up*up*1.35);
haze += vec3(0.15,0.483,0.44)*pow(sparkle,9.0);
vec3 right = normalize(cross(d,sun)+vec3(0.0001));
float u = 4.7*right.x+3.1*right.z+.034*camera.x+.028*camera.z+.074*sin(t*.4);
float bands = .5+.5*sin(u*4.5+.64*sin(u*13.4+t*.5));
float beam = (.063+.46*bands*bands+.265*pow(.5+.5*sin(u*17.82+sin(u*33.3-t*.49)),4.)+.11*sin(u*53.+sin(t*.72+u*39.4)));
float mist = clamp((1.-exp(-dist*.083))*beam*(.24+.88*up),0.,1.);
vec3 shafts = vec3(.171,.356,.36)*mist;
float sunlit = max(0.,dot(n,sun))*.8+.17;
float edge = 1.-clamp(abs(dot(n,d)),0.,1.);
float spec = pow(max(dot(reflect(d,n),sun),0.),26.);
float shine = pow(max(dot(reflect(d,n),normalize(vec3(.64,.62,.48))),0.),44.);
vec2 w = (p.xz+vec2(.584,.356)*p.y)*1.648;
vec2 v = w+vec2(.6*sin(w.y*1.22+t*.65)+.39*sin(w.x*2.7-t*.59),.42*sin(w.x*2.11+t*.44)+.32*sin(w.y*4.6-t*.47));
float caustic = pow(max(0.,1.-abs(.49*sin(v.x*2.)+.5*sin(v.y*2.1)+.26*sin(v.x*3.23+v.y*2.72-t*.5))),7.);
float ao = .51+.49*smoothstep(-.84,1.8,p.y);
float glimmer = smoothstep(.83,.94,base.g)*smoothstep(.72,.93,base.b);
float gilded = smoothstep(.48,.78,base.r)*smoothstep(.15,.43,base.r-base.b);
vec3 color = base*(vec3(.138,.25,.294)+vec3(.598,.75,.787)*sunlit+.39*max(0.,dot(n,normalize(vec3(.56,.52,.67)))))*ao;
color += (vec3(.64,.87,.94)*spec+vec3(.44,.67,.91)*shine)*.83;
color += vec3(.07,.235,.284)*edge*edge*(.57+sunlit)*ao;
color += base*(vec3(.29,.544,.51)*caustic*sunlit+vec3(.11,.231,.267)*beam*ao);
color += vec3(.38,.178,.044)*gilded;
color += glimmer*(vec3(.066,.158,.17)+.054*sin(2.84*p.y-t*2.8+length(p.xz))*vec3(.3,1.,1.));
if (glimmer>.25){
color = color*(.978+.097*sin(3.21*p.y+t*1.72)) + vec3(.046,.04,.034)*glimmer*(1.-edge)*sin(11.*p.y+2.*p.x-t*3.);
}
if (p.y<-.95){color = color*vec3(.64,.94,.96)+vec3(.03,.13,.14)*caustic;}
float radius = length(p.xz);
float gem = smoothstep(.8,.96,max(base.r,max(base.g,base.b)));
if (p.y>.10 && p.y<.14 && base.g>.86){color+=vec3(.08,.716,.875);}
if (p.y>-.6){color+=base*gem*(.22+.12*sin(2.1*t+radius));}
if(p.y<-.9 && radius<10.15){color = vec3(.015,.371,.483)*(.91+.72*caustic);}
if(p.y>-.92 && p.y<.14 && radius<10.65){ color+=vec3(.014,.093,.083);}
float depth = max(dist-3.,0.);
float veil = 1.-exp(-.019*depth-.00021*depth*depth);
color = mix(color,haze,veil)+shafts;
if (dist>65.) {color=haze+shafts;}

outColor=vec4(color+uLightColor[0]*float(uLightCount)*.00001/(1.+distance(uLightPosition[0],vWorldPosition)),1.);
}