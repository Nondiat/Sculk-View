package com.sculkcompass.config;

import com.sculkcompass.hud.SculkCompassHudRenderer;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/**
 * Full-screen interactive HUD Editor allowing free drag-and-drop placement
 * of the Sculk Compass anywhere across the viewport with magnetic snap guides.
 */
public class HudEditorScreen extends Screen {
    private static final float SNAP_PX = 8.0f;
    private static final int TOOLBAR_HEIGHT = 38;

    private final Screen parent;
    private final SculkCompassConfig cfg;

    private boolean dragging = false;
    private float grabOffsetX = 0.0f;
    private float grabOffsetY = 0.0f;
    private boolean snappedCenterX = false;
    private boolean snappedCenterY = false;
    private boolean snappedDefaultY = false;

    public HudEditorScreen(Screen parent) {
        super(Component.literal("Sculk Compass — Редактор HUD"));
        this.parent = parent;
        this.cfg = SculkCompassConfig.get();
    }

    @Override
    protected void init() {
        int btnW = 88;
        int btnH = 20;
        int gap = 8;
        int barY = 9;
        int rightMargin = 14;

        // "В центр" button -> resets to horizontal center above hotbar
        addRenderableWidget(Button.builder(
                Component.literal("В центр"),
                btn -> {
                    cfg.resetHudPosition();
                    cfg.save();
                }
        ).bounds(this.width - rightMargin - btnW * 2 - gap, barY, btnW, btnH).build());

        // "Готово" button -> saves coordinates and returns to Settings Screen
        addRenderableWidget(Button.builder(
                Component.literal("Готово"),
                btn -> onClose()
        ).bounds(this.width - rightMargin - btnW, barY, btnW, btnH).build());
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        if (super.mouseClicked(event, doubleClick)) {
            return true;
        }
        if (event.button() == 0 && event.y() > TOOLBAR_HEIGHT && this.width > 0 && this.height > 0) {
            float mouseX = (float) event.x();
            float mouseY = (float) event.y();
            float currentX = this.width * cfg.hudX;
            float currentY = this.height * cfg.hudY;

            dragging = true;
            double distToCompass = Math.hypot(mouseX - currentX, mouseY - currentY);
            if (distToCompass <= 115.0 * cfg.scale) {
                grabOffsetX = currentX - mouseX;
                grabOffsetY = currentY - mouseY;
            } else {
                grabOffsetX = 0.0f;
                grabOffsetY = 0.0f;
                updateHudPosition(mouseX, mouseY);
            }
            return true;
        }
        return false;
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (super.mouseDragged(event, dx, dy)) {
            return true;
        }
        if (dragging && event.button() == 0 && this.width > 0 && this.height > 0) {
            updateHudPosition((float) event.x(), (float) event.y());
            return true;
        }
        return false;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (event.button() == 0 && dragging) {
            dragging = false;
            snappedCenterX = false;
            snappedCenterY = false;
            snappedDefaultY = false;
            cfg.save();
            return true;
        }
        return super.mouseReleased(event);
    }

    private void updateHudPosition(float mouseX, float mouseY) {
        float targetX = mouseX + grabOffsetX;
        float targetY = mouseY + grabOffsetY;

        float centerLineX = this.width * SculkCompassConfig.DEFAULT_HUD_X;
        float centerLineY = this.height * 0.50f;
        float defaultHotbarY = this.height * SculkCompassConfig.DEFAULT_HUD_Y;

        snappedCenterX = Math.abs(targetX - centerLineX) <= SNAP_PX;
        if (snappedCenterX) {
            targetX = centerLineX;
        }

        if (Math.abs(targetY - centerLineY) <= SNAP_PX) {
            targetY = centerLineY;
            snappedCenterY = true;
            snappedDefaultY = false;
        } else if (Math.abs(targetY - defaultHotbarY) <= SNAP_PX) {
            targetY = defaultHotbarY;
            snappedDefaultY = true;
            snappedCenterY = false;
        } else {
            snappedCenterY = false;
            snappedDefaultY = false;
        }

        cfg.hudX = Math.max(0.06f, Math.min(0.94f, targetX / this.width));
        cfg.hudY = Math.max(0.10f, Math.min(0.90f, targetY / this.height));
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics, int mouseX, int mouseY, float delta) {
        // Subtle 30% dark scrim keeping world/hotbar context clear
        graphics.fill(0, 0, this.width, this.height, 0x4D02060B);

        // Top compact floating toolbar
        graphics.fill(0, 0, this.width, TOOLBAR_HEIGHT, 0xD8050B11);
        graphics.fill(0, TOOLBAR_HEIGHT, this.width, TOOLBAR_HEIGHT + 1, 0x5522D3EE);

        int xPct = Math.round(cfg.hudX * 100.0f);
        int yPct = Math.round(cfg.hudY * 100.0f);
        String title = "Редактор HUD · Зажмите и перетащите компас";
        graphics.text(this.font, title, 14, 14, 0xFF22D3EE, true);
        String coords = String.format("X %d%% · Y %d%%", xPct, yPct);
        int titleW = this.font.width(title);
        graphics.text(this.font, coords, 24 + titleW, 14, 0xFFD6CFBE, true);

        // Subtle alignment guides (illuminated brightly during magnetic snap)
        int guideX = Math.round(this.width * SculkCompassConfig.DEFAULT_HUD_X);
        int guideMidY = Math.round(this.height * 0.50f);
        int guideDefY = Math.round(this.height * SculkCompassConfig.DEFAULT_HUD_Y);

        graphics.fill(guideX, TOOLBAR_HEIGHT + 1, guideX + 1, this.height, snappedCenterX ? 0xCC22D3EE : 0x2622D3EE);
        graphics.fill(0, guideMidY, this.width, guideMidY + 1, snappedCenterY ? 0xCC22D3EE : 0x1E22D3EE);
        graphics.fill(0, guideDefY, this.width, guideDefY + 1, snappedDefaultY ? 0xCC14B8A6 : 0x2214B8A6);

        // Render simulated compass at exact live (hudX, hudY)
        float cx = this.width * cfg.hudX;
        float cy = this.height * cfg.hudY;
        boolean hovered = mouseY > TOOLBAR_HEIGHT && Math.hypot(mouseX - cx, mouseY - cy) <= 115.0 * cfg.scale;

        // Interactive grab frame around the compass when hovered or dragged
        if (hovered || dragging) {
            int halfW = Math.round(98.0f * cfg.scale);
            int halfH = Math.round(58.0f * cfg.scale);
            int x0 = Math.round(cx) - halfW;
            int y0 = Math.round(cy) - halfH;
            int x1 = Math.round(cx) + halfW;
            int y1 = Math.round(cy) + halfH;
            int borderColor = dragging ? 0xCC67E8F9 : 0x6622D3EE;
            graphics.fill(x0, y0, x1, y0 + 1, borderColor);
            graphics.fill(x0, y1 - 1, x1, y1, borderColor);
            graphics.fill(x0, y0, x0 + 1, y1, borderColor);
            graphics.fill(x1 - 1, y0, x1, y1, borderColor);
        }

        SculkCompassHudRenderer.renderCompassPreview(
                graphics,
                this.minecraft,
                this.font,
                cx,
                cy,
                15.0f,
                4.0f,
                cfg.scale,
                cfg,
                true,
                0,
                false
        );

        super.extractRenderState(graphics, mouseX, mouseY, delta);
    }

    @Override
    public void onClose() {
        dragging = false;
        cfg.save();
        if (this.minecraft != null) {
            this.minecraft.gui.setScreen(this.parent);
        }
    }
}
