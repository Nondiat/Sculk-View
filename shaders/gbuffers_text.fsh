#version 330 compatibility

/* RENDERTARGETS: 0,1 */

#include "config.glsl"

uniform sampler2D tex;

in vec2 texcoord;
in vec4 glcolor;

layout(location = 0) out vec4 colorOut;
layout(location = 1) out vec4 normalOut;

void main() {
#if HIDE_NAMETAGS == 1
    // Suppresses world-space nametags, floating text displays, and sign text
    discard;
#endif

    float alpha = texture(tex, texcoord).a * glcolor.a;
    if (alpha < 0.1) discard;

    colorOut = vec4(0.0, 0.0, 0.0, 1.0);
    normalOut = vec4(0.0);
}
