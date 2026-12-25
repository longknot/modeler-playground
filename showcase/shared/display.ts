import type { Vec3 } from '@modeler';
import {
  createWebGL2Backend,
  type RenderBackend,
  type RenderFrame,
  type WebGL2BackendOptions,
} from '@modeler/render';
import { focusDistance, lights, paints } from './sequence';

export const defaults = { mist: 1, blur: 9, sun: 1, paint: 0, light: 0 };
type Look = typeof defaults;

const vertex = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const flight = `
uniform sampler2D depthMap;
uniform vec3 lens;
uniform vec3 eye;
uniform mat4 projection;
uniform vec2 planes;
uniform float time;
uniform float sun;
float distanceAt(vec2 p) {
  float depth=texture(depthMap,p).r;
  return planes.x / max(1.0-depth*(1.0-planes.x/planes.y),0.000001);
}
float defocus(float z) {
  float error=abs(1.-lens.x/max(z,.01));
  return clamp((error-.06)*1.6,0.,1.);
}
vec3 develop(vec3 original) {
  float z=distanceAt(uv);
  vec2 size=vec2(textureSize(image,0));
  float radius=lens.y*clamp(1.3/lens.x,.37,1.)*defocus(z)*size.y/800.;
  vec3 sum=original;
  float weight=1.;
  // A fixed disk of samples stays stable when replaying or scrubbing.
  if(radius>.5){
    vec2 offset=vec2(1.,0.);
    for(int i=1;i<=16;i++){
      offset=mat2(-.73737,.67549,-.67549,-.73737)*offset;
      vec2 p=uv+offset*sqrt(float(i)/16.)*radius/size;
      float w=smoothstep(.02,.4,defocus(distanceAt(p)));
      sum+=texture(image,p).rgb*w;
      weight+=w;
    }
  }
  vec3 rgb=sum/weight*mix(vec3(.55,.62,.75),vec3(1.,1.,1.),sun);
  vec3 forward=vec3(projection[0].w,projection[1].w,projection[2].w);
  vec3 right=vec3(projection[0].x,projection[1].x,projection[2].x);
  vec3 up=vec3(projection[0].y,projection[1].y,projection[2].y);
  vec2 xy=2.*uv-1.;
  vec3 ray=forward+xy.x*right/dot(right,right)+xy.y*up/dot(up,up);
  float path=min(55.,z*length(ray));
  vec3 dir=normalize(ray);
  float h0=max(0.,eye.y);
  float h1=max(0.,eye.y+dir.y*path);
  float dh=max(.001,1.48*abs(h1-h0));
  float low=exp(-1.48*min(h0,h1))*(1.-exp(-dh))/dh;
  vec2 q=eye.xz+dir.xz*min(6.,path*.68)-vec2(.095,.031)*time;
  float drift=1.+.21*sin(q.x*1.3+sin(q.y))+.13*sin(q.y*1.8-q.x);
  float density=lens.z*max(0.,path-.42)*(.016+.083*low*drift);
  float glow=pow(max(0.,dot(dir,normalize(vec3(-.51,.393,-.86)))),5.);
  return mix(rgb,mix(vec3(.71,.85,.92),vec3(1.,.93,.78),glow),1.-exp(-density));
}`;
const studio = `
uniform vec3 paint;
uniform vec3 grade;
vec3 develop(vec3 rgb) {
  // Remap the red component of the livery, keeping neutral reflections.
  float red=max(0.,rgb.r-max(rgb.g,rgb.b));
  float mask=smoothstep(.035,.22,red);
  vec3 finish=rgb+mask*red*(paint-vec3(1.,0.,0.));
  return finish*grade;
}`;

function program(gl: WebGL2RenderingContext, film: boolean) {
  const result = gl.createProgram()!;
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [
        gl.FRAGMENT_SHADER,
        `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 color;
uniform sampler2D image;
${film ? flight : studio}
void main(){color=vec4(develop(texture(image,uv).rgb),1.);}`,
      ],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(result, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader) ?? 'Display shader failed');
    }
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(result) ?? 'Display program failed');
    return result;
  } catch (error) {
    gl.deleteProgram(result);
    throw error;
  }
}

