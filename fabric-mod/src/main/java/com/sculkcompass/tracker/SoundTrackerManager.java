package com.sculkcompass.tracker;

import com.sculkcompass.SculkCompassMod;
import com.sculkcompass.config.SculkCompassConfig;
import com.sculkcompass.sound.SculkFocusAudioManager;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.RandomSource;

import java.util.Collection;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class SoundTrackerManager {
    private static final double PLAYER_SOUND_MATCH_RADIUS_SQ = 3.5 * 3.5;
    private static final long MAX_SOLID_BUFFER_MS = 180_000L;
    private static final float FOV_EDGE_FEATHER_DEG = 6.0f;
    private static final float FADE_DURATION_SEC = 0.25f;
    private static final float FOCUS_ENTER_SEC = 0.28f;
    private static final float FOCUS_EXIT_SEC = 0.34f;
    private static final long FAR_MARKER_FADE_MS = 2000L;

    private static final Map<UUID, TrackedPlayer> TRACKED = new ConcurrentHashMap<>();
    private static long lastFrameNanos = System.nanoTime();

    private static boolean focusActive = false;
    private static boolean wasFocusHeld = false;
    private static boolean focusAnimTarget = false;
    private static float focusAnimFrom = 0.0f;
    private static float focusAnimU = 1.0f;
    private static float focusProgress = 0.0f;
    private static long farFadeStartMs = 0L;

    private SoundTrackerManager() {
    }

    public static Collection<TrackedPlayer> getTrackedPlayers() {
        return TRACKED.values();
    }

    public static void clear() {
        TRACKED.clear();
        focusActive = false;
        wasFocusHeld = false;
        focusAnimTarget = false;
        focusAnimFrom = 0.0f;
        focusAnimU = 1.0f;
        focusProgress = 0.0f;
        farFadeStartMs = 0L;
        SculkFocusAudioManager.stopAll();
    }

    public static boolean isFocusActive() {
        return focusActive;
    }

    public static float getFocusProgress() {
        return focusProgress;
    }

    /**
     * Returns [0..1] opacity for distant (>= resetDistance) markers:
     * 1.0 while focusing, then 2.0s Ease-In (1 - t^3) fade-out upon release.
     */
    public static float getFarMarkerFadeAlpha(long nowMs) {
        if (focusActive) {
            return 1.0f;
        }
        if (farFadeStartMs == 0L) {
            return 0.0f;
        }
        float t = Math.max(0.0f, Math.min(1.0f, (float) (nowMs - farFadeStartMs) / (float) FAR_MARKER_FADE_MS));
        if (t >= 1.0f) {
            farFadeStartMs = 0L;
            return 0.0f;
        }
        return 1.0f - (t * t * t);
    }

    public static void onSoundAt(double x, double y, double z) {
        Minecraft client = Minecraft.getInstance();
        if (client.level == null || client.player == null) {
            return;
        }
        SculkCompassConfig cfg = SculkCompassConfig.get();
        if (!cfg.enabled) {
            return;
        }

        AbstractClientPlayer self = client.player;
        AbstractClientPlayer nearestPlayer = null;
        double bestSoundDistSq = PLAYER_SOUND_MATCH_RADIUS_SQ;

        for (AbstractClientPlayer candidate : client.level.players()) {
            if (candidate.getUUID().equals(self.getUUID()) || candidate.isSpectator()) {
                continue;
            }
            double dx = candidate.getX() - x;
            double dy = candidate.getY() - y;
            double dz = candidate.getZ() - z;
            double dSq = dx * dx + dy * dy + dz * dz;
            if (dSq <= bestSoundDistSq) {
                bestSoundDistSq = dSq;
                nearestPlayer = candidate;
            }
        }

        if (nearestPlayer == null) {
            return;
        }

        double distFromSelf = Math.hypot(
                nearestPlayer.getX() - self.getX(),
                nearestPlayer.getZ() - self.getZ()
        );
        double rangeMultiplier = focusActive ? 3.0 : 1.0;
        double effectiveResetDistance = cfg.resetDistance * rangeMultiplier;
        double effectiveHearingRadius = focusActive ? effectiveResetDistance : cfg.hearingRadius;
        if (distFromSelf > effectiveHearingRadius || distFromSelf >= effectiveResetDistance) {
            return;
        }

        registerOrRefreshDetection(client, self, nearestPlayer, System.currentTimeMillis(), cfg, false);
    }

    private static void registerOrRefreshDetection(
            Minecraft client,
            AbstractClientPlayer self,
            AbstractClientPlayer target,
            long nowMs,
            SculkCompassConfig cfg,
            boolean passiveFocusScan
    ) {
        long nextExpiresAt = nowMs + cfg.retentionMinutes * 60_000L;
        TrackedPlayer existing = TRACKED.get(target.getUUID());
        boolean isBufferActive = existing != null && nowMs < existing.solidUntilMs;

        if (!isBufferActive) {
            // First detection or buffer expired: play directional Sculk click once & flash once
            if (cfg.sculkSoundEnabled) {
                playDirectionalSculkCue(client, self, target.getX(), target.getZ(), cfg.sculkSoundVolume);
                if (focusActive) {
                    SculkFocusAudioManager.playSlowedFocusSculkCueAt(
                            client, self, target.getX(), target.getZ()
                    );
                }
            }

            TrackedPlayer entry = existing != null
                    ? existing
                    : new TrackedPlayer(
                            target.getUUID(),
                            target.getGameProfile().name(),
                            target.getX(),
                            target.getZ()
                    );
            entry.name = target.getGameProfile().name();
            entry.lastX = target.getX();
            entry.lastZ = target.getZ();
            entry.detectedAtMs = existing != null ? existing.detectedAtMs : nowMs;
            entry.flashUntilMs = nowMs + cfg.flashDurationMs;
            entry.solidUntilMs = Math.min(nextExpiresAt, nowMs + cfg.initialSolidBufferSeconds * 1000L);
            entry.expiresAtMs = nextExpiresAt;
            TRACKED.put(target.getUUID(), entry);
        } else {
            // Buffer active: refresh live coords quietly without re-flashing or replaying Sculk audio
            existing.name = target.getGameProfile().name();
            existing.lastX = target.getX();
            existing.lastZ = target.getZ();
            long targetSolid = passiveFocusScan
                    ? Math.max(existing.solidUntilMs, nowMs + cfg.initialSolidBufferSeconds * 1000L)
                    : Math.min(nowMs + MAX_SOLID_BUFFER_MS, existing.solidUntilMs + cfg.repeatSolidBonusSeconds * 1000L);
            existing.solidUntilMs = Math.min(nextExpiresAt, targetSolid);
            existing.expiresAtMs = nextExpiresAt;
        }
    }

    private static void playDirectionalSculkCue(
            Minecraft client,
            AbstractClientPlayer self,
            double targetX,
            double targetZ,
            float volume
    ) {
        double dx = targetX - self.getX();
        double dz = targetZ - self.getZ();
        double len = Math.hypot(dx, dz);
        double offsetX = len > 0.001 ? (dx / len) * 2.0 : 0.0;
        double offsetZ = len > 0.001 ? (dz / len) * 2.0 : 0.0;

        SimpleSoundInstance cue = new SimpleSoundInstance(
                SoundEvents.SCULK_CLICKING,
                SoundSource.PLAYERS,
                volume,
                1.05f,
                RandomSource.create(),
                self.getX() + offsetX,
                self.getEyeY(),
                self.getZ() + offsetZ
        );
        client.getSoundManager().play(cue);
    }

    public static void tick(Minecraft client) {
        if (client.level == null || client.player == null) {
            clear();
            return;
        }

        SculkCompassConfig cfg = SculkCompassConfig.get();
        long nowMs = System.currentTimeMillis();
        AbstractClientPlayer self = client.player;

        boolean inWorldNoGui = client.gui.screen() == null;
        boolean holdingFocus = cfg.enabled
                && cfg.superFocusEnabled
                && inWorldNoGui
                && SculkCompassMod.isSuperFocusKeyDown();

        if (holdingFocus) {
            focusActive = true;
            farFadeStartMs = 0L;
        } else {
            if (wasFocusHeld) {
                farFadeStartMs = nowMs;
            }
            focusActive = false;
        }
        wasFocusHeld = holdingFocus;

        if (inWorldNoGui) {
            SculkFocusAudioManager.update(
                    client,
                    holdingFocus,
                    cfg.sculkSoundEnabled,
                    cfg.superFocusHeartbeatEnabled,
                    false
            );
        }

        // In Super-Concentration mode, sense ALL loaded players within 3x resetDistance (150m default)
        // regardless of whether they make sounds (< resetDistance shows full player, >= resetDistance shows ИПС entity)
        if (holdingFocus) {
            double focusScanRange = cfg.resetDistance * 3.0;
            for (AbstractClientPlayer candidate : client.level.players()) {
                if (candidate.getUUID().equals(self.getUUID()) || candidate.isSpectator()) {
                    continue;
                }
                double distFromSelf = Math.hypot(
                        candidate.getX() - self.getX(),
                        candidate.getZ() - self.getZ()
                );
                if (distFromSelf < focusScanRange) {
                    registerOrRefreshDetection(client, self, candidate, nowMs, cfg, true);
                }
            }
        }

        double allowedResetDistance = (holdingFocus || getFarMarkerFadeAlpha(nowMs) > 0.01f)
                ? cfg.resetDistance * 3.0
                : cfg.resetDistance;

        Iterator<Map.Entry<UUID, TrackedPlayer>> it = TRACKED.entrySet().iterator();
        while (it.hasNext()) {
            TrackedPlayer entry = it.next().getValue();
            if (nowMs >= entry.expiresAtMs) {
                it.remove();
                continue;
            }

            // Refresh live coordinates if player is loaded in client level
            for (AbstractClientPlayer p : client.level.players()) {
                if (p.getUUID().equals(entry.uuid)) {
                    entry.lastX = p.getX();
                    entry.lastZ = p.getZ();
                    entry.name = p.getGameProfile().name();
                    break;
                }
            }

            double dist = Math.hypot(entry.lastX - self.getX(), entry.lastZ - self.getZ());
            if (dist >= allowedResetDistance) {
                it.remove();
            }
        }
    }

    public static void updateFrameAlphas(Minecraft client, float cameraYaw) {
        long nowNanos = System.nanoTime();
        float dtSec = Math.min(0.1f, Math.max(0.0f, (nowNanos - lastFrameNanos) / 1_000_000_000.0f));
        lastFrameNanos = nowNanos;

        if (focusActive != focusAnimTarget) {
            focusAnimTarget = focusActive;
            focusAnimFrom = focusProgress;
            focusAnimU = 0.0f;
        }
        if (focusAnimU < 1.0f) {
            float durationSec = focusAnimTarget ? FOCUS_ENTER_SEC : FOCUS_EXIT_SEC;
            focusAnimU = Math.min(1.0f, focusAnimU + dtSec / durationSec);
            float inv = 1.0f - focusAnimU;
            float easeOut = 1.0f - inv * inv * inv;
            focusProgress = focusAnimTarget
                    ? focusAnimFrom + (1.0f - focusAnimFrom) * easeOut
                    : focusAnimFrom * (1.0f - easeOut);
        }

        SculkCompassConfig cfg = SculkCompassConfig.get();
        float baseFov = cfg.autoFov
                ? client.options.fov().get().floatValue()
                : cfg.manualFov;
        float effectiveFov = baseFov * (1.0f - 0.25f * focusProgress);

        float halfFov = effectiveFov * 0.5f;
        float fadeInner = halfFov - FOV_EDGE_FEATHER_DEG * 0.5f;
        float fadeOuter = halfFov + FOV_EDGE_FEATHER_DEG * 0.5f;

        if (client.player == null) {
            return;
        }
        double selfX = client.player.getX();
        double selfZ = client.player.getZ();

        for (TrackedPlayer entry : TRACKED.values()) {
            float targetFovAlpha = 1.0f;
            if (cfg.fovOcclusionEnabled) {
                float bearing = computeBearing(entry.lastX - selfX, entry.lastZ - selfZ);
                float absDelta = Math.abs(shortestSignedAngle(bearing, cameraYaw));
                if (absDelta <= fadeInner) {
                    targetFovAlpha = 0.0f;
                } else if (absDelta >= fadeOuter) {
                    targetFovAlpha = 1.0f;
                } else {
                    targetFovAlpha = (absDelta - fadeInner) / FOV_EDGE_FEATHER_DEG;
                }
            }

            // Smooth ~0.25s interpolation toward targetFovAlpha
            float maxStep = dtSec / FADE_DURATION_SEC;
            if (entry.fovAlpha < targetFovAlpha) {
                entry.fovAlpha = Math.min(targetFovAlpha, entry.fovAlpha + maxStep);
            } else if (entry.fovAlpha > targetFovAlpha) {
                entry.fovAlpha = Math.max(targetFovAlpha, entry.fovAlpha - maxStep);
            }
        }
    }

    public static float computeDecayAlpha(TrackedPlayer entry, long nowMs) {
        if (nowMs < entry.solidUntilMs) {
            return 1.0f;
        }
        long span = Math.max(1L, entry.expiresAtMs - entry.solidUntilMs);
        long elapsed = nowMs - entry.solidUntilMs;
        return Math.max(0.0f, Math.min(1.0f, 1.0f - (float) elapsed / (float) span));
    }

    /**
     * Minecraft yaw convention converted to compass bearing:
     * 0° = North (-Z), 90° = East (+X), 180° = South (+Z), 270° = West (-X).
     */
    public static float computeBearing(double dx, double dz) {
        double deg = Math.toDegrees(Math.atan2(dx, -dz));
        return normalize360((float) deg);
    }

    /**
     * Converts Minecraft's camera yaw (0° = South/+Z, 90° = West/-X, 180° = North/-Z)
     * into compass bearing (0° = North/-Z, 90° = East/+X).
     */
    public static float minecraftYawToCompassBearing(float mcYaw) {
        return normalize360(mcYaw + 180.0f);
    }

    public static float normalize360(float deg) {
        float mod = deg % 360.0f;
        return mod < 0.0f ? mod + 360.0f : mod;
    }

    public static float shortestSignedAngle(float targetDeg, float cameraDeg) {
        float diff = normalize360(targetDeg - cameraDeg);
        if (diff > 180.0f) {
            diff -= 360.0f;
        }
        return diff;
    }
}
