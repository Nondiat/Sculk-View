#version 330 compatibility

/* RENDERTARGETS: 0,1 */

#include "config.glsl"

uniform sampler2D tex;
uniform float alphaTestRef = 0.1;
uniform int heldItemId;
uniform int heldItemId2;

in vec2 texcoord;
in vec4 glcolor;
in vec3 viewNormal;

layout(location = 0) out vec4 colorOut;
layout(location = 1) out vec4 normalOut;

void main() {
#if HIDE_HAND == 1
    discard;
#endif

    vec4 texSample = texture(tex, texcoord) * glcolor;
    if (texSample.a < alphaTestRef) discard;

#if TEXTURE_OUTLINE == 1
    // 9010 = minecraft:filled_map (maps never reveal texture details)
    bool holdingMap = (heldItemId == 9010 || heldItemId2 == 9010);
    colorOut = holdingMap ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(texSample.rgb, 1.0);
#else
    colorOut = vec4(0.0, 0.0, 0.0, 1.0);
#endif
    normalOut = vec4(normalize(viewNormal) * 0.5 + 0.5, 0.40);
}
