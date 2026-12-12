#version 330 compatibility

/* RENDERTARGETS: 2 */

uniform sampler2D colortex3;

in vec2 texcoord;

layout(location = 0) out vec4 persistentOut;

void main() {
    float focus = texture(colortex3, texcoord).a;
    persistentOut = vec4(0.0, 0.0, 0.0, focus);
}
