package com.aimyard.game;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.view.Surface;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * One replay video: H.264 pictures from the GPU thread (they are drawn straight onto the
 * encoder's surface) and AAC sound, written to Movies/Aimyard as MP4. Pictures carry their
 * exact time, so it does not matter how long each one takes to draw.
 */
final class VideoOut {
    final int w, h, fps;
    private final int rate, audioRate;
    /** 0 = the phone's encoder with everything asked for, 1 = with as little as possible, 2 = Android's own software encoder. */
    private final int way;
    private final String name;
    private final Context app;

    private MediaCodec video;
    private Surface input;
    private MediaMuxer muxer;
    private Uri uri;              // Android 10+: entry in the media store
    private File file;            // before that: the file itself
    private ParcelFileDescriptor fd;
    private final File pcm;
    private OutputStream pcmOut;
    private final CountDownLatch soundReady = new CountDownLatch(1);
    private Thread writer;
    private volatile String error = null;
    private volatile boolean cancelled = false, done = false;
    private volatile Uri shareUri;
    private volatile long frame = 0;
    private volatile boolean soundDone = false, ended = false;
    private String missing = "";
    private volatile long swapSince = 0;
    private String noSound = null;

    // What happened, for the report the player can copy when no file came out.
    private static final StringBuilder LOG = new StringBuilder();
    static synchronized void log(String s) { if (LOG.length() > 6000) LOG.delete(0, 2000); LOG.append(s).append('\n'); android.util.Log.i("Aimyard", s); }
    static synchronized String report() {
        return Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + " (" + Build.VERSION.SDK_INT + "), " + Build.HARDWARE + "\n" + LOG;
    }
    /** Called when the encoder needs its surface no more. */
    Runnable onClosed = null;

    VideoOut(Context c, int w, int h, int fps, int rate, int audioRate, String name, int way) {
        app = c.getApplicationContext(); this.w = w; this.h = h; this.fps = fps; this.rate = rate; this.audioRate = audioRate; this.name = name; this.way = way;
        pcm = new File(app.getCacheDir(), "replay-sound-" + System.nanoTime() + ".pcm"); // one each: a cancelled video may still be closing
    }

    Surface surface() { return input; }
    /** Around the hand-over of a picture: it may wait for the encoder, but not forever. */
    void swapping(boolean on) { long t = System.nanoTime(); if (on) swapStart = t; else swapNs += t - swapStart; swapSince = on ? SystemClock.uptimeMillis() : 0; }
    private long swapStart = 0;
    private volatile long swapNs = 0;
    /** Time the GPU thread worked, waiting for the encoder included. */
    volatile long workNs = 0;
    /** Pictures drawn, ms spent waiting for the encoder, ms spent drawing them. */
    String stats() { return frame + "," + swapNs / 1000000 + "," + Math.max(0, workNs - swapNs) / 1000000; }
    /** Time of the next picture, in nanoseconds. */
    long nextTime() { return frame++ * 1000000000L / fps; }
    String state() { return error != null ? "!" + error : done ? "done " + name + ".mp4" + missing + (noSound == null ? "" : " (without sound: " + noSound + ")") : soundDone ? "run" : "sound"; }
    String error() { return error; }
    Uri uri() { return shareUri; }

    // ------------------------------------------------------------------ start
    private MediaFormat format() {
        // the phone may doubt that it can do this live, and it does not have to: the pictures keep their exact times whatever rate is promised here
        int said = way == 0 ? fps : Math.min(fps, way == 1 ? 60 : 30);
        MediaFormat f = MediaFormat.createVideoFormat("video/avc", w, h);
        f.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        f.setInteger(MediaFormat.KEY_BIT_RATE, (int) ((long) rate * said / fps));
        f.setInteger(MediaFormat.KEY_FRAME_RATE, said);
        f.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        if (way == 0) {
            f.setInteger(MediaFormat.KEY_PRIORITY, 1); // not real time, but as fast as it can: without a wanted speed the chip may take it easy
            f.setInteger(MediaFormat.KEY_OPERATING_RATE, 1000);
            f.setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709);
            f.setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED);
            f.setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO);
            f.setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileHigh);
            f.setInteger(MediaFormat.KEY_LEVEL, (long) w * h * fps > 2100000L * 64 ? MediaCodecInfo.CodecProfileLevel.AVCLevel52 : MediaCodecInfo.CodecProfileLevel.AVCLevel42);
        }
        return f;
    }

    private static MediaCodec software() throws Exception {
        for (MediaCodecInfo c : new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()) {
            String n = c.getName().toLowerCase(java.util.Locale.US);
            if (!c.isEncoder() || !n.startsWith("c2.android.") && !n.startsWith("omx.google.")) continue;
            for (String t : c.getSupportedTypes()) if (t.equalsIgnoreCase("video/avc")) return MediaCodec.createByCodecName(c.getName());
        }
        throw new Exception("no software encoder");
    }

    /** Opens the encoder and the file. Returns "" or what went wrong. */
    String open() {
        try {
            log("video " + w + "x" + h + " " + fps + " fps, way " + way);
            video = way == 2 ? software() : MediaCodec.createEncoderByType("video/avc");
            log("encoder " + video.getName());
            video.configure(format(), null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            input = video.createInputSurface(); video.start();
            openFile();
            pcmOut = new BufferedOutputStream(new FileOutputStream(pcm), 1 << 16);
        } catch (Throwable t) { fail("start", t); release(false); closeSurface(); return error; }
        writer = new Thread(new Runnable() { @Override public void run() { write(); } }, "aimyard-video");
        writer.start();
        return "";
    }

    @SuppressWarnings("deprecation")
    private void openFile() throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Video.Media.DISPLAY_NAME, name + ".mp4");
            v.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
            v.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Aimyard");
            v.put(MediaStore.Video.Media.IS_PENDING, 1);
            ContentResolver r = app.getContentResolver();
            uri = r.insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
            if (uri == null) throw new Exception("no place in the gallery");
            fd = r.openFileDescriptor(uri, "rw");
            muxer = new MediaMuxer(fd.getFileDescriptor(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "Aimyard");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new Exception("no access to the Movies folder");
            file = new File(dir, name + ".mp4");
            muxer = new MediaMuxer(file.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        }
    }

    // ------------------------------------------------------------------ from the game
    /** 16 bit stereo sound in pieces, null = that was all. */
    void sound(byte[] b) {
        try { if (b != null) pcmOut.write(b); else { pcmOut.close(); soundReady.countDown(); } } catch (Exception e) { fail("sound", e); }
    }
    /** All pictures are drawn. */
    void end() { ended = true; try { video.signalEndOfInputStream(); } catch (Exception e) { fail("end", e); } }
    void cancel() {
        cancelled = true; soundReady.countDown(); if (writer != null) writer.interrupt();
        try { if (writer != null) writer.join(4000); } catch (InterruptedException e) { /* leaving */ }
    }
    void lost(int egl) { fail("video", new Exception("the encoder took no picture (EGL " + Integer.toHexString(egl) + ")")); }
    private void fail(String where, Throwable t) {
        String m = t.getMessage() == null || t.getMessage().trim().isEmpty() ? t.getClass().getSimpleName() : t.getMessage();
        if (t instanceof MediaCodec.CodecException) m = ((MediaCodec.CodecException) t).getDiagnosticInfo() + " " + m;
        log("failed at picture " + frame + ", " + where + ": " + t.getClass().getSimpleName() + " " + m);
        if (error == null) error = where + ": " + m;
    }

    // ------------------------------------------------------------------ writer thread
    private static final class Piece { byte[] d; long t; int flags; }

    private void write() {
        boolean ok = false;
        try {
            soundReady.await();
            ArrayList<Piece> snd = new ArrayList<>(); MediaFormat sf = null;
            if (audioRate > 0 && !cancelled && pcm.length() > 0) {
                // a video without sound is better than none
                for (int n = 0; n < 2 && sf == null && !cancelled; n++) try { sf = encodeSound(snd); noSound = null; } catch (Exception e) { if (cancelled) throw e; noSound = String.valueOf(e.getMessage()); log("sound: " + e); snd.clear(); }
                if (sf == null) snd.clear();
            }
            log("sound " + snd.size() + " pieces");
            soundDone = true; // the pictures start now, so that nobody waits for the encoder while it is not being emptied
            MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo();
            int vt = -1, at = -1, si = 0;
            long got = 0, lastFrame = 0, lastOut = SystemClock.uptimeMillis(), began = lastOut;
            while (!cancelled) {
                int i = video.dequeueOutputBuffer(bi, 100000);
                if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    if (vt >= 0) continue;
                    log("first picture done");
                    vt = muxer.addTrack(video.getOutputFormat());
                    if (sf != null) at = muxer.addTrack(sf);
                    muxer.start();
                } else if (i < 0) {
                    // Stuck? A hung encoder may block the drawing, or take every picture and give nothing back. A few pictures inside it
                    // are normal, and so is a break when the game is in the background.
                    long now = SystemClock.uptimeMillis(), since = swapSince;
                    if (!ended && frame - lastFrame < 30) lastOut = now;
                    if (since != 0 && now - since > 12000 || now - lastOut > 12000) throw new Exception("the encoder hangs, " + got + " of " + frame + " pictures came out");
                } else {
                    lastOut = SystemClock.uptimeMillis(); lastFrame = frame;
                    ByteBuffer b = video.getOutputBuffer(i);
                    if (vt >= 0 && bi.size > 0 && (bi.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                        for (; at >= 0 && si < snd.size() && snd.get(si).t <= bi.presentationTimeUs; si++) put(at, snd.get(si));
                        b.position(bi.offset); b.limit(bi.offset + bi.size);
                        muxer.writeSampleData(vt, b, bi); got++;
                    }
                    video.releaseOutputBuffer(i, false);
                    if ((bi.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        for (; at >= 0 && si < snd.size(); si++) put(at, snd.get(si));
                        ok = got > 0; log(got + " of " + frame + " pictures in " + (SystemClock.uptimeMillis() - began) + " ms");
                        if (got < frame) missing = " (the encoder dropped " + (frame - got) + " of " + frame + " pictures)";
                        break;
                    }
                }
            }
            if (!ok && !cancelled) fail("video", new Exception("the encoder gave no pictures"));
        } catch (InterruptedException e) { /* cancelled */
        } catch (Throwable t) { if (!cancelled) fail("video", t); }
        release(ok && !cancelled && error == null);
    }

    private void put(int track, Piece p) {
        MediaCodec.BufferInfo b = new MediaCodec.BufferInfo(); b.set(0, p.d.length, p.t, p.flags);
        muxer.writeSampleData(track, ByteBuffer.wrap(p.d), b);
    }

    private MediaFormat encodeSound(ArrayList<Piece> out) throws Exception {
        MediaFormat f = MediaFormat.createAudioFormat("audio/mp4a-latm", audioRate, 2), got = null;
        f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        f.setInteger(MediaFormat.KEY_BIT_RATE, 160000);
        f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
        MediaCodec c = MediaCodec.createEncoderByType("audio/mp4a-latm");
        InputStream in = new BufferedInputStream(new FileInputStream(pcm), 1 << 16);
        try {
            c.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE); c.start();
            MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo(); byte[] buf = new byte[16384];
            long bytes = 0; boolean fed = false;
            while (!cancelled) {
                if (!fed) {
                    int i = c.dequeueInputBuffer(5000);
                    if (i >= 0) {
                        ByteBuffer b = c.getInputBuffer(i); b.clear();
                        int want = Math.min(buf.length, b.capacity()) & ~3, n = 0, k;
                        while (n < want && (k = in.read(buf, n, want - n)) > 0) n += k;
                        long t = bytes / 4 * 1000000L / audioRate; bytes += n; b.put(buf, 0, n);
                        fed = n < want;
                        c.queueInputBuffer(i, 0, n, t, fed ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                    }
                }
                int o = c.dequeueOutputBuffer(bi, fed ? 5000 : 0);
                if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) got = c.getOutputFormat();
                else if (o >= 0) {
                    ByteBuffer b = c.getOutputBuffer(o);
                    if (bi.size > 0 && (bi.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                        Piece p = new Piece(); p.d = new byte[bi.size]; b.position(bi.offset); b.get(p.d); p.t = Math.max(out.isEmpty() ? 0 : out.get(out.size() - 1).t + 1, bi.presentationTimeUs); p.flags = bi.flags & ~MediaCodec.BUFFER_FLAG_END_OF_STREAM; out.add(p);
                    }
                    c.releaseOutputBuffer(o, false);
                    if ((bi.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                }
            }
        } finally { in.close(); try { c.stop(); } catch (Exception e) { /* was not running */ } c.release(); }
        return got;
    }

    /** Closes everything; a file that is not complete is removed. */
    @SuppressWarnings("deprecation")
    private void release(boolean keep) {
        if (muxer != null) { try { muxer.stop(); } catch (Exception e) { if (keep) { keep = false; fail("file", e); } } try { muxer.release(); } catch (Exception e) { /* closed */ } muxer = null; }
        if (video != null) { try { video.stop(); } catch (Exception e) { /* was not running */ } video.release(); video = null; }
        try { if (fd != null) fd.close(); } catch (Exception e) { /* closed */ }
        pcm.delete();
        if (uri != null) {
            ContentResolver r = app.getContentResolver();
            if (keep) try {
                ContentValues v = new ContentValues(); v.put(MediaStore.Video.Media.IS_PENDING, 0);
                if (r.update(uri, v, null, null) < 1) throw new Exception("the gallery did not take the video");
                shareUri = uri; log("saved as " + uri);
            } catch (Exception e) { keep = false; fail("gallery", e); }
            if (!keep) try { r.delete(uri, null, null); } catch (Exception e) { /* not there */ }
        } else if (file != null) {
            if (keep) {
                final CountDownLatch l = new CountDownLatch(1);
                MediaScannerConnection.scanFile(app, new String[] { file.getPath() }, new String[] { "video/mp4" }, new MediaScannerConnection.OnScanCompletedListener() { @Override public void onScanCompleted(String p, Uri u) { shareUri = u; l.countDown(); } });
                try { l.await(5, TimeUnit.SECONDS); } catch (InterruptedException e) { /* the file is there anyway */ }
            } else file.delete();
        }
        if (onClosed != null) onClosed.run();
        if (keep) done = true;
    }

    /** After the GPU thread let go of it. */
    synchronized void closeSurface() { if (input != null) { input.release(); input = null; } }
}
