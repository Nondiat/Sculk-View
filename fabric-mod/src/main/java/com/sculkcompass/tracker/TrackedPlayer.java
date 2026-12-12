package com.sculkcompass.tracker;

import java.util.UUID;

public class TrackedPlayer {
    public final UUID uuid;
    public String name;
    public double lastX;
    public double lastZ;

    public long detectedAtMs;
    public long flashUntilMs;
    public long solidUntilMs;
    public long expiresAtMs;

    /** Smoothly animated visibility [0..1] for FOV fade */
    public float fovAlpha = 1.0f;

    public TrackedPlayer(UUID uuid, String name, double lastX, double lastZ) {
        this.uuid = uuid;
        this.name = name;
        this.lastX = lastX;
        this.lastZ = lastZ;
    }
}
