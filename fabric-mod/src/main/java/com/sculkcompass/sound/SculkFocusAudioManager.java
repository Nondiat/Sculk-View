package com.sculkcompass.sound;

import net.minecraft.client.Minecraft;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.resources.sounds.AbstractSoundInstance;
import net.minecraft.client.resources.sounds.AbstractTickableSoundInstance;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.client.resources.sounds.SoundInstance;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.util.RandomSource;

import java.util.concurrent.ThreadLocalRandom;

/**
 * Coordinates the 3 audio layers of Super-Concentration mode:
 * 1) Quiet (10% volume) slowed Sculk Sensor chime (pitch = 0.50f) on entry & new detections.
 * 2) Seamless continuous Beacon ambient aura loop (pitch = 1.38f, ~3% perceptual loudness).
 * 3) Randomized 4-variant Warden heartbeat with warm subterranean cavern reverb (~2.15s cadence).
 */
public final class SculkFocusAudioManager {
    private static final float AMBIENT_TARGET_VOLUME = 0.12f;
    private static final float AMBIENT_PITCH = 1.38f;
    private static final float HEARTBEAT_VOLUME = 0.42f;
    private static final long HEARTBEAT_INTERVAL_MS = 2150L;

    private static final SoundEvent[] HEARTBEAT_SOUNDS = {
            SculkSoundEvents.FOCUS_WARDEN_HEARTBEAT_1,
            SculkSoundEvents.FOCUS_WARDEN_HEARTBEAT_2,
            SculkSoundEvents.FOCUS_WARDEN_HEARTBEAT_3,
            SculkSoundEvents.FOCUS_WARDEN_HEARTBEAT_4
    };
    private static final float[] HEARTBEAT_PITCHES = {0.62f, 0.64f, 0.61f, 0.60f};

    private static FocusBeaconAmbientSound activeAmbient;
    private static boolean wasActive = false;
    private static long lastHeartbeatMs = 0L;
    private static int lastHeartbeatIndex = -1;

    private SculkFocusAudioManager() {
    }

    public static void update(
            Minecraft client,
            boolean active,
            boolean sculkCueEnabled,
            boolean heartbeatEnabled,
            boolean uiPreviewContext
    ) {
        if (client == null || client.getSoundManager() == null) {
            return;
        }

        if (!active) {
            if (wasActive) {
                wasActive = false;
            }
            if (activeAmbient != null) {
                activeAmbient.beginFadeOut();
                if (activeAmbient.isStopped()) {
                    activeAmbient = null;
                }
            }
            return;
        }

        long nowMs = System.currentTimeMillis();
        SoundSource source = uiPreviewContext ? SoundSource.UI : SoundSource.PLAYERS;

        if (!wasActive) {
            wasActive = true;
            if (sculkCueEnabled) {
                playSlowedFocusSculkCueCentered(client, source);
            }
            if (heartbeatEnabled) {
                playRandomHeartbeat(client, source);
                lastHeartbeatMs = nowMs;
            } else {
                lastHeartbeatMs = 0L;
            }
        }

        // Layer 2: Continuous seamless Beacon ambient aura
        if (sculkCueEnabled) {
            if (activeAmbient == null || activeAmbient.isStopped() || activeAmbient.getSource() != source) {
                if (activeAmbient != null) {
                    activeAmbient.forceStop();
                }
                activeAmbient = new FocusBeaconAmbientSound(source);
                client.getSoundManager().play(activeAmbient);
            } else {
                activeAmbient.keepAlive();
            }
        } else if (activeAmbient != null) {
            activeAmbient.beginFadeOut();
            if (activeAmbient.isStopped()) {
                activeAmbient = null;
            }
        }

        // Layer 3: Randomized slowed Warden heartbeat across all 4 variants
        if (heartbeatEnabled) {
            if (lastHeartbeatMs == 0L || nowMs - lastHeartbeatMs >= HEARTBEAT_INTERVAL_MS) {
                playRandomHeartbeat(client, source);
                lastHeartbeatMs = nowMs;
            }
        } else {
            lastHeartbeatMs = 0L;
        }
    }

