#version 330 compatibility

/* RENDERTARGETS: 0,1 */

layout(location = 0) out vec4 colorOut;
layout(location = 1) out vec4 normalOut;

void main() {
    // Suppresses sun, moon, and textured sky domes
    colorOut = vec4(0.0, 0.0, 0.0, 1.0);
    normalOut = vec4(0.0);
}
