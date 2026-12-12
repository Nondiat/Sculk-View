package com.sculkcompass.config;

import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.function.Consumer;

public class SculkConfigScreen extends Screen {
    private final Screen parent;
    private final SculkCompassConfig cfg;

    public SculkConfigScreen(Screen parent) {
        super(Component.literal("Sculk Compass — Настройки (26.3)"));
        this.parent = parent;
        this.cfg = SculkCompassConfig.get();
    }

    @Override
    protected void init() {
        int leftX = this.width / 2 - 155;
        int rightX = this.width / 2 + 5;
        int y = 42;
        int w = 150;
        int h = 20;
        int row = 24;

        // Row 1: Mod enabled + Cardinal locale
        addRenderableWidget(Button.builder(
                Component.literal("Компас: " + (cfg.enabled ? "ВКЛ" : "ВЫКЛ")),
                btn -> {
                    cfg.enabled = !cfg.enabled;
                    btn.setMessage(Component.literal("Компас: " + (cfg.enabled ? "ВКЛ" : "ВЫКЛ")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("Стороны: " + (cfg.russianCardinals ? "С/В/Ю/З" : "N/E/S/W")),
                btn -> {
                    cfg.russianCardinals = !cfg.russianCardinals;
                    btn.setMessage(Component.literal("Стороны: " + (cfg.russianCardinals ? "С/В/Ю/З" : "N/E/S/W")));
                }
        ).bounds(rightX, y, w, h).build());

        y += row;

        // Row 2: Tilt (50-65°) + Scale (0.75-1.60x)
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Наклон 3D",
                (cfg.tiltDegrees - 50.0) / 15.0,
                v -> {
                    cfg.tiltDegrees = Math.round(50.0f + (float) v * 15.0f);
                    return String.format("%.0f°", cfg.tiltDegrees);
                }
        ));

        addRenderableWidget(new ConfigSlider(
                rightX, y, w, h,
                "Масштаб",
                (cfg.scale - 0.75) / 0.85,
                v -> {
                    cfg.scale = Math.round((0.75f + (float) v * 0.85f) * 20.0f) / 20.0f;
                    return String.format("%.2fx", cfg.scale);
                }
        ));

        y += row;

        // Row 3: Auto FOV toggle + Manual FOV slider
        addRenderableWidget(Button.builder(
                Component.literal("FOV: " + (cfg.autoFov ? "Авто (из игры)" : "Вручную")),
                btn -> {
                    cfg.autoFov = !cfg.autoFov;
                    btn.setMessage(Component.literal("FOV: " + (cfg.autoFov ? "Авто (из игры)" : "Вручную")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(new ConfigSlider(
                rightX, y, w, h,
                "Ручной FOV",
                (cfg.manualFov - 50.0) / 70.0,
                v -> {
                    cfg.manualFov = Math.round(50.0f + (float) v * 70.0f);
                    return String.format("%.0f°", cfg.manualFov);
                }
        ));

        y += row;

        // Row 4: Flash duration (0.3-1.0s) + Reset distance (30-80m)
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Мигание",
                (cfg.flashDurationMs - 300.0) / 700.0,
                v -> {
                    cfg.flashDurationMs = Math.round(300.0f + (float) v * 700.0f);
                    return String.format("%.2fс", cfg.flashDurationMs / 1000.0f);
                }
        ));

        addRenderableWidget(new ConfigSlider(
                rightX, y, w, h,
                "Сброс",
                (cfg.resetDistance - 30.0) / 50.0,
                v -> {
                    cfg.resetDistance = Math.round(30.0 + v * 50.0);
                    return String.format("%.0f+ м", cfg.resetDistance);
                }
        ));

        y += row;

        // Row 5: Sculk audio cue toggle + volume (5-40%)
        addRenderableWidget(Button.builder(
                Component.literal("Звук скалка: " + (cfg.sculkSoundEnabled ? "ВКЛ" : "ВЫКЛ")),
                btn -> {
                    cfg.sculkSoundEnabled = !cfg.sculkSoundEnabled;
                    btn.setMessage(Component.literal("Звук скалка: " + (cfg.sculkSoundEnabled ? "ВКЛ" : "ВЫКЛ")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(new ConfigSlider(
                rightX, y, w, h,
                "Громкость",
                (cfg.sculkSoundVolume - 0.05) / 0.35,
                v -> {
                    cfg.sculkSoundVolume = Math.round((0.05f + (float) v * 0.35f) * 100.0f) / 100.0f;
                    return Math.round(cfg.sculkSoundVolume * 100.0f) + "%";
                }
        ));

        y += row;

        // Row 6: Offset above hotbar + Hearing radius
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Отступ Y",
                (cfg.offsetY - 20.0) / 70.0,
                v -> {
                    cfg.offsetY = Math.round(20.0f + (float) v * 70.0f);
                    return cfg.offsetY + "px";
                }
        ));

        addRenderableWidget(new ConfigSlider(
                rightX, y, w, h,
                "Слух",
                (cfg.hearingRadius - 16.0) / 48.0,
                v -> {
                    cfg.hearingRadius = Math.round(16.0 + v * 48.0);
                    return String.format("%.0fм", cfg.hearingRadius);
                }
        ));

        // Done / Save
        addRenderableWidget(Button.builder(
                Component.literal("Сохранить и закрыть"),
                btn -> {
                    cfg.save();
                    if (this.minecraft != null) {
                        this.minecraft.gui.setScreen(this.parent);
                    }
                }
        ).bounds(this.width / 2 - 100, this.height - 32, 200, 20).build());
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float delta) {
        super.extractRenderState(graphics, mouseX, mouseY, delta);
        int titleW = this.font.width(this.title);
        graphics.text(this.font, this.title, this.width / 2 - titleW / 2, 16, 0xFF22D3EE, true);
    }

    @Override
    public void onClose() {
        cfg.save();
        if (this.minecraft != null) {
            this.minecraft.gui.setScreen(this.parent);
        }
    }

    private interface SliderFormatter {
        String apply(double normalized);
    }

    private static class ConfigSlider extends AbstractSliderButton {
        private final String label;
        private final SliderFormatter formatter;

        ConfigSlider(int x, int y, int width, int height, String label, double initialNormalized, SliderFormatter formatter) {
            super(x, y, width, height, Component.empty(), Math.max(0.0, Math.min(1.0, initialNormalized)));
            this.label = label;
            this.formatter = formatter;
            updateMessage();
        }

        @Override
        protected void updateMessage() {
            setMessage(Component.literal(label + ": " + formatter.apply(this.value)));
        }

        @Override
        protected void applyValue() {
            formatter.apply(this.value);
        }
    }
}
