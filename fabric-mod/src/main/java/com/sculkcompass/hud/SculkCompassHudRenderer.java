package com.sculkcompass.hud;

import com.sculkcompass.config.SculkCompassConfig;
import com.sculkcompass.tracker.SoundTrackerManager;
import com.sculkcompass.tracker.TrackedPlayer;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.PlayerFaceExtractor;
import net.minecraft.client.player.AbstractClientPlayer;
import org.joml.Matrix3x2fStack;

public final class SculkCompassHudRenderer {
    private static final String[] RU_CARDINALS = {"С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"};
    private static final String[] EN_CARDINALS = {"N", "NE", "E", "SE", "S", "SW", "W", "NW"};
    private static final String[] DUAL_CARDINALS = {"С·N", "СВ·NE", "В·E", "ЮВ·SE", "Ю·S", "ЮЗ·SW", "З·W", "СЗ·NW"};

    private static final DemoTarget[] DEMO_TARGETS = {
            new DemoTarget("Alex_PvP", 225.0f, 26, 0xFF22D3EE, 0xFF0E7490),
            new DemoTarget("Steve_Miner", 108.0f, 14, 0xFFF59E0B, 0xFF92400E),
            new DemoTarget("WardenBait", 170.0f, 35, 0xFFF43F5E, 0xFF881337)
    };

    private static float smoothedTiltDeg = 56.0f;
    private static long lastTiltUpdateNanos = 0L;

