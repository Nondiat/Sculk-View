package com.sculkcompass;

import com.mojang.blaze3d.platform.InputConstants;
import com.sculkcompass.config.SculkCompassConfig;
import com.sculkcompass.config.SculkConfigScreen;
import com.sculkcompass.hud.SculkCompassHudRenderer;
import com.sculkcompass.sound.SculkSoundEvents;
import com.sculkcompass.tracker.SoundTrackerManager;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;

public class SculkCompassMod implements ClientModInitializer {
    public static final String MOD_ID = "sculkcompass";

    private static KeyMapping openConfigKey;
    private static KeyMapping superFocusKey;

    @Override
    public void onInitializeClient() {
        SculkCompassConfig.get();
        SculkSoundEvents.initialize();

        openConfigKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.sculkcompass.config",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_K,
                KeyMapping.Category.MISC
        ));

        superFocusKey = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.sculkcompass.super_focus",
                InputConstants.Type.KEYBOARD,
                InputConstants.KEY_G,
                KeyMapping.Category.MISC
        ));

        HudElementRegistry.attachElementAfter(
                VanillaHudElements.HOTBAR,
                Identifier.fromNamespaceAndPath(MOD_ID, "hud"),
                SculkCompassHudRenderer::render
        );

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            SoundTrackerManager.tick(client);
            while (openConfigKey.consumeClick()) {
                client.gui.setScreen(new SculkConfigScreen(client.gui.screen()));
            }
        });
    }

    public static boolean isSuperFocusKeyDown() {
        return superFocusKey != null && superFocusKey.isDown();
    }

    public static String getSuperFocusKeyName() {
        if (superFocusKey == null) {
            return "G";
        }
        return superFocusKey.getTranslatedKeyMessage().getString().toUpperCase();
    }
}
