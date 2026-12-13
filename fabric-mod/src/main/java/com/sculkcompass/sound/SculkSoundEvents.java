package com.sculkcompass.sound;

import com.sculkcompass.SculkCompassMod;
import net.minecraft.core.Registry;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.Identifier;
import net.minecraft.sounds.SoundEvent;

public final class SculkSoundEvents {
    public static final SoundEvent FOCUS_BEACON_AMBIENT = register("focus_beacon_ambient");
    public static final SoundEvent FOCUS_WARDEN_HEARTBEAT_1 = register("focus_warden_heartbeat_1");
    public static final SoundEvent FOCUS_WARDEN_HEARTBEAT_2 = register("focus_warden_heartbeat_2");
    public static final SoundEvent FOCUS_WARDEN_HEARTBEAT_3 = register("focus_warden_heartbeat_3");
    public static final SoundEvent FOCUS_WARDEN_HEARTBEAT_4 = register("focus_warden_heartbeat_4");

    private SculkSoundEvents() {
    }

    public static void initialize() {
        // Ensures static sound event fields are registered during client mod initialization.
    }

    private static SoundEvent register(String path) {
        Identifier id = Identifier.fromNamespaceAndPath(SculkCompassMod.MOD_ID, path);
        return Registry.register(BuiltInRegistries.SOUND_EVENT, id, SoundEvent.createVariableRangeEvent(id));
    }
}
