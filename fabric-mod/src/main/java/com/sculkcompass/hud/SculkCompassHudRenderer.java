package com.sculkcompass.hud;

import com.sculkcompass.config.SculkCompassConfig;
import com.sculkcompass.tracker.SoundTrackerManager;
import com.sculkcompass.tracker.TrackedPlayer;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.PlayerFaceExtractor;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.AbstractClientPlayer;
import org.joml.Matrix3x2fStack;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

public final class SculkCompassHudRenderer {
    private static final String[] RU_CARDINALS = {"С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"};
    private static final String[] EN_CARDINALS = {"N", "NE", "E", "SE", "S", "SW", "W", "NW"};
    private static final String[] DUAL_CARDINALS = {"С·N", "СВ·NE", "В·E", "ЮВ·SE", "Ю·S", "ЮЗ·SW", "З·W", "СЗ·NW"};

    private static final float CLUSTER_THRESHOLD_DEG = 5.0f;
    private static final long MERGE_ANIM_DURATION_MS = 480L;
    private static final long FORMATION_SHIFT_DURATION_MS = 280L;

    private static final DemoTarget[] DEMO_SINGLE_TARGETS = {
            new DemoTarget("Alex_PvP", 225.0f, 26, 0xFF22D3EE, 0xFF0E7490),
            new DemoTarget("Steve_Miner", 108.0f, 14, 0xFFF59E0B, 0xFF92400E),
            new DemoTarget("WardenBait", 170.0f, 35, 0xFFF43F5E, 0xFF881337)
    };

    private static final AnimationTrackerState LIVE_ANIM_TRACKER = new AnimationTrackerState();
    private static final AnimationTrackerState PREVIEW_ANIM_TRACKER = new AnimationTrackerState();

    private static float smoothedTiltDeg = 56.0f;
    private static long lastTiltUpdateNanos = 0L;

    private SculkCompassHudRenderer() {
    }

    public static void resetPreviewAnimations() {
        PREVIEW_ANIM_TRACKER.reset();
    }

    public static void render(GuiGraphicsExtractor graphics, DeltaTracker deltaTracker) {
        Minecraft client = Minecraft.getInstance();
        if (client.player == null || client.level == null) {
            return;
        }

        SculkCompassConfig cfg = SculkCompassConfig.get();
        if (!cfg.enabled) {
            return;
        }

        float cameraBearing = SoundTrackerManager.minecraftYawToCompassBearing(
                client.gameRenderer.mainCamera().yRot()
        );
        float cameraPitch = client.player.getXRot();
        SoundTrackerManager.updateFrameAlphas(client, cameraBearing);

        // Smoothly damp compass tilt over ~110ms
        long nowNanos = System.nanoTime();
        float dtSec = lastTiltUpdateNanos == 0L
                ? 0.05f
                : Math.min(0.1f, Math.max(0.0f, (nowNanos - lastTiltUpdateNanos) / 1_000_000_000.0f));
        lastTiltUpdateNanos = nowNanos;
        float targetTilt = cfg.computeEffectiveTiltDeg(cameraPitch);
        float blend = 1.0f - (float) Math.exp(-dtSec / 0.055f);
        smoothedTiltDeg += (targetTilt - smoothedTiltDeg) * blend;

        long nowMs = System.currentTimeMillis();
        float focusProgress = SoundTrackerManager.getFocusProgress();
        float farFadeAlpha = SoundTrackerManager.getFarMarkerFadeAlpha(nowMs);

        int screenW = client.getWindow().getGuiScaledWidth();
        int screenH = client.getWindow().getGuiScaledHeight();
        if (focusProgress > 0.005f) {
            drawScreenFocusVignette(graphics, screenW, screenH, focusProgress);
        }

        float centerX = screenW * cfg.hudX;
        float centerY = screenH * cfg.hudY;

        renderCompassCore(
                graphics,
                client,
                client.font,
                centerX,
                centerY,
                cameraBearing,
                smoothedTiltDeg,
                cfg.scale,
                cfg,
                false,
                true,
                0,
                false,
                null,
                focusProgress,
                farFadeAlpha
        );
    }

    /**
     * Renders a live interactive preview of the compass inside the K-key settings or HUD editor screen.
     */
    public static void renderCompassPreview(
            GuiGraphicsExtractor graphics,
            Minecraft client,
            Font font,
            float centerX,
            float centerY,
            float cameraBearing,
            float previewPitchDeg,
            float previewScale,
            SculkCompassConfig cfg,
            boolean showDemoMarkers,
            int demoClusterCount,
            boolean demoFlashing
    ) {
        renderCompassPreview(
                graphics,
                client,
                font,
                centerX,
                centerY,
                cameraBearing,
                previewPitchDeg,
                previewScale,
                cfg,
                showDemoMarkers,
                demoClusterCount,
                demoFlashing,
                null
        );
    }

    /**
     * Overload supporting interactive directional approach animation tests in SculkConfigScreen.
     */
    public static void renderCompassPreview(
            GuiGraphicsExtractor graphics,
            Minecraft client,
            Font font,
            float centerX,
            float centerY,
            float cameraBearing,
            float previewPitchDeg,
            float previewScale,
            SculkCompassConfig cfg,
            boolean showDemoMarkers,
            int demoClusterCount,
            boolean demoFlashing,
            PreviewApproachAnim approachAnim
    ) {
        renderCompassPreview(
                graphics,
                client,
                font,
                centerX,
                centerY,
                cameraBearing,
                previewPitchDeg,
                previewScale,
                cfg,
                showDemoMarkers,
                demoClusterCount,
                demoFlashing,
                approachAnim,
                0.0f,
                0.0f
        );
    }

    /**
     * Full preview overload supporting directional joins and Super-Concentration test animation.
     */
    public static void renderCompassPreview(
            GuiGraphicsExtractor graphics,
            Minecraft client,
            Font font,
            float centerX,
            float centerY,
            float cameraBearing,
            float previewPitchDeg,
            float previewScale,
            SculkCompassConfig cfg,
            boolean showDemoMarkers,
            int demoClusterCount,
            boolean demoFlashing,
            PreviewApproachAnim approachAnim,
            float previewFocusProgress,
            float previewFarFadeAlpha
    ) {
        float effectiveTilt = cfg.computeEffectiveTiltDeg(previewPitchDeg);
        renderCompassCore(
                graphics,
                client,
                font,
                centerX,
                centerY,
                cameraBearing,
                effectiveTilt,
                previewScale,
                cfg,
                true,
                showDemoMarkers,
                demoClusterCount,
                demoFlashing,
                approachAnim,
                previewFocusProgress,
                previewFarFadeAlpha
        );
    }

