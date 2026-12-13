package com.sculkcompass.config;

import com.sculkcompass.SculkCompassMod;
import com.sculkcompass.hud.SculkCompassHudRenderer;
import com.sculkcompass.sound.SculkFocusAudioManager;
import com.sculkcompass.tracker.SoundTrackerManager;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractSliderButton;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

public class SculkConfigScreen extends Screen {
    private static final int[] PREVIEW_MODES = {0, 2, 4, 6, 7, -1};
    private static final long FAR_FADE_DURATION_MS = 2000L;

    private final Screen parent;
    private final SculkCompassConfig cfg;

    private float previewYaw = 15.0f;
    private float previewPitch = 4.0f;
    private int previewModeIndex = 0; // 0 = 3 targets, 2/4/6/7 = group count, -1 = hidden
    private Integer customGroupCount = null;
    private int lastJoinDirSign = 1;
    private SculkCompassHudRenderer.PreviewApproachAnim activeApproach = null;
    private long demoFlashUntilMs = 0L;

    private boolean previewFocusActive = false;
    private boolean previewFocusAnimTarget = false;
    private float previewFocusAnimFrom = 0.0f;
    private float previewFocusAnimU = 1.0f;
    private float previewFocusProgress = 0.0f;
    private long previewFarFadeStartMs = 0L;
    private long lastRenderNanos = System.nanoTime();

    private int leftX;
    private int leftW;
    private int rightX;
    private int rightW;
    private int stageY;
    private int stageH;

    private ConfigSlider pitchPreviewSlider;
    private Button previewModeBtn;
    private Button previewFocusBtn;

    public SculkConfigScreen(Screen parent) {
        super(Component.literal("Sculk Compass 2.1+26.3 — Настройки"));
        this.parent = parent;
        this.cfg = SculkCompassConfig.get();
        SculkCompassHudRenderer.resetPreviewAnimations();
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
        int h = 16;
        int row = 18;
        int y = 28;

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

        // Row 4: Scale (0.75-1.60x) + Render Quality Mode (Пиксели / Обычный / Ультра)
        addRenderableWidget(new ConfigSlider(
                leftX, y, w, h,
                "Масштаб",
                (cfg.scale - 0.75) / 0.85,
                v -> {
                    cfg.scale = Math.round((0.75f + (float) v * 0.85f) * 20.0f) / 20.0f;
                    return String.format("%.2fx", cfg.scale);
                }
        ));

        addRenderableWidget(Button.builder(
                Component.literal("Качество: " + cfg.getQualityDisplay()),
                btn -> {
                    cfg.cycleQualityMode();
                    btn.setMessage(Component.literal("Качество: " + cfg.getQualityDisplay()));
                }
        ).bounds(col2X, y, w, h).build());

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

        y += row;

        // Row 10: Super-Concentration toggle + Warden Heartbeat toggle
        addRenderableWidget(Button.builder(
                Component.literal("Супер-фокус: " + (cfg.superFocusEnabled ? "ВКЛ" : "ВЫКЛ")),
                btn -> {
                    cfg.superFocusEnabled = !cfg.superFocusEnabled;
                    if (!cfg.superFocusEnabled && previewFocusActive) {
                        togglePreviewFocus(false);
                    }
                    btn.setMessage(Component.literal("Супер-фокус: " + (cfg.superFocusEnabled ? "ВКЛ" : "ВЫКЛ")));
                }
        ).bounds(leftX, y, w, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("Сердцебиение: " + (cfg.superFocusHeartbeatEnabled ? "ВКЛ" : "ВЫКЛ")),
                btn -> {
                    cfg.superFocusHeartbeatEnabled = !cfg.superFocusHeartbeatEnabled;
                    btn.setMessage(Component.literal("Сердцебиение: " + (cfg.superFocusHeartbeatEnabled ? "ВКЛ" : "ВЫКЛ")));
                }
        ).bounds(col2X, y, w, h).build());

        // RIGHT COLUMN: Live Interactive Compass Preview Stage + Preview Sliders
        this.stageY = 28;
        this.stageH = Math.max(66, this.height - 134);

        int rGap = 5;
        int rHalfW = (this.rightW - rGap) / 2;
        int pCtrlY = this.stageY + this.stageH + 4;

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

        int pBtnY1 = pCtrlY + 18;
        int thirdW = (this.rightW - rGap * 2) / 3;

        addRenderableWidget(Button.builder(
                Component.literal("+1 слева"),
                btn -> triggerDirectionalJoin(true)
        ).bounds(rightX, pBtnY1, thirdW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("+1 справа"),
                btn -> triggerDirectionalJoin(false)
        ).bounds(rightX + thirdW + rGap, pBtnY1, thirdW, h).build());

        this.previewModeBtn = addRenderableWidget(Button.builder(
                Component.literal(getPreviewModeButtonLabel()),
                btn -> {
                    customGroupCount = null;
                    activeApproach = null;
                    previewModeIndex = (previewModeIndex + 1) % PREVIEW_MODES.length;
                    SculkCompassHudRenderer.resetPreviewAnimations();
                    btn.setMessage(Component.literal(getPreviewModeButtonLabel()));
                }
        ).bounds(rightX + (thirdW + rGap) * 2, pBtnY1, this.rightW - (thirdW + rGap) * 2, h).build());

        int pBtnY2 = pBtnY1 + 18;
        int quadW = (this.rightW - rGap * 3) / 4;

        addRenderableWidget(Button.builder(
                Component.literal("Мигнуть"),
                btn -> demoFlashUntilMs = System.currentTimeMillis() + cfg.flashDurationMs
        ).bounds(rightX, pBtnY2, quadW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("-10°"),
                btn -> setPreviewPitch(-10.0f)
        ).bounds(rightX + (quadW + rGap), pBtnY2, quadW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("0°"),
                btn -> setPreviewPitch(0.0f)
        ).bounds(rightX + (quadW + rGap) * 2, pBtnY2, quadW, h).build());

        addRenderableWidget(Button.builder(
                Component.literal("+75°"),
                btn -> setPreviewPitch(75.0f)
        ).bounds(rightX + (quadW + rGap) * 3, pBtnY2, this.rightW - (quadW + rGap) * 3, h).build());

        int pBtnY3 = pBtnY2 + 18;
        this.previewFocusBtn = addRenderableWidget(Button.builder(
                Component.literal(getPreviewFocusButtonLabel()),
                btn -> togglePreviewFocus(!previewFocusActive)
        ).bounds(rightX, pBtnY3, this.rightW, h).build());

        // Bottom bar: "Редактор HUD" button + "Сохранить и закрыть" button
        addRenderableWidget(Button.builder(
                Component.literal("Редактор HUD"),
                btn -> {
                    togglePreviewFocus(false);
                    SculkFocusAudioManager.stopAll();
                    if (this.minecraft != null) {
                        this.minecraft.gui.setScreen(new HudEditorScreen(this));
                    }
                }
        ).bounds(leftX, this.height - 23, w, 18).build());

        addRenderableWidget(Button.builder(
                Component.literal("Сохранить и закрыть"),
                btn -> onClose()
        ).bounds(col2X, this.height - 23, w, 18).build());
    }

