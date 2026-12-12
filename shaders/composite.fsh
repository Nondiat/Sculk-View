#version 330 compatibility

/* RENDERTARGETS: 3 */

#include "config.glsl"

const bool colortex2Clear = false;
const bool colortex3Clear = true;

uniform sampler2D colortex1;
uniform sampler2D colortex2;
uniform sampler2D depthtex0;

uniform bool is_sneaking;
uniform ivec2 eyeBrightnessSmooth;
uniform float frameTime;
uniform float near;
uniform float far;

in vec2 texcoord;

layout(location = 0) out vec4 compOut;

float linearizeDepth(float d) {
    float zNdc = d * 2.0 - 1.0;
    return (2.0 * near * far) / max(far + near - zNdc * (far - near), 0.0001);
}

float sampleOpennessAt(vec2 uv) {
    float a = texture(colortex1, uv).a;
    if (a <= 0.15) return 1.0;
    float z = linearizeDepth(texture(depthtex0, uv).r);
    return smoothstep(14.0, 26.0, z);
}

void main() {
    float dt = clamp(frameTime, 0.001, 0.1);
    float focusOut = 0.0;

#if SNEAK_FOCUS_ENABLED == 1
    float prevFocus = texture(colortex2, vec2(0.5)).a;
    float targetFocus = 0.0;
    if (is_sneaking) {
        float spatialOpen = (
            sampleOpennessAt(vec2(0.50, 0.35)) +
            sampleOpennessAt(vec2(0.28, 0.42)) +
            sampleOpennessAt(vec2(0.72, 0.42)) +
            sampleOpennessAt(vec2(0.50, 0.55)) +
            sampleOpennessAt(vec2(0.50, 0.20))
        ) * 0.20;
        float skyExpo = smoothstep(0.10, 0.50, float(eyeBrightnessSmooth.y) / 240.0);
        float openness = max(spatialOpen, skyExpo * 0.85);
        targetFocus = openness > 0.35 ? clamp((openness - 0.35) / 0.45, 0.0, 1.0) : 0.0;
    }
    focusOut = mix(prevFocus, targetFocus, clamp(dt * 3.5, 0.02, 0.35));
#endif

    compOut = vec4(0.0, 0.0, 0.0, clamp(focusOut, 0.0, 1.0));
}