    private static void renderCompassCore(
            GuiGraphicsExtractor graphics,
            Minecraft client,
            Font font,
            float centerX,
            float centerY,
            float cameraBearing,
            float effectiveTiltDeg,
            float renderScale,
            SculkCompassConfig cfg,
            boolean isPreview,
            boolean showDemoMarkers,
            int demoClusterCount,
            boolean demoFlashing,
            PreviewApproachAnim approachAnim,
            float focusProgress,
            float farFadeAlpha
    ) {
        float verticalFlatten = (float) Math.cos(Math.toRadians(effectiveTiltDeg));
        long nowMs = System.currentTimeMillis();
        String quality = cfg.qualityMode == null ? "standard" : cfg.qualityMode;
        float easedFocus = Math.max(0.0f, Math.min(1.0f, focusProgress));

        boolean anyLiveFlashing = demoFlashing;
        if (!isPreview) {
            for (TrackedPlayer entry : SoundTrackerManager.getTrackedPlayers()) {
                if (nowMs < entry.flashUntilMs) {
                    anyLiveFlashing = true;
                    break;
                }
            }
        }

        Matrix3x2fStack pose = graphics.pose();
        pose.pushMatrix();
        pose.translate(centerX, centerY);
        pose.scale(renderScale, renderScale);

        // 1. Inner Sculk orbital disc (branched across pixel / standard / ultra quality)
        float innerR = 45.0f;
        drawSculkOrbitalDisc(graphics, innerR, verticalFlatten, cfg.bgOpacity, cameraBearing, anyLiveFlashing, quality);

        // Super-Concentration single outward expanding & retracting pulse wave
        if (easedFocus > 0.005f) {
            float waveRadius = innerR * (1.0f + 0.30f * easedFocus);
            int waveAlpha = Math.max(8, Math.min(200, Math.round(easedFocus * 175.0f)));
            drawQualityEllipse(graphics, waveRadius, verticalFlatten, (waveAlpha << 24) | 0x0022D3EE, quality, true);
            int glowAlpha = Math.max(4, Math.min(90, Math.round(easedFocus * 68.0f)));
            drawQualityEllipse(graphics, innerR + 1.5f, verticalFlatten, (glowAlpha << 24) | 0x0067E8F9, quality, false);
        }

        // Top cyan guide dot on inner circle (12 o'clock)
        int dotY = Math.round(-innerR * verticalFlatten);
        if ("pixel".equals(quality)) {
            graphics.fill(-2, dotY - 2, 2, dotY + 2, 0xFF22D3EE);
        } else if ("ultra".equals(quality)) {
            graphics.fill(-3, dotY - 3, 3, dotY + 3, 0x2622D3EE);
            graphics.fill(-2, dotY - 2, 2, dotY + 2, 0x5522D3EE);
            graphics.fill(-1, dotY - 1, 1, dotY + 1, 0xFF67E8F9);
        } else {
            graphics.fill(-2, dotY - 2, 2, dotY + 2, 0x3822D3EE);
            graphics.fill(-1, dotY - 1, 1, dotY + 1, 0xFF67E8F9);
        }

        // 2. Dedicated Separate Ring for the North Arrow (controlled by cfg.northArrowOpacity)
        float northArrowR = 54.5f;
        if (cfg.northArrowOpacity > 0.01f) {
            int trackAlpha = Math.max(4, Math.min(70, Math.round(cfg.northArrowOpacity * 40.0f)));
            drawQualityEllipse(graphics, northArrowR, verticalFlatten, (trackAlpha << 24) | 0x0022D3EE, quality, false);

            float northRelDeg = -cameraBearing;
            double northRad = Math.toRadians(northRelDeg - 90.0);
            float nax = (float) (Math.cos(northRad) * northArrowR);
            float nay = (float) (Math.sin(northRad) * northArrowR * verticalFlatten);
            int arrowAlpha = Math.max(8, Math.min(255, Math.round(cfg.northArrowOpacity * 255.0f)));
            drawVectorArrow(graphics, nax, nay, northRelDeg, (arrowAlpha << 24) | 0x0022D3EE, quality);
        }

        // 3. Cardinal letters symmetrically placed in ONE circle OUTSIDE the North arrow ring
        String[] labels = getLabels(cfg.cardinalLocale);
        float cardinalR = 68.0f;
        for (int i = 0; i < 8; i++) {
            float deg = i * 45.0f;
            float relDeg = deg - cameraBearing;
            double rad = Math.toRadians(relDeg - 90.0);
            int cx = Math.round((float) (Math.cos(rad) * cardinalR));
            int cy = Math.round((float) (Math.sin(rad) * cardinalR * verticalFlatten));

            boolean isNorth = (i == 0);
            boolean isPrimary = (i % 2 == 0);
            String label = labels[i];
            int color = isNorth ? 0xFF22D3EE : (isPrimary ? 0xFFD6CFBE : 0xFF6B8E9B);

            int lw = font.width(label);
            graphics.text(font, label, cx - lw / 2, cy - 4, color, true);
        }

        // 4. Flat 2D center module (crisp vector arrow + colored direction · 000°)
        int roundedDeg = Math.round(SoundTrackerManager.normalize360(cameraBearing)) % 360;
        String dirLabel = labels[Math.round(SoundTrackerManager.normalize360(cameraBearing) / 45.0f) % 8];
        String sep = " · ";
        String degText = String.format("%03d°", roundedDeg);
        int dirW = font.width(dirLabel);
        int sepW = font.width(sep);
        int degW = font.width(degText);
        int totalW = dirW + sepW + degW;
        int startX = -totalW / 2;

        drawVectorArrow(graphics, 0.0f, -9.0f, 0.0f, 0xFF22D3EE, quality);
        graphics.text(font, dirLabel, startX, -1, 0xFF22D3EE, true);
        graphics.text(font, sep, startX + dirW, -1, 0xFF3E6373, true);
        graphics.text(font, degText, startX + dirW + sepW, -1, 0xFFD6CFBE, true);

        // 5. Build active targets -> Apply 5° Angular Clustering -> Render Single or "Группа" markers
        float markerR = 96.0f;
        float baseFov = cfg.autoFov && client != null && client.options != null
                ? client.options.fov().get().floatValue()
                : cfg.manualFov;
        float effectiveFov = baseFov * (1.0f - 0.25f * easedFocus);

        List<TargetCandidate> candidates = new ArrayList<>();

        if (isPreview) {
            if (showDemoMarkers) {
                if (demoClusterCount >= 2) {
                    int[] clusterDists = {14, 19, 24, 29, 34, 38, 41, 44};
                    int lastDirSign = approachAnim != null ? approachAnim.lastDirSign() : 1;
                    boolean hasActiveApproach = approachAnim != null && nowMs < approachAnim.startTimeMs() + approachAnim.durationMs();

                    for (int i = 0; i < demoClusterCount; i++) {
                        boolean isLast = (i == demoClusterCount - 1);
                        float settledOffset = isLast
                                ? lastDirSign * 1.6f
                                : (demoClusterCount == 2
                                        ? -lastDirSign * 1.6f
                                        : -1.5f + (3.0f * i / Math.max(1, demoClusterCount - 1)));
                        float bearing = SoundTrackerManager.normalize360(225.0f + settledOffset);
                        boolean joiningNow = isLast && hasActiveApproach;

                        if (joiningNow) {
                            float t = Math.max(0.0f, Math.min(1.0f,
                                    (float) (nowMs - approachAnim.startTimeMs()) / (float) approachAnim.durationMs()));
                            float ease = 1.0f - (1.0f - t) * (1.0f - t);
                            float delta = SoundTrackerManager.shortestSignedAngle(
                                    approachAnim.endBearing(),
                                    approachAnim.startBearing()
                            );
                            bearing = SoundTrackerManager.normalize360(approachAnim.startBearing() + delta * ease);
                        }

                        candidates.add(new TargetCandidate(
                                "demo-grp-" + i,
                                joiningNow ? "Joiner" : ("Squad_" + (i + 1)),
                                bearing,
                                clusterDists[i % clusterDists.length],
                                joiningNow ? 0xFFF59E0B : 0xFF22D3EE,
                                joiningNow ? 0xFF92400E : 0xFF0E7490,
                                1.0f,
                                demoFlashing,
                                false,
                                null
                        ));
                    }
                    candidates.add(new TargetCandidate(
                            "demo-solo",
                            "Steve_Miner",
                            108.0f,
                            18,
                            0xFFF59E0B,
                            0xFF92400E,
                            1.0f,
                            demoFlashing,
                            false,
                            null
                    ));
                } else {
                    for (DemoTarget demo : DEMO_SINGLE_TARGETS) {
                        candidates.add(new TargetCandidate(
                                "demo-single-" + demo.name,
                                demo.name,
                                demo.bearing,
                                demo.distance,
                                demo.color,
                                demo.hairColor,
                                1.0f,
                                demoFlashing,
                                false,
                                null
                        ));
                    }
                }

                if (farFadeAlpha > 0.01f) {
                    candidates.add(new TargetCandidate(
                            "demo-far-ips",
                            "ИПС",
                            315.0f,
                            112.0,
                            0xFF67E8F9,
                            0xFF0E7490,
                            farFadeAlpha,
                            demoFlashing || easedFocus > 0.2f,
                            true,
                            null
                    ));
                }
            }
        } else if (client.player != null) {
            double selfX = client.player.getX();
            double selfZ = client.player.getZ();

            for (TrackedPlayer entry : SoundTrackerManager.getTrackedPlayers()) {
                double dx = entry.lastX - selfX;
                double dz = entry.lastZ - selfZ;
                double dist = Math.hypot(dx, dz);
                boolean isDistant = dist >= cfg.resetDistance;

                float decayAlpha = SoundTrackerManager.computeDecayAlpha(entry, nowMs);
                if (isDistant) {
                    decayAlpha *= farFadeAlpha;
                }
                if (decayAlpha <= 0.01f) {
                    continue;
                }

                float bearing = SoundTrackerManager.computeBearing(dx, dz);
                boolean flashing = nowMs < entry.flashUntilMs;

                candidates.add(new TargetCandidate(
                        entry.uuid.toString(),
                        entry.name,
                        bearing,
                        dist,
                        flashing ? 0xFF67E8F9 : 0xFF22D3EE,
                        0xFF0E7490,
                        decayAlpha,
                        flashing,
                        isDistant,
                        entry
                ));
            }
        }

        AnimationTrackerState animTracker = isPreview ? PREVIEW_ANIM_TRACKER : LIVE_ANIM_TRACKER;

        if (!candidates.isEmpty()) {
            List<List<TargetCandidate>> groups = clusterCandidates(candidates, CLUSTER_THRESHOLD_DEG);
            List<ClusterMeta> groupMetas = new ArrayList<>(groups.size());

            for (List<TargetCandidate> members : groups) {
                groupMetas.add(buildClusterMeta(members));
            }

            syncClusterAnimations(groups, groupMetas, animTracker, nowMs);

            for (int gi = 0; gi < groups.size(); gi++) {
                List<TargetCandidate> members = groups.get(gi);
                ClusterMeta meta = groupMetas.get(gi);

                if (members.size() == 1) {
                    TargetCandidate single = members.get(0);
                    float deltaYaw = SoundTrackerManager.shortestSignedAngle(single.bearing, cameraBearing);
                    float fovAlpha = isPreview
                            ? computeFovAlpha(Math.abs(deltaYaw), effectiveFov, cfg.fovOcclusionEnabled)
                            : (single.tracked != null ? single.tracked.fovAlpha : 1.0f);

                    float combinedAlpha = fovAlpha * single.decayAlpha;
                    if (combinedAlpha <= 0.02f) {
                        continue;
                    }
                    if (single.flashing) {
                        float pulse = 0.55f + 0.45f * (float) Math.sin((nowMs % 280L) / 280.0 * Math.PI * 2.0);
                        combinedAlpha = Math.min(1.0f, combinedAlpha * pulse);
                    }

                    double rad = Math.toRadians(deltaYaw - 90.0);
                    int mx = Math.round((float) (Math.cos(rad) * markerR));
                    int my = Math.round((float) (Math.sin(rad) * markerR * verticalFlatten));

                    int alphaInt = Math.max(8, Math.min(255, Math.round(combinedAlpha * 255.0f)));
                    int textColor = (alphaInt << 24) | 0x00E6F1F5;
                    int accentColor = (alphaInt << 24) | (single.accentColor & 0x00FFFFFF);
                    int hairColor = (alphaInt << 24) | (single.hairColor & 0x00FFFFFF);

                    AbstractClientPlayer playerEntity = (!isPreview && !single.isDistant && single.tracked != null)
                            ? findClientPlayer(client, single.tracked)
                            : null;
                    PlayerInfo playerInfo = (playerEntity == null && !isPreview && !single.isDistant
                            && single.tracked != null && client.getConnection() != null)
                            ? client.getConnection().getPlayerInfo(single.tracked.uuid)
                            : null;
                    int headSize = 12;
                    int headX = mx - headSize / 2;
                    int headY = my - 16;
                    if (single.isDistant) {
                        drawSculkSilhouetteHead(graphics, mx, headY + headSize * 0.5f, headSize, alphaInt, single.flashing || easedFocus > 0.2f, 0xFF22D3EE, 0.25f);
                    } else if (playerEntity != null) {
                        PlayerFaceExtractor.extractRenderState(graphics, playerEntity.getSkin(), headX, headY, headSize);
                    } else if (playerInfo != null) {
                        PlayerFaceExtractor.extractRenderState(graphics, playerInfo.getSkin(), headX, headY, headSize);
                    } else {
                        drawDemoHead(graphics, mx, headY, headSize, accentColor, hairColor, alphaInt);
                    }

                    String tag = single.isDistant
                            ? ("ИПС " + Math.round(single.distance) + "м")
                            : (single.name + " " + Math.round(single.distance) + "м");
                    int tagW = font.width(tag);
                    graphics.text(font, tag, mx - tagW / 2, my - 2, single.isDistant ? ((alphaInt << 24) | 0x0067E8F9) : textColor, true);

                    drawVectorArrow(graphics, mx, my + 12.0f, deltaYaw, accentColor, quality);
                } else {
                    float deltaYaw = SoundTrackerManager.shortestSignedAngle(meta.centroidBearing, cameraBearing);
                    float fovAlpha = computeFovAlpha(
                            Math.abs(deltaYaw),
                            effectiveFov,
                            cfg.fovOcclusionEnabled && (isPreview || !SoundTrackerManager.isFocusActive())
                    );
                    float combinedAlpha = fovAlpha * meta.maxDecay;
                    if (combinedAlpha <= 0.02f) {
                        continue;
                    }
                    if (meta.anyFlashing) {
                        float pulse = 0.55f + 0.45f * (float) Math.sin((nowMs % 280L) / 280.0 * Math.PI * 2.0);
                        combinedAlpha = Math.min(1.0f, combinedAlpha * pulse);
                    }

                    double rad = Math.toRadians(deltaYaw - 90.0);
                    int mx = Math.round((float) (Math.cos(rad) * markerR));
                    int my = Math.round((float) (Math.sin(rad) * markerR * verticalFlatten));

                    int alphaInt = Math.max(8, Math.min(255, Math.round(combinedAlpha * 255.0f)));
                    int sculkAccent = (alphaInt << 24) | (meta.anyFlashing ? 0x0067E8F9 : 0x0022D3EE);
                    int textColor = (alphaInt << 24) | 0x0067E8F9;

                    // 1) Dynamic shaded Sculk head cluster icon with directional merge animation
                    drawGroupHeadCluster(
                            graphics,
                            font,
                            mx,
                            my - 13,
                            members,
                            meta.centroidBearing,
                            deltaYaw,
                            verticalFlatten,
                            alphaInt,
                            meta.anyFlashing,
                            nowMs,
                            animTracker,
                            meta.clusterId
                    );

                    // 2) Group label: "Группа (N) 14–38м" or "ИПС гр. (N) ..."
                    String distStr = meta.minDist == meta.maxDist
                            ? (meta.minDist + "м")
                            : (meta.minDist + "–" + meta.maxDist + "м");
                    String groupTag = (meta.allDistant ? "ИПС гр. (" : "Группа (") + members.size() + ") " + distStr;
                    int tagW = font.width(groupTag);
                    graphics.text(font, groupTag, mx - tagW / 2, my - 1, textColor, true);

                    // 3) Group directional arrow
                    drawVectorArrow(graphics, mx, my + 12.0f, deltaYaw, sculkAccent, quality);
                }
            }
        } else {
            animTracker.clearEmpty();
        }

        pose.popMatrix();
    }

