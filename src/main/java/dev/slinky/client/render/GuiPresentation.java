package dev.slinky.client.render;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.FloatTrigonometry;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.RecoveredGui;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import dev.slinky.client.render.RenderModuleAccess;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.function.IntConsumer;

public strictfp final class GuiPresentation {
    private final Metrics metrics;
    private final boolean canvas;
    private final Map<Integer, Float> keyWidths = new HashMap<Integer, Float>();

    public GuiPresentation(Metrics metrics) {
        this(metrics, false);
    }

    public GuiPresentation(Metrics metrics, boolean canvas) {
        this.metrics = Objects.requireNonNull(metrics);
        this.canvas = canvas;
    }

    private static float c(int at) {
        return RenderConstants.f(at);
    }

    private static double d(int at) {
        return RenderConstants.d(at);
    }

    private static int rgba(float r, float g, float b, float a) {
        return (int)(a * 255.0f) << 24 | ((int)(r * 255.0f) & 0xFF) << 16 | ((int)(g * 255.0f) & 0xFF) << 8 | (int)(b * 255.0f) & 0xFF;
    }

    private static int gray(float value) {
        return GuiPresentation.rgba(value, value, value, 1.0f);
    }

    public static float[] alignedAnchor(RenderMath.Rect r, int alignment) {
        float x = r.x;
        if (alignment == 2) {
            x += r.width;
        } else if (alignment != 0) {
            x = (float)((double)r.width * GuiPresentation.d(1312824) + (double)x);
        }
        float y = r.y + GuiPresentation.c(1312832);
        y = (float)((double)r.height * GuiPresentation.d(1312824) + (double)y);
        return new float[]{x, y};
    }

    public float text(DrawPlan plan, String text, RenderMath.Rect rect, int alignment, int style, float size, int color) {
        float[] anchor = GuiPresentation.alignedAnchor(rect, alignment);
        float advance = this.metrics.width(text, style, size);
        float x = anchor[0];
        if (alignment == 2) {
            x -= advance;
        } else if (alignment != 0) {
            x -= advance * (float)GuiPresentation.d(1312824);
        }
        if (this.canvas) {
            return plan.canvasText(text, anchor[0], anchor[1], color, size, (alignment == 0 ? 1 : (alignment == 2 ? 4 : 2)) | 0x10, style);
        }
        plan.text(text, x, anchor[1] - size * 0.5f, color, false, size);
        return x + advance;
    }

    public float moduleText(RecoveredGui.Runtime state, DrawPlan plan, Expansion expansion, boolean hasCallback, String text, RenderMath.Rect rect, float font, int normal, int highlight) {
        boolean hovering;
        if (!hasCallback) {
            return this.text(plan, text, rect, 0, 0, font, normal);
        }
        RenderMath.Rect expander = new RenderMath.Rect(rect.x, rect.y, rect.height, rect.height);
        float spacing = GuiPresentation.c(1313312);
        float textX = expander.x + expander.width + spacing;
        float advance = this.metrics.width(text, 0, font);
        RenderMath.Rect label = new RenderMath.Rect(textX, rect.y, advance, rect.height);
        RenderMath.Rect combined = new RenderMath.Rect(rect.x, rect.y, expander.width + label.width + spacing, rect.height);
        if (state.click(combined)) {
            expansion.open = !expansion.open;
        }
        this.text(plan, text, label, 0, 0, font, (hovering = state.hover(combined)) ? highlight : normal);
        float background = GuiPresentation.c(hovering ? 1313320 : 1313316);
        plan.color(background, background, background, 1.0f).rect(expander.x, expander.y, expander.width, expander.height, GuiPresentation.c(1313324));
        RenderMath.Rect indicator = expander.inset(GuiPresentation.c(1313328));
        float foreground = GuiPresentation.c(hovering ? 1313336 : 1313332);
        float half = GuiPresentation.c(1313340);
        plan.color(foreground, foreground, foreground, 1.0f).lineWidth(GuiPresentation.c(1313344)).line(indicator.x, indicator.height * half + indicator.y, indicator.x + indicator.width, indicator.height * half + indicator.y);
        if (!expansion.open) {
            float cx = half * indicator.width + indicator.x;
            plan.line(cx, indicator.y, cx, indicator.y + indicator.height);
        }
        return combined.x + combined.width;
    }

    public void binding(RecoveredGui.Runtime state, DrawPlan plan, Binding record, RenderMath.Rect rectangle, float[] accent, boolean modeAllowed) {
        float[] fArray;
        float width;
        String label;
        float font = GuiPresentation.c(1313348);
        boolean active = state.mode == 1 && state.identity == record.identity;
        String string = label = active ? RenderConstants.text(1313462) : RenderModuleAccess.keyName(record.key);
        if (active) {
            width = RecoveredMath.ceiling(this.metrics.width(label, 1, font));
        } else {
            Float cached = this.keyWidths.get(record.key);
            float f = width = cached == null ? 0.0f : cached.floatValue();
            if (width == 0.0f) {
                width = RecoveredMath.ceiling(this.metrics.width(label, 1, font));
                this.keyWidths.put(record.key, Float.valueOf(width));
            }
        }
        RenderMath.Rect button = new RenderMath.Rect(rectangle.x, rectangle.y, width + font, rectangle.height);
        float idle = GuiPresentation.c(1313356);
        if (record.key != 0) {
            fArray = accent;
        } else {
            float[] fArray2 = new float[4];
            fArray2[0] = idle;
            fArray2[1] = idle;
            fArray2[2] = idle;
            fArray = fArray2;
            fArray2[3] = 1.0f;
        }
        float[] base = fArray;
        plan.color(base[0], base[1], base[2], base[3] * GuiPresentation.c(1313352)).rect(button.x, button.y, button.width, button.height, GuiPresentation.c(1313360));
        int color = state.hover(button) ? GuiPresentation.gray(GuiPresentation.c(1313364)) : GuiPresentation.rgba(base[0], base[1], base[2], base[3]);
        this.text(plan, label, button, 1, 1, font, color);
        if (state.click(button)) {
            state.activateBinding(record.identity, key -> {
                record.key = key;
                record.changed.accept(key);
            });
        }
        if (record.key == 0) {
            if (modeAllowed) {
                record.hold = false;
            }
        } else if (modeAllowed) {
            String toggleLabel = RenderConstants.text(1313477);
            float toggleWidth = RecoveredMath.ceiling(this.metrics.width(toggleLabel, 1, font));
            RenderMath.Rect toggle = new RenderMath.Rect(button.x + button.width + GuiPresentation.c(1313360), button.y, toggleWidth + font, button.height);
            if (record.hold || state.hover(rectangle)) {
                float value = GuiPresentation.c(record.hold ? 1313368 : 1313356);
                plan.color(value, value, value, GuiPresentation.c(1313352)).rect(toggle.x, toggle.y, toggle.width, toggle.height, GuiPresentation.c(1313360));
                this.text(plan, toggleLabel, toggle, 1, 1, font, GuiPresentation.gray(GuiPresentation.c(state.hover(toggle) ? 1313368 : 1313356)));
                if (state.click(toggle)) {
                    record.hold = !record.hold;
                }
            }
        }
    }

    public static Icon icon(RenderMath.Rect rect, float[] atlasOrigins, int id, float textureWidth, float textureHeight) {
        float sx = rect.width / GuiPresentation.c(1312816);
        float sy = rect.height / GuiPresentation.c(1312816);
        return new Icon(rect.x - atlasOrigins[id * 2] * sx, rect.y - atlasOrigins[id * 2 + 1] * sy, sx * textureWidth, sy * textureHeight);
    }

    public static float caretAlpha(float frequency, double now) {
        float phase = (float)((double)frequency * now);
        float half = GuiPresentation.c(1312856);
        return half + FloatTrigonometry.sine(phase) * half;
    }

    public void caret(DrawPlan plan, RenderMath.Rect r, float[] color, float frequency, float width, double now) {
        plan.color(color[0], color[1], color[2], color[3] * GuiPresentation.caretAlpha(frequency, now)).lineWidth(width).line(r.x, r.y, r.x, r.y + r.height);
    }

    public void textEntry(RecoveredGui.Runtime state, DrawPlan plan, RenderMath.Rect r, int alignment, float font, double now) {
        float advance = this.text(plan, state.text.toString(), r, alignment, 0, font, -1) + GuiPresentation.c(alignment == 1 ? 1314324 : 1314336);
        float gray = GuiPresentation.c(alignment == 1 ? 1314328 : 1314340);
        this.caret(plan, new RenderMath.Rect(advance, r.y, r.width, r.height), new float[]{gray, gray, gray, 1.0f}, GuiPresentation.c(alignment == 1 ? 1314332 : 1314344), 1.0f, now);
    }

    public void tooltip(DrawPlan plan, Tooltip state, float elapsed) {
        if (!state.requested) {
            state.progress = 0.0f;
        } else {
            state.progress = (float)((double)state.progress + (double)elapsed / GuiPresentation.d(1313136));
            plan.push().translate(state.x, state.y, 0.0f);
            if (state.progress > GuiPresentation.c(1312976)) {
                state.progress = 1.0f;
            } else {
                float smooth = RenderMath.smooth(state.progress);
                plan.opacity(smooth).scale(smooth, smooth, 1.0f);
            }
            float font = GuiPresentation.c(1313088);
            float width = this.metrics.width(state.text, 0, font);
            RenderMath.Rect toast = new RenderMath.Rect((float)((double)width * GuiPresentation.d(1313144) + GuiPresentation.d(1313152)), GuiPresentation.c(1313164), width + GuiPresentation.c(1313160), 20.0f);
            float bg = GuiPresentation.c(1313168);
            plan.color(bg, bg, bg, 1.0f).rect(toast.x, toast.y, toast.width, toast.height, GuiPresentation.c(1313076));
            this.text(plan, state.text, toast, 1, 0, font, GuiPresentation.gray(GuiPresentation.c(1313072)));
            plan.pop();
            state.requested = false;
        }
    }

    public static float unsignedFloat(long value) {
        if (value >= 0L) {
            return value;
        }
        long half = value >>> 1 | value & 1L;
        float converted = half;
        return converted + converted;
    }

    public static float categoryHeight(float height) {
        long signed = RecoveredMath.truncateLong(height);
        long adjusted = RecoveredMath.truncateLong(height - GuiPresentation.c(1313308));
        long sign = signed >> 63;
        return GuiPresentation.unsignedFloat(signed | adjusted & sign);
    }

    public strictfp static final class Tooltip {
        public String text;
        public float x;
        public float y;
        public float progress;
        public boolean requested;

        public void request(String text, int x, int y) {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            this.text = new String(bytes, 0, Math.min(bytes.length, 100), StandardCharsets.UTF_8);
            this.x = x;
            this.y = y;
            this.requested = true;
        }
    }

    public static interface Metrics {
        public float width(String var1, int var2, float var3);
    }

    public strictfp static final class Icon {
        public final float x;
        public final float y;
        public final float width;
        public final float height;

        public Icon(float x, float y, float width, float height) {
            this.x = x;
            this.y = y;
            this.width = width;
            this.height = height;
        }
    }

    public strictfp static final class Expansion {
        public boolean open;
    }

    public strictfp static final class Binding {
        public int key;
        public boolean hold;
        public final Object identity;
        public final IntConsumer changed;

        public Binding(int key, boolean hold, Object identity, IntConsumer changed) {
            this.key = key;
            this.hold = hold;
            this.identity = identity;
            this.changed = changed;
        }
    }
}

