package dev.slinky.client;

import dev.slinky.client.BindingInput;
import java.util.Objects;

public final class InputQuery {
    private final BindingInput keys;

    public InputQuery(BindingInput keys) {
        this.keys = Objects.requireNonNull(keys);
    }

    public int query(Request request, Host host) {
        boolean unchanged = true;
        if (request.type == 2) {
            unchanged = this.keys.update(request.key, request.requested, request.toggle);
        }
        if (!host.environmentAvailable()) {
            return 0;
        }
        int result = host.dispatch(request, unchanged);
        if ((result & 0xFF) != 0 || request.type != 2 || unchanged || request.key == 0) {
            return result;
        }
        if (host.ready() && !host.guiEnabled()) {
            if (host.friendsEnabled() && request.type == 2 && request.requested == 1 && request.key == 3) {
                host.friendAction();
            }
            if (!host.moduleBindings(request.key, request.requested)) {
                host.profileBindings(request.key, request.requested);
            }
            return result;
        }
        return result;
    }

    public static final class Request {
        public int type;
        public int key;
        public int x;
        public int y;
        public byte requested;
        public byte toggle;
        public float wheel;
        public byte[] utf8 = new byte[0];

        public Request(int type, int key, boolean down) {
            this.type = type;
            this.key = key;
            this.requested = (byte)(down ? 1 : 0);
        }
    }

    public static interface Host {
        public boolean environmentAvailable();

        public int dispatch(Request var1, boolean var2);

        public boolean ready();

        public boolean guiEnabled();

        public boolean friendsEnabled();

        public void friendAction();

        public boolean moduleBindings(int var1, byte var2);

        public void profileBindings(int var1, byte var2);
    }
}

