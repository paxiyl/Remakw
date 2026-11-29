package dev.slinky.client.render;

import dev.slinky.client.ForgeInputAdapter;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.hook.RenderHooks;
import dev.slinky.client.numeric.NumericServices;
import dev.slinky.client.render.CanvasFonts;
import dev.slinky.client.render.DrawPlan;
import dev.slinky.client.render.GuiAppearance;
import dev.slinky.client.render.GuiPresentation;
import dev.slinky.client.render.GuiWidgets;
import dev.slinky.client.render.HoldActivation;
import dev.slinky.client.render.InlineModuleSettings;
import dev.slinky.client.render.ProfileIcons;
import dev.slinky.client.render.ProfileServices;
import dev.slinky.client.render.RecoveredGui;
import dev.slinky.client.render.RenderAccess;
import dev.slinky.client.render.RenderConstants;
import dev.slinky.client.render.RenderEventPayload;
import dev.slinky.client.render.RenderMath;
import dev.slinky.client.render.RenderModuleAccess;
import dev.slinky.module.Module;
import dev.slinky.module.ModuleManager;
import dev.slinky.module.impl.GuiModule;
import dev.slinky.setting.BooleanSetting;
import dev.slinky.setting.ColorSetting;
import java.io.IOException;
import java.util.Collections;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.minecraft.client.gui.GuiScreen;
import org.lwjgl.input.Mouse;