    private static List<List<TargetCandidate>> clusterCandidates(List<TargetCandidate> input, float thresholdDeg) {
        List<TargetCandidate> sorted = new ArrayList<>(input);
        sorted.sort(Comparator.comparingDouble(c -> c.bearing));

        List<List<TargetCandidate>> groups = new ArrayList<>();
        for (TargetCandidate c : sorted) {
            if (groups.isEmpty()) {
                List<TargetCandidate> first = new ArrayList<>();
                first.add(c);
                groups.add(first);
                continue;
            }
            List<TargetCandidate> lastGroup = groups.get(groups.size() - 1);
            TargetCandidate seed = lastGroup.get(0);
            if (Math.abs(SoundTrackerManager.shortestSignedAngle(c.bearing, seed.bearing)) <= thresholdDeg) {
                lastGroup.add(c);
            } else {
                List<TargetCandidate> next = new ArrayList<>();
                next.add(c);
                groups.add(next);
            }
        }

        if (groups.size() > 1) {
            List<TargetCandidate> firstGroup = groups.get(0);
            List<TargetCandidate> lastGroup = groups.get(groups.size() - 1);
            float firstSeed = firstGroup.get(0).bearing;
            float lastSeed = lastGroup.get(0).bearing;
            float firstTail = firstGroup.get(firstGroup.size() - 1).bearing;
            float lastTail = lastGroup.get(lastGroup.size() - 1).bearing;
            if (Math.abs(SoundTrackerManager.shortestSignedAngle(firstSeed, lastSeed)) <= thresholdDeg
                    && Math.abs(SoundTrackerManager.shortestSignedAngle(firstTail, lastTail)) <= thresholdDeg * 1.5f) {
                List<TargetCandidate> merged = new ArrayList<>(lastGroup);
                merged.addAll(firstGroup);
                groups.set(0, merged);
                groups.remove(groups.size() - 1);
            }
        }

        return groups;
    }

