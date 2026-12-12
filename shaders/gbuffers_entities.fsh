#version 330 compatibility

/* RENDERTARGETS: 0,1 */

#include "config.glsl"

uniform sampler2D tex;
uniform float alphaTestRef = 0.1;
uniform int entityId;

in vec2 texcoord;
in vec4 glcolor;
in vec3 viewNormal;

layout(location = 0) out vec4 colorOut;
layout(location = 1) out vec4 normalOut;

void main() {
#if HIDE_NAMETAGS == 1
    // 9001 = minecraft:name_tag, 9002 = minecraft:entity_shadow
    if (entityId == 9001 || entityId == 9002) discard;
#endif

    vec4 texSample = texture(tex, texcoord) * glcolor;
    if (texSample.a < alphaTestRef) discard;

#if TEXTURE_OUTLINE == 1
    colorOut = vec4(texSample.rgb, 1.0);
#else
    colorOut = vec4(0.0, 0.0, 0.0, 1.0);
#endif
    normalOut = vec4(normalize(viewNormal) * 0.5 + 0.5, 1.0);
}
