package com.sculkcompass;

import com.mojang.blaze3d.platform.InputConstants;
import com.sculkcompass.config.SculkCompassConfig;
import com.sculkcompass.config.SculkConfigScreen;
import com.sculkcompass.hud.SculkCompassHudRenderer;
import com.sculkcompass.tracker.SoundTrackerManager;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.api.client.rendering.v1.hud.VanillaHudElements;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;
import org.lwjgl.glfw.GLFW;

public class SculkCompassMod implements ClientModInitializer {
    public static final String MOD_ID = "sculkcompass";

    private static KeyMapping openConfigKey;

    @Override
    public void onInitializeClient() {
        SculkCompassConfig.get();

        openConfigKey = KeyBindingHelper.registerKeyBinding(new KeyMapping(
                "key.sculkcompass.config",
                InputConstants.Type.KEYSYM,
                GLFW.GLFW_KEY_K,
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
                client.setScreen(new SculkConfigScreen(client.screen));
            }
        });
    }
}