    private static float computeFovAlpha(float absDelta, float effectiveFov, boolean occlusionEnabled) {
        if (!occlusionEnabled) {
            return 1.0f;
        }
        float halfFov = effectiveFov * 0.5f;
        float fadeInner = halfFov - 3.0f;
        float fadeOuter = halfFov + 3.0f;
        if (absDelta <= fadeInner) return 0.0f;
        if (absDelta >= fadeOuter) return 1.0f;
        return (absDelta - fadeInner) / 6.0f;
    }

    private static ClusterMeta buildClusterMeta(List<TargetCandidate> members) {
        double sinSum = 0.0;
        double cosSum = 0.0;
        int minDist = Integer.MAX_VALUE;
        int maxDist = 0;
        float maxDecay = 0.0f;
        boolean anyFlashing = false;
        boolean allDistant = true;
        List<String> ids = new ArrayList<>(members.size());

        for (TargetCandidate m : members) {
            double rad = Math.toRadians(m.bearing);
            sinSum += Math.sin(rad);
            cosSum += Math.cos(rad);
            int rd = (int) Math.round(m.distance);
            if (rd < minDist) minDist = rd;
            if (rd > maxDist) maxDist = rd;
            if (m.decayAlpha > maxDecay) maxDecay = m.decayAlpha;
            if (m.flashing) anyFlashing = true;
            if (!m.isDistant) allDistant = false;
            ids.add(m.id);
        }

        ids.sort(String::compareTo);
        String clusterId = members.size() == 1
                ? "single:" + ids.get(0)
                : "grp:" + String.join("|", ids);

        float centroidBearing = SoundTrackerManager.normalize360(
                (float) Math.toDegrees(Math.atan2(sinSum, cosSum))
        );
        return new ClusterMeta(clusterId, centroidBearing, minDist, maxDist, maxDecay, anyFlashing, allDistant);
    }