    public static void stopAll() {
        wasActive = false;
        lastHeartbeatMs = 0L;
        if (activeAmbient != null) {
            activeAmbient.forceStop();
            activeAmbient = null;
        }
    }

    public static void playSlowedFocusSculkCueAt(
            Minecraft client,
            AbstractClientPlayer self,
            double targetX,
            double targetZ
    ) {
        if (client == null || self == null) {
            return;
        }
        double dx = targetX - self.getX();
        double dz = targetZ - self.getZ();
        double len = Math.hypot(dx, dz);
        double offsetX = len > 0.001 ? (dx / len) * 2.0 : 0.0;
        double offsetZ = len > 0.001 ? (dz / len) * 2.0 : 0.0;

        SimpleSoundInstance cue = new SimpleSoundInstance(
                SoundEvents.SCULK_CLICKING,
                SoundSource.PLAYERS,
                0.10f,
                0.50f,
                RandomSource.create(),
                self.getX() + offsetX,
                self.getEyeY(),
                self.getZ() + offsetZ
        );
        client.getSoundManager().play(cue);
    }

    private static void playSlowedFocusSculkCueCentered(Minecraft client, SoundSource source) {
        if (source == SoundSource.UI) {
            client.getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.SCULK_CLICKING, 0.50f, 0.10f));
        } else {
            client.getSoundManager().play(new NonPositionalFocusSound(SoundEvents.SCULK_CLICKING, source, 0.10f, 0.50f));
        }
    }

    private static void playRandomHeartbeat(Minecraft client, SoundSource source) {
        int count = HEARTBEAT_SOUNDS.length;
        int idx = ThreadLocalRandom.current().nextInt(count);
        if (idx == lastHeartbeatIndex) {
            idx = (idx + 1 + ThreadLocalRandom.current().nextInt(count - 1)) % count;
        }
        lastHeartbeatIndex = idx;

        SoundEvent sound = HEARTBEAT_SOUNDS[idx];
        float pitch = HEARTBEAT_PITCHES[idx];
        if (source == SoundSource.UI) {
            client.getSoundManager().play(SimpleSoundInstance.forUI(sound, pitch, HEARTBEAT_VOLUME));
        } else {
            client.getSoundManager().play(new NonPositionalFocusSound(sound, source, HEARTBEAT_VOLUME, pitch));
        }
    }

    private static final class NonPositionalFocusSound extends AbstractSoundInstance {
        NonPositionalFocusSound(SoundEvent soundEvent, SoundSource source, float volume, float pitch) {
            super(soundEvent, source, SoundInstance.createUnseededRandom());
            this.volume = volume;
            this.pitch = pitch;
            this.looping = false;
            this.delay = 0;
            this.relative = true;
            this.attenuation = Attenuation.NONE;
        }

        @Override
        public boolean canStartSilent() {
            return true;
        }
    }

    private static final class FocusBeaconAmbientSound extends AbstractTickableSoundInstance {
        private boolean fadingOut = false;

        FocusBeaconAmbientSound(SoundSource source) {
            super(SculkSoundEvents.FOCUS_BEACON_AMBIENT, source, SoundInstance.createUnseededRandom());
            this.looping = true;
            this.delay = 0;
            this.relative = true;
            this.attenuation = Attenuation.NONE;
            this.pitch = AMBIENT_PITCH;
            this.volume = 0.002f;
        }

        void keepAlive() {
            this.fadingOut = false;
        }

        void beginFadeOut() {
            this.fadingOut = true;
        }

        void forceStop() {
            this.fadingOut = true;
            this.volume = 0.0f;
            this.stop();
        }

        @Override
        public boolean canStartSilent() {
            return true;
        }

        @Override
        public void tick() {
            if (fadingOut) {
                this.volume -= 0.022f;
                if (this.volume <= 0.001f) {
                    this.volume = 0.0f;
                    this.stop();
                }
            } else if (this.volume < AMBIENT_TARGET_VOLUME) {
                this.volume = Math.min(AMBIENT_TARGET_VOLUME, this.volume + 0.018f);
            }
        }
    }
}
