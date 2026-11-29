package dev.slinky.client.hook;

import dev.slinky.client.hook.GlCacheResync;
import dev.slinky.client.hook.GlStateCacheSnapshot;
import org.lwjgl.opengl.GL11;

public final class GlStateScope
implements AutoCloseable {
    private static final Attributes OPENGL = new Attributes(){

        @Override
        public void pushServer() {
            GL11.glPushAttrib((int)1048575);
        }

        @Override
        public void pushClient() {
            GL11.glPushClientAttrib((int)3);
        }

        @Override
        public void popClient() {
            GL11.glPopClientAttrib();
        }

        @Override
        public void popServer() {
            GL11.glPopAttrib();
        }
    };
    private static int depth;
    private final Attributes attributes;
    private final Runnable restoreCache;
    private boolean server;
    private boolean client;
    private boolean closed;
    private boolean counted;

    GlStateScope(Attributes attributes, Runnable restoreCache) {
        this.attributes = attributes;
        this.restoreCache = restoreCache;
        try {
            attributes.pushServer();
            this.server = true;
            attributes.pushClient();
            this.client = true;
        }
        catch (Error | RuntimeException var6) {
            try {
                this.close();
            }
            catch (Error | RuntimeException var5) {
                var6.addSuppressed(var5);
            }
            throw var6;
        }
    }

    public static GlStateScope open() {
        GlStateCacheSnapshot cache = GlStateCacheSnapshot.capture();
        GlStateScope scope = new GlStateScope(OPENGL, cache::restore);
        ++depth;
        scope.counted = true;
        return scope;
    }

    public static boolean active() {
        return depth > 0;
    }

    @Override
    public void close() {
        if (!this.closed) {
            this.closed = true;
            if (this.counted) {
                --depth;
            }
            Throwable failure = null;
            if (this.client) {
                failure = GlStateScope.restore(this.attributes::popClient, failure);
            }
            if (this.server) {
                failure = GlStateScope.restore(this.attributes::popServer, failure);
            }
            failure = GlStateScope.restore(this.restoreCache, failure);
            if (this.counted && depth == 0 && failure == null) {
                failure = GlStateScope.restore(GlCacheResync::run, failure);
            }
            if (failure instanceof RuntimeException) {
                throw (RuntimeException)failure;
            }
            if (failure instanceof Error) {
                throw (Error)failure;
            }
        }
    }

    private static Throwable restore(Runnable action, Throwable failure) {
        try {
            action.run();
        }
        catch (Error | RuntimeException var3) {
            if (failure == null) {
                return var3;
            }
            failure.addSuppressed(var3);
        }
        return failure;
    }

    static interface Attributes {
        public void pushServer();

        public void pushClient();

        public void popClient();

        public void popServer();
    }
}

