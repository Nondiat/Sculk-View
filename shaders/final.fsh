#version 330 compatibility

/* RENDERTARGETS: 0 */

#include "config.glsl"

const bool colortex0Clear = true;
const vec4 colortex0ClearColor = vec4(0.0, 0.0, 0.0, 1.0);
const bool colortex1Clear = true;
const vec4 colortex1ClearColor = vec4(0.0, 0.0, 0.0, 0.0);

uniform sampler2D colortex0;
uniform sampler2D colortex1;
uniform sampler2D colortex2;
uniform sampler2D depthtex0;

uniform mat4 gbufferProjectionInverse;
uniform mat4 gbufferModelViewInverse;
uniform vec3 cameraPosition;

uniform float frameTimeCounter;
uniform float near;
uniform float far;
uniform float viewWidth;
uniform float viewHeight;

in vec2 texcoord;

layout(location = 0) out vec4 fragColor;

float linearizeDepth(float d) {
    float zNdc = d * 2.0 - 1.0;
    return (2.0 * near * far) / max(far + near - zNdc * (far - near), 0.0001);
}

vec3 decodeNormal(vec4 nSample) {
    if (nSample.a <= 0.15) return vec3(0.0);
    vec3 n = nSample.rgb * 2.0 - 1.0;
    float len = length(n);
    return len > 0.0001 ? n / len : vec3(0.0);
}

float facePriority(vec3 n) {
    return dot(n, vec3(0.41, 0.79, 0.31));
}

float texPriority(vec3 c) {
    return dot(c, vec3(0.31, 0.57, 0.19)) + c.r * 0.0013 + c.b * 0.0005;
}

// Fast zero-hash 3D analytical gyroid smoke (smooth, no grid artifacts)
float gyroidSmoke(vec3 p) {
    float g1 = dot(sin(p), cos(p.yzx));
    vec3 p2 = p * 2.13 + vec3(1.7, 3.1, 2.3);
    float g2 = dot(sin(p2), cos(p2.zxy));
    return clamp((g1 * 0.65 + g2 * 0.35) * 0.25 + 0.5, 0.0, 1.0);
}