    private void togglePreviewFocus(boolean nextActive) {
        if (nextActive && !cfg.superFocusEnabled) {
            return;
        }
        if (nextActive == previewFocusActive) {
            return;
        }
        previewFocusActive = nextActive;
        if (nextActive) {
            previewFarFadeStartMs = 0L;
        } else {
            previewFarFadeStartMs = System.currentTimeMillis();
        }
        if (this.previewFocusBtn != null) {
            this.previewFocusBtn.setMessage(Component.literal(getPreviewFocusButtonLabel()));
        }
    }

    private String getPreviewFocusButtonLabel() {
        String keyLabel = SculkCompassMod.getSuperFocusKeyName();
        return "Тест ИПС [" + keyLabel + "]: " + (previewFocusActive ? "ВКЛ" : "ВЫКЛ");
    }

    private void triggerDirectionalJoin(boolean fromLeft) {
        if (PREVIEW_MODES[previewModeIndex] < 0) {
            previewModeIndex = 1;
        }
        int base = customGroupCount != null
                ? customGroupCount
                : (PREVIEW_MODES[previewModeIndex] >= 2 ? PREVIEW_MODES[previewModeIndex] : 1);
        int nextCount = base >= 8 ? 2 : base + 1;
        customGroupCount = nextCount;
        if (nextCount == 2) {
            SculkCompassHudRenderer.resetPreviewAnimations();
        }
        if (this.previewModeBtn != null) {
            this.previewModeBtn.setMessage(Component.literal(getPreviewModeButtonLabel()));
        }

        float clusterDelta = SoundTrackerManager.shortestSignedAngle(225.0f, previewYaw);
        double clusterRad = Math.toRadians(clusterDelta - 90.0);
        double tangentX = -Math.sin(clusterRad);
        int leftBearingSign = Math.abs(tangentX) > 0.15 ? (tangentX < 0.0 ? 1 : -1) : -1;
        int dirSign = fromLeft ? leftBearingSign : -leftBearingSign;
        lastJoinDirSign = dirSign;

        long now = System.currentTimeMillis();
        activeApproach = new SculkCompassHudRenderer.PreviewApproachAnim(
                SoundTrackerManager.normalize360(225.0f + dirSign * 14.0f),
                SoundTrackerManager.normalize360(225.0f + dirSign * 1.6f),
                now,
                420L,
                dirSign
        );
    }

