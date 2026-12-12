#version 330 compatibility

/* RENDERTARGETS: 0,1 */

layout(location = 0) out vec4 colorOut;
layout(location = 1) out vec4 normalOut;

void main() {
    // Suppresses emissive spider/enderman/phantom eyes
    discard;
}