public final class RecoveredGuiScreen
extends GuiScreen
implements RenderHooks.GuiFrame {
    private final ModuleManager manager;
    private final GuiModule module;
    private final RecoveredGui.Runtime state;
    private final ProfileServices.Host profiles;
    private List<ProfileServices.Record> profileRows = Collections.emptyList();
    private float profileHeight;
    private final Object newProfile = new Object();
    private final Object hexEdit = new Object();
    private final Map<Module, Float> heights = new IdentityHashMap<Module, Float>();
    private final Map<Module, RecoveredGui.Toggle> toggles = new IdentityHashMap<Module, RecoveredGui.Toggle>();
    private final Map<Module, GuiPresentation.Expansion> expansions = new IdentityHashMap<Module, GuiPresentation.Expansion>();
    private final Map<Module, GuiPresentation.Binding> bindings = new IdentityHashMap<Module, GuiPresentation.Binding>();
    private final Map<String, GuiPresentation.Binding> profileBindings = new HashMap<String, GuiPresentation.Binding>();
    private final GuiPresentation presentation = new GuiPresentation(CanvasFonts::width, true);
    private final InlineModuleSettings inline;
    private int lastMouseX;
    private int lastMouseY;
    private float lastPartialTicks;
    private final GuiPresentation.Tooltip tooltip = new GuiPresentation.Tooltip();
    private float drawScale;
    private float drawOffsetX;
    private float drawOffsetY;
    private final HoldActivation heldAction = new HoldActivation();
    private final Object unloadAction = new Object();
    private static final float BORDER = 0.33f;
    private static final float TRACK_EDGE = 0.2509804f;
    private static final float TRACK_RADIUS = 5.0f;
    private static final float KNOB_RADIUS = 10.0f;
    private static final float EDGE_WIDTH = 2.0f;
    private static final float LABEL_ROW = 19.0f;
    private static final float LABEL_OFFSET = 9.0f;

    public RecoveredGuiScreen(ModuleManager manager, GuiModule module) {
        this(manager, module, manager.input().profiles());
    }

    public RecoveredGuiScreen(ModuleManager manager, GuiModule module, ProfileServices.Host profiles) {
        this.manager = manager;
        this.module = module;
        this.state = module.runtime();
        this.profiles = profiles;
        this.inline = new InlineModuleSettings(manager, this.presentation, this.tooltip);
    }

    private static float c(int at) {
        return RenderConstants.f(at);
    }

    private static double d(int at) {
        return RenderConstants.d(at);
    }

    public boolean func_73868_f() {
        return false;
    }

    public void func_73863_a(int x, int y, float partial) {
        this.lastMouseX = x;
        this.lastMouseY = y;
        this.lastPartialTicks = partial;
    }

    public void func_73866_w_() {
        this.field_146291_p = this.module.findSetting("allow_input").isConfigured() && ((BooleanSetting)this.module.findSetting("allow_input")).isEnabled();
    }

    public void func_146281_b() {
        this.heldAction.reset();
        this.module.screenClosed();
    }

    @Override
    public void drawRecoveredFrame(float partial) {
        this.field_146291_p = ((BooleanSetting)this.module.findSetting("allow_input")).isEnabled();
        DrawPlan plan = this.framePlan(this.field_146297_k.field_71443_c, this.field_146297_k.field_71440_d, this.module.scale(), Mouse.getX(), this.field_146297_k.field_71440_d - Mouse.getY() - 1, RenderAccess.now());
        RenderAccess.submit(new SemanticEvent(10), plan);
    }

    public DrawPlan framePlan(int displayWidth, int displayHeight, float scale, float mouseX, float mouseY, double now) {
        DrawPlan var10;
        try (CanvasFonts.GuiFaceScope fonts = CanvasFonts.guiFace();){
            var10 = this.buildFramePlan(displayWidth, displayHeight, scale, mouseX, mouseY, now);
        }
        return var10;
    }

    private DrawPlan buildFramePlan(int displayWidth, int displayHeight, float scale, float mouseX, float mouseY, double now) {
        float elapsed = this.state.elapsed(now);
        float previousFade = this.state.fade;
        this.heldAction.beginFrame();
        this.state.rawX = mouseX;
        this.state.rawY = mouseY;
        float w = (float)displayWidth / scale;
        float h = (float)displayHeight / scale;
        RenderMath.Rect panel = this.state.beginFrame(w, h, scale, this.module.wide(), now);
        float opacity = RecoveredGuiScreen.fade(previousFade);
        this.drawScale = scale;
        this.drawOffsetX = 0.0f;
        this.drawOffsetY = RecoveredGuiScreen.c(1313236) + opacity * RecoveredGuiScreen.c(1313240) - this.state.scroll;
        DrawPlan plan = new DrawPlan().canvas().push().scale(scale, scale, 1.0f).opacity(opacity).color(RecoveredGuiScreen.c(1313228), RecoveredGuiScreen.c(1313228), RecoveredGuiScreen.c(1313228), RecoveredGuiScreen.c(1313232)).rect(0.0f, 0.0f, w, h, 0.0f).translate(0.0f, this.drawOffsetY, 0.0f);
        RecoveredGui.Layout layout = this.state.layouts.peek();
        RenderMath.Rect tabs = layout.next(RecoveredGuiScreen.c(1312896));
        plan.color(RecoveredGuiScreen.c(1312900), RecoveredGuiScreen.c(1312900), RecoveredGuiScreen.c(1312900), 1.0f).rect(tabs.x, tabs.y, tabs.width, tabs.height, RecoveredGuiScreen.c(1312904));
        float tabWidth = tabs.width / (float)GuiAppearance.TABS.length;
        this.state.selectedAnimation = RecoveredGui.limited(this.state.selectedAnimation, GuiAppearance.tab(this.state.selected), (float)((double)elapsed / RecoveredGuiScreen.d(1312912)));
        RenderMath.Rect highlight = new RenderMath.Rect(tabs.x + this.state.selectedAnimation * tabWidth, tabs.y, tabWidth, tabs.height).inset(RecoveredGuiScreen.c(1312920));
        plan.color(RecoveredGuiScreen.c(1312924), RecoveredGuiScreen.c(1312924), RecoveredGuiScreen.c(1312924), 1.0f).rect(highlight.x, highlight.y, highlight.width, highlight.height, RecoveredGuiScreen.c(1312928));
        String[] labels = GuiAppearance.TABS;
        for (int i = 0; i < labels.length; ++i) {
            RenderMath.Rect r = new RenderMath.Rect(tabs.x + (float)i * tabWidth, tabs.y, tabWidth, tabs.height);
            if (this.state.click(r)) {
                this.state.selected = GuiAppearance.category(i);
                this.state.mode = 0;
            }
            RenderMath.Rect inner = r.inset(RecoveredGuiScreen.c(1312920));
            boolean hover = this.state.hover(inner);
            int color = this.gray(hover ? 1312940 : 1312936);
            this.presentation.text(plan, labels[i], inner, 1, 0, RecoveredGuiScreen.c(1312932), color);
        }
        float difference = (float)GuiAppearance.tab(this.state.selected) - this.state.selectedAnimation;
        plan.push();
        if (difference != 0.0f) {
            float magnitude = Float.intBitsToFloat(Float.floatToRawIntBits(difference) & RenderConstants.i(1313024));
            float alpha = RecoveredGuiScreen.c(1312976) - (magnitude + magnitude);
            if (magnitude > RecoveredGuiScreen.c(1312972)) {
                alpha = 0.0f;
            }
            this.drawOffsetX = (float)((double)difference * ((double)w * RecoveredGuiScreen.d(1313040)));
            plan.opacity(alpha).translate(this.drawOffsetX, 0.0f, 0.0f);
        }
        if (this.state.selected != 5) {
            this.renderCategory(plan, layout, now, elapsed, w, h);
        } else {
            this.renderProfiles(plan, layout, now, w, h);
        }
        plan.unclip().pop();
        this.state.pop();
        int categoryBottom = this.state.contentBottom;
        this.drawOffsetX = 0.0f;
        this.presentation.tooltip(plan, this.tooltip, elapsed);
        plan.unclip().pop();
        if (this.state.modal != 0) {
            float modalOpacity = RecoveredGuiScreen.fade(this.state.modalProgress);
            plan.push().scale(scale, scale, 1.0f).opacity(modalOpacity).color(RecoveredGuiScreen.c(1313228), RecoveredGuiScreen.c(1313228), RecoveredGuiScreen.c(1313228), RecoveredGuiScreen.c(1313232)).rect(0.0f, 0.0f, w, h, 0.0f);
            this.drawOffsetY = RecoveredGuiScreen.c(1313236) + modalOpacity * RecoveredGuiScreen.c(1313240);
            plan.translate(0.0f, this.drawOffsetY, 0.0f);
            this.state.mouseY -= this.state.scroll;
            this.state.resetLayout();
            RenderMath.Rect modalPanel = panel;
            if (panel.width > RecoveredGuiScreen.c(1313172)) {
                modalPanel = new RenderMath.Rect((float)((double)panel.x + (double)(panel.width + RecoveredGuiScreen.c(1313176)) * RecoveredGuiScreen.d(1313080)), panel.y, RecoveredGuiScreen.c(1313172), panel.height);
            }
            RecoveredGui.Layout modalLayout = this.state.push(modalPanel, RecoveredGuiScreen.c(1313016), RecoveredGuiScreen.c(1313020), false);
            this.renderModal(plan, modalLayout, now);
            this.state.pop();
            plan.unclip().pop();
        }
        this.state.contentBottom = categoryBottom;
        this.state.endFrame(h, now);
        this.heldAction.endFrame();
        return plan;
    }

    public void expanded(Module entry, boolean open) {
        GuiPresentation.Expansion expansion = new GuiPresentation.Expansion();
        expansion.open = open;
        this.expansions.put(entry, expansion);
    }

    private static float fade(float progress) {
        return RecoveredGuiScreen.c(1313220) - NumericServices.powf(RecoveredGuiScreen.c(1313220) - progress, RecoveredGuiScreen.c(1313224));
    }

    private static int rgb(float r, float g, float b) {
        return 0xFF000000 | ((int)(r * 255.0f) & 0xFF) << 16 | ((int)(g * 255.0f) & 0xFF) << 8 | (int)(b * 255.0f) & 0xFF;
    }

    private void clip(DrawPlan plan, RecoveredGui.Layout layout) {
        RenderMath.Rect r = layout.clip;
        plan.clip((r.x + this.drawOffsetX) * this.drawScale, (r.y + this.drawOffsetY) * this.drawScale, r.width * this.drawScale, r.height * this.drawScale);
    }

    private void renderCategory(DrawPlan plan, RecoveredGui.Layout layout, double now, float elapsed, float width, float height) {
        ColorSetting.Value accent = this.module.accent();
        layout.autoColumns(RecoveredGuiScreen.c(1313248));
        for (Module entry : GuiAppearance.entries(this.manager, this.state.selected)) {
            float old = this.heights.containsKey(entry) ? this.heights.get(entry).floatValue() : 0.0f;
            RenderMath.Rect outer = layout.next(old);
            if (!RecoveredGui.intersects(new RenderMath.Rect(0.0f, this.state.scroll, width, height), outer)) continue;
            plan.color(RecoveredGuiScreen.c(1313264), RecoveredGuiScreen.c(1313264), RecoveredGuiScreen.c(1313264), 1.0f).rect(outer.x, outer.y, outer.width, outer.height, RecoveredGuiScreen.c(1313268));
            RecoveredGui.Layout inside = this.state.push(outer, RecoveredGuiScreen.c(1313272), 12.0f, true);
            this.clip(plan, inside);
            inside.columns(1);
            RenderMath.Rect title = inside.next(RecoveredGuiScreen.c(1313268));
            GuiPresentation.Expansion expansion = this.expansions.get(entry);
            if (expansion == null) {
                expansion = new GuiPresentation.Expansion();
                this.expansions.put(entry, expansion);
            }
            float advance = this.module.compact() ? this.presentation.moduleText(this.state, plan, expansion, GuiAppearance.expandable(entry), entry.getName(), title, 16.0f, this.gray(1313280), this.gray(1313284)) : this.presentation.text(plan, entry.getName(), title, 0, 0, RecoveredGuiScreen.c(1313276), this.gray(1313280));
            int flags = RenderModuleAccess.observedFlags(entry);
            if ((flags & 1) == 0) {
                GuiPresentation.Binding record = this.bindings.get(entry);
                if (record == null) {
                    record = new GuiPresentation.Binding(entry.getBinding(), entry.isHoldBinding(), entry, key -> {
                        this.manager.setBinding(entry, key);
                        this.manager.persist();
                    });
                    this.bindings.put(entry, record);
                }
                if (this.state.mode != 1 || this.state.identity != entry) {
                    record.key = entry.getBinding();
                    record.hold = entry.isHoldBinding();
                }
                this.presentation.binding(this.state, plan, record, new RenderMath.Rect(advance + RecoveredGuiScreen.c(1313288), title.y, title.width - advance + title.x, title.height), new float[]{accent.red, accent.green, accent.blue, 1.0f}, (flags & 8) == 0);
                if (entry.isHoldBinding() != record.hold) {
                    entry.setHoldBinding(record.hold);
                    this.manager.persist();
                }
            }
            if ((flags & 2) == 0) {
                boolean enabled;
                RenderMath.Rect toggle = new RenderMath.Rect(title.x + title.width + RecoveredGuiScreen.c(1313292), title.y, RecoveredGuiScreen.c(1313296), title.height);
                RecoveredGui.Toggle animation = this.toggles.get(entry);
                if (animation == null) {
                    animation = new RecoveredGui.Toggle();
                    this.toggles.put(entry, animation);
                }
                if ((enabled = GuiWidgets.toggle(this.state, plan, animation, toggle, entry.isEnabled(), new float[]{accent.red, accent.green, accent.blue, 1.0f}, now)) != entry.isEnabled()) {
                    try {
                        this.manager.toggle(entry);
                    }
                    catch (IllegalArgumentException var22) {
                        expansion.open = true;
                        this.state.beginPrompt(var22.getMessage(), () -> {}, now);
                    }
                }
            }
            if (!this.module.compact()) {
                RenderMath.Rect description = inside.next(RecoveredGuiScreen.c(1313268));
                this.presentation.moduleText(this.state, plan, expansion, GuiAppearance.expandable(entry), GuiAppearance.description(entry), description, 14.0f, this.gray(1313300), this.gray(1313304));
            }
            if (expansion.open) {
                this.inline.render(entry, this.state, plan, inside, new float[]{accent.red, accent.green, accent.blue, 1.0f}, now);
            }
            float target = GuiPresentation.categoryHeight(this.state.pop());
            this.heights.put(entry, Float.valueOf(old == 0.0f ? target : RecoveredGui.limited(old, target, (float)((double)elapsed / RecoveredGuiScreen.d(1313256)))));
            plan.unclip();
        }
    }

    private void center(DrawPlan p, String text, RenderMath.Rect r, float font, int color) {
        float measured = CanvasFonts.width(text, 0, font);
        float x = (float)((double)r.width * RecoveredGuiScreen.d(1312824) + (double)r.x) - measured * 0.5f;
        float y = (float)((double)r.height * RecoveredGuiScreen.d(1312824) + (double)(r.y + RecoveredGuiScreen.c(1312832)));
        p.canvasText(text, x, y, color, font, 17);
    }

    public static float[] colorBlend(float[] a, float[] b, float fraction) {
        return GuiWidgets.blend(a, b, fraction);
    }

    private int gray(int at) {
        int g = (int)(RecoveredGuiScreen.c(at) * 255.0f);
        return 0xFF000000 | g << 16 | g << 8 | g;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private void actionEvent(int action, String name) {
        SemanticEvent event = new SemanticEvent(11);
        RenderEventPayload payload = RenderEventPayload.attach(event);
        payload.action = action;
        payload.profileName = name;
        try {
            this.manager.dispatch(event);
        }
        finally {
            RenderEventPayload.detach(event);
        }
        this.state.profileStamp = -1.0;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    private void error(IOException error) {
        SemanticEvent event = new SemanticEvent(12);
        RenderEventPayload payload = RenderEventPayload.attach(event);
        payload.errorCode = error instanceof ProfileServices.Failure ? ((ProfileServices.Failure)error).code : 1;
        payload.message = error.getMessage();
        try {
            this.manager.dispatch(event);
        }
        finally {
            RenderEventPayload.detach(event);
        }
    }

    private void perform(int action, String name, boolean overwrite) {
        try {
            if (action == 0) {
                this.profiles.load(name);
            } else if (action == 1) {
                this.profiles.save(name, overwrite);
            } else if (action == 2) {
                this.profiles.explore();
            } else if (action == 3) {
                this.profiles.delete(name);
            }
            this.actionEvent(action, name);
        }
        catch (IOException var5) {
            this.error(var5);
        }
    }

    private void profileAction(int action, String name, double now) {
        if (action == 1 && name == null) {
            this.error(new ProfileServices.Failure(6003, RenderConstants.text(1313671)));
        } else if (action == 3 && name == null) {
            this.error(new ProfileServices.Failure(6004, RenderConstants.text(1313637)));
        } else if (this.state.profileActionsConfirmed) {
            this.perform(action, name, true);
        } else {
            int at = 1313840 + RenderConstants.i(1313840 + action * 4);
            this.state.beginPrompt(RenderConstants.text(at).replace("%s", name == null ? RenderConstants.text(1313482) : name), () -> {
                this.state.profileActionsConfirmed = true;
                this.perform(action, name, true);
            }, now);
        }
    }

    private void renderProfiles(DrawPlan plan, RecoveredGui.Layout layout, double now, float width, float height) {
        if (this.state.mode == 0 && now > this.state.profileStamp + RecoveredGuiScreen.d(1313048)) {
            try {
                this.profileRows = this.profiles.records();
            }
            catch (IOException var21) {
                this.profileRows = this.profiles.snapshot();
                this.error(var21);
            }
            this.state.profileStamp = now;
        }
        layout.autoColumns(RecoveredGuiScreen.c(1313056));
        float radius = RecoveredGuiScreen.c(1313064);
        float font = RecoveredGuiScreen.c(1313068);
        for (int row = 0; row <= this.profileRows.size(); ++row) {
            ProfileServices.Record record = row == 0 ? null : this.profileRows.get(row - 1);
            RenderMath.Rect outer = layout.next(this.profileHeight);
            if (!RecoveredGui.intersects(new RenderMath.Rect(0.0f, this.state.scroll, width, height), outer)) continue;
            plan.color(RecoveredGuiScreen.c(1313060), RecoveredGuiScreen.c(1313060), RecoveredGuiScreen.c(1313060), 1.0f).rect(outer.x, outer.y, outer.width, outer.height, radius);
            RecoveredGui.Layout inside = this.state.push(outer, RecoveredGuiScreen.c(1313016), 12.0f, true);
            this.clip(plan, inside);
            inside.columns(1);
            RenderMath.Rect head = inside.next(radius);
            float advance = this.presentation.text(plan, record == null ? RenderConstants.text(1313482) : record.name, head, 0, 0, font, this.gray(1313072));
            if (record != null) {
                GuiPresentation.Binding binding = this.profileBindings.get(record.name);
                if (binding == null) {
                    binding = new GuiPresentation.Binding(record.binding, false, record.name, key -> {
                        record.binding = key;
                        this.profiles.bind(record.name, key);
                    });
                    this.profileBindings.put(record.name, binding);
                }
                if (this.state.mode != 1 || this.state.identity != binding.identity) {
                    binding.key = record.binding;
                }
                ColorSetting.Value accent = this.module.accent();
                this.presentation.binding(this.state, plan, binding, new RenderMath.Rect(advance + RecoveredGuiScreen.c(1313076), head.y, head.width - advance + head.x, head.height), new float[]{accent.red, accent.green, accent.blue, 1.0f}, false);
            }
            for (int slot = 0; slot < 4; ++slot) {
                RenderMath.Rect button = new RenderMath.Rect(head.x + head.width - (float)(80 - 20 * slot) - (float)(36 - 12 * slot), head.y, radius, 20.0f);
                boolean enabled = (slot & (record == null ? 1 : 0)) == 0;
                int at = 1313492 + RenderConstants.i(1313492 + slot * 4);
                String label = RenderConstants.text(at);
                ProfileIcons.draw(plan, button, slot, enabled, enabled && this.state.hover(button));
                if (enabled && this.state.hover(button)) {
                    this.tooltip.request(label, RecoveredMath.truncateInt((double)button.x + (double)button.width * RecoveredGuiScreen.d(1313080)), RecoveredMath.truncateInt(button.y));
                }
                if (!enabled || !this.state.click(button)) continue;
                this.profileAction(slot, record == null ? null : record.name, now);
            }
            if (!this.module.compact()) {
                RenderMath.Rect date = inside.next(radius);
                this.presentation.text(plan, record == null ? RenderConstants.text(1313536) : record.date, date, 0, 0, RecoveredGuiScreen.c(1313088), this.gray(1313092));
            }
            this.profileHeight = this.state.pop();
            plan.unclip();
        }
        RenderMath.Rect create = layout.next(this.profileHeight);
        plan.color(RecoveredGuiScreen.c(1313060), RecoveredGuiScreen.c(1313060), RecoveredGuiScreen.c(1313060), RecoveredGuiScreen.c(1312972)).rect(create.x, create.y, create.width, create.height, radius);
        if (this.state.click(create)) {
            this.state.activateText(this.newProfile, RecoveredGui::profileNameFilter);
        }
        if (this.state.textActive(this.newProfile)) {
            RenderMath.Rect input = new RenderMath.Rect(create.x, (float)((double)create.y + (double)create.height * RecoveredGuiScreen.d(1313080) + RecoveredGuiScreen.d(1313104)), create.width, RecoveredGuiScreen.c(1313124));
            this.presentation.textEntry(this.state, plan, input, 1, font, now);
            String name = this.state.takeText();
            if (name != null) {
                this.perform(1, name, false);
            }
        } else {
            this.center(plan, RenderConstants.text(1313821), create, RecoveredGuiScreen.c(1313096), this.gray(this.state.hover(create) ? 1312976 : 1313072));
        }
    }

    private void renderModal(DrawPlan plan, RecoveredGui.Layout parent, double now) {
        this.state.modalDrawing = true;
        this.state.modalProgress = RenderMath.min(RecoveredGuiScreen.c(1314448), (float)((double)this.state.modalProgress + (now - this.state.modalStamp) / RecoveredGuiScreen.d(1314440)));
        parent.columns(1);
        RenderMath.Rect outer = parent.next(this.state.modalHeight);
        plan.color(RecoveredGuiScreen.c(1314452), RecoveredGuiScreen.c(1314452), RecoveredGuiScreen.c(1314452), 1.0f).rect(outer.x, outer.y, outer.width, outer.height, RecoveredGuiScreen.c(1314456));
        RecoveredGui.Layout inner = this.state.push(outer, RecoveredGuiScreen.c(1314460), 12.0f, true);
        this.clip(plan, inner);
        inner.columns(1);
        RenderMath.Rect heading = inner.next(RecoveredGuiScreen.c(1314456));
        this.presentation.text(plan, this.state.title, heading, 0, 0, RecoveredGuiScreen.c(1314464), this.gray(1314468));
        RenderMath.Rect close = new RenderMath.Rect(heading.width - heading.height + heading.x, heading.y, heading.height, heading.height);
        float inset = (float)((double)close.width * RecoveredGuiScreen.d(1314488));
        boolean hover = this.state.hover(close);
        plan.color(RecoveredGuiScreen.c(hover ? 1314476 : 1314472), RecoveredGuiScreen.c(hover ? 1314480 : 1314472), RecoveredGuiScreen.c(hover ? 1314480 : 1314472), 1.0f).lineWidth(RecoveredGuiScreen.c(1314484)).line(close.x + inset, close.y + inset, close.x + close.width - inset, close.y + close.height - inset).line(close.x + close.width - inset, close.y + inset, close.x + inset, close.y + close.height - inset);
        boolean closePressed = this.state.click(close);
        int mode = this.state.modal;
        if (mode == 1 || mode == 4) {
            RenderMath.Rect input = inner.next(RecoveredGuiScreen.c(1314496));
            plan.color(RecoveredGuiScreen.c(1314504), RecoveredGuiScreen.c(1314504), RecoveredGuiScreen.c(1314504), 1.0f).lineWidth(RecoveredGuiScreen.c(1314484)).roundedStroke(input.x, input.y, input.width, input.height, RecoveredGuiScreen.c(1314460));
            if (!this.state.textActive(this.state.identity)) {
                this.state.finishModal(true);
            } else {
                this.presentation.textEntry(this.state, plan, input.inset(RecoveredGuiScreen.c(1314508)), 1, RecoveredGuiScreen.c(1314500), now);
                if (mode == 1) {
                    this.state.submitModalText();
                } else {
                    this.state.filterOptions(now);
                    RenderMath.Rect pair = null;
                    Integer chosen = null;
                    for (int i = 0; i < this.state.matches.size(); ++i) {
                        if ((i & 1) == 0) {
                            pair = inner.next(RecoveredGuiScreen.c(1314520));
                        }
                        RenderMath.Rect button = new RenderMath.Rect(pair.x + (float)(i & 1) * pair.width * RecoveredGuiScreen.c(1314524), pair.y, pair.width * RecoveredGuiScreen.c(1314524), pair.height);
                        int index = this.state.matches.get(i);
                        this.presentation.text(plan, this.state.options.get(index), button, 0, 0, RecoveredGuiScreen.c(1314464), this.gray(this.state.hover(button) ? 1314448 : 1314468));
                        if (!this.state.click(button)) continue;
                        chosen = index;
                    }
                    if (this.state.overflow != 0) {
                        RenderMath.Rect note = inner.next(RecoveredGuiScreen.c(1314520));
                        this.presentation.text(plan, RenderConstants.text(1314705).replace("%u", Integer.toString(Math.min(this.state.overflow, 9999))), note, 0, 0, RecoveredGuiScreen.c(1314500), this.gray(1314472));
                    }
                    if (chosen != null) {
                        this.state.choose(chosen);
                    }
                }
            }
        } else if (mode == 3) {
            RenderMath.Rect prompt = inner.next(RecoveredGuiScreen.c(1314496));
            this.presentation.text(plan, this.state.prompt, prompt, 0, 0, RecoveredGuiScreen.c(1314500), this.gray(1314468));
            RenderMath.Rect button = inner.next(RecoveredGuiScreen.c(1314496));
            boolean over = this.state.hover(button);
            plan.color(RecoveredGuiScreen.c(over ? 1314476 : 1314468), RecoveredGuiScreen.c(over ? 1314480 : 1314528), RecoveredGuiScreen.c(over ? 1314480 : 1314528), 1.0f).rect(button.x, button.y, button.width, button.height, RecoveredGuiScreen.c(1314532));
            this.center(plan, RenderConstants.text(1314696), button, RecoveredGuiScreen.c(1314500), this.gray(1314448));
            if (this.state.click(button)) {
                this.state.confirmPrompt();
            }
        } else if (mode == 2) {
            this.renderColor(plan, inner);
        }
        this.state.modalHeight = this.state.pop();
        plan.unclip();
        this.state.modalDrawing = false;
        this.state.modalStamp = now;
        if (closePressed && this.state.modal != 0) {
            this.state.finishModal(true);
        }
    }

    private static float[] sample(float[][] stops, float t) {
        if (stops.length == 1) {
            return stops[0];
        }
        float position = RenderMath.clamp(0.0f, 1.0f, t) * (float)(stops.length - 1);
        int index = Math.min(stops.length - 2, (int)position);
        float f = position - (float)index;
        float[] color = new float[4];
        for (int c = 0; c < 4; ++c) {
            color[c] = stops[index][c] + (stops[index + 1][c] - stops[index][c]) * f;
        }
        return color;
    }

    private void renderColor(DrawPlan plan, RecoveredGui.Layout layout) {
        String value;
        RenderMath.Rect row = layout.next(RecoveredGuiScreen.c(1314536));
        plan.color(this.state.rgb[0], this.state.rgb[1], this.state.rgb[2], 1.0f).rect(row.x, row.y, row.height, row.height, RecoveredGuiScreen.c(1314532));
        plan.color(0.33f, 0.33f, 0.33f, 1.0f).lineWidth(1.0f).roundedStroke(row.x, row.y, row.height, row.height, RecoveredGuiScreen.c(1314532));
        String hex = String.format(Locale.ROOT, "%02x%02x%02x", (int)(RecoveredMath.truncateLong(this.state.rgb[0] * RecoveredGuiScreen.c(1314540)) & 0xFFL), (int)(RecoveredMath.truncateLong(this.state.rgb[1] * RecoveredGuiScreen.c(1314540)) & 0xFFL), (int)(RecoveredMath.truncateLong(this.state.rgb[2] * RecoveredGuiScreen.c(1314540)) & 0xFFL));
        plan.canvasText(RenderConstants.text(1314681) + (this.state.textActive(this.hexEdit) ? this.state.text.toString() : hex), row.x + row.height + RecoveredGuiScreen.c(1314460), row.y, this.gray(1314472), RecoveredGuiScreen.c(1314456), 9);
        if (this.state.click(row)) {
            this.state.activateText(this.hexEdit, RecoveredGui::hexFilter);
        }
        if (this.state.textActive(this.hexEdit) && (value = this.state.takeText()) != null) {
            this.state.hex(value);
        }
        for (int component = 0; component < 3; ++component) {
            float[][] stops;
            RenderMath.Rect label = layout.next(19.0f);
            plan.canvasText(RenderConstants.text(component == 0 ? 1314642 : (component == 1 ? 1314646 : 1314657)), label.x, label.y + 9.0f, this.gray(1314468), RecoveredGuiScreen.c(1314500), 9);
            RenderMath.Rect slider = layout.next(RecoveredGuiScreen.c(1314500));
            float edge = 1.0f;
            RenderMath.Rect track = new RenderMath.Rect(slider.x + edge, slider.y, slider.width - 2.0f, slider.height);
            if (component == 0) {
                int steps = (int)RecoveredGuiScreen.c(1314560);
                stops = new float[steps + 1][];
                for (int i = 0; i <= steps; ++i) {
                    stops[i] = RecoveredGui.hsl((float)i / (float)steps, this.state.hsl[1], this.state.hsl[2], 255);
                }
            } else {
                stops = new float[][]{RecoveredGui.hsl(this.state.hsl[0], component == 1 ? 0.0f : this.state.hsl[1], component == 2 ? 0.0f : this.state.hsl[2], 255), RecoveredGui.hsl(this.state.hsl[0], component == 1 ? RecoveredGuiScreen.c(1314448) : this.state.hsl[1], component == 2 ? RecoveredGuiScreen.c(1314448) : this.state.hsl[2], 255)};
            }
            plan.pillGradient(track, 5.0f, stops);
            plan.color(0.2509804f, 0.2509804f, 0.2509804f, 1.0f).lineWidth(2.0f).roundedStroke(track.x, track.y, track.width, track.height, 5.0f);
            float outer = 10.0f + edge;
            float px = (slider.width - 2.0f * outer) * this.state.hsl[component] + slider.x + outer;
            float py = (float)((double)slider.height * RecoveredGuiScreen.d(1314616) + (double)slider.y);
            float[] under = RecoveredGuiScreen.sample(stops, this.state.hsl[component]);
            plan.color(under[0], under[1], under[2], 1.0f).op("circle", px, py, 10.0f);
            plan.color(0.2509804f, 0.2509804f, 0.2509804f, 1.0f).lineWidth(2.0f).circleStroke(px, py, 10.0f);
            this.state.colorSlider(slider, component, outer);
        }
        RenderMath.Rect label = layout.next(19.0f);
        plan.canvasText(RenderConstants.text(1314667), label.x, label.y + 9.0f, this.gray(1314468), RecoveredGuiScreen.c(1314500), 9);
        row = layout.next(RecoveredGuiScreen.c(1314520));
        float x = row.x;
        float width = (row.width + RecoveredGuiScreen.c(1314564)) * RecoveredGuiScreen.c(1314568);
        float spacing = RecoveredGuiScreen.c(1314460) + width;
        for (int back = 8; back > 0; --back) {
            int index = this.state.historyIndex >= back ? this.state.historyIndex - back : this.state.historyIndex + 8 - back;
            float[] color = this.state.history[index];
            RenderMath.Rect button = new RenderMath.Rect(x, row.y, width, row.height);
            plan.color(color[0], color[1], color[2], 1.0f).rect(button.x, button.y, button.width, button.height, 5.0f);
            boolean over = this.state.hover(button);
            float edge = over ? 0.55f : 0.33f;
            plan.color(edge, edge, edge, 1.0f).lineWidth(1.0f).roundedStroke(button.x, button.y, button.width, button.height, 5.0f);
            if (this.state.click(button)) {
                this.state.selectHistory(index);
            }
            x += spacing;
        }
    }

    public void func_146274_d() {
        ForgeInputAdapter.mouse(this.manager);
        super.func_146274_d();
    }

    public void func_146282_l() {
        if ((ForgeInputAdapter.keyboard(this.manager) & 0xFF) == 0) {
            super.func_146282_l();
        } else {
            this.field_146297_k.func_152348_aa();
        }
    }

    protected void func_73869_a(char character, int key) {
        if (key == 1) {
            this.manager.requestEnabled(this.module, false);
        } else {
            super.func_73869_a(character, key);
        }
    }
}