    private SculkCompassHudRenderer() {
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

        int screenW = client.getWindow().getGuiScaledWidth();
        int screenH = client.getWindow().getGuiScaledHeight();
        float centerX = screenW * 0.5f;
        float centerY = screenH - 58.0f - cfg.offsetY;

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
                false,
                false
        );
    }

    /**
     * Renders a live interactive preview of the compass inside the K-key configuration screen.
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
            boolean demoFlashing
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
                demoFlashing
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
            boolean demoFlashing
    ) {
        float verticalFlatten = (float) Math.cos(Math.toRadians(effectiveTiltDeg));
        long nowMs = System.currentTimeMillis();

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

        // 1. Inner Sculk orbital disc (smooth radial fill + dual glow rim + rotating 15°/45° ticks)
        float innerR = 45.0f;
        drawSculkOrbitalDisc(graphics, innerR, verticalFlatten, cfg.bgOpacity, cameraBearing, anyLiveFlashing);

        // Top cyan guide dot on the inner circle (12 o'clock)
        int dotY = Math.round(-innerR * verticalFlatten);
        graphics.fill(-2, dotY - 2, 2, dotY + 2, 0x3822D3EE);
        graphics.fill(-1, dotY - 1, 1, dotY + 1, 0xFF67E8F9);

        // 2. Dedicated Separate Ring for the North Arrow (controlled by cfg.northArrowOpacity)
        float northArrowR = 54.5f;
        if (cfg.northArrowOpacity > 0.01f) {
            int trackAlpha = Math.max(4, Math.min(70, Math.round(cfg.northArrowOpacity * 40.0f)));
            drawThinEllipse(graphics, northArrowR, verticalFlatten, (trackAlpha << 24) | 0x0022D3EE, 96);

            float northRelDeg = -cameraBearing;
            double northRad = Math.toRadians(northRelDeg - 90.0);
            float nax = (float) (Math.cos(northRad) * northArrowR);
            float nay = (float) (Math.sin(northRad) * northArrowR * verticalFlatten);
            int arrowAlpha = Math.max(8, Math.min(255, Math.round(cfg.northArrowOpacity * 255.0f)));
            drawVectorArrow(graphics, nax, nay, northRelDeg, (arrowAlpha << 24) | 0x0022D3EE);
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

        drawVectorArrow(graphics, 0.0f, -9.0f, 0.0f, 0xFF22D3EE);
        graphics.text(font, dirLabel, startX, -1, 0xFF22D3EE, true);
        graphics.text(font, sep, startX + dirW, -1, 0xFF3E6373, true);
        graphics.text(font, degText, startX + dirW + sepW, -1, 0xFFD6CFBE, true);

        // 5. Tracked player markers OUTSIDE (no background):
        //    1) Head at top, 2) Plain text "Nick XXм" in middle, 3) Vector directional arrow below
        float markerR = 96.0f;
        if (isPreview) {
            if (showDemoMarkers) {
                float effectiveFov = cfg.autoFov && client.options != null
                        ? client.options.fov().get().floatValue()
                        : cfg.manualFov;
                float halfFov = effectiveFov * 0.5f;
                float fadeInner = halfFov - 3.0f;
                float fadeOuter = halfFov + 3.0f;

                for (DemoTarget demo : DEMO_TARGETS) {
                    float deltaYaw = SoundTrackerManager.shortestSignedAngle(demo.bearing, cameraBearing);
                    float absDelta = Math.abs(deltaYaw);
                    float fovAlpha = 1.0f;
                    if (cfg.fovOcclusionEnabled) {
                        if (absDelta <= fadeInner) {
                            fovAlpha = 0.0f;
                        } else if (absDelta >= fadeOuter) {
                            fovAlpha = 1.0f;
                        } else {
                            fovAlpha = (absDelta - fadeInner) / 6.0f;
                        }
                    }
                    if (fovAlpha <= 0.02f) {
                        continue;
                    }

                    float combinedAlpha = fovAlpha;
                    if (demoFlashing) {
                        float pulse = 0.55f + 0.45f * (float) Math.sin((nowMs % 280L) / 280.0 * Math.PI * 2.0);
                        combinedAlpha = Math.min(1.0f, combinedAlpha * pulse);
                    }

                    double rad = Math.toRadians(deltaYaw - 90.0);
                    int mx = Math.round((float) (Math.cos(rad) * markerR));
                    int my = Math.round((float) (Math.sin(rad) * markerR * verticalFlatten));

                    int alphaInt = Math.max(8, Math.min(255, Math.round(combinedAlpha * 255.0f)));
                    int textColor = (alphaInt << 24) | 0x00E6F1F5;
                    int accentColor = (alphaInt << 24) | (demo.color & 0x00FFFFFF);
                    int hairColor = (alphaInt << 24) | (demo.hairColor & 0x00FFFFFF);

                    drawDemoHead(graphics, mx, my - 16, 12, accentColor, hairColor, alphaInt);

                    String tag = demo.name + " " + demo.distance + "м";
                    int tagW = font.width(tag);
                    graphics.text(font, tag, mx - tagW / 2, my - 2, textColor, true);

                    drawVectorArrow(graphics, mx, my + 12.0f, deltaYaw, accentColor);
                }
            }
        } else if (client.player != null) {
            double selfX = client.player.getX();
            double selfZ = client.player.getZ();

            for (TrackedPlayer entry : SoundTrackerManager.getTrackedPlayers()) {
                float decayAlpha = SoundTrackerManager.computeDecayAlpha(entry, nowMs);
                float combinedAlpha = entry.fovAlpha * decayAlpha;
                if (combinedAlpha <= 0.02f) {
                    continue;
                }

                boolean flashing = nowMs < entry.flashUntilMs;
                if (flashing) {
                    float pulse = 0.55f + 0.45f * (float) Math.sin((nowMs % 280L) / 280.0 * Math.PI * 2.0);
                    combinedAlpha = Math.min(1.0f, combinedAlpha * pulse);
                }

                double dx = entry.lastX - selfX;
                double dz = entry.lastZ - selfZ;
                double dist = Math.hypot(dx, dz);
                float bearing = SoundTrackerManager.computeBearing(dx, dz);
                float deltaYaw = SoundTrackerManager.shortestSignedAngle(bearing, cameraBearing);

                double rad = Math.toRadians(deltaYaw - 90.0);
                int mx = Math.round((float) (Math.cos(rad) * markerR));
                int my = Math.round((float) (Math.sin(rad) * markerR * verticalFlatten));

                int alphaInt = Math.max(8, Math.min(255, Math.round(combinedAlpha * 255.0f)));
                int textColor = (alphaInt << 24) | 0x00E6F1F5;
                int accentColor = (alphaInt << 24) | (flashing ? 0x0067E8F9 : 0x0022D3EE);

                // 1) Player head icon at top
                AbstractClientPlayer playerEntity = findClientPlayer(client, entry);
                int headSize = 12;
                int headX = mx - headSize / 2;
                int headY = my - 16;
                if (playerEntity != null) {
                    PlayerFaceExtractor.extractRenderState(graphics, playerEntity.getSkin(), headX, headY, headSize);
                } else {
                    drawDemoHead(graphics, mx, headY, headSize, accentColor, (alphaInt << 24) | 0x000E7490, alphaInt);
                }

                // 2) Plain text only: "Nick 24м" (no background/box)
                String tag = entry.name + " " + Math.round(dist) + "м";
                int tagW = font.width(tag);
                graphics.text(font, tag, mx - tagW / 2, my - 2, textColor, true);

                // 3) Separate directional vector arrow below
                drawVectorArrow(graphics, mx, my + 12.0f, deltaYaw, accentColor);
            }
        }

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
            boolean flashing
    ) {
        int rx = Math.round(radius);
        int ry = Math.max(8, Math.round(radius * verticalScale));

        // Soft outer Sculk halo
        drawThinEllipse(graphics, radius + 3.0f, verticalScale, 0x1214B8A6, 96);
        drawThinEllipse(graphics, radius + 1.5f, verticalScale, 0x2614B8A6, 96);

        // Scanline radial dark obsidian fill
        int maxBgAlpha = Math.max(30, Math.min(240, Math.round(bgOpacity * 224.0f)));
        for (int dy = -ry; dy <= ry; dy++) {
            float normY = (float) dy / (float) ry;
            float radial = Math.abs(normY);
            int halfW = Math.round((float) Math.sqrt(Math.max(0.0f, 1.0f - normY * normY)) * rx);
            if (halfW > 0) {
                int r = Math.round(6 + radial * 7);
                int g = Math.round(13 + radial * 18);
                int b = Math.round(20 + radial * 24);
                int fillColor = (maxBgAlpha << 24) | (r << 16) | (g << 8) | b;
                graphics.fill(-halfW, dy, halfW, dy + 1, fillColor);
            }
        }

        // Subtle inner teal bevel ring
        drawThinEllipse(graphics, radius - 3.0f, verticalScale, 0x4514B8A6, 120);

        // Crisp continuous primary cyan outer ring
        int rimColor = flashing ? 0xEB67E8F9 : 0xD822D3EE;
        drawThinEllipse(graphics, radius, verticalScale, rimColor, 144);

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

            pose.pushMatrix();
            pose.translate(tx, ty);
            pose.scale(1.0f, Math.max(0.32f, verticalScale));
            pose.rotate((float) Math.toRadians(relDeg));
            int halfLen = isMajor ? 3 : 2;
            graphics.fill(-1, -halfLen, 1, halfLen, tickColor);
            pose.popMatrix();
        }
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
     * Draws a crisp tapered chevron vector arrowhead pointing along angleDeg (0° = straight up).
     */
    private static void drawVectorArrow(
            GuiGraphicsExtractor graphics,
            float cx,
            float cy,
            float angleDeg,
            int argbColor
    ) {
        Matrix3x2fStack pose = graphics.pose();
        pose.pushMatrix();
        pose.translate(cx, cy);
        pose.rotate((float) Math.toRadians(angleDeg));

        // Sleek chevron polygon silhouette with V-notch tail (matches SVG points="5,1 9,8.5 5,6.5 1,8.5")
        graphics.fill(-1, -5, 1, -3, argbColor);
        graphics.fill(-1, -3, 1, -1, argbColor);
        graphics.fill(-2, -2, 2, 0, argbColor);
        graphics.fill(-3, 0, 3, 2, argbColor);
        // Split tail wings for the chevron V-notch
        graphics.fill(-4, 1, -1, 3, argbColor);
        graphics.fill(1, 1, 4, 3, argbColor);
        graphics.fill(-4, 3, -2, 4, argbColor);
        graphics.fill(2, 3, 4, 4, argbColor);

        pose.popMatrix();
    }

    private record DemoTarget(String name, float bearing, int distance, int color, int hairColor) {
    }
}
