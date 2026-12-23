package com.aimyard.game;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Surface;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Hosts the game (bundled in assets/) in a full-screen WebView and feeds it
 * high-rate gyroscope data through a JavaScript bridge.
 */
public class MainActivity extends Activity implements SensorEventListener {
    private static final String HOST = "https://appassets.aimyard.local/";

    private FrameLayout root;
    private WebView web;
    private volatile GlView gl;   // native engine, null while the web renderer is used
    private SensorManager sensors;
    private Sensor gyro;

    // gyro integration (guarded by 'lock')
    private final Object lock = new Object();
    private long lastStamp = 0;
    private double accYaw = 0, accPitch = 0;
    private float biasX = 0, biasY = 0, biasZ = 0;
    private int biasN = 0;
    private static final int BIAS_SAMPLES = 200;
    private float sumX, sumY, sumZ;

    private float refreshHz = 60f;

    // online play: hosting relay + LAN discovery (see NetHost)
    private NetHost net;

    /**
     * Many high-refresh phones run apps at 60 Hz unless the window asks for a
     * faster display mode. Ask for the fastest mode at the current resolution
     * so the WebView can present frames at 90/120/144 Hz where supported.
     */
    private void requestHighestRefreshRate() {
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                Display d = getWindowManager().getDefaultDisplay();
                Display.Mode cur = d.getMode(), best = cur;
                for (Display.Mode m : d.getSupportedModes()) {
                    if (m.getPhysicalWidth() == cur.getPhysicalWidth() && m.getPhysicalHeight() == cur.getPhysicalHeight()
                            && m.getRefreshRate() > best.getRefreshRate()) best = m;
                }
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.preferredDisplayModeId = best.getModeId();
                lp.preferredRefreshRate = best.getRefreshRate();
                getWindow().setAttributes(lp);
                refreshHz = best.getRefreshRate();
            } else {
                refreshHz = getWindowManager().getDefaultDisplay().getRefreshRate();
            }
        } catch (Throwable t) { /* keep the default mode */ }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= 28) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        requestHighestRefreshRate();

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setAllowFileAccess(false);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);
        // online play connects to ws:// hosts on the local network from the https asset origin
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        net = new NetHost(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.addJavascriptInterface(new Bridge(), "AimyardNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (!url.startsWith(HOST)) return null;
                String path = url.substring(HOST.length());
                int q = path.indexOf('?');
                if (q >= 0) path = path.substring(0, q);
                if (path.isEmpty()) path = "index.html";
                try {
                    InputStream in = getAssets().open("web/" + path);
                    return new WebResourceResponse(mime(path), "utf-8", in);
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
                }
            }
        });
        web.loadUrl(HOST + "index.html");

        sensors = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensors != null) gyro = sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        hideSystemUi();
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (gyro != null) sensors.registerListener(this, gyro, SensorManager.SENSOR_DELAY_FASTEST);
        synchronized (lock) { lastStamp = 0; }
    }

    @Override
    protected void onPause() {
        if (gyro != null) sensors.unregisterListener(this);
        GlView v = gl;
        if (v != null && v.healthy()) prefs().edit().putInt("tries", 0).apply(); // left normally, not a crash
        web.evaluateJavascript("window.__aimyard && window.__aimyard.openMenu()", null);
        web.onPause();
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.__aimyard && window.__aimyard.openMenu()", null);
    }

    @Override
    protected void onDestroy() {
        if (net != null) { net.stop(); net.scanStop(); }
        if (gl != null) gl.stop();
        web.destroy();
        super.onDestroy();
    }

    private int rotation() {
        if (Build.VERSION.SDK_INT >= 30 && getDisplay() != null) return getDisplay().getRotation();
        //noinspection deprecation
        return getWindowManager().getDefaultDisplay().getRotation();
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        if (e.sensor.getType() != Sensor.TYPE_GYROSCOPE) return;
        float gx = e.values[0], gy = e.values[1], gz = e.values[2];
        synchronized (lock) {
            if (lastStamp == 0) { lastStamp = e.timestamp; return; }
            double dt = (e.timestamp - lastStamp) * 1e-9;
            lastStamp = e.timestamp;
            if (dt <= 0 || dt > 0.1) return;

            // learn the resting bias from still samples
            if (biasN < BIAS_SAMPLES && Math.abs(gx) + Math.abs(gy) + Math.abs(gz) < 0.12f) {
                sumX += gx; sumY += gy; sumZ += gz; biasN++;
                if (biasN == BIAS_SAMPLES) {
                    biasX = sumX / BIAS_SAMPLES; biasY = sumY / BIAS_SAMPLES; biasZ = sumZ / BIAS_SAMPLES;
                }
            }
            gx -= biasX; gy -= biasY; gz -= biasZ;

            // device axes (portrait): x right, y up, z out of screen.
            // yaw = turning left, pitch = tilting up, relative to the screen.
            double yawL, pitchU;
            switch (rotation()) {
                case Surface.ROTATION_90:  yawL = gx;  pitchU = -gy; break;
                case Surface.ROTATION_270: yawL = -gx; pitchU = gy;  break;
                case Surface.ROTATION_180: yawL = -gy; pitchU = -gx; break;
                default:                   yawL = gy;  pitchU = gx;  break;
            }
            // tiny dead zone against residual drift
            if (Math.abs(yawL) < 0.003) yawL = 0;
            if (Math.abs(pitchU) < 0.003) pitchU = 0;
            accYaw += yawL * dt;
            accPitch += pitchU * dt;
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    // ------------------------------------------------------------------ native engine
    /** Two starts in a row that never reached 240 frames: something crashes, use the web renderer. */
    private SharedPreferences prefs() { return getSharedPreferences("engine", MODE_PRIVATE); }

    private boolean startEngine() {
        final int tries = prefs().getInt("tries", 0);
        if (tries >= 2) return false;
        prefs().edit().putInt("tries", tries + 1).commit();
        final CountDownLatch done = new CountDownLatch(1);
        runOnUiThread(new Runnable() { @Override public void run() {
            try {
                if (gl != null) { gl.stop(); root.removeView(gl); gl = null; } // the page was reloaded: start clean
                GlView v = new GlView(MainActivity.this, refreshHz, new Runnable() { @Override public void run() { prefs().edit().putInt("tries", 0).apply(); } });
                root.addView(v, 0, new FrameLayout.LayoutParams(-1, -1));
                root.setBackground(null); getWindow().setBackgroundDrawable(null);
                web.setBackgroundColor(Color.TRANSPARENT);
                gl = v;
            } catch (Throwable t) { gl = null; }
            done.countDown();
        } });
        try { done.await(5, TimeUnit.SECONDS); } catch (InterruptedException e) { return false; }
        return gl != null;
    }

    private class Bridge {
        /** Starts the native engine; false = the page should draw with WebGL itself. */
        @JavascriptInterface
        public boolean glStart() { return startEngine(); }

        /** One piece of the draw stream. Returns the gyro motion ("yaw,pitch"), or "!reason" on failure. */
        @JavascriptInterface
        public String glSubmit(String s, int words) {
            GlView v = gl;
            if (v == null) return "!no engine";
            String e = v.submit(s, words);
            return e.isEmpty() ? takeGyro() : e;
        }

        /** The player switched the engine on again after a failure. */
        @JavascriptInterface
        public void glReset() { prefs().edit().putInt("tries", 0).commit(); }

        /** Radians turned since the last call, "yaw,pitch". */
        @JavascriptInterface
        public String takeGyro() {
            synchronized (lock) {
                String s = accYaw + "," + accPitch;
                accYaw = 0; accPitch = 0;
                return s;
            }
        }

        @JavascriptInterface
        public void recalibrate() {
            synchronized (lock) {
                biasN = 0; sumX = sumY = sumZ = 0;
                biasX = biasY = biasZ = 0;
            }
        }

        @JavascriptInterface
        public boolean hasGyro() { return gyro != null; }

        @JavascriptInterface
        public float refreshRate() { return refreshHz; }

        // ---- online play
        /** Host a match: returns this phone's Wi-Fi address, or "ERR reason". */
        @JavascriptInterface
        public String netHost(int port) { return net.start(port); }

        @JavascriptInterface
        public void netStop() { net.stop(); }

        @JavascriptInterface
        public String netPoll() { return net.poll(); }

        @JavascriptInterface
        public void netSend(int id, String text) { net.send(id, text); }

        @JavascriptInterface
        public void netKick(int id) { net.kick(id); }

        @JavascriptInterface
        public void netInfo(String json) { net.setInfo(json); }

        @JavascriptInterface
        public void lanStart() { net.scanStart(); }

        @JavascriptInterface
        public String lanList() { return net.list(); }

        @JavascriptInterface
        public String localIp() { return NetHost.localIp(); }
    }
}
