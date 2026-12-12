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
    public boolean russianCardinals = true;
    public boolean autoFov = true;
    public float manualFov = 85.0f;

    /** 3D ring tilt in degrees (clamped 50..65) */
    public float tiltDegrees = 56.0f;
    /** Default HUD scale (1.3x) */
    public float scale = 1.3f;
    /** Vertical offset above hotbar in GUI pixels */
    public int offsetY = 44;
    public float bgOpacity = 0.80f;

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

    public void clampValues() {
        tiltDegrees = Math.max(50.0f, Math.min(65.0f, tiltDegrees));
        scale = Math.max(0.75f, Math.min(1.6f, scale));
        manualFov = Math.max(50.0f, Math.min(120.0f, manualFov));
        flashDurationMs = Math.max(300, Math.min(1000, flashDurationMs));
        hearingRadius = Math.max(16.0, Math.min(64.0, hearingRadius));
        resetDistance = Math.max(30.0, Math.min(80.0, resetDistance));
        retentionMinutes = Math.max(1, Math.min(15, retentionMinutes));
        bgOpacity = Math.max(0.25f, Math.min(0.95f, bgOpacity));
        sculkSoundVolume = Math.max(0.05f, Math.min(0.40f, sculkSoundVolume));
        offsetY = Math.max(20, Math.min(90, offsetY));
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
