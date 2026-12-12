#version 330 compatibility

/* RENDERTARGETS: 0,1 */

#include "config.glsl"

layout(location = 0) out vec4 colorOut;
layout(location = 1) out vec4 normalOut;

void main() {
    // Discards untextured quads including nametag dark background rectangles
    discard;
}
