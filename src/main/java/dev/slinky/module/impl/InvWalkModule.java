package dev.slinky.module.impl;

import dev.slinky.client.ClientContext;
import dev.slinky.client.KeyState;
import dev.slinky.client.RecoveredMath;
import dev.slinky.client.SemanticEvent;
import dev.slinky.client.StatusText;
import dev.slinky.client.packet.NetworkSendAdapter;
import dev.slinky.module.EvidenceModule;
import dev.slinky.module.ModuleCategory;
import java.util.Arrays;
import net.minecraft.client.gui.inventory.GuiInventory;
import net.minecraft.client.settings.GameSettings;
import net.minecraft.client.settings.KeyBinding;
import net.minecraft.inventory.Container;
import net.minecraft.inventory.ContainerPlayer;
import net.minecraft.network.NetworkManager;
import net.minecraft.network.Packet;
import net.minecraft.network.play.client.C0DPacketCloseWindow;
import net.minecraft.network.play.client.C0EPacketClickWindow;
import net.minecraft.network.play.client.C16PacketClientStatus;

public final class InvWalkModule
extends EvidenceModule {
    private final State state = new State();
    private KeyBinding[] changedKeys;
    private KeyBinding changedSprint;

    @Override
    public String statusText() {
        return !this.findSetting("mode").isConfigured() ? null : StatusText.label(this.getName(), this.choice("mode"));
    }

    public InvWalkModule() {
        super("invwalk", "Inv Walk", ModuleCategory.MOVEMENT);
    }

    @Override
    public boolean listens(int type) {
        return type == 17 || type == 5 || type == 23 || type == 25;
    }

    private static NetworkManager receiver(ClientContext c) {
        return c.minecraft().func_147114_u() == null ? null : c.minecraft().func_147114_u().func_147298_b();
    }

    @Override
    public synchronized void onEvent(ClientContext c, SemanticEvent e) {
        Live a = new Live(c, e.type == 23 ? e.receiver : InvWalkModule.receiver(c));
        if (e.type == 17) {
            this.state.update(a, this.choice("mode"), this.choice("stop_on_click"), this.choice("stop_non_inv"), (int)RecoveredMath.truncateLong(this.number("stop_duration")));
        } else if (e.type == 23) {
            int action;
            int kind = e.packet instanceof C16PacketClientStatus ? 0 : (e.packet instanceof C0EPacketClickWindow ? 1 : (e.packet instanceof C0DPacketCloseWindow ? 2 : -1));
            int n = action = kind == 0 ? ((C16PacketClientStatus)e.packet).func_149435_c().ordinal() : -1;
            if (this.state.packet(a, e.packet, kind, action, this.choice("mode"))) {
                e.cancelled = true;
            }
        } else if (e.type == 25) {
            if (this.state.finish(a)) {
                e.cancelled = true;
            }
        } else if (e.type == 5 && e.module == this && !e.enabled) {
            this.state.flush(a);
        }
    }

    private void restoreKeys() {
        if (this.changedKeys != null) {
            for (KeyBinding key : this.changedKeys) {
                KeyState.restore(key);
            }
            this.changedKeys = null;
        }
        if (this.changedSprint != null) {
            KeyState.restore(this.changedSprint);
            this.changedSprint = null;
        }
    }

    @Override
    protected synchronized void onDisable(ClientContext c) {
        this.state.flush(new Live(c, InvWalkModule.receiver(c)));
        this.restoreKeys();
    }

    @Override
    public synchronized void onWorldUnload(ClientContext c) {
        this.state.flush(new Live(c, InvWalkModule.receiver(c)));
        this.state.clear();
        this.restoreKeys();
    }

    static /* synthetic */ KeyBinding[] access$002(InvWalkModule x0, KeyBinding[] x1) {
        x0.changedKeys = x1;
        return x1;
    }

    public static final class State {
        public final Object[] packets = new Object[32];
        public int count;
        public int tick;
        public int phase;
        public int lastTick;
        public boolean stopped;
        public boolean busy;

        public boolean flush(Access a) {
            if (this.count == 0) {
                return false;
            }
            boolean valid = a.connection();
            for (int i = 0; i < this.count; ++i) {
                if (valid) {
                    a.send(this.packets[i]);
                }
                this.packets[i] = null;
            }
            this.count = 0;
            return valid;
        }

        public boolean finish(Access a) {
            if (!this.busy && this.flush(a)) {
                this.lastTick = this.tick;
                return a.ready();
            }
            return false;
        }

        public boolean packet(Access a, Object packet, int kind, int action, int mode) {
            if (mode != 1) {
                return false;
            }
            if (kind == 0) {
                if (action == 2) {
                    this.phase = 2;
                    return true;
                }
                return false;
            }
            if (kind == 1) {
                if (this.phase == 2) {
                    a.send(a.open());
                    this.phase = 3;
                    this.busy = true;
                } else if (this.count == 0 && !this.busy) {
                    this.lastTick = this.tick;
                    return false;
                }
            } else {
                if (kind != 2) {
                    return false;
                }
                if (this.phase == 2) {
                    return true;
                }
                if (this.count == 0) {
                    return false;
                }
            }
            if (this.count != 32 && packet != null) {
                this.packets[this.count++] = packet;
            }
            return true;
        }

        private boolean recent(int duration) {
            return Integer.compareUnsigned(this.tick - this.lastTick, duration) < 0;
        }

        public void update(Access a, int mode, int interact, int other, int duration) {
            boolean active;
            boolean[] pressed = new boolean[5];
            boolean moving = false;
            for (int i = 0; i < 5; ++i) {
                pressed[i] = a.physical(i);
                moving |= pressed[i];
            }
            boolean block = mode == 1 && interact != 2 && this.count != 0;
            boolean stop = interact == 0 && block;
            ++this.tick;
            if (!a.screen()) {
                if (this.phase != 0) {
                    State.set(a, pressed);
                }
                this.phase = 0;
                if (!a.ready()) {
                    return;
                }
                active = false;
            } else {
                boolean deny;
                if (!a.inventoryScreen()) {
                    this.phase = 1;
                    if (mode == 1) {
                        boolean var15 = block | !moving;
                        boolean blocked = var15 || interact != 2 && this.recent(duration);
                        block = other != 2 || blocked;
                        boolean bl = stop = interact == 0 && blocked || other == 0 && block;
                    }
                    if (stop) {
                        State.zero(a);
                    } else {
                        State.set(a, pressed);
                    }
                    this.finishUpdate(a, block, stop);
                    return;
                }
                if (mode != 1) {
                    this.phase = 3;
                    active = true;
                    deny = false;
                } else {
                    boolean allowed;
                    deny = true;
                    if (!a.cursorStack()) {
                        if (this.phase == 1) {
                            deny = block;
                        } else {
                            boolean craft = false;
                            for (int i = 0; i < 4; ++i) {
                                if (!a.craftingStack(i)) continue;
                                craft = true;
                                break;
                            }
                            if (!craft) {
                                deny = block;
                            }
                        }
                    }
                    boolean bl = allowed = moving && !deny;
                    if (this.phase == 2 && !allowed) {
                        a.send(a.open());
                        this.phase = 3;
                    } else if (this.count == 0 && this.phase == 3 && allowed && (interact == 2 || !this.recent(duration))) {
                        a.send(a.close());
                        this.phase = 2;
                    }
                    deny |= this.phase == 3;
                    active = this.phase != 0;
                }
                boolean bl = stop = interact == 0 && (block |= interact != 2 && deny);
            }
            if (active || this.stopped || stop) {
                if (stop) {
                    State.zero(a);
                } else {
                    State.set(a, pressed);
                }
            }
            this.finishUpdate(a, block, stop);
        }

        private static void set(Access a, boolean[] pressed) {
            for (int i = 0; i < 5; ++i) {
                a.key(i, pressed[i]);
            }
        }

        private static void zero(Access a) {
            for (int i = 0; i < 5; ++i) {
                a.key(i, false);
            }
        }

        private void finishUpdate(Access a, boolean block, boolean stop) {
            if (block) {
                a.stopSprint();
            }
            this.stopped = stop;
            this.busy = false;
        }

        public void clear() {
            Arrays.fill(this.packets, null);
            this.count = 0;
            this.tick = 0;
            this.phase = 0;
            this.lastTick = 0;
            this.stopped = false;
            this.busy = false;
        }
    }

    private final class Live
    implements Access {
        private final ClientContext context;
        private final NetworkManager receiver;
        private final KeyBinding[] keys;

        Live(ClientContext c, NetworkManager receiver) {
            this.context = c;
            this.receiver = receiver;
            GameSettings s = c.minecraft().field_71474_y;
            this.keys = new KeyBinding[]{s.field_74351_w, s.field_74368_y, s.field_74370_x, s.field_74366_z, s.field_74314_A};
        }

        @Override
        public boolean screen() {
            return this.context.minecraft().field_71462_r != null;
        }

        @Override
        public boolean inventoryScreen() {
            return this.context.minecraft().field_71462_r instanceof GuiInventory;
        }

        @Override
        public boolean ready() {
            return this.context.inputReady();
        }

        @Override
        public boolean physical(int key) {
            return KeyState.physical(this.keys[key]);
        }

        @Override
        public boolean cursorStack() {
            return this.context.player() != null && this.context.player().field_71071_by.func_70445_o() != null;
        }

        @Override
        public boolean craftingStack(int index) {
            if (this.context.player() == null) {
                return false;
            }
            Container container = this.context.player().field_71069_bz;
            return container instanceof ContainerPlayer && ((ContainerPlayer)container).field_75181_e.func_70301_a(index) != null;
        }

        @Override
        public boolean connection() {
            return this.receiver != null && this.receiver.func_150724_d();
        }

        @Override
        public void send(Object packet) {
            if (this.connection()) {
                NetworkSendAdapter.sendDirect(this.receiver, (Packet)packet);
            }
        }

        @Override
        public Object open() {
            return new C16PacketClientStatus(C16PacketClientStatus.EnumState.OPEN_INVENTORY_ACHIEVEMENT);
        }

        @Override
        public Object close() {
            return new C0DPacketCloseWindow(0);
        }

        @Override
        public void key(int index, boolean value) {
            InvWalkModule.access$002(InvWalkModule.this, this.keys);
            KeyState.set(this.keys[index], value);
        }

        @Override
        public void stopSprint() {
            if (this.context.player() != null) {
                this.context.player().func_70031_b(false);
            }
            InvWalkModule.this.changedSprint = this.context.minecraft().field_71474_y.field_151444_V;
            KeyState.set(InvWalkModule.this.changedSprint, false);
        }
    }

    public static interface Access {
        public boolean screen();

        public boolean inventoryScreen();

        public boolean ready();

        public boolean physical(int var1);

        public boolean cursorStack();

        public boolean craftingStack(int var1);

        public boolean connection();

        public void send(Object var1);

        public Object open();

        public Object close();

        public void key(int var1, boolean var2);

        public void stopSprint();
    }
}

