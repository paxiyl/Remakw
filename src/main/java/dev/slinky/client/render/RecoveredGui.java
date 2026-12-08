package dev.slinky.client.render;

import dev.slinky.client.RecoveredMath;
import dev.slinky.client.numeric.FloatNumeric;
import dev.slinky.client.render.GuiWidgets;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderMath;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

public strictfp final class RecoveredGui {
    private static float c(int at) {
        return RenderConstants.f(at);
    }

    private static double d(int at) {
        return RenderConstants.d(at);
    }

    public static RenderMath.Rect rounded(RenderMath.Rect r) {
        return new RenderMath.Rect(FloatNumeric.round(r.x), FloatNumeric.round(r.y), FloatNumeric.round(r.width), FloatNumeric.round(r.height));
    }

    public static boolean intersects(RenderMath.Rect a, RenderMath.Rect b) {
        return !(a.x > b.x + b.width || b.x > a.x + a.width || a.y > b.y + b.height || b.y > a.y + a.height);
    }

    public static float[] range(Runtime runtime, Object lowId, Object highId, Slider low, Slider high, RenderMath.Rect r, float lower, float upper, float min, float max, float step, float displayScale, double now) {
        float difference = max - min;
        float ratio = (float)((double)((float)(now - low.stamp)) / RecoveredGui.d(1314080));
        low.animation = RecoveredGui.limited(low.animation, RenderMath.clamp(0.0f, RecoveredGui.c(1314076), (lower - min) / difference), ratio);
        high.animation = RecoveredGui.limited(high.animation, RenderMath.clamp(0.0f, RecoveredGui.c(1314076), (upper - min) / difference), ratio);
        low.stamp = high.stamp = now;
        float lowX = RenderMath.lerp(r.x, r.x + r.width, low.animation);
        float highX = RenderMath.lerp(r.x, r.x + r.width, high.animation);
        RenderMath.Rect[] hits = GuiWidgets.rangeHits(r, r, lowX, highX);
        float a = low.action(runtime, lowId, r, hits[0], lower, min, max, step, displayScale);
        float b = upper;
        if (low.active) {
            if (a > upper) {
                b = a;
            }
        } else {
            b = high.action(runtime, highId, r, hits[1], upper, min, max, step, displayScale);
            if (a > b) {
                a = b;
            }
        }
        return new float[]{a, b};
    }

    public static float limited(float a, float b, float t) {
        return RenderMath.lerp(a, b, RenderMath.min(RecoveredGui.c(1304784), t));
    }

    public static float parseNumber(String text) {
        byte[] input = RecoveredGui.bytes(text);
        int i = 0;
        int sign = 1;
        int integer = 0;
        if (input.length > 0 && input[0] == 45) {
            i = 1;
            sign = -1;
        }
        while (i < input.length && (input[i] & 0xFF) - 48 < 10 && (input[i] & 0xFF) >= 48) {
            integer = integer * 10 + (input[i] & 0xFF) - 48;
            ++i;
        }
        if (i < input.length && (input[i] & 0xFF | 2) == 46) {
            float fraction = 0.0f;
            float multiplier = RecoveredGui.c(1314008);
            ++i;
            while (i < input.length && (input[i] & 0xFF) - 48 < 10 && (input[i] & 0xFF) >= 48) {
                fraction += (float)((input[i] & 0xFF) - 48) * multiplier;
                multiplier = (float)((double)multiplier * RecoveredGui.d(1314016));
                ++i;
            }
            return ((float)integer + fraction) * (float)sign;
        }
        return integer * sign;
    }

    public static void numericFilter(StringBuilder text, int character) {
        int b = character & 0xFF;
        if (text.length() != 100 && (b >= 48 && b <= 57 || b == 45 || b == 46 || b == 44)) {
            text.append((char)b);
        }
    }

    public static void catalogFilter(StringBuilder text, int character) {
        if (text.length() <= 99 && RenderMath.catalogCharacter(character)) {
            text.append((char)(character & 0xFF));
        }
    }

    public static void profileNameFilter(StringBuilder text, int character) {
        int b = character & 0xFF;
        if (text.length() < 15 && (b - 32 & 0xFF) < 95 && b != 47 && b != 92) {
            text.append((char)b);
        }
    }

    public static void hexFilter(StringBuilder text, int character) {
        if (text.length() <= 5) {
            int b = character & 0xFF;
            if ((b - 65 & 0xFF) <= 5) {
                b |= 0x20;
            } else if ((b - 97 & 0xFF) >= 6 && (b - 48 & 0xFF) >= 10) {
                return;
            }
            text.append((char)b);
        }
    }

    private static byte[] bytes(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    private static String clip(String s, int n) {
        byte[] a = RecoveredGui.bytes(s);
        return new String(a, 0, Math.min(n, a.length), StandardCharsets.UTF_8);
    }

    public static boolean substring(byte[] candidate, byte[] search) {
        if (search.length == 0) {
            return true;
        }
        for (int start = 0; start <= candidate.length - search.length; ++start) {
            int matched = 0;
            while (RecoveredGui.lower(candidate[start + matched] & 0xFF) == RecoveredGui.lower(search[matched] & 0xFF)) {
                if (++matched != search.length) continue;
                return true;
            }
        }
        return false;
    }

    private static int lower(int b) {
        return (b - 65 & 0xFF) < 26 ? b | 0x20 : b;
    }

    public static float[] rgbToHsl(float[] rgb, boolean history, boolean modal) {
        float b;
        float r = rgb[0];
        float g = rgb[1];
        float max = b = rgb[2];
        float min = b;
        if (!Float.isNaN(g)) {
            max = RenderMath.max(b, g);
            min = RenderMath.min(b, g);
        }
        if (!Float.isNaN(r)) {
            max = RenderMath.max(max, r);
            min = RenderMath.min(min, r);
        }
        float half = RecoveredGui.c(modal ? 1314524 : 1314400);
        float one = RecoveredGui.c(modal ? 1314484 : 1314404);
        float six = RecoveredGui.c(modal ? 1314560 : 1314412);
        float sum = max + min;
        float light = half * sum;
        float hue = 0.0f;
        float saturation = 0.0f;
        if (max != min) {
            float den;
            float diff = max - min;
            float f = den = half < light ? one - max - min : sum;
            hue = max == r ? (g - b) / diff + (g < b ? six : 0.0f) : (max == g ? (b - r) / diff + RecoveredGui.c(modal ? 1314484 : 1314404) : (max == b ? (r - g) / diff + RecoveredGui.c(modal ? 1314508 : 1314408) : light));
            saturation = diff / den;
            hue /= six;
        }
        return new float[]{hue, saturation, light};
    }

    private static float clamp(float v) {
        return v < 0.0f ? 0.0f : RenderMath.min(RecoveredGui.c(2838936), v);
    }

    private static float wrap(float v) {
        float one = RecoveredGui.c(2838936);
        if (v < 0.0f) {
            v += one;
        }
        if (one < v) {
            v += RecoveredGui.c(2838948);
        }
        return v;
    }

    private static float channel(float h, float high, float low) {
        if (RecoveredGui.c(2838952) > h) {
            return (high - low) * h * RecoveredGui.c(2838960) + low;
        }
        if (RecoveredGui.c(2838940) > h) {
            return high;
        }
        return RecoveredGui.c(2838956) > h ? (RecoveredGui.c(2838956) - h) * (high - low) * RecoveredGui.c(2838960) + low : low;
    }

    public static float[] hsl(float hue, float saturation, float light, int alpha) {
        if ((hue = FloatNumeric.remainder(hue, RecoveredGui.c(2838936))) < 0.0f) {
            hue += RecoveredGui.c(2838936);
        }
        saturation = RecoveredGui.clamp(saturation);
        light = RecoveredGui.clamp(light);
        float high = RecoveredGui.c(2838940) >= light ? (saturation + RecoveredGui.c(2838936)) * light : saturation + light - light * saturation;
        float low = light + light - high;
        return new float[]{RecoveredGui.clamp(RecoveredGui.channel(RecoveredGui.wrap(RecoveredGui.c(2838944) + hue), high, low)), RecoveredGui.clamp(RecoveredGui.channel(RecoveredGui.wrap(hue), high, low)), RecoveredGui.clamp(RecoveredGui.channel(RecoveredGui.wrap(hue + RecoveredGui.c(2838964)), high, low)), (float)(alpha & 0xFF) / RecoveredGui.c(2838968)};
    }

    public static float floor(float value) {
        int bits = Float.floatToRawIntBits(value);
        int exponent = bits >>> 23 & 0xFF;
        if (exponent >= 150) {
            return value;
        }
        if (exponent >= 127) {
            int keep = -1 << (22 - exponent & 0x1F);
            int discard = ~keep;
            return (bits & discard) == 0 ? value : Float.intBitsToFloat(bits + (-(bits >>> 31) & discard) & keep);
        }
        if (bits >= 0) {
            return 0.0f;
        }
        return value == 0.0f ? value : RecoveredGui.c(2868916);
    }

    public strictfp static final class Toggle {
        public float progress;
        public double stamp;

        public boolean animate(boolean value, double now) {
            double elapsed = (float)(now - this.stamp);
            if (elapsed > RecoveredGui.d(1313856)) {
                this.progress = value ? 1.0f : 0.0f;
            } else if (value) {
                if (RecoveredGui.c(1313872) > this.progress) {
                    this.progress = RenderMath.min((float)((double)this.progress + elapsed / RecoveredGui.d(1313856)), RecoveredGui.c(1313872));
                }
            } else if (this.progress > 0.0f) {
                this.progress = RenderMath.max((float)((double)this.progress + elapsed / RecoveredGui.d(1313864)), 0.0f);
            }
            this.stamp = now;
            return value;
        }

        public float smooth() {
            return RenderMath.smooth(this.progress);
        }
    }

    public strictfp static final class Slider {
        public boolean active;
        public float animation;
        public double stamp;

        public float update(Runtime runtime, Object id, RenderMath.Rect track, float value, float min, float max, float step, float displayScale, boolean decimal, double now) {
            return this.update(runtime, id, track, track, value, min, max, step, displayScale, now);
        }

        public float update(Runtime runtime, Object id, RenderMath.Rect track, RenderMath.Rect hit, float value, float min, float max, float step, float displayScale, double now) {
            float fraction = RenderMath.clamp(0.0f, RecoveredGui.c(1313988), (value - min) / (max - min));
            this.animation = RecoveredGui.limited(this.animation, fraction, (float)((double)((float)(now - this.stamp)) / RecoveredGui.d(1313992)));
            this.stamp = now;
            return this.action(runtime, id, track, hit, value, min, max, step, displayScale);
        }

        public float action(Runtime runtime, Object id, RenderMath.Rect track, RenderMath.Rect hit, float value, float min, float max, float step, float displayScale) {
            if (runtime.click(hit)) {
                this.active = true;
                if (runtime.modifier) {
                    runtime.activateText(id, RecoveredGui::numericFilter);
                }
            } else if (!runtime.down && !runtime.textActive(id)) {
                this.active = false;
            }
            if (!this.active) {
                return value;
            }
            if (runtime.textActive(id)) {
                String input = runtime.takeText();
                if (input == null) {
                    return value;
                }
                value = RecoveredGui.parseNumber(input);
                if (displayScale != 0.0f) {
                    value /= displayScale;
                }
            } else {
                value = (max - min) * ((runtime.mouseX - track.x) / track.width) + min;
            }
            if (step != 0.0f) {
                value = FloatNumeric.round(value / step) * step;
            }
            return min >= value ? min : (value >= max ? max : value);
        }
    }

    public strictfp static final class Runtime {
        public int mode;
        public int modal;
        public int selected;
        public boolean down;
        public boolean consumed;
        public boolean modifier;
        public boolean closeRequested;
        public boolean modalDrawing;
        public boolean submitted;
        public float mouseX;
        public float mouseY;
        public float rawX;
        public float rawY;
        public float scroll;
        public float scrollMaximum;
        public float fade;
        public float selectedAnimation;
        public float modalProgress;
        public float modalHeight;
        public float tooltipProgress;
        public double stamp;
        public double modalStamp;
        public double profileStamp;
        public Object identity;
        public Filter filter;
        public IntConsumer binding;
        public Consumer<String> textCompletion;
        public Runnable completion;
        public final StringBuilder text = new StringBuilder();
        public String title;
        public String prompt;
        public float[] rgb;
        public float[] hsl;
        public final float[][] history = new float[8][3];
        public int historyIndex;
        public List<String> options = Collections.emptyList();
        public final List<Integer> matches = new ArrayList<Integer>();
        public int overflow;
        public double searchStamp;
        public final Deque<Layout> layouts = new ArrayDeque<Layout>();
        public int contentBottom;
        public boolean[] sliderActive = new boolean[3];
        public boolean profileActionsConfirmed;
        private Consumer<Integer> selection;

        public void start(double now) {
            this.fade = 0.0f;
            this.stamp = now;
        }

        public Layout push(RenderMath.Rect input, float spacing, float inset, boolean scissor) {
            RenderMath.Rect r = input;
            if (!this.layouts.isEmpty()) {
                RenderMath.Rect parent = this.layouts.peek().rect;
                float x = parent.x > input.x ? parent.x : input.x;
                float y = parent.y > input.y ? parent.y : input.y;
                float w = input.width;
                float h = input.height;
                if (w + x > parent.x + parent.width && 0.0f > (w = parent.x + parent.width - x)) {
                    w = 0.0f;
                }
                if (h + y > parent.y + parent.height && 0.0f > (h = parent.y + parent.height - y)) {
                    h = 0.0f;
                }
                r = new RenderMath.Rect(x, y, w, h);
            }
            Layout l = new Layout(r.inset(inset), spacing, inset);
            l.scissor = scissor;
            if (scissor) {
                l.clip = RecoveredGui.rounded(input).inset(spacing);
            }
            this.layouts.push(l);
            return l;
        }

        public float pop() {
            Layout l = this.layouts.pop();
            float height = l.end();
            if (l.y > (float)this.contentBottom) {
                this.contentBottom = RecoveredMath.truncateInt(l.y);
            }
            return height;
        }

        public void resetLayout() {
            this.layouts.clear();
            this.contentBottom = 0;
        }

        public boolean hover(RenderMath.Rect r) {
            return !(this.modal != 0 && !this.modalDrawing || !r.contains(this.mouseX, this.mouseY) || this.mode != 0 && this.mode != 3);
        }

        public boolean click(RenderMath.Rect r) {
            if (this.hover(r) && this.down && !this.consumed) {
                this.consumed = true;
                return true;
            }
            return false;
        }

        public void finishFrame() {
            if (this.down && !this.consumed) {
                this.consumed = true;
            }
            this.consumed = this.down;
        }

        public void activateBinding(Object id, IntConsumer callback) {
            this.mode = 1;
            this.identity = id;
            this.binding = callback;
        }

        public void activateText(Object id, Filter callback) {
            if ((this.mode & 0xFFFFFFFE) != 2 || this.identity != id) {
                this.mode = 2;
                this.text.setLength(0);
                this.submitted = false;
                this.identity = id;
                this.filter = callback;
            }
        }

        public boolean textActive(Object id) {
            return (this.mode & 0xFFFFFFFE) == 2 && this.identity == id;
        }

        public void releaseText() {
            if (this.mode == 2) {
                this.mode = 3;
            }
        }

        public String takeText() {
            if ((this.mode & 0xFFFFFFFE) == 2 && this.submitted) {
                this.mode = 0;
                this.submitted = false;
                return this.text.toString();
            }
            return null;
        }

        public void clearInteraction() {
            this.mode = 0;
            this.down = false;
        }

        public boolean input(int kind, int key, int x, int y, float wheel, boolean pressed, byte[] utf8) {
            if (kind == 1) {
                this.rawX = x;
                this.rawY = y;
                return false;
            }
            if (kind == 3) {
                if (this.modal == 0) {
                    this.scroll = wheel * RecoveredGui.c(1312880) + this.scroll;
                }
                return false;
            }
            if (kind != 2) {
                return false;
            }
            if (pressed) {
                if ((this.mode & 0xFFFFFFFE) == 2) {
                    if (key == 1 && this.mode != 3) {
                        this.mode = 0;
                        return true;
                    }
                    if (key == 83) {
                        if (this.text.length() > 0) {
                            this.text.setLength(this.text.length() - 1);
                        }
                        return true;
                    }
                    if (key == 85) {
                        if (this.text.length() > 0) {
                            this.submitted = true;
                        }
                        return true;
                    }
                    if (key == 87) {
                        this.mode = 0;
                        return true;
                    }
                    if (key != 1) {
                        for (int i = 0; i < Math.min(4, utf8.length) && utf8[i] != 0; ++i) {
                            this.filter.append(this.text, utf8[i] & 0xFF);
                        }
                        return true;
                    }
                } else {
                    if (this.mode == 1) {
                        this.binding.accept(key != 1 && key != 87 ? key : 0);
                        this.mode = 0;
                        return true;
                    }
                    if (this.mode == 0 && this.modal != 0 && key == 87) {
                        this.finishModal(true);
                        return true;
                    }
                }
            }
            if (key == 100 || key == 101) {
                this.modifier = pressed;
            } else if (key == 1) {
                this.down = pressed;
            }
            return false;
        }

        public long inputWord(long incomingSavedRsi, long callerStateWord, int kind, int key, int x, int y, float wheel, boolean pressed, byte[] utf8) {
            long saved = incomingSavedRsi;
            if (kind == 2 && pressed && Integer.compareUnsigned(this.mode, 1) <= 0) {
                saved = callerStateWord;
            }
            return this.input(kind, key, x, y, wheel, pressed, utf8) ? saved & 0xFFFFFF00L | 1L : 0L;
        }

        public void beginText(String title, Object user, Filter filter, Consumer<String> callback, double now) {
            this.finishModal(true);
            this.modal = 1;
            this.title = title;
            this.modalStamp = now;
            this.modalHeight = 0.0f;
            this.modalProgress = 0.0f;
            this.textCompletion = callback;
            this.completion = () -> callback.accept(null);
            this.activateText(user, filter);
        }

        public void beginPrompt(String message, Runnable callback, double now) {
            this.finishModal(true);
            this.modal = 3;
            this.title = RenderConstants.text(1314628);
            this.prompt = RecoveredGui.clip(message, 100);
            this.completion = callback;
            this.modalStamp = now;
            this.modalHeight = 0.0f;
            this.modalProgress = 0.0f;
        }

        public void beginColor(float[] color, Consumer<float[]> callback, double now) {
            this.beginColor("Color", color, callback, now);
        }

        public void beginColor(String label, float[] color, Consumer<float[]> callback, double now) {
            this.finishModal(true);
            this.modal = 2;
            this.title = label;
            this.rgb = (float[])color.clone();
            this.hsl = RecoveredGui.rgbToHsl(this.rgb, false, false);
            this.completion = () -> callback.accept((float[])this.rgb.clone());
            this.modalStamp = now;
            this.modalHeight = 0.0f;
            this.modalProgress = 0.0f;
            Arrays.fill(this.sliderActive, false);
        }

        public void beginOptions(String title, List<String> candidates, Consumer<Integer> callback, double now) {
            this.finishModal(true);
            this.modal = 4;
            this.title = title;
            this.options = new ArrayList<String>(candidates);
            this.completion = () -> callback.accept(null);
            this.selection = callback;
            this.modalStamp = now;
            this.modalHeight = 0.0f;
            this.modalProgress = 0.0f;
            this.matches.clear();
            this.overflow = 0;
            this.searchStamp = 0.0;
            this.activateText(this, RecoveredGui::catalogFilter);
            this.releaseText();
        }

        public void choose(int index) {
            this.selection.accept(index);
            this.finishModal(false);
        }

        public void finishModal(boolean apply) {
            this.mode = 0;
            int old = this.modal;
            if ((old == 1 || old == 2 || old == 4) && apply && this.completion != null) {
                this.completion.run();
            }
            if (old == 2 && this.rgb != null) {
                boolean found = false;
                for (int back = 8; back > 0; --back) {
                    int index = this.historyIndex >= back ? this.historyIndex - back : this.historyIndex + 8 - back;
                    float[] p = this.history[index];
                    if (this.rgb[0] != p[0] || this.rgb[1] != p[1] || this.rgb[2] != p[2]) continue;
                    found = true;
                    break;
                }
                if (!found) {
                    this.historyIndex = this.historyIndex >= 1 ? this.historyIndex - 1 : 7;
                    this.history[this.historyIndex] = (float[])this.rgb.clone();
                }
            }
            if (old == 4) {
                this.matches.clear();
                this.overflow = 0;
            }
            if (old != 0) {
                this.modal = 0;
            }
        }

        public void confirmPrompt() {
            if (this.completion != null) {
                this.completion.run();
            }
            this.finishModal(false);
        }

        public void submitModalText() {
            String s = this.takeText();
            if (s != null) {
                this.textCompletion.accept(s);
                this.finishModal(false);
            }
        }

        public void filterOptions(double now) {
            if (!(RecoveredGui.d(1314512) > now - this.searchStamp)) {
                this.matches.clear();
                this.overflow = 0;
                byte[] search = RecoveredGui.bytes(this.text.toString());
                for (int row = 0; row < this.options.size(); ++row) {
                    byte[] candidate = RecoveredGui.bytes(this.options.get(row));
                    if (candidate.length < search.length || !RecoveredGui.substring(candidate, search)) continue;
                    if (this.matches.size() >= 30) {
                        ++this.overflow;
                        continue;
                    }
                    this.matches.add(row);
                }
                this.searchStamp = now;
            }
        }

        public boolean colorSlider(RenderMath.Rect r, int component, float inset) {
            if (this.click(r)) {
                this.sliderActive[component] = true;
            } else {
                if (!this.down) {
                    this.sliderActive[component] = false;
                    return false;
                }
                if (!this.sliderActive[component]) {
                    return false;
                }
            }
            this.hsl[component] = RenderMath.clamp(0.0f, RecoveredGui.c(1314624), (this.mouseX - r.x - inset) / (r.width - 2.0f * inset));
            this.rgb = RecoveredGui.hsl(this.hsl[0], this.hsl[1], this.hsl[2], 255);
            return true;
        }

        public void hex(String hex) {
            if (hex.length() > 5) {
                for (int i = 0; i < 3; ++i) {
                    int a = hex.charAt(2 * i) & 0xFF;
                    int b = hex.charAt(2 * i + 1) & 0xFF;
                    int high = a + ((byte)a >= 97 ? 169 : 208) & 0xFF;
                    int low = b + ((byte)b >= 97 ? 169 : 208) & 0xFF;
                    this.rgb[i] = (float)((double)(high << 4 | low) / RecoveredGui.d(1314552));
                }
            }
            this.hsl = RecoveredGui.rgbToHsl(this.rgb, false, true);
        }

        public void selectHistory(int index) {
            this.rgb = (float[])this.history[index].clone();
            this.hsl = RecoveredGui.rgbToHsl(this.rgb, true, true);
        }

        public float elapsed(double now) {
            return (float)(now - this.stamp);
        }

        public RenderMath.Rect beginFrame(float width, float height, float scale, boolean wide, double now) {
            if (0.0f > this.scroll) {
                this.scroll = 0.0f;
            } else if (this.scroll > this.scrollMaximum) {
                this.scroll = this.scrollMaximum;
            }
            this.mouseX = this.rawX * (RecoveredGui.c(1312976) / scale);
            this.mouseY = this.rawY * (RecoveredGui.c(1312976) / scale) + this.scroll;
            float elapsed = this.elapsed(now);
            this.fade = RenderMath.min(RecoveredGui.c(1312976), (float)((double)this.fade + (double)elapsed / RecoveredGui.d(1313008)));
            float panelWidth = RenderMath.min(width, RecoveredGui.c(wide ? 1312964 : 1312968));
            float left = (width - panelWidth) * RecoveredGui.c(1312972);
            this.resetLayout();
            RenderMath.Rect panel = new RenderMath.Rect(left, 0.0f, panelWidth, height);
            this.push(panel, RecoveredGui.c(1313016), RecoveredGui.c(1313020), false).columns(1);
            return panel;
        }

        public void endFrame(float height, double now) {
            this.scrollMaximum = RenderMath.max(0.0f, (float)this.contentBottom - height + RecoveredGui.c(1313020));
            this.finishFrame();
            this.stamp = now;
        }
    }

    public strictfp static final class Layout {
        public RenderMath.Rect rect;
        public RenderMath.Rect clip;
        public float spacing;
        public float inset;
        public float y;
        public float x;
        public int columns = 1;
        public int count;
        public boolean scissor;
        final RenderMath.Rect[] cache = new RenderMath.Rect[4];

        Layout(RenderMath.Rect r, float spacing, float inset) {
            this.rect = r;
            this.spacing = spacing;
            this.inset = inset;
            this.x = r.x;
            this.y = r.y;
        }

        private void flush(float initial) {
            if (this.count != 0) {
                int last = this.count - 1;
                RenderMath.Rect p = this.cache[last & 3];
                float bottom = p.y + p.height;
                float result = initial;
                for (int i = last - last % this.columns; i <= last; ++i) {
                    result = RenderMath.max(bottom, result);
                }
                if (result != initial) {
                    this.y = result + this.spacing;
                }
            }
        }

        public void columns(int requested) {
            this.flush(RecoveredGui.c(1312804));
            this.columns = requested == 0 ? 1 : Math.min(4, requested);
            this.count = 0;
        }

        public void autoColumns(float width) {
            this.flush(RecoveredGui.c(1312808));
            this.columns = RecoveredMath.truncateInt((this.rect.width + this.spacing) / (width + this.spacing));
            this.columns = this.columns == 0 ? 1 : Math.min(4, this.columns);
            this.count = 0;
        }

        public RenderMath.Rect next(float height) {
            RenderMath.Rect raw;
            float ny;
            float w;
            float nx;
            int current;
            RenderMath.Rect previous;
            RenderMath.Rect rect = previous = (current = this.count++) >= this.columns ? this.cache[current - this.columns & 3] : null;
            if (current % this.columns != 0) {
                RenderMath.Rect left = this.cache[current - 1 & 3];
                nx = left.x + left.width + this.spacing;
                w = left.width;
                ny = current >= this.columns ? this.spacing + (previous.y + previous.height) : this.y;
            } else {
                nx = this.x;
                if (current < this.columns) {
                    ny = this.y;
                    w = (this.rect.width - (float)(this.columns - 1) * this.spacing) / (float)this.columns;
                } else {
                    ny = previous.y + previous.height + this.spacing;
                    w = previous.width;
                }
            }
            this.cache[current & 3] = raw = new RenderMath.Rect(nx, ny, w, height);
            return RecoveredGui.rounded(raw);
        }

        public float end() {
            this.flush(RecoveredGui.c(1312800));
            return this.spacing + this.spacing + (this.y - this.rect.y);
        }
    }

    public static interface Filter {
        public void append(StringBuilder var1, int var2);
    }
}

