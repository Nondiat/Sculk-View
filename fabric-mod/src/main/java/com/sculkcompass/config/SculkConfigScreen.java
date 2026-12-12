package com.sculkcompass.config;

import com.sculkcompass.hud.SculkCompassHudRenderer;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

public class SculkConfigScreen extends Screen {
    private final Screen parent;
    private final SculkCompassConfig cfg;

    private float previewYaw = 15.0f;
    private float previewPitch = 4.0f;
    private boolean showDemoMarkers = true;
    private long demoFlashUntilMs = 0L;

    private int leftX;
    private int leftW;
    private int rightX;
    private int rightW;
    private int stageY;
    private int stageH;

    private ConfigSlider pitchPreviewSlider;

    public SculkConfigScreen(Screen parent) {
        super(Component.literal("Sculk Compass 1.0+26.3 — Настройки"));
        this.parent = parent;
        this.cfg = SculkCompassConfig.get();
    }

    @Override
    protected void init() {
        int margin = 12;
        int panelGap = 14;
        this.leftW = Math.max(216, Math.min(310, (this.width - margin * 2 - panelGap) * 53 / 100));
        this.leftX = margin;
        this.rightX = this.leftX + this.leftW + panelGap;
        this.rightW = Math.max(170, this.width - this.rightX - margin);

        int colGap = 6;
        int w = (this.leftW - colGap) / 2;
        int col2X = this.leftX + w + colGap;
        int h = 18;
        int row = 21;
        int y = 34;

        // LEFT COLUMN: All Mod Settings
        // Row 1: Mod enabled + Cardinal locale (ru / en / dual)
        addRenderableWidget(Button.builder(
                Component.literal("Компас: " + (cfg.enabled ? "ВКЛ" : "ВЫКЛ")),
                btn -> {
                    cfg.enabled = !cfg.enabled;
                    btn.setMessage(Component.literal("Компас: " + (cfg.enabled ? "ВКЛ" : "ВЫКЛ")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("Стороны: " + cfg.getLocaleDisplay()),
                btn -> {
                    cfg.cycleLocale();
                    btn.setMessage(Component.literal("Стороны: " + cfg.getLocaleDisplay()));
                }
        ).bounds(col2X, y, w, h).build());

        y += row;

        // Row 2: Tilt mode (Dynamic / Manual) + Base tilt (50-65°)
        addRenderableWidget(Button.builder(
                Component.literal("Наклон: " + (cfg.dynamicTilt ? "Динам." : "Ручной")),
                btn -> {
                    cfg.dynamicTilt = !cfg.dynamicTilt;
                    btn.setMessage(Component.literal("Наклон: " + (cfg.dynamicTilt ? "Динам." : "Ручной")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(new ConfigSlider(
                col2X, y, w, h,
                "Баз. наклон",
                (cfg.tiltDegrees - 50.0) / 15.0,
                v -> {
                    cfg.tiltDegrees = Math.round(50.0f + (float) v * 15.0f);
                    return String.format("%.0f°", cfg.tiltDegrees);
                }
        ));

        y += row;

        // Row 3: North Arrow Opacity (0-100%) + Inner Disc BG Opacity (25-95%)
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Стрелка С",
                cfg.northArrowOpacity,
                v -> {
                    cfg.northArrowOpacity = Math.round((float) v * 20.0f) / 20.0f;
                    return Math.round(cfg.northArrowOpacity * 100.0f) + "%";
                }
        ));

        addRenderableWidget(new ConfigSlider(
                col2X, y, w, h,
                "Фон круга",
                (cfg.bgOpacity - 0.25) / 0.70,
                v -> {
                    cfg.bgOpacity = Math.round((0.25f + (float) v * 0.70f) * 20.0f) / 20.0f;
                    return Math.round(cfg.bgOpacity * 100.0f) + "%";
                }
        ));

        y += row;

        // Row 4: Scale (0.75-1.60x) + Offset Y above hotbar
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Масштаб",
                (cfg.scale - 0.75) / 0.85,
                v -> {
                    cfg.scale = Math.round((0.75f + (float) v * 0.85f) * 20.0f) / 20.0f;
                    return String.format("%.2fx", cfg.scale);
                }
        ));

        addRenderableWidget(new ConfigSlider(
                col2X, y, w, h,
                "Высота Y",
                (cfg.offsetY - 12.0) / 78.0,
                v -> {
                    cfg.offsetY = Math.round(12.0f + (float) v * 78.0f);
                    return cfg.offsetY + "px";
                }
        ));

        y += row;

        // Row 5: Auto FOV toggle + Manual FOV slider
        addRenderableWidget(Button.builder(
                Component.literal("FOV: " + (cfg.autoFov ? "Авто" : "Ручной")),
                btn -> {
                    cfg.autoFov = !cfg.autoFov;
                    btn.setMessage(Component.literal("FOV: " + (cfg.autoFov ? "Авто" : "Ручной")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(new ConfigSlider(
                col2X, y, w, h,
                "Ручной FOV",
                (cfg.manualFov - 50.0) / 70.0,
                v -> {
                    cfg.manualFov = Math.round(50.0f + (float) v * 70.0f);
                    return String.format("%.0f°", cfg.manualFov);
                }
        ));

        y += row;

        // Row 6: FOV Occlusion + Flash duration (0.3-1.0s)
        addRenderableWidget(Button.builder(
                Component.literal("Скрыть в FOV: " + (cfg.fovOcclusionEnabled ? "Да" : "Нет")),
                btn -> {
                    cfg.fovOcclusionEnabled = !cfg.fovOcclusionEnabled;
                    btn.setMessage(Component.literal("Скрыть в FOV: " + (cfg.fovOcclusionEnabled ? "Да" : "Нет")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(new ConfigSlider(
                col2X, y, w, h,
                "Мигание",
                (cfg.flashDurationMs - 300.0) / 700.0,
                v -> {
                    cfg.flashDurationMs = Math.round(300.0f + (float) v * 700.0f);
                    return String.format("%.2fс", cfg.flashDurationMs / 1000.0f);
                }
        ));

        y += row;

        // Row 7: Hearing radius + Reset distance
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Слух",
                (cfg.hearingRadius - 16.0) / 48.0,
                v -> {
                    cfg.hearingRadius = Math.round(16.0 + v * 48.0);
                    return String.format("%.0fм", cfg.hearingRadius);
                }
        ));

        addRenderableWidget(new ConfigSlider(
                col2X, y, w, h,
                "Сброс",
                (cfg.resetDistance - 30.0) / 50.0,
                v -> {
                    cfg.resetDistance = Math.round(30.0 + v * 50.0);
                    return String.format("%.0f+ м", cfg.resetDistance);
                }
        ));

        y += row;

        // Row 8: Retention timer + Sculk sound toggle
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Таймер",
                (cfg.retentionMinutes - 1.0) / 14.0,
                v -> {
                    cfg.retentionMinutes = Math.round(1.0f + (float) v * 14.0f);
                    return cfg.retentionMinutes + " мин";
                }
        ));

        addRenderableWidget(Button.builder(
                Component.literal("Звук скалка: " + (cfg.sculkSoundEnabled ? "ВКЛ" : "ВЫКЛ")),
                btn -> {
                    cfg.sculkSoundEnabled = !cfg.sculkSoundEnabled;
                    btn.setMessage(Component.literal("Звук скалка: " + (cfg.sculkSoundEnabled ? "ВКЛ" : "ВЫКЛ")));
                }
        ).bounds(col2X, y, w, h).build());

        y += row;

        // Row 9: Sculk volume + Reset defaults
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Громкость",
                (cfg.sculkSoundVolume - 0.05) / 0.35,
                v -> {
                    cfg.sculkSoundVolume = Math.round((0.05f + (float) v * 0.35f) * 100.0f) / 100.0f;
                    return Math.round(cfg.sculkSoundVolume * 100.0f) + "%";
                }
        ));

        addRenderableWidget(Button.builder(
                Component.literal("Сбросить всё"),
                btn -> {
                    cfg.resetDefaults();
                    this.rebuildWidgets();
                }
        ).bounds(col2X, y, w, h).build());

        // RIGHT COLUMN: Live Interactive Compass Preview Stage + Preview Sliders
        this.stageY = 34;
        this.stageH = Math.max(96, this.height - 106);

        int rGap = 5;
        int rHalfW = (this.rightW - rGap) / 2;
        int pCtrlY = this.stageY + this.stageH + 6;

        // Preview Yaw & Pitch Sliders
        addRenderableWidget(new ConfigSlider(
                rightX, pCtrlY, rHalfW, h,
                "Yaw",
                previewYaw / 359.0,
                v -> {
                    previewYaw = Math.round((float) v * 359.0f);
                    return String.format("%03d°", Math.round(previewYaw));
                }
        ));

        this.pitchPreviewSlider = addRenderableWidget(new ConfigSlider(
                rightX + rHalfW + rGap, pCtrlY, rHalfW, h,
                "Pitch",
                (previewPitch + 80.0) / 160.0,
                v -> {
                    previewPitch = Math.round(-80.0f + (float) v * 160.0f);
                    return (previewPitch > 0 ? "+" : "") + Math.round(previewPitch) + "°";
                }
        ));

        int pBtnY = pCtrlY + 21;
        int thirdW = (this.rightW - rGap * 3) / 4;

        addRenderableWidget(Button.builder(
                Component.literal(showDemoMarkers ? "Метки: Да" : "Метки: Нет"),
                btn -> {
                    showDemoMarkers = !showDemoMarkers;
                    btn.setMessage(Component.literal(showDemoMarkers ? "Метки: Да" : "Метки: Нет"));
                }
        ).bounds(rightX, pBtnY, thirdW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("Мигнуть"),
                btn -> demoFlashUntilMs = System.currentTimeMillis() + cfg.flashDurationMs
        ).bounds(rightX + (thirdW + rGap), pBtnY, thirdW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("-10°"),
                btn -> setPreviewPitch(-10.0f)
        ).bounds(rightX + (thirdW + rGap) * 2, pBtnY, thirdW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("+75°"),
                btn -> setPreviewPitch(75.0f)
        ).bounds(rightX + (thirdW + rGap) * 3, pBtnY, thirdW, h).build());

        // Bottom Done / Save button
        addRenderableWidget(Button.builder(
                Component.literal("Сохранить и закрыть"),
                btn -> {
                    cfg.save();
                    if (this.minecraft != null) {
                        this.minecraft.gui.setScreen(this.parent);
                    }
                }
        ).bounds(leftX, this.height - 24, leftW, h).build());
    }

    private void setPreviewPitch(float targetPitch) {
        this.previewPitch = targetPitch;
        if (this.pitchPreviewSlider != null) {
            this.pitchPreviewSlider.setNormalized((targetPitch + 80.0) / 160.0);
        }
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float delta) {
        super.extractRenderState(graphics, mouseX, mouseY, delta);

        // Header Title & Right Preview Title
        graphics.text(this.font, this.title, this.leftX, 14, 0xFF22D3EE, true);

        float effectiveTilt = cfg.computeEffectiveTiltDeg(previewPitch);
        String previewHeader = String.format("Превью · Наклон %.1f°", effectiveTilt);
        graphics.text(this.font, previewHeader, this.rightX, 14, 0xFFD6CFBE, true);

        // Right-side Live Compass Stage Box
        int x0 = this.rightX;
        int y0 = this.stageY;
        int x1 = x0 + this.rightW;
        int y1 = y0 + this.stageH;

        graphics.fill(x0, y0, x1, y1, 0xEA050B11);
        graphics.fill(x0, y0, x1, y0 + 1, 0x6022D3EE);
        graphics.fill(x0, y1 - 1, x1, y1, 0x6022D3EE);
        graphics.fill(x0, y0, x0 + 1, y1, 0x6022D3EE);
        graphics.fill(x1 - 1, y0, x1, y1, 0x6022D3EE);

        if (this.minecraft != null) {
            graphics.enableScissor(x0 + 1, y0 + 1, x1 - 1, y1 - 1);

            float maxSafeScale = Math.min(cfg.scale, Math.max(0.65f, (this.rightW - 22.0f) / 210.0f));
            float cx = x0 + this.rightW * 0.5f;
            float cy = y0 + this.stageH * 0.5f;
            boolean demoFlashing = System.currentTimeMillis() < demoFlashUntilMs;

            SculkCompassHudRenderer.renderCompassPreview(
                    graphics,
                    this.minecraft,
                    this.font,
                    cx,
                    cy,
                    previewYaw,
                    previewPitch,
                    maxSafeScale,
                    cfg,
                    showDemoMarkers,
                    demoFlashing
            );

            graphics.disableScissor();
        }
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

        void setNormalized(double normalized) {
            this.value = Math.max(0.0, Math.min(1.0, normalized));
            applyValue();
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