    private static void syncClusterAnimations(
            List<List<TargetCandidate>> groups,
            List<ClusterMeta> metas,
            AnimationTrackerState tracker,
            long nowMs
    ) {
        Map<String, MemberTrackState> nextStates = new HashMap<>();

        for (int gi = 0; gi < groups.size(); gi++) {
            List<TargetCandidate> members = groups.get(gi);
            ClusterMeta meta = metas.get(gi);

            if (members.size() == 1) {
                TargetCandidate single = members.get(0);
                nextStates.put(single.id, new MemberTrackState(single.bearing, false, 1));
                continue;
            }

            int maxPrevGroupSize = 0;
            int existingMembersFound = 0;
            List<TargetCandidate> newlyJoined = new ArrayList<>();

            for (TargetCandidate member : members) {
                MemberTrackState prev = tracker.prevMemberState.get(member.id);
                if (prev != null && prev.inGroup) {
                    existingMembersFound++;
                    if (prev.groupSize > maxPrevGroupSize) {
                        maxPrevGroupSize = prev.groupSize;
                    }
                } else if (tracker.initialized) {
                    newlyJoined.add(member);
                }
                nextStates.put(member.id, new MemberTrackState(member.bearing, true, members.size()));
            }

            if (tracker.initialized && !newlyJoined.isEmpty()) {
                float[] movedDistances = new float[newlyJoined.size()];
                float maxMoved = 0.0f;
                for (int i = 0; i < newlyJoined.size(); i++) {
                    TargetCandidate m = newlyJoined.get(i);
                    MemberTrackState prev = tracker.prevMemberState.get(m.id);
                    float moved = prev != null
                            ? Math.abs(SoundTrackerManager.shortestSignedAngle(m.bearing, prev.bearing))
                            : 999.0f;
                    movedDistances[i] = moved;
                    if (moved > maxMoved) {
                        maxMoved = moved;
                    }
                }

                if (existingMembersFound > 0 && maxPrevGroupSize >= 2 && maxPrevGroupSize != members.size()) {
                    tracker.formationShifts.put(meta.clusterId,
                            new FormationShiftAnim(maxPrevGroupSize, nowMs, FORMATION_SHIFT_DURATION_MS));
                } else if (existingMembersFound == 0 && newlyJoined.size() >= 2 && maxMoved > 0.03f) {
                    tracker.formationShifts.put(meta.clusterId,
                            new FormationShiftAnim(1, nowMs, FORMATION_SHIFT_DURATION_MS));
                }

                for (int i = 0; i < newlyJoined.size(); i++) {
                    TargetCandidate m = newlyJoined.get(i);
                    float moved = movedDistances[i];
                    if (existingMembersFound == 0 && newlyJoined.size() >= 2 && maxMoved > 0.03f && moved < maxMoved * 0.25f) {
                        continue;
                    }

                    MemberTrackState prev = tracker.prevMemberState.get(m.id);
                    float refBearing = prev != null ? prev.bearing : m.bearing;
                    float signedOffset = SoundTrackerManager.shortestSignedAngle(refBearing, meta.centroidBearing);
                    int entrySign;
                    if (Math.abs(signedOffset) > 0.05f) {
                        entrySign = signedOffset >= 0.0f ? 1 : -1;
                    } else {
                        entrySign = (m.id.hashCode() & 1) == 0 ? 1 : -1;
                    }

                    tracker.mergeAnims.put(m.id, new MergeAnimEntry(
                            m.id,
                            entrySign,
                            nowMs,
                            MERGE_ANIM_DURATION_MS,
                            m.accentColor
                    ));
                }
            }
        }

        Iterator<Map.Entry<String, MergeAnimEntry>> mergeIt = tracker.mergeAnims.entrySet().iterator();
        while (mergeIt.hasNext()) {
            Map.Entry<String, MergeAnimEntry> entry = mergeIt.next();
            MergeAnimEntry anim = entry.getValue();
            MemberTrackState st = nextStates.get(entry.getKey());
            if (nowMs - anim.startTimeMs >= anim.durationMs || st == null || !st.inGroup) {
                mergeIt.remove();
            }
        }

        tracker.formationShifts.entrySet().removeIf(e -> nowMs - e.getValue().startTimeMs >= e.getValue().durationMs);
        tracker.initialized = true;
        tracker.prevMemberState = nextStates;
    }

    private static float easeOutCubic(float t) {
        float c = Math.max(0.0f, Math.min(1.0f, t));
        float inv = 1.0f - c;
        return 1.0f - inv * inv * inv;
    }

    private static List<SlotPos> getClusterSlotPositions(int count) {
        List<SlotPos> slots = new ArrayList<>();
        if (count <= 1) {
            slots.add(new SlotPos(0.0f, 0.0f, 10));
            return slots;
        }
        if (count == 2) {
            slots.add(new SlotPos(-5.2f, 0.0f, 8));
            slots.add(new SlotPos(5.2f, 0.0f, 8));
            return slots;
        }
        if (count == 3) {
            for (int i = 0; i < 3; i++) {
                double rad = Math.toRadians(-90.0 + i * 120.0);
                slots.add(new SlotPos((float) (Math.cos(rad) * 5.6), (float) (Math.sin(rad) * 5.2), 7));
            }
            return slots;
        }
        if (count == 4) {
            for (int i = 0; i < 4; i++) {
                double rad = Math.toRadians(-45.0 + i * 90.0);
                slots.add(new SlotPos((float) (Math.cos(rad) * 6.0), (float) (Math.sin(rad) * 5.8), 7));
            }
            return slots;
        }
        if (count == 5) {
            for (int i = 0; i < 5; i++) {
                double rad = Math.toRadians(-90.0 + i * 72.0);
                slots.add(new SlotPos((float) (Math.cos(rad) * 6.8), (float) (Math.sin(rad) * 6.5), 6));
            }
            return slots;
        }

        for (int i = 0; i < 5; i++) {
            double rad = Math.toRadians(-90.0 + i * 72.0);
            slots.add(new SlotPos((float) (Math.cos(rad) * 7.6), (float) (Math.sin(rad) * 7.2), 6));
        }
        slots.add(new SlotPos(0.0f, 0.0f, 6));
        return slots;
    }

    private static List<SlotPos> getTangentOrderedSlots(int count, float normTx, float normTy) {
        List<SlotPos> base = getClusterSlotPositions(count);
        if (count <= 1) {
            return base;
        }
        Comparator<SlotPos> projCmp = Comparator.comparingDouble(s -> s.x * normTx + s.y * normTy);
        if (count >= 6) {
            List<SlotPos> outer = new ArrayList<>(base.subList(0, 5));
            outer.sort(projCmp);
            outer.add(base.get(5));
            return outer;
        }
        List<SlotPos> sorted = new ArrayList<>(base);
        sorted.sort(projCmp);
        return sorted;
    }

