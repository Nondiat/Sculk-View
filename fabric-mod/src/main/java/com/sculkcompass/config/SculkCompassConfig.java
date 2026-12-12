package com.sculkcompass.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

public class SculkCompassConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path CONFIG_PATH =
            FabricLoader.getInstance().getConfigDir().resolve("sculkcompass.json");

    private static SculkCompassConfig instance;

    public boolean enabled = true;
    /** "ru" (С/В/Ю/З), "en" (N/E/S/W), or "dual" (С·N) */
    public String cardinalLocale = "ru";
    public boolean autoFov = true;
    public float manualFov = 85.0f;

    /** Whether compass 3D tilt reacts dynamically to camera pitch */
    public boolean dynamicTilt = true;
    /** Base / manual 3D ring tilt in degrees (clamped 50..65) */
    public float tiltDegrees = 56.0f;
    /** Default HUD scale (1.3x) */
    public float scale = 1.3f;
    /** Vertical offset above hotbar in GUI pixels */
    public int offsetY = 44;
    public float bgOpacity = 0.80f;
    /** Separate North-ring arrow opacity (0.0..1.0) */
    public float northArrowOpacity = 0.90f;

    /** Initial flash duration in ms (300..1000) */
    public int flashDurationMs = 750;
    public double hearingRadius = 44.0;
    public double resetDistance = 50.0;
    public int retentionMinutes = 10;
    public int initialSolidBufferSeconds = 90;
    public int repeatSolidBonusSeconds = 75;
    public boolean fovOcclusionEnabled = true;

    /** Directional Sculk sensor audio cue (15-20% default) */
    public boolean sculkSoundEnabled = true;
    public float sculkSoundVolume = 0.18f;

    public static SculkCompassConfig get() {
        if (instance == null) {
            instance = load();
        }
        return instance;
    }

    public static SculkCompassConfig load() {
        if (Files.exists(CONFIG_PATH)) {
            try {
                String json = Files.readString(CONFIG_PATH);
                SculkCompassConfig loaded = GSON.fromJson(json, SculkCompassConfig.class);
                if (loaded != null) {
                    loaded.clampValues();
                    return loaded;
                }
            } catch (Exception ignored) {
                // Fall back to defaults on corrupted config
            }
        }
        SculkCompassConfig def = new SculkCompassConfig();
        def.save();
        return def;
    }

    public void resetDefaults() {
        this.enabled = true;
        this.cardinalLocale = "ru";
        this.autoFov = true;
        this.manualFov = 85.0f;
        this.dynamicTilt = true;
        this.tiltDegrees = 56.0f;
        this.scale = 1.3f;
        this.offsetY = 44;
        this.bgOpacity = 0.80f;
        this.northArrowOpacity = 0.90f;
        this.flashDurationMs = 750;
        this.hearingRadius = 44.0;
        this.resetDistance = 50.0;
        this.retentionMinutes = 10;
        this.initialSolidBufferSeconds = 90;
        this.repeatSolidBonusSeconds = 75;
        this.fovOcclusionEnabled = true;
        this.sculkSoundEnabled = true;
        this.sculkSoundVolume = 0.18f;
    }

    public void cycleLocale() {
        if ("ru".equals(cardinalLocale)) {
            cardinalLocale = "en";
        } else if ("en".equals(cardinalLocale)) {
            cardinalLocale = "dual";
        } else {
            cardinalLocale = "ru";
        }
    }

    public String getLocaleDisplay() {
        return switch (cardinalLocale) {
            case "en" -> "N/E/S/W";
            case "dual" -> "С·N";
            default -> "С/В/Ю/З";
        };
    }

    /**
     * Computes effective 3D tilt angle:
     * - Manual mode: fixed tiltDegrees (50..65).
     * - Dynamic mode:
     *   - Looking up at -10 deg or higher (pitch <= -10): capped at maximum 65 deg.
     *   - Horizon (0 deg): tiltDegrees (default 56 deg).
     *   - Looking down (0..+75 deg): flattens smoothly down to 30 deg.
     */
    public float computeEffectiveTiltDeg(float cameraPitchDeg) {
        float base = Math.max(50.0f, Math.min(65.0f, this.tiltDegrees));
        if (!this.dynamicTilt) {
            return base;
        }
        if (cameraPitchDeg <= -10.0f) {
            return 65.0f;
        }
        if (cameraPitchDeg < 0.0f) {
            float t = -cameraPitchDeg / 10.0f;
            return base + t * (65.0f - base);
        }
        float t = Math.min(1.0f, cameraPitchDeg / 75.0f);
        return base - t * (base - 30.0f);
    }

    public void clampValues() {
        if (!"ru".equals(cardinalLocale) && !"en".equals(cardinalLocale) && !"dual".equals(cardinalLocale)) {
            cardinalLocale = "ru";
        }
        tiltDegrees = Math.max(50.0f, Math.min(65.0f, tiltDegrees));
        scale = Math.max(0.75f, Math.min(1.6f, scale));
        manualFov = Math.max(50.0f, Math.min(120.0f, manualFov));
        flashDurationMs = Math.max(300, Math.min(1000, flashDurationMs));
        hearingRadius = Math.max(16.0, Math.min(64.0, hearingRadius));
        resetDistance = Math.max(30.0, Math.min(80.0, resetDistance));
        retentionMinutes = Math.max(1, Math.min(15, retentionMinutes));
        bgOpacity = Math.max(0.25f, Math.min(0.95f, bgOpacity));
        northArrowOpacity = Math.max(0.0f, Math.min(1.0f, northArrowOpacity));
        sculkSoundVolume = Math.max(0.05f, Math.min(0.40f, sculkSoundVolume));
        offsetY = Math.max(12, Math.min(90, offsetY));
    }

    public void save() {
        clampValues();
        try {
            Files.createDirectories(CONFIG_PATH.getParent());
            Files.writeString(CONFIG_PATH, GSON.toJson(this));
        } catch (IOException ignored) {
        }
    }
}
