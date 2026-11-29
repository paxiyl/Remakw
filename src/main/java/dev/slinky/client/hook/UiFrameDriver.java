package dev.slinky.client.hook;

public strictfp final class UiFrameDriver {
    public static final double INTERVAL = Double.longBitsToDouble(4575957461383581969L);
    private double previous;
    private int resizeFrames;
    private boolean visible;
    private boolean previouslyChanging;

    public UiFrameDriver(double previous, int resizeFrames, boolean visible, boolean previouslyChanging) {
        this.previous = previous;
        this.resizeFrames = resizeFrames;
        this.visible = visible;
        this.previouslyChanging = previouslyChanging;
    }

    /*
     * WARNING - Removed try catching itself - possible behaviour change.
     */
    public void frame(Surface surface, int width, int height, double scale, double now) {
        if (this.previous < 0.0) {
            this.previous = now;
        }
        if (surface.resize(width, height)) {
            this.resizeFrames = 10;
        } else if (this.resizeFrames > 0) {
            --this.resizeFrames;
        }
        surface.scale(scale);
        double elapsed = now - this.previous;
        if (elapsed > INTERVAL) {
            boolean changing;
            float frameElapsed = (float)elapsed;
            int flags = surface.update(frameElapsed);
            this.visible = (flags & 1) != 0;
            boolean bl = changing = (flags & 2) != 0;
            if (this.visible && (changing || this.previouslyChanging || this.resizeFrames > 0)) {
                surface.begin(now);
                try {
                    surface.draw(frameElapsed);
                }
                finally {
                    surface.end();
                }
                this.previouslyChanging = changing;
            }
            this.previous = now;
        }
        if (this.visible) {
            surface.present(now);
        } else {
            this.previouslyChanging = true;
        }
    }

    public double previousSeconds() {
        return this.previous;
    }

    public int resizeFrames() {
        return this.resizeFrames;
    }

    public boolean visible() {
        return this.visible;
    }

    public boolean previouslyChanging() {
        return this.previouslyChanging;
    }

    public static interface Surface {
        public boolean resize(int var1, int var2);

        public void scale(double var1);

        public int update(float var1);

        public void begin(double var1);

        public void draw(float var1);

        public void end();

        public void present(double var1);
    }
}