    /**
     * Draws dynamic Sculk-palette silhouette heads representing 2, 3, 4, 5, 6 (5+1), or 7+ players,
     * animating any newly arrived head gliding in smoothly from its matching approach side.
     */
    private static void drawGroupHeadCluster(
            GuiGraphicsExtractor graphics,
            Font font,
            int cx,
            int cy,
            List<TargetCandidate> members,
            float centroidBearing,
            float clusterDeltaYaw,
            float verticalFlatten,
            int alphaInt,
            boolean flashing,
            long nowMs,
            AnimationTrackerState animTracker,
            String clusterId
    ) {
        int count = members.size();
        List<TargetCandidate> orderedMembers = new ArrayList<>(members);
        orderedMembers.sort(Comparator.comparingDouble(
                m -> SoundTrackerManager.shortestSignedAngle(m.bearing, centroidBearing)
        ));

        double clusterRad = Math.toRadians(clusterDeltaYaw - 90.0);
        float rawTx = (float) -Math.sin(clusterRad);
        float rawTy = (float) Math.cos(clusterRad) * verticalFlatten;
        float tLen = (float) Math.hypot(rawTx, rawTy);
        if (tLen < 0.0001f) tLen = 1.0f;
        float normTx = rawTx / tLen;
        float normTy = rawTy / tLen;

        List<SlotPos> slots = getTangentOrderedSlots(count, normTx, normTy);

        FormationShiftAnim shiftAnim = animTracker.formationShifts.get(clusterId);
        float shiftEase = 1.0f;
        List<SlotPos> prevSlots = slots;
        if (shiftAnim != null && shiftAnim.prevCount >= 1 && shiftAnim.prevCount != count) {
            float rawT = (float) (nowMs - shiftAnim.startTimeMs) / (float) shiftAnim.durationMs;
            if (rawT < 1.0f) {
                shiftEase = easeOutCubic(rawT);
                prevSlots = getTangentOrderedSlots(shiftAnim.prevCount, normTx, normTy);
            }
        }

        int visibleHeadCount = Math.min(count, 6);
        List<DeferredJoin> deferredJoins = new ArrayList<>();

        for (int i = 0; i < visibleHeadCount; i++) {
            TargetCandidate member = orderedMembers.get(i);
            MergeAnimEntry anim = animTracker.mergeAnims.get(member.id);
            if (anim != null && nowMs - anim.startTimeMs < anim.durationMs) {
                deferredJoins.add(new DeferredJoin(i, anim));
                continue;
            }
            SlotPos target = slots.get(i);
            SlotPos from = prevSlots.get(Math.min(i, prevSlots.size() - 1));
            float x = cx + from.x + (target.x - from.x) * shiftEase;
            float y = cy + from.y + (target.y - from.y) * shiftEase;
            int sz = Math.round(from.size + (target.size - from.size) * shiftEase);
            drawSculkSilhouetteHead(graphics, x, y, sz, alphaInt, flashing, 0, 0.0f);
        }

        for (int i = 6; i < count; i++) {
            TargetCandidate member = orderedMembers.get(i);
            MergeAnimEntry anim = animTracker.mergeAnims.get(member.id);
            if (anim != null && nowMs - anim.startTimeMs < anim.durationMs) {
                deferredJoins.add(new DeferredJoin(5, anim));
            }
        }

        for (DeferredJoin join : deferredJoins) {
            float rawT = Math.max(0.0f, Math.min(1.0f,
                    (float) (nowMs - join.anim.startTimeMs) / (float) join.anim.durationMs));
            float ease = easeOutCubic(rawT);
            SlotPos target = slots.get(join.slotIdx);

            float travelPx = 12.5f * (1.0f - ease);
            float arcLift = (float) Math.sin(rawT * Math.PI) * -2.6f;
            float drawX = cx + target.x + normTx * join.anim.entrySign * travelPx;
            float drawY = cy + target.y + normTy * join.anim.entrySign * travelPx + arcLift;

            int headSize = Math.round(target.size + (10.5f - target.size) * (1.0f - ease));
            float incomingMix = Math.max(0.0f, 1.0f - ease * 1.15f);

            if (rawT < 0.82f) {
                float ghostDist = travelPx + 5.0f * (1.0f - rawT);
                float ghostX = cx + target.x + normTx * join.anim.entrySign * ghostDist;
                float ghostY = cy + target.y + normTy * join.anim.entrySign * ghostDist;
                int ghostAlpha = Math.max(10, Math.round(alphaInt * 0.28f * (1.0f - rawT)));
                drawSculkSilhouetteHead(graphics, ghostX, ghostY, Math.max(4, headSize - 1), ghostAlpha, true, 0, 0.0f);
            }

            drawSculkSilhouetteHead(graphics, drawX, drawY, headSize, alphaInt, true, join.anim.accentColor, incomingMix);

            if (rawT >= 0.58f) {
                float ringT = (rawT - 0.58f) / 0.42f;
                float ringR = 3.2f + ringT * 8.0f;
                int ringAlpha = Math.max(10, Math.round(alphaInt * (1.0f - ringT) * 0.85f));
                int ringColor = (ringAlpha << 24) | 0x0067E8F9;
                int rxCenter = Math.round(cx + target.x);
                int ryCenter = Math.round(cy + target.y);
                int steps = 24;
                for (int s = 0; s < steps; s++) {
                    double a = (s / (double) steps) * Math.PI * 2.0;
                    int px = rxCenter + Math.round((float) Math.cos(a) * ringR);
                    int py = ryCenter + Math.round((float) Math.sin(a) * ringR);
                    graphics.fill(px, py, px + 1, py + 1, ringColor);
                }
            }
        }

        // 7+ players: compact numeric badge overlaid at top-right corner of the 5+1 cluster
        if (count >= 7) {
            String badgeText = String.valueOf(count);
            float badgeBounce = 1.0f;
            for (int i = 6; i < count; i++) {
                MergeAnimEntry anim = animTracker.mergeAnims.get(orderedMembers.get(i).id);
                if (anim != null) {
                    float rawT = (float) (nowMs - anim.startTimeMs) / (float) anim.durationMs;
                    if (rawT > 0.55f && rawT < 1.0f) {
                        badgeBounce = 1.0f + (float) Math.sin(((rawT - 0.55f) / 0.45f) * Math.PI) * 0.28f;
                    }
                }
            }

            int bw = Math.max(9, font.width(badgeText) + 4);
            int bx = cx + 7;
            int by = cy - 11;
            int bgBorder = (alphaInt << 24) | 0x0022D3EE;
            int bgFill = (alphaInt << 24) | 0x0005090E;
            int txtColor = (alphaInt << 24) | 0x0067E8F9;

            Matrix3x2fStack pose = graphics.pose();
            pose.pushMatrix();
            float pivotX = bx + bw * 0.5f;
            float pivotY = by + 4.5f;
            pose.translate(pivotX, pivotY);
            pose.scale(badgeBounce, badgeBounce);
            pose.translate(-pivotX, -pivotY);

            graphics.fill(bx - 1, by - 1, bx + bw + 1, by + 10, bgBorder);
            graphics.fill(bx, by, bx + bw, by + 9, bgFill);
            graphics.text(font, badgeText, bx + 2, by + 1, txtColor, false);
            pose.popMatrix();
        }
    }