void main() {
    vec2 texel = vec2(1.0 / max(viewWidth, 1.0), 1.0 / max(viewHeight, 1.0));
    vec2 off = texel * float(OUTLINE_THICKNESS);

    vec2 uvL = clamp(texcoord - vec2(off.x, 0.0), 0.0, 1.0);
    vec2 uvR = clamp(texcoord + vec2(off.x, 0.0), 0.0, 1.0);
    vec2 uvT = clamp(texcoord + vec2(0.0, off.y), 0.0, 1.0);
    vec2 uvB = clamp(texcoord - vec2(0.0, off.y), 0.0, 1.0);

    vec4 tC = texture(colortex1, texcoord);
    vec4 tL = texture(colortex1, uvL);
    vec4 tR = texture(colortex1, uvR);
    vec4 tT = texture(colortex1, uvT);
    vec4 tB = texture(colortex1, uvB);

    float dC = texture(depthtex0, texcoord).r;
    float dL = texture(depthtex0, uvL).r;
    float dR = texture(depthtex0, uvR).r;
    float dT = texture(depthtex0, uvT).r;
    float dB = texture(depthtex0, uvB).r;

    float zC = linearizeDepth(dC);
    float zL = linearizeDepth(dL);
    float zR = linearizeDepth(dR);
    float zT = linearizeDepth(dT);
    float zB = linearizeDepth(dB);

    bool isGeoC = tC.a > 0.15;

    vec3 nC = decodeNormal(tC);
    vec3 nL = decodeNormal(tL);
    vec3 nR = decodeNormal(tR);
    vec3 nT = decodeNormal(tT);
    vec3 nB = decodeNormal(tB);

    float sneakFocus = texture(colortex2, texcoord).a;

    // 1) Depth Laplacian (cancels flat grazing-angle floors/walls, isolates real steps & ledges)
    float lapH = (zL + zR) * 0.5 - zC;
    float lapV = (zT + zB) * 0.5 - zC;
    float invZ = 1.0 / max(zC, 0.25);
    float grazingGate = mix(0.65, 1.0, smoothstep(0.02, 0.25, abs(nC.z)));

    float focusSens = 1.0 + 0.15 * sneakFocus;
    float dThreshLo = 0.016 / (float(DEPTH_SENSITIVITY) * focusSens);
    float dThreshHi = 0.055 / (float(DEPTH_SENSITIVITY) * focusSens);

    float dForeH = isGeoC ? smoothstep(dThreshLo, dThreshHi, max(0.0,  lapH) * invZ * grazingGate) : 0.0;
    float dForeV = isGeoC ? smoothstep(dThreshLo, dThreshHi, max(0.0,  lapV) * invZ * grazingGate) : 0.0;
    float dBackH = smoothstep(dThreshLo, dThreshHi, max(0.0, -lapH) * invZ * grazingGate);
    float dBackV = smoothstep(dThreshLo, dThreshHi, max(0.0, -lapV) * invZ * grazingGate);

    // 2) Normal discontinuity (1 - dot) with crisp 1px directional tie-breaker + notch AA
    float nThreshLo = 0.18 / float(NORMAL_SENSITIVITY);
    float nThreshHi = 0.55 / float(NORMAL_SENSITIVITY);
    float singlePx = 1.0 - smoothstep(1.1, 1.6, float(OUTLINE_THICKNESS));
    float pC = facePriority(nC);

    float nRawL = (isGeoC && tL.a > 0.15) ? smoothstep(nThreshLo, nThreshHi, 1.0 - dot(nC, nL)) : 0.0;
    float nRawR = (isGeoC && tR.a > 0.15) ? smoothstep(nThreshLo, nThreshHi, 1.0 - dot(nC, nR)) : 0.0;
    float nRawT = (isGeoC && tT.a > 0.15) ? smoothstep(nThreshLo, nThreshHi, 1.0 - dot(nC, nT)) : 0.0;
    float nRawB = (isGeoC && tB.a > 0.15) ? smoothstep(nThreshLo, nThreshHi, 1.0 - dot(nC, nB)) : 0.0;

    float winL = (pC > facePriority(nL)) ? 1.0 : (1.0 - singlePx);
    float winR = (pC > facePriority(nR)) ? 1.0 : (1.0 - singlePx);
    float winT = (pC > facePriority(nT)) ? 1.0 : (1.0 - singlePx);
    float winB = (pC > facePriority(nB)) ? 1.0 : (1.0 - singlePx);

    float nForeH = max(nRawL * winL, nRawR * winR);
    float nForeV = max(nRawT * winT, nRawB * winB);
    float nBackH = max(nRawL * (1.0 - winL), nRawR * (1.0 - winR));
    float nBackV = max(nRawT * (1.0 - winT), nRawB * (1.0 - winB));

    // 3) Sky silhouette edge (1px crisp inner contour + staircase-only outer AA)
    float skyH = max(tL.a > 0.15 ? 1.0 : 0.0, tR.a > 0.15 ? 1.0 : 0.0);
    float skyV = max(tT.a > 0.15 ? 1.0 : 0.0, tB.a > 0.15 ? 1.0 : 0.0);
    float minMask = min(min(tL.a, tR.a), min(tT.a, tB.a));
    float skyFore = (isGeoC && minMask < 0.15) ? 1.0 : 0.0;
    float skyStairAA = (!isGeoC) ? min(skyH, skyV) * 0.45 : 0.0;

    // Combine crisp core + selective staircase-notch anti-aliasing (zero blur on straight lines)
    float hardEdge = max(max(max(dForeH, dForeV), max(nForeH, nForeV)), skyFore);
    float stairAA = max(max(min(dBackH, dBackV), min(nBackH, nBackV)) * 0.45, skyStairAA);
    float edge = clamp(max(hardEdge, stairAA), 0.0, 1.0);

    // Compute radial view position & distance
    float sampleDepth = isGeoC ? dC : min(min(dL, dR), min(dT, dB));
    vec4 ndcPos = vec4(texcoord * 2.0 - 1.0, sampleDepth * 2.0 - 1.0, 1.0);
    vec4 viewPos = gbufferProjectionInverse * ndcPos;
    vec3 viewCoords = abs(viewPos.w) > 0.00001 ? (viewPos.xyz / viewPos.w) : vec3(0.0, 0.0, -zC);
    float dist = length(viewCoords);

    // 4) Optional Texture-Detail Outlines
    float texWeight = 0.0;
#if TEXTURE_OUTLINE == 1
    float texRange = max(float(TEXTURE_RANGE) * mix(1.0, 1.35, sneakFocus), 4.0);
    if (isGeoC && dist < texRange && float(TEXTURE_STRENGTH) > 0.5) {
        vec3 cC = texture(colortex0, texcoord).rgb;
        vec3 cL = texture(colortex0, uvL).rgb;
        vec3 cR = texture(colortex0, uvR).rgb;
        vec3 cT = texture(colortex0, uvT).rgb;
        vec3 cB = texture(colortex0, uvB).rgb;

        bool sameL = (tL.a > 0.15) && (dot(nC, nL) > 0.90) && (abs(zL - zC) < 0.35);
        bool sameR = (tR.a > 0.15) && (dot(nC, nR) > 0.90) && (abs(zR - zC) < 0.35);
        bool sameT = (tT.a > 0.15) && (dot(nC, nT) > 0.90) && (abs(zT - zC) < 0.35);
        bool sameB = (tB.a > 0.15) && (dot(nC, nB) > 0.90) && (abs(zB - zC) < 0.35);

        float tLo = 0.18 / float(TEXTURE_SENSITIVITY);
        float tHi = 0.40 / float(TEXTURE_SENSITIVITY);

        float tRawL = sameL ? smoothstep(tLo, tHi, length(cC - cL)) : 0.0;
        float tRawR = sameR ? smoothstep(tLo, tHi, length(cC - cR)) : 0.0;
        float tRawT = sameT ? smoothstep(tLo, tHi, length(cC - cT)) : 0.0;
        float tRawB = sameB ? smoothstep(tLo, tHi, length(cC - cB)) : 0.0;

        float tpC = texPriority(cC);
        float tWinL = (tpC > texPriority(cL)) ? 1.0 : (1.0 - singlePx);
        float tWinR = (tpC > texPriority(cR)) ? 1.0 : (1.0 - singlePx);
        float tWinT = (tpC > texPriority(cT)) ? 1.0 : (1.0 - singlePx);
        float tWinB = (tpC > texPriority(cB)) ? 1.0 : (1.0 - singlePx);

        float tFore = max(max(tRawL * tWinL, tRawR * tWinR), max(tRawT * tWinT, tRawB * tWinB));
        float tBackH = max(tRawL * (1.0 - tWinL), tRawR * (1.0 - tWinR));
        float tBackV = max(tRawT * (1.0 - tWinT), tRawB * (1.0 - tWinB));
        float texEdge = clamp(max(tFore, min(tBackH, tBackV) * 0.42), 0.0, 1.0);

        float texDistFade = 1.0 - smoothstep(texRange * 0.35, texRange, dist);
        texWeight = texEdge * (float(TEXTURE_STRENGTH) * 0.01) * texDistFade;
    }
#endif

    // 5) Atmospheric Fog + Open-Space Shift Focus Expansion
    float edgeFade = 1.0;
    float mistAmount = 0.0;
    float focusBoost = mix(1.0, float(SNEAK_RANGE_BOOST), sneakFocus);

#if FOG_ENABLED == 1
    float fStart = float(FOG_START) * mix(1.0, 1.25, sneakFocus);
    float fEnd = max(float(FOG_END) * focusBoost, fStart + 2.0);

    float t = clamp((dist - fStart) / (fEnd - fStart), 0.0, 1.0);
    float smoothCurve = t * t * (3.0 - 2.0 * t);
    edgeFade = 1.0 - smoothCurve;

    if (isGeoC && float(FOG_HAZE) > 0.5 && dist < fEnd) {
        float nearRamp = smoothstep(2.0, max(fStart + 6.0, 8.0), dist);
        float farDissolve = pow(max(1.0 - t, 0.0), 1.35);
        float expBand = (1.0 - exp(-max(dist - fStart * 0.4, 0.0) * 0.032)) * nearRamp * farDissolve;

        float smokeStrength = float(FOG_SMOKE) * 0.01;
        float smokeMod = 1.0;
        if (smokeStrength > 0.005) {
            vec3 worldOffset = (gbufferModelViewInverse * vec4(viewCoords, 1.0)).xyz;
            vec3 worldPos = worldOffset + cameraPosition;
            vec3 drift = vec3(frameTimeCounter * 0.20, -frameTimeCounter * 0.08, frameTimeCounter * 0.14);
            float smokeSample = gyroidSmoke(worldPos * 0.16 + drift);
            smokeMod = mix(1.0, 0.40 + 1.30 * smokeSample, smokeStrength);
        }

        mistAmount = expBand * (float(FOG_HAZE) * 0.0034) * smokeMod;
    }
#endif

    vec3 outlineColor = getOutlineColor();
    float combinedEdge = max(edge, texWeight) * edgeFade;
    vec3 color = outlineColor * (combinedEdge + mistAmount);

    // 6) Subtle Dark-Teal Focus Vignette when Shift Open-Space Focus is active
#if SNEAK_FOCUS_ENABLED == 1
    float vigStrength = float(SNEAK_VIGNETTE) * 0.01;
    if (sneakFocus > 0.01 && vigStrength > 0.005) {
        float rad = length(texcoord - 0.5) * 1.4142;
        float vigMask = smoothstep(0.50, 1.18, rad) * sneakFocus * vigStrength;
        color *= (1.0 - vigMask * 0.55);
        color += outlineColor * (vigMask * 0.08);
    }
#endif

    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