// The native HDR path cannot use postShader. Render it into a host-owned
// color/depth target, then grade the display image without a CPU readback.
export function displayBackend(
  canvas: HTMLCanvasElement,
  options: WebGL2BackendOptions,
  look: Look,
  subject: readonly Vec3[] | null,
): RenderBackend {
  const gl = canvas.getContext('webgl2');
  if (!gl) throw Error('WebGL2 is unavailable');
  const native = createWebGL2Backend(canvas, options);
  const film = subject !== null;
  const effect = (() => {
    try {
      return program(gl, film);
    } catch (e) {
      native.dispose();
      throw e;
    }
  })();
  const loc = (name: string) => gl.getUniformLocation(effect, name);
  const u = {
    image: loc('image'),
    depth: loc('depthMap'),
    lens: loc('lens'),
    eye: loc('eye'),
    projection: loc('projection'),
    time: loc('time'),
    sun: loc('sun'),
    planes: loc('planes'),
    paint: loc('paint'),
    grade: loc('grade'),
  };
  const fb = gl.createFramebuffer(),
    color = gl.createTexture(),
    depth = gl.createTexture();
  let width = 0,
    height = 0;
  function allocate(g: WebGL2RenderingContext) {
    if (!fb || !color || !depth) throw Error('Unable to allocate display buffers');
    for (const [tex, attachment, internal, format, type, filter] of [
      [color, g.COLOR_ATTACHMENT0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, g.LINEAR],
      [depth, g.DEPTH_ATTACHMENT, g.DEPTH_COMPONENT24, g.DEPTH_COMPONENT, g.UNSIGNED_INT, g.NEAREST],
    ] as const) {
      g.bindTexture(g.TEXTURE_2D, tex);
      g.texImage2D(g.TEXTURE_2D, 0, internal, canvas.width, canvas.height, 0, format, type, null);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.framebufferTexture2D(g.FRAMEBUFFER, attachment, g.TEXTURE_2D, tex, 0);
    }
    g.bindTexture(g.TEXTURE_2D, null);
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      throw Error('Incomplete display target');
    width = canvas.width;
    height = canvas.height;
  }
  function render(frame: RenderFrame) {
    const g = gl!;
    const lighting = lights[look.light]!;
    const intensity = film ? look.sun : lighting.intensity;
    g.bindFramebuffer(g.FRAMEBUFFER, fb);
    try {
      if (canvas.width !== width || canvas.height !== height) allocate(g);
      native.render({
        ...frame,
        lights: frame.lights?.map((l) => ({
          ...l,
          color: l.color.map((c) => c * intensity) as [number, number, number],
        })),
      });
    } finally {
      g.bindFramebuffer(g.FRAMEBUFFER, null);
    }
    g.disable(g.DEPTH_TEST);
    g.bindVertexArray(null);
    g.useProgram(effect);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, color);
    g.uniform1i(u.image, 0);
    if (subject) {
      const eye = frame.cameraPosition ?? [0, 0, 0];
      const time = frame.time ?? 0;
      g.activeTexture(g.TEXTURE1);
      g.bindTexture(g.TEXTURE_2D, depth);
      g.uniform1i(u.depth, 1);
      g.uniform2f(u.planes, 0.01, 20000);
      g.uniform3f(u.eye, ...eye);
      g.uniformMatrix4fv(u.projection, false, frame.viewProjection);
      g.uniform3f(u.lens, focusDistance(subject, time, eye), look.blur, look.mist);
      g.uniform1f(u.time, time);
      g.uniform1f(u.sun, look.sun);
    } else {
      g.uniform3fv(u.paint, paints[look.paint]!.color);
      g.uniform3fv(u.grade, lighting.grade);
    }
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindTexture(g.TEXTURE_2D, null);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, null);
    g.enable(g.DEPTH_TEST);
  }
  return {
    render,
    resize: native.resize.bind(native),
    upload: native.upload.bind(native),
    uploadParts: native.uploadParts?.bind(native),
    getCapabilities: native.getCapabilities.bind(native),
    isAvailable: native.isAvailable.bind(native),
    capturePixels: native.capturePixels.bind(native),
    dispose() {
      gl.deleteTexture(color);
      gl.deleteTexture(depth);
      gl.deleteFramebuffer(fb);
      gl.deleteProgram(effect);
      native.dispose();
    },
  };
}