    private static void drawSculkSilhouetteHead(
            GuiGraphicsExtractor graphics,
            float centerX,
            float centerY,
            int size,
            int alphaInt,
            boolean flashing,
            int incomingAccentColor,
            float incomingMix
    ) {
        Matrix3x2fStack pose = graphics.pose();
        pose.pushMatrix();
        pose.translate(centerX, centerY);

        int x0 = -size / 2;
        int y0 = -size / 2;
        int rimAlpha = Math.max(40, Math.min(255, alphaInt));
        int fillAlpha = Math.max(30, Math.round(alphaInt * 0.94f));

        int rimColor = (rimAlpha << 24) | (flashing ? 0x0067E8F9 : 0x0022D3EE);
        int fillColor = (fillAlpha << 24) | 0x000A1923;
        int crownColor = (fillAlpha << 24) | 0x00115E6B;
        int visorColor = (alphaInt << 24) | 0x0067E8F9;

        graphics.fill(x0 - 1, y0 - 1, x0 + size + 1, y0 + size + 1, rimColor);
        graphics.fill(x0, y0, x0 + size, y0 + size, fillColor);
        graphics.fill(x0, y0, x0 + size, y0 + Math.max(1, size / 3), crownColor);

        if (incomingAccentColor != 0 && incomingMix > 0.02f) {
            int tintAlpha = Math.max(8, Math.min(255, Math.round(alphaInt * incomingMix * 0.72f)));
            int tintColor = (tintAlpha << 24) | (incomingAccentColor & 0x00FFFFFF);
            graphics.fill(x0, y0, x0 + size, y0 + size, tintColor);
        }

        int eyeY = y0 + Math.max(2, size / 2);
        graphics.fill(x0 + 1, eyeY, x0 + 2, eyeY + 1, visorColor);
        graphics.fill(x0 + size - 2, eyeY, x0 + size - 1, eyeY + 1, visorColor);

        pose.popMatrix();
    }

    private static String[] getLabels(String locale) {
        return switch (locale) {
            case "en" -> EN_CARDINALS;
            case "dual" -> DUAL_CARDINALS;
            default -> RU_CARDINALS;
        };
    }

    private static AbstractClientPlayer findClientPlayer(Minecraft client, TrackedPlayer entry) {
        if (client.level == null) {
            return null;
        }
        for (AbstractClientPlayer p : client.level.players()) {
            if (p.getUUID().equals(entry.uuid)) {
                return p;
            }
        }
        return null;
    }

    private static void drawDemoHead(
            GuiGraphicsExtractor graphics,
            int cx,
            int topY,
            int size,
            int skinColor,
            int hairColor,
            int alphaInt
    ) {
        int x0 = cx - size / 2;
        int border = (Math.max(20, alphaInt) << 24) | 0x0005090E;
        graphics.fill(x0 - 1, topY - 1, x0 + size + 1, topY + size + 1, border);
        graphics.fill(x0, topY, x0 + size, topY + size, skinColor);
        graphics.fill(x0, topY, x0 + size, topY + 3, hairColor);
        int eyeColor = (alphaInt << 24) | 0x000B131B;
        graphics.fill(x0 + 2, topY + 5, x0 + 4, topY + 7, eyeColor);
        graphics.fill(x0 + size - 4, topY + 5, x0 + size - 2, topY + 7, eyeColor);
    }

    private static void drawSculkOrbitalDisc(
            GuiGraphicsExtractor graphics,
            float radius,
            float verticalScale,
            float bgOpacity,
            float cameraBearing,
            boolean flashing,
            String qualityMode
    ) {
        int rx = Math.round(radius);
        int ry = Math.max(8, Math.round(radius * verticalScale));
        boolean isPixel = "pixel".equals(qualityMode);
        boolean isUltra = "ultra".equals(qualityMode);

        // Outer halo
        if (isUltra) {
            drawQualityEllipse(graphics, radius + 5.5f, verticalScale, 0x0922D3EE, "ultra", false);
            drawQualityEllipse(graphics, radius + 4.0f, verticalScale, 0x1614B8A6, "ultra", false);
            drawQualityEllipse(graphics, radius + 2.5f, verticalScale, 0x2622D3EE, "ultra", false);
            drawQualityEllipse(graphics, radius + 1.2f, verticalScale, 0x3A22D3EE, "ultra", false);
        } else if (!isPixel) {
            drawQualityEllipse(graphics, radius + 3.0f, verticalScale, 0x1214B8A6, "standard", false);
            drawQualityEllipse(graphics, radius + 1.5f, verticalScale, 0x2614B8A6, "standard", false);
        }

        // Radial dark obsidian disc fill
        int maxBgAlpha = Math.max(30, Math.min(240, Math.round(bgOpacity * 224.0f)));
        int rowStep = isPixel ? 2 : 1;
        for (int dy = -ry; dy <= ry; dy += rowStep) {
            float normY = (float) dy / (float) ry;
            float radial = Math.abs(normY);
            int rawHalfW = Math.round((float) Math.sqrt(Math.max(0.0f, 1.0f - normY * normY)) * rx);
            int halfW = isPixel ? (Math.round(rawHalfW / 2.0f) * 2) : rawHalfW;
            if (halfW > 0) {
                int r = Math.round(6 + radial * 7);
                int g = Math.round(13 + radial * 18);
                int b = Math.round(20 + radial * 24);
                int fillColor = (maxBgAlpha << 24) | (r << 16) | (g << 8) | b;
                graphics.fill(-halfW, dy, halfW, Math.min(ry + 1, dy + rowStep), fillColor);
            }
        }

        // Inner bevel ring
        drawQualityEllipse(
                graphics,
                radius - 3.0f,
                verticalScale,
                isUltra ? 0x5A14B8A6 : 0x4514B8A6,
                qualityMode,
                false
        );

        // Primary outer ring
        int rimColor = flashing ? 0xF567E8F9 : 0xE222D3EE;
        drawQualityEllipse(graphics, radius, verticalScale, rimColor, qualityMode, true);

        // Rotating 15° & 45° tick marks along the inner ring
        Matrix3x2fStack pose = graphics.pose();
        for (int deg = 0; deg < 360; deg += 15) {
            boolean isNorth = (deg == 0);
            boolean isMajor = (deg % 45 == 0);
            float relDeg = deg - cameraBearing;
            double rad = Math.toRadians(relDeg - 90.0);
            float rMid = radius - (isMajor ? 3.8f : 2.6f);
            float tx = (float) (Math.cos(rad) * rMid);
            float ty = (float) (Math.sin(rad) * rMid * verticalScale);

            int tickColor = isNorth
                    ? 0xF222D3EE
                    : (isMajor ? 0x9ED6CFBE : 0x4567E8F9);

            if (isPixel) {
                int px = Math.round(tx / 2.0f) * 2;
                int py = Math.round(ty / 2.0f) * 2;
                int sz = isMajor ? 2 : 1;
                graphics.fill(px - sz, py - sz, px + sz, py + sz, tickColor);
            } else {
                pose.pushMatrix();
                pose.translate(tx, ty);
                pose.scale(1.0f, Math.max(0.32f, verticalScale));
                pose.rotate((float) Math.toRadians(relDeg));
                int halfLen = isMajor ? 3 : 2;
                if (isUltra) {
                    int feather = (0x38 << 24) | (tickColor & 0x00FFFFFF);
                    graphics.fill(-2, -halfLen, 2, halfLen, feather);
                }
                graphics.fill(-1, -halfLen, 1, halfLen, tickColor);
                pose.popMatrix();
            }
        }
    }

