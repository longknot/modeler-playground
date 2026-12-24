import type { GeometryBuffers, RenderFrame, RenderBackend } from '@modeler/render';

export function studioRaster(
  automatic: boolean,
  previous: boolean,
  selected: boolean,
  current: string,
) {
  if (!automatic) return current;
  if (selected) return 'webgl2';
  return previous ? 'webgpu' : current;
}

export function casterBuffers({ positions, bones }: Pick<GeometryBuffers, 'positions' | 'bones'>) {
  const points = new Float32Array(positions.length),
    ids = new Uint16Array(bones.length);
  let count = 0;
  for (let i = 0; i < bones.length; i++)
    if (bones[i]) {
      for (let j = 0; j < 4; j++) points[4 * count + j] = positions[4 * i + j]!;
      ids[count++] = bones[i]!;
    }
  return { points: points.subarray(0, 4 * count), ids: ids.subarray(0, count) };
}

export function packPose(target: Float32Array, bones: readonly Float32Array[]) {
  bones.forEach((m, i) => target.set(m, 16 * i));
}

// Vesper IX's floor lives at y=0. One drawing unit is .08 world units.
// All caster vertices are on moving bones. Bone zero holds the studio.
export function withFloorShadows(canvas: HTMLCanvasElement, base: RenderBackend): RenderBackend {
  const gl = canvas.getContext('webgl2')!;
  const size = 512,
    capacity = 48;
  let pass: ReturnType<typeof build>,
    geometry: GeometryBuffers | undefined,
    lastFrame: RenderFrame | undefined;
  const resources: (() => void)[] = [];
  function keep<T>(resource: T | null, release: (obj: T) => void) {
    if (!resource) throw Error('Cannot allocate floor shadow resources');
    resources.push(() => release(resource));
    return resource;
  }
  function program(vertex: string, fragment: string) {
    const p = keep(gl.createProgram(), (obj) => gl.deleteProgram(obj));
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(s) ?? 'Shadow shader failed');
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(p) ?? 'Shadow program failed');
    return {
      use: () => gl.useProgram(p),
      uniform: (name: string) => gl.getUniformLocation(p, name),
    };
  }

  // Color + optional depth. The mask stores four different falloffs, including in alpha.
  function target(w: number, h: number, depth: boolean, mipmaps = false) {
    const fbo = gl.createFramebuffer(),
      texture = gl.createTexture();
    if (!fbo || !texture) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(texture);
      throw Error('Cannot allocate shadow target');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, mipmaps ? 1 + Math.log2(w) : 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const z = depth ? gl.createRenderbuffer() : null;
    if (z) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, z);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    }
    const complete =
      (!depth || z) && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    if (!complete) {
      dispose();
      throw Error('Cannot create shadow framebuffer');
    }
    return { texture, fbo, dispose };
    function dispose() {
      if (z) gl.deleteRenderbuffer(z);
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(fbo);
    }
  }

  function build() {
    // View the car from underneath so the nearest surface wins the depth test.
    const cast = program(
      `
      layout(location=0) in vec4 position;
      layout(location=1) in uint bone;
      uniform mat4 pose[${capacity}];
      out float height;
      void main() {
        vec3 p = (pose[bone] * position).xyz / .08;
        height = p.y;
        vec2 footprint = p.xz - vec2(.18,.12)*p.y;
        gl_Position = vec4((footprint-vec2(1.52,0.))/6., p.y*.2-.98, 1.);
      }`,
      `
      in float height;
      out vec4 weights;
      void main() {
        weights = exp(-max(height,0.) * vec4(9.,2.8,.85,.23));
      }`,
    );
    // Each channel carries a separate distance scale. Prefilter large taps
    // using the mip pyramid so very thin parts never become isolated streaks.
    const filter = program(
      `
      out vec2 uv;
      void main() {
        uv = vec2((gl_VertexID<<1)&2,gl_VertexID&2);
        gl_Position = vec4(uv*2.-1.,0.,1.);
      }`,
      `
      in vec2 uv;
      uniform highp sampler2D mask;
      uniform vec2 axis;
      out vec4 result;
      void main() {
        vec4 stepUV = vec4(.044,.126,.31,.63)*(.55/12.);
        vec4 lod = max(vec4(0.),log2(stepUV*float(textureSize(mask,0).x)));
        vec4 sum = vec4(0.);
        float norm = 0.;
        for(int i=-5;i<=5;i++) {
          float d=float(i)*.55;
          float w=exp(-.5*d*d);
          for(int c=0;c<4;c++)
            sum[c]+=w*textureLod(mask,uv+axis*(float(i)*stepUV[c]),lod[c])[c];
          norm+=w;
        }
        result=sum/norm;
      }`,
    );
    // Only the visible part of the dais receives the multiplicative shadow.
    const floor = program(
      `
      uniform mat4 vp;
      out vec2 uv;
      void main() {
        uv=vec2(gl_VertexID&1,gl_VertexID>>1);
        vec2 p=(uv-.5)*12.+vec2(1.52,0.);
        gl_Position=vp*vec4(p.x*.08,.00008,p.y*.08,1.);
      }`,
      `
      in vec2 uv;
      uniform highp sampler2D mask;
      out vec4 color;
      void main() {
        float radius=length(uv-.5)*12.;
        if(radius>5.75) discard;
        vec4 coverage=texture(mask,uv);
        float density=dot(coverage,vec4(.88,.58,.41,.37));
        float transmission=exp(-density*(1.-smoothstep(5.5,5.75,radius)));
        color=vec4(vec3(transmission),1.);
      }`,
    );
    const raw = target(size, size, true, true),
      tmp = target(size, size, false),
      soft = target(size, size, false);
    resources.push(raw.dispose, tmp.dispose, soft.dispose);
    const vao = keep(gl.createVertexArray(), (obj) => gl.deleteVertexArray(obj));
    const position = keep(gl.createBuffer(), (obj) => gl.deleteBuffer(obj)),
      bone = keep(gl.createBuffer(), (obj) => gl.deleteBuffer(obj));
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, position);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, bone);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_SHORT, 0, 0);
    gl.enableVertexAttribArray(1);
    gl.bindVertexArray(null);
    const matrices = new Float32Array(16 * capacity);
    let count = 0;
    function upload(buffers: GeometryBuffers) {
      const { points, ids } = casterBuffers(buffers);
      count = ids.length;
      gl.bindBuffer(gl.ARRAY_BUFFER, position);
      gl.bufferData(gl.ARRAY_BUFFER, points.subarray(0, 4 * count), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, bone);
      gl.bufferData(gl.ARRAY_BUFFER, ids.subarray(0, count), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    }
    const pose = cast.uniform('pose[0]'),
      axis = filter.uniform('axis');
    const input = filter.uniform('mask'),
      output = floor.uniform('mask'),
      vp = floor.uniform('vp');
    function draw(
      frame: RenderFrame,
      destination: WebGLFramebuffer | null,
      width: number,
      height: number,
    ) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, raw.fbo);
      gl.viewport(0, 0, size, size);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      cast.use();
      gl.bindVertexArray(vao);
      packPose(matrices, frame.bones ?? []);
      gl.uniformMatrix4fv(pose, false, matrices);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.bindVertexArray(null);

      gl.disable(gl.DEPTH_TEST);
      filter.use();
      gl.uniform1i(input, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tmp.fbo);
      gl.bindTexture(gl.TEXTURE_2D, raw.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform2f(axis, 1, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, soft.fbo);
      gl.bindTexture(gl.TEXTURE_2D, tmp.texture);
      gl.uniform2f(axis, 0, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, destination);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      floor.use();
      const magnitude = Math.max(...frame.viewProjection.map(Math.abs));
      gl.uniformMatrix4fv(
        vp,
        false,
        frame.viewProjection.map((v) => v / magnitude),
      );
      gl.bindTexture(gl.TEXTURE_2D, soft.texture);
      gl.uniform1i(output, 4);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(null);
    }
    return { draw, upload };
  }

  pass = build();
  function restore() {
    resources.length = 0;
    pass = build();
    if (geometry) pass.upload(geometry);
    if (lastFrame) backend.render(lastFrame);
  }
  canvas.addEventListener('webglcontextrestored', restore);
  const backend: RenderBackend = {
    getCapabilities() {
      const caps = base.getCapabilities?.();
      if (!caps) throw Error('Studio requires WebGL2 capabilities');
      return {
        ...caps,
        maxBones: Math.min(capacity, caps.maxBones ?? 32),
        supportedFeatures: [...caps.supportedFeatures, 'shadows'],
        enabledFeatures: [...caps.enabledFeatures, 'shadows'],
      };
    },
    resize: (w, h, dpr) => base.resize(w, h, dpr),
    isAvailable: () => base.isAvailable(),
    upload(buffers) {
      base.upload(buffers);
      pass.upload(buffers);
      geometry = buffers;
    },
    render(frame) {
      base.render(frame);
      pass.draw(frame, null, gl.drawingBufferWidth, gl.drawingBufferHeight);
      lastFrame = frame;
    },
    async capturePixels(w, h) {
      if (!lastFrame) throw Error('No studio frame');
      const capture = target(w, h, true);
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, capture.fbo);
        gl.viewport(0, 0, w, h);
        base.render(lastFrame);
        pass.draw(lastFrame, capture.fbo, w, h);
        const pixels = new Uint8Array(w * h * 4),
          result = new Uint8Array(pixels.length);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const error = gl.getError();
        if (error) throw Error('WebGL capture error ' + error);
        for (let i = 0; i < h; i++)
          result.set(pixels.subarray(i * w * 4, (i + 1) * w * 4), (h - 1 - i) * w * 4);
        return result;
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        capture.dispose();
      }
    },
    dispose() {
      canvas.removeEventListener('webglcontextrestored', restore);
      for (const release of resources) release();
      base.dispose();
    },
  };
  return backend;
}
