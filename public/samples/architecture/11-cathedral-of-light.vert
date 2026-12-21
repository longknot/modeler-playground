#version 300 es
precision highp float;
precision highp int;

in vec4 aPosition;
in vec3 aNormal;
in vec4 aWeight;
in vec4 aColor;
in uint aBone;

uniform mat4 uPMatrix;
uniform highp sampler2D uBoneTexture;
uniform vec3 uCameraPos;

out vec3 vNormal;
out vec3 vWorldPosition;
out vec4 vColor;
out vec4 vWeight;
out vec3 vCameraPos;

void main() {
  int offset=int(aBone)*4;
  int width=textureSize(uBoneTexture,0).x;
  ivec2 p=ivec2(offset%width,offset/width);
  mat4 bone=mat4(texelFetch(uBoneTexture,p,0),texelFetch(uBoneTexture,p+ivec2(1,0),0),texelFetch(uBoneTexture,p+ivec2(2,0),0),texelFetch(uBoneTexture,p+ivec2(3,0),0));
  vec4 world = bone * aPosition;
  gl_Position = uPMatrix * world; gl_Position.xy *= min(1.0,1.04*length(vec3(uPMatrix[0].y,uPMatrix[1].y,uPMatrix[2].y))/max(0.001,length(vec3(uPMatrix[0].x,uPMatrix[1].x,uPMatrix[2].x))));
  vNormal = mat3(bone) * aNormal;
  vWorldPosition = world.xyz;
  vColor = aColor;
  vWeight = aWeight;
  vCameraPos = uCameraPos;
}
