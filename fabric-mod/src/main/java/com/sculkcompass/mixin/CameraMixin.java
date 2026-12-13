package com.sculkcompass.mixin;

import com.sculkcompass.tracker.SoundTrackerManager;
import net.minecraft.client.Camera;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Camera.class)
public class CameraMixin {

    @Inject(method = "calculateFov(F)F", at = @At("RETURN"), cancellable = true)
    private void sculkcompass$applySuperFocusFov(float baseFov, CallbackInfoReturnable<Float> cir) {
        float progress = SoundTrackerManager.getFocusProgress();
        if (progress > 0.001f) {
            float inv = 1.0f - progress;
            float eased = 1.0f - inv * inv * inv;
            cir.setReturnValue(cir.getReturnValue() * (1.0f - 0.25f * eased));
        }
    }
}