    private String getPreviewModeButtonLabel() {
        if (customGroupCount != null) {
            return "Гр. (" + customGroupCount + ")";
        }
        int mode = PREVIEW_MODES[previewModeIndex];
        if (mode < 0) return "Метки: Нет";
        if (mode == 0) return "Метки: 3";
        return "Гр.: " + mode;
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

        long nowNanos = System.nanoTime();
        float dtSec = Math.min(0.1f, Math.max(0.0f, (nowNanos - lastRenderNanos) / 1_000_000_000.0f));
        lastRenderNanos = nowNanos;

        if (previewFocusActive != previewFocusAnimTarget) {
            previewFocusAnimTarget = previewFocusActive;
            previewFocusAnimFrom = previewFocusProgress;
            previewFocusAnimU = 0.0f;
        }
        if (previewFocusAnimU < 1.0f) {
            float durationSec = previewFocusAnimTarget ? 0.28f : 0.34f;
            previewFocusAnimU = Math.min(1.0f, previewFocusAnimU + dtSec / durationSec);
            float inv = 1.0f - previewFocusAnimU;
            float easeOut = 1.0f - inv * inv * inv;
            previewFocusProgress = previewFocusAnimTarget
                    ? previewFocusAnimFrom + (1.0f - previewFocusAnimFrom) * easeOut
                    : previewFocusAnimFrom * (1.0f - easeOut);
        }

        if (this.minecraft != null) {
            SculkFocusAudioManager.update(
                    this.minecraft,
                    previewFocusActive && cfg.superFocusEnabled,
                    cfg.sculkSoundEnabled,
                    cfg.superFocusHeartbeatEnabled,
                    true
            );
        }

        // Header Title & Right Preview Title
        graphics.text(this.font, this.title, this.leftX, 13, 0xFF22D3EE, true);

        float effectiveTilt = cfg.computeEffectiveTiltDeg(previewPitch);
        String previewHeader = previewFocusActive
                ? String.format("Превью · ИПС (3x) · %.1f°", effectiveTilt)
                : String.format("Превью · %s · %.1f°", cfg.getQualityDisplay(), effectiveTilt);
        graphics.text(this.font, previewHeader, this.rightX, 13, previewFocusActive ? 0xFF67E8F9 : 0xFFD6CFBE, true);

        // Right-side Live Compass Stage Box
        int x0 = this.rightX;
        int y0 = this.stageY;
        int x1 = x0 + this.rightW;
        int y1 = y0 + this.stageH;

        graphics.fill(x0, y0, x1, y1, 0xEA050B11);
        int borderColor = previewFocusActive ? 0xB822D3EE : 0x6022D3EE;
        graphics.fill(x0, y0, x1, y0 + 1, borderColor);
        graphics.fill(x0, y1 - 1, x1, y1, borderColor);
        graphics.fill(x0, y0, x0 + 1, y1, borderColor);
        graphics.fill(x1 - 1, y0, x1, y1, borderColor);

        if (this.minecraft != null) {
            graphics.enableScissor(x0 + 1, y0 + 1, x1 - 1, y1 - 1);

            if (previewFocusProgress > 0.005f) {
                int vAlpha = Math.round(previewFocusProgress * 44.0f);
                int vColor = (vAlpha << 24) | 0x00072E3B;
                int pad = Math.max(8, Math.round(this.stageH * 0.14f));
                graphics.fill(x0 + 1, y0 + 1, x1 - 1, y0 + pad, vColor);
                graphics.fill(x0 + 1, y1 - pad, x1 - 1, y1 - 1, vColor);
                graphics.fill(x0 + 1, y0 + pad, x0 + pad, y1 - pad, vColor);
                graphics.fill(x1 - pad, y0 + pad, x1 - 1, y1 - pad, vColor);
            }

            float maxSafeScale = Math.min(cfg.scale, Math.max(0.65f, (this.rightW - 22.0f) / 210.0f));
            float cx = x0 + this.rightW * 0.5f;
            float cy = y0 + this.stageH * 0.5f;
            long now = System.currentTimeMillis();
            boolean demoFlashing = now < demoFlashUntilMs;
            int mode = PREVIEW_MODES[previewModeIndex];
            int effectiveClusterCount = customGroupCount != null ? customGroupCount : Math.max(0, mode);

            float previewFarAlpha = 0.0f;
            if (previewFocusActive) {
                previewFarAlpha = 1.0f;
            } else if (previewFarFadeStartMs > 0L) {
                float t = Math.max(0.0f, Math.min(1.0f, (float) (now - previewFarFadeStartMs) / (float) FAR_FADE_DURATION_MS));
                if (t < 1.0f) {
                    previewFarAlpha = 1.0f - (t * t * t);
                } else {
                    previewFarFadeStartMs = 0L;
                }
            }

            SculkCompassHudRenderer.PreviewApproachAnim approachToPass =
                    (activeApproach != null && now < activeApproach.startTimeMs() + activeApproach.durationMs())
                            ? activeApproach
                            : new SculkCompassHudRenderer.PreviewApproachAnim(225.0f, 225.0f, 0L, 1L, lastJoinDirSign);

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
                    mode >= 0 || customGroupCount != null,
                    effectiveClusterCount,
                    demoFlashing,
                    approachToPass,
                    previewFocusProgress,
                    previewFarAlpha
            );

            graphics.disableScissor();
        }
    }

    @Override
    public void removed() {
        SculkFocusAudioManager.stopAll();
        super.removed();
    }

    @Override
    public void onClose() {
        previewFocusActive = false;
        SculkFocusAudioManager.stopAll();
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