    private static void drawQualityEllipse(
            GuiGraphicsExtractor graphics,
            float radius,
            float verticalScale,
            int argbColor,
            String qualityMode,
            boolean primaryRing
    ) {
        if ("pixel".equals(qualityMode)) {
            float rx = radius;
            float ry = Math.max(6.0f, radius * verticalScale);
            int steps = primaryRing ? 52 : 40;
            int blockSize = primaryRing ? 2 : 2;
            for (int i = 0; i < steps; i++) {
                double a = (i / (double) steps) * Math.PI * 2.0;
                int px = Math.round((float) (Math.cos(a) * rx) / 2.0f) * 2;
                int py = Math.round((float) (Math.sin(a) * ry) / 2.0f) * 2;
                graphics.fill(px, py, px + blockSize, py + blockSize, argbColor);
            }
            return;
        }

        if ("ultra".equals(qualityMode)) {
            int steps = primaryRing ? 280 : 180;
            if (primaryRing) {
                int a = (argbColor >>> 24) & 0xFF;
                int rgb = argbColor & 0x00FFFFFF;
                int softHalo = (Math.max(12, a / 4) << 24) | rgb;
                drawThinEllipse(graphics, radius - 0.55f, verticalScale, softHalo, steps);
                drawThinEllipse(graphics, radius + 0.55f, verticalScale, softHalo, steps);
            }
            drawThinEllipse(graphics, radius, verticalScale, argbColor, steps);
            return;
        }

        drawThinEllipse(graphics, radius, verticalScale, argbColor, primaryRing ? 144 : 108);
    }

    private static void drawThinEllipse(
            GuiGraphicsExtractor graphics,
            float radius,
            float verticalScale,
            int argbColor,
            int steps
    ) {
        float rx = radius;
        float ry = Math.max(6.0f, radius * verticalScale);
        for (int i = 0; i < steps; i++) {
            double a = (i / (double) steps) * Math.PI * 2.0;
            int px = Math.round((float) Math.cos(a) * rx);
            int py = Math.round((float) Math.sin(a) * ry);
            graphics.fill(px, py, px + 1, py + 1, argbColor);
        }
    }

    /**
     * Draws a chevron directional arrowhead matching Pixel / Standard / Ultra quality modes.
     */
    private static void drawVectorArrow(
            GuiGraphicsExtractor graphics,
            float cx,
            float cy,
            float angleDeg,
            int argbColor,
            String qualityMode
    ) {
        Matrix3x2fStack pose = graphics.pose();
        pose.pushMatrix();
        pose.translate(cx, cy);
        pose.rotate((float) Math.toRadians(angleDeg));

        if ("pixel".equals(qualityMode)) {
            graphics.fill(-1, -4, 1, -2, argbColor);
            graphics.fill(-3, -2, 3, 0, argbColor);
            graphics.fill(-4, 0, -2, 2, argbColor);
            graphics.fill(2, 0, 4, 2, argbColor);
            pose.popMatrix();
            return;
        }

        if ("ultra".equals(qualityMode)) {
            int alpha = (argbColor >>> 24) & 0xFF;
            int rgb = argbColor & 0x00FFFFFF;
            int glow = (Math.max(14, alpha / 4) << 24) | rgb;
            graphics.fill(-2, -6, 2, -2, glow);
            graphics.fill(-4, -2, 4, 2, glow);
            graphics.fill(-5, 1, 5, 4, glow);
        }

        graphics.fill(-1, -5, 1, -3, argbColor);
        graphics.fill(-1, -3, 1, -1, argbColor);
        graphics.fill(-2, -2, 2, 0, argbColor);
        graphics.fill(-3, 0, 3, 2, argbColor);
        graphics.fill(-4, 1, -1, 3, argbColor);
        graphics.fill(1, 1, 4, 3, argbColor);
        graphics.fill(-4, 3, -2, 4, argbColor);
        graphics.fill(2, 3, 4, 4, argbColor);

        pose.popMatrix();
    }

    public static void drawScreenFocusVignette(GuiGraphicsExtractor graphics, int width, int height, float strength) {
        if (strength <= 0.005f || width <= 0 || height <= 0) {
            return;
        }
        int bands = 7;
        int maxEdgeX = Math.max(12, Math.round(width * 0.085f));
        int maxEdgeY = Math.max(10, Math.round(height * 0.11f));

        for (int i = 0; i < bands; i++) {
            float t = 1.0f - (float) i / (float) bands;
            int alpha = Math.round(strength * t * t * 62.0f);
            if (alpha <= 0) continue;
            int color = (alpha << 24) | 0x00072E3B;

            int stripX = Math.max(2, maxEdgeX * (bands - i) / bands);
            int stripY = Math.max(2, maxEdgeY * (bands - i) / bands);

            graphics.fill(0, 0, width, stripY, color);
            graphics.fill(0, height - stripY, width, height, color);
            graphics.fill(0, stripY, stripX, height - stripY, color);
            graphics.fill(width - stripX, stripY, width, height - stripY, color);
        }

        int rimAlpha = Math.round(strength * 72.0f);
        if (rimAlpha > 0) {
            int rim = (rimAlpha << 24) | 0x0022D3EE;
            graphics.fill(0, 0, width, 1, rim);
            graphics.fill(0, height - 1, width, height, rim);
            graphics.fill(0, 0, 1, height, rim);
            graphics.fill(width - 1, 0, width, height, rim);
        }
    }

    public record PreviewApproachAnim(
            float startBearing,
            float endBearing,
            long startTimeMs,
            long durationMs,
            int lastDirSign
    ) {
    }

    private record DemoTarget(String name, float bearing, int distance, int color, int hairColor) {
    }

    private record TargetCandidate(
            String id,
            String name,
            float bearing,
            double distance,
            int accentColor,
            int hairColor,
            float decayAlpha,
            boolean flashing,
            boolean isDistant,
            TrackedPlayer tracked
    ) {
    }

    private record ClusterMeta(
            String clusterId,
            float centroidBearing,
            int minDist,
            int maxDist,
            float maxDecay,
            boolean anyFlashing,
            boolean allDistant
    ) {
    }

    private record SlotPos(float x, float y, int size) {
    }

    private record MemberTrackState(float bearing, boolean inGroup, int groupSize) {
    }

    private record MergeAnimEntry(String id, int entrySign, long startTimeMs, long durationMs, int accentColor) {
    }

    private record FormationShiftAnim(int prevCount, long startTimeMs, long durationMs) {
    }

    private record DeferredJoin(int slotIdx, MergeAnimEntry anim) {
    }

    private static final class AnimationTrackerState {
        boolean initialized = false;
        Map<String, MemberTrackState> prevMemberState = new HashMap<>();
        final Map<String, MergeAnimEntry> mergeAnims = new HashMap<>();
        final Map<String, FormationShiftAnim> formationShifts = new HashMap<>();

        void clearEmpty() {
            initialized = true;
            prevMemberState.clear();
            mergeAnims.clear();
            formationShifts.clear();
        }

        void reset() {
            initialized = false;
            prevMemberState.clear();
            mergeAnims.clear();
            formationShifts.clear();
        }
    }
}
