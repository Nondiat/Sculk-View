#version 330 compatibility

out vec2 texcoord;
out vec4 glcolor;
out vec3 viewNormal;

void main() {
    gl_Position = ftransform();
    texcoord = (gl_TextureMatrix[0] * gl_MultiTexCoord0).xy;
    glcolor = gl_Color;
    vec3 n = gl_NormalMatrix * gl_Normal;
    float len = length(n);
    viewNormal = len > 0.0001 ? n / len : vec3(0.0, 0.0, 1.0);
}
