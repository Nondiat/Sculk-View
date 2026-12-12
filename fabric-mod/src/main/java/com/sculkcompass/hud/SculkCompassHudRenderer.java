package com.sculkcompass.hud;

import com.sculkcompass.config.SculkCompassConfig;
import com.sculkcompass.tracker.SoundTrackerManager;
import com.sculkcompass.tracker.TrackedPlayer;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.PlayerFaceRenderer;
import net.minecraft.client.player.AbstractClientPlayer;
import org.joml.Matrix3x2fStack;

public final class SculkCompassHudRenderer {
    private static final String[] RU_CARDINALS = {"С", "СВ", "В", "ЮВ", "Ю", "ЮЗ", "З", "СЗ"};
    private static final String[] EN_CARDINALS = {"N", "NE", "E", "SE", "S", "SW", "W", "NW"};

    private SculkCompassHudRenderer() {
    }

    public static void render(GuiGraphicsExtractor graphics, DeltaTracker deltaTracker) {
        Minecraft client = Minecraft.getInstance();
        if (client.player == null || client.level == null || client.options.hideGui) {
            return;
        }

        SculkCompassConfig cfg = SculkCompassConfig.get();
        if (!cfg.enabled) {
            return;
        }

        float cameraBearing = SoundTrackerManager.minecraftYawToCompassBearing(
                client.gameRenderer.getMainCamera().yRot()
        );
        SoundTrackerManager.updateFrameAlphas(client, cameraBearing);

        int screenW = client.getWindow().getGuiScaledWidth();
        int screenH = client.getWindow().getGuiScaledHeight();
        float centerX = screenW * 0.5f;
        float centerY = screenH - 58.0f - cfg.offsetY;

        float tiltRad = (float) Math.toRadians(cfg.tiltDegrees);
        float verticalFlatten = (float) Math.cos(tiltRad);

        Matrix3x2fStack pose = graphics.pose();
        pose.pushMatrix();
        pose.translate(centerX, centerY);
        pose.scale(cfg.scale, cfg.scale);

        // 1. Inner Sculk ring circle (flat-projected 3D tilted ellipse)
        float innerR = 46.0f;
        drawEllipseFillAndRing(graphics, innerR, verticalFlatten, cfg.bgOpacity);

        // Top cyan guide dot on the inner circle
        int dotY = Math.round(-innerR * verticalFlatten);
        graphics.fill(-2, dotY - 2, 2, dotY + 2, 0xFF22D3EE);

        // 2. Flat 2D center module: forward mini-arrow + direction/degrees
        Font font = client.font;
        String[] labels = cfg.russianCardinals ? RU_CARDINALS : EN_CARDINALS;
        int roundedDeg = Math.round(cameraBearing) % 360;
        String dirLabel = labels[Math.round(cameraBearing / 45.0f) % 8];
        String centerText = dirLabel + " · " + String.format("%03d°", roundedDeg);

        drawTinyArrow(graphics, 0.0f, -8.0f, 0.0f, 0xFF22D3EE);
        int textW = font.width(centerText);
        graphics.text(font, centerText, -textW / 2, -1, 0xFFD6CFBE, true);

        // 3. Cardinal letters OUTSIDE the inner circle
        float cardinalR = 62.0f;
        for (int i = 0; i < 8; i++) {
            float deg = i * 45.0f;
            float relDeg = deg - cameraBearing;
            double rad = Math.toRadians(relDeg - 90.0);
            int cx = Math.round((float) (Math.cos(rad) * cardinalR));
            int cy = Math.round((float) (Math.sin(rad) * cardinalR * verticalFlatten));

            boolean isNorth = (i == 0);
            boolean isPrimary = (i % 2 == 0);
            String label = isNorth ? ("▲" + labels[i]) : labels[i];
            int color = isNorth ? 0xFF22D3EE : (isPrimary ? 0xFFD6CFBE : 0xFF6B8E9B);

            int lw = font.width(label);
            graphics.text(font, label, cx - lw / 2, cy - 4, color, true);
        }

        // 4. Tracked player markers OUTSIDE (no background):
        //    1) Head at top, 2) Plain text "Nick XXm" in middle, 3) Directional arrow below
        long nowMs = System.currentTimeMillis();
        float markerR = 92.0f;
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
                PlayerFaceRenderer.draw(graphics, playerEntity.getSkin(), headX, headY, headSize);
            } else {
                graphics.fill(headX, headY, headX + headSize, headY + headSize, accentColor);
            }

            // 2) Plain text only: "Nick 24м" (no background/box)
            String tag = entry.name + " " + Math.round(dist) + "м";
            int tagW = font.width(tag);
            graphics.text(font, tag, mx - tagW / 2, my - 2, textColor, true);

            // 3) Separate directional arrow below
            drawTinyArrow(graphics, mx, my + 12.0f, deltaYaw, accentColor);
        }

        pose.popMatrix();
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

    private static void drawEllipseFillAndRing(
            GuiGraphicsExtractor graphics,
            float radius,
            float verticalScale,
            float bgOpacity
    ) {
        int bgAlpha = Math.max(30, Math.min(240, Math.round(bgOpacity * 215.0f)));
        int fillColor = (bgAlpha << 24) | 0x00060D14;
        int ringColor = 0x7022D3EE;

        int rx = Math.round(radius);
        int ry = Math.max(8, Math.round(radius * verticalScale));

        // Scanline ellipse fill
        for (int dy = -ry; dy <= ry; dy++) {
            float normY = (float) dy / (float) ry;
            int halfW = Math.round((float) Math.sqrt(Math.max(0.0f, 1.0f - normY * normY)) * rx);
            if (halfW > 0) {
                graphics.fill(-halfW, dy, halfW, dy + 1, fillColor);
            }
        }

        // Crisp ring outline points
        int steps = 64;
        for (int i = 0; i < steps; i++) {
            double a = (i / (double) steps) * Math.PI * 2.0;
            int px = Math.round((float) Math.cos(a) * rx);
            int py = Math.round((float) Math.sin(a) * ry);
            graphics.fill(px - 1, py - 1, px + 1, py + 1, ringColor);
        }
    }

    private static void drawTinyArrow(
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

        // Pixel-sharp upward triangle arrow (rotated by angleDeg)
        graphics.fill(-1, -4, 1, -2, argbColor);
        graphics.fill(-2, -2, 2, 0, argbColor);
        graphics.fill(-3, 0, 3, 2, argbColor);
        graphics.fill(-1, 2, 1, 3, argbColor);

        pose.popMatrix();
    }
}
