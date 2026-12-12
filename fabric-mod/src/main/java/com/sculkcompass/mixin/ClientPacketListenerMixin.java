package com.sculkcompass.mixin;

import com.sculkcompass.tracker.SoundTrackerManager;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundSoundEntityPacket;
import net.minecraft.network.protocol.game.ClientboundSoundPacket;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ClientPacketListener.class)
public class ClientPacketListenerMixin {

    @Inject(method = "handleSoundEvent", at = @At("TAIL"))
    private void sculkcompass$onSoundEvent(ClientboundSoundPacket packet, CallbackInfo ci) {
        SoundTrackerManager.onSoundAt(packet.getX(), packet.getY(), packet.getZ());
    }

    @Inject(method = "handleSoundEntityEvent", at = @At("TAIL"))
    private void sculkcompass$onSoundEntityEvent(ClientboundSoundEntityPacket packet, CallbackInfo ci) {
        Minecraft client = Minecraft.getInstance();
        if (client.level != null) {
            Entity entity = client.level.getEntity(packet.getId());
            if (entity != null) {
                SoundTrackerManager.onSoundAt(entity.getX(), entity.getY(), entity.getZ());
            }
        }
    }
}
