package com.aimyard.game;

import android.content.Context;
import android.content.res.AssetManager;
import android.net.wifi.WifiManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Online play support for the game page.
 *
 * Hosting: a small HTTP + WebSocket server. PC browsers that open
 * http://phone:8777 get the game files from the app's assets; WebSocket
 * connections (from phones and browsers) are relayed to the page, which runs
 * the match itself (room.js). Discovery: hosts broadcast a UDP beacon every
 * second; the app listens for beacons from phones and PC servers.
 */
final class NetHost {
    static final int BEACON_PORT = 8778;
    private static final Charset UTF8 = Charset.forName("UTF-8");

    private final Context ctx;
    private final AssetManager assets;

    // ---------------------------------------------------------------- hosting
    private ServerSocket server;
    private volatile boolean hosting;
    private int port;
    private int nextId = 1;
    private final Map<Integer, Client> clients = new ConcurrentHashMap<>();
    private final ArrayList<Object[]> events = new ArrayList<>();
    private volatile String info = "{}";
    private DatagramSocket beaconOut;

    // ---------------------------------------------------------------- discovery
    private DatagramSocket beaconIn;
    private volatile boolean scanning;
    private final Map<String, JSONObject> found = new ConcurrentHashMap<>();
    private final Map<String, Long> foundAt = new ConcurrentHashMap<>();
    private WifiManager.MulticastLock mlock;

    NetHost(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.assets = ctx.getAssets();
    }

    private final class Client {
        final int id;
        final Socket sock;
        final OutputStream out;
        volatile boolean open = true;
        Client(int id, Socket sock, OutputStream out) { this.id = id; this.sock = sock; this.out = out; }

        void send(String text) {
            if (!open) return;
            byte[] body = text.getBytes(UTF8);
            int n = body.length;
            byte[] head;
            if (n < 126) head = new byte[] { (byte) 0x81, (byte) n };
            else if (n < 65536) head = new byte[] { (byte) 0x81, 126, (byte) (n >> 8), (byte) n };
            else {
                head = new byte[10]; head[0] = (byte) 0x81; head[1] = 127;
                for (int i = 0; i < 8; i++) head[9 - i] = (byte) ((long) n >> (8 * i));
            }
            try {
                synchronized (this) { out.write(head); out.write(body); out.flush(); }
            } catch (IOException e) { close(); }
        }

        void close() {
            if (!open) return;
            open = false;
            try { synchronized (this) { out.write(new byte[] { (byte) 0x88, 0 }); out.flush(); } } catch (IOException ignored) { }
            try { sock.close(); } catch (IOException ignored) { }
        }
    }

    private void event(String kind, int id, String data) {
        synchronized (events) { events.add(new Object[] { kind, id, data }); }
    }

    /** Starts hosting. Returns this phone's LAN address, or "ERR <reason>". */
    synchronized String start(int port) {
        stop();
        try {
            ServerSocket s = new ServerSocket();
            s.setReuseAddress(true);
            s.bind(new InetSocketAddress(port));
            server = s;
        } catch (IOException e) {
            return "ERR port " + port + " is busy (" + e.getMessage() + ")";
        }
        this.port = port;
        hosting = true;
        synchronized (events) { events.clear(); }
        final ServerSocket s = server;
        Thread t = new Thread(new Runnable() {
            public void run() {
                while (hosting) {
                    try {
                        final Socket c = s.accept();
                        new Thread(new Runnable() { public void run() { handle(c); } }, "aimyard-client").start();
                    } catch (IOException e) { if (!hosting) break; }
                }
            }
        }, "aimyard-host");
        t.setDaemon(true);
        t.start();
        Thread b = new Thread(new Runnable() { public void run() { beaconLoop(); } }, "aimyard-beacon");
        b.setDaemon(true);
        b.start();
        String ip = localIp();
        if (ip.isEmpty()) { stop(); return "ERR no network. Connect to Wi-Fi or turn on your hotspot first."; }
        return ip;
    }

    synchronized void stop() {
        hosting = false;
        if (server != null) { try { server.close(); } catch (IOException ignored) { } server = null; }
        for (Client c : clients.values()) c.close();
        clients.clear();
        if (beaconOut != null) { beaconOut.close(); beaconOut = null; }
        synchronized (events) { events.clear(); }
    }

    /** Events since the last call: [["o"|"m"|"c", id, data], ...]. */
    String poll() {
        JSONArray a = new JSONArray();
        synchronized (events) {
            for (Object[] e : events) {
                JSONArray x = new JSONArray();
                x.put(e[0]); x.put(e[1]); x.put(e[2] == null ? "" : e[2]);
                a.put(x);
            }
            events.clear();
        }
        return a.toString();
    }

    void send(int id, String text) { Client c = clients.get(id); if (c != null) c.send(text); }
    void kick(int id) { Client c = clients.remove(id); if (c != null) c.close(); }
    void setInfo(String json) { info = json == null ? "{}" : json; }

    private void handle(Socket sock) {
        try {
            sock.setTcpNoDelay(true);
            InputStream in = sock.getInputStream();
            OutputStream out = sock.getOutputStream();
            // request head
            ByteArrayOutputStream hb = new ByteArrayOutputStream();
            int last4 = 0, b;
            while ((b = in.read()) >= 0) {
                hb.write(b);
                last4 = (last4 << 8) | b;
                if (last4 == 0x0d0a0d0a) break;
                if (hb.size() > 16384) { sock.close(); return; }
            }
            String head = new String(hb.toByteArray(), UTF8);
            String[] lines = head.split("\r\n");
            if (lines.length == 0) { sock.close(); return; }
            String[] req = lines[0].split(" ");
            String path = req.length > 1 ? req[1] : "/";
            Map<String, String> h = new HashMap<>();
            for (int i = 1; i < lines.length; i++) {
                int k = lines[i].indexOf(':');
                if (k > 0) h.put(lines[i].substring(0, k).trim().toLowerCase(), lines[i].substring(k + 1).trim());
            }
            String key = h.get("sec-websocket-key");
            if (key != null && "websocket".equalsIgnoreCase(h.get("upgrade"))) { websocket(sock, in, out, key); return; }
            serveFile(out, path);
            sock.close();
        } catch (IOException e) {
            try { sock.close(); } catch (IOException ignored) { }
        }
    }

    private void serveFile(OutputStream out, String path) throws IOException {
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        if (path.equals("/aimyard.json")) {
            writeResponse(out, 200, "application/json", info.getBytes(UTF8));
            return;
        }
        if (path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..") || path.endsWith(".md")) { writeResponse(out, 404, "text/plain", "not found".getBytes(UTF8)); return; }
        try {
            InputStream f = assets.open("web" + path);
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = f.read(buf)) > 0) data.write(buf, 0, n);
            f.close();
            writeResponse(out, 200, mime(path), data.toByteArray());
        } catch (IOException e) {
            writeResponse(out, 404, "text/plain", "not found".getBytes(UTF8));
        }
    }

    private static void writeResponse(OutputStream out, int code, String type, byte[] body) throws IOException {
        String head = "HTTP/1.1 " + code + (code == 200 ? " OK" : " Not Found") + "\r\nContent-Type: " + type
                + "\r\nContent-Length: " + body.length + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
        out.write(head.getBytes(UTF8));
        out.write(body);
        out.flush();
    }

    static String mime(String path) {
        if (path.endsWith(".html")) return "text/html; charset=utf-8";
        if (path.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (path.endsWith(".css")) return "text/css; charset=utf-8";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private void websocket(Socket sock, InputStream in, OutputStream out, String key) throws IOException {
        String accept;
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-1");
            byte[] d = sha.digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").getBytes(UTF8));
            accept = android.util.Base64.encodeToString(d, android.util.Base64.NO_WRAP);
        } catch (Exception e) { sock.close(); return; }
        out.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
                + accept + "\r\n\r\n").getBytes(UTF8));
        out.flush();
        int id;
        synchronized (this) { id = nextId++; }
        Client c = new Client(id, sock, out);
        clients.put(id, c);
        event("o", id, null);
        ByteArrayOutputStream msg = new ByteArrayOutputStream();
        try {
            while (c.open && hosting) {
                int b0 = in.read(), b1 = in.read();
                if (b0 < 0 || b1 < 0) break;
                boolean fin = (b0 & 0x80) != 0;
                int op = b0 & 15;
                long n = b1 & 127;
                if (n == 126) n = (readByte(in) << 8) | readByte(in);
                else if (n == 127) { n = 0; for (int i = 0; i < 8; i++) n = (n << 8) | readByte(in); }
                if (n > (1 << 20)) break;
                byte[] mask = new byte[4];
                boolean masked = (b1 & 0x80) != 0;
                if (masked) readFully(in, mask);
                byte[] p = new byte[(int) n];
                readFully(in, p);
                if (masked) for (int i = 0; i < p.length; i++) p[i] ^= mask[i & 3];
                if (op == 8) break;
                if (op == 9) {
                    synchronized (c) { out.write(0x8a); out.write(p.length); out.write(p); out.flush(); }
                    continue;
                }
                if (op == 10) continue;
                if (op == 1 || op == 0) {
                    msg.write(p);
                    if (fin) { event("m", id, new String(msg.toByteArray(), UTF8)); msg.reset(); }
                }
            }
        } catch (IOException ignored) {
        } finally {
            clients.remove(id);
            c.close();
            event("c", id, null);
        }
    }

    private static int readByte(InputStream in) throws IOException {
        int b = in.read();
        if (b < 0) throw new IOException("eof");
        return b;
    }

    private static void readFully(InputStream in, byte[] buf) throws IOException {
        int off = 0;
        while (off < buf.length) {
            int n = in.read(buf, off, buf.length - off);
            if (n < 0) throw new IOException("eof");
            off += n;
        }
    }

    private void beaconLoop() {
        try {
            beaconOut = new DatagramSocket();
            beaconOut.setBroadcast(true);
        } catch (IOException e) { return; }
        while (hosting) {
            try {
                JSONObject o = new JSONObject(info);
                o.put("aimyard", 1);
                o.put("port", port);
                byte[] data = o.toString().getBytes(UTF8);
                ArrayList<InetAddress> targets = new ArrayList<>();
                targets.add(InetAddress.getByName("255.255.255.255"));
                for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!ni.isUp() || ni.isLoopback()) continue;
                    for (InterfaceAddress ia : ni.getInterfaceAddresses()) if (ia.getBroadcast() != null) targets.add(ia.getBroadcast());
                }
                DatagramSocket s = beaconOut;
                if (s == null) break;
                for (InetAddress t : targets) {
                    try { s.send(new DatagramPacket(data, data.length, t, BEACON_PORT)); } catch (IOException ignored) { }
                }
            } catch (Exception ignored) { }
            try { Thread.sleep(1000); } catch (InterruptedException e) { break; }
        }
    }

    // ---------------------------------------------------------------- discovery
    synchronized void scanStart() {
        if (scanning) return;
        scanning = true;
        try {
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) { mlock = wm.createMulticastLock("aimyard"); mlock.setReferenceCounted(false); mlock.acquire(); }
        } catch (Exception ignored) { }
        Thread t = new Thread(new Runnable() {
            public void run() {
                try {
                    DatagramSocket s = new DatagramSocket(null);
                    s.setReuseAddress(true);
                    s.setBroadcast(true);
                    s.bind(new InetSocketAddress(BEACON_PORT));
                    beaconIn = s;
                    byte[] buf = new byte[2048];
                    while (scanning) {
                        DatagramPacket p = new DatagramPacket(buf, buf.length);
                        s.receive(p);
                        try {
                            JSONObject o = new JSONObject(new String(p.getData(), 0, p.getLength(), UTF8));
                            if (!o.has("aimyard")) continue;
                            String ip = p.getAddress().getHostAddress();
                            o.put("ip", ip);
                            String k = ip + ":" + o.optInt("port", 8777);
                            found.put(k, o);
                            foundAt.put(k, System.currentTimeMillis());
                        } catch (Exception ignored) { }
                    }
                } catch (IOException ignored) { }
            }
        }, "aimyard-scan");
        t.setDaemon(true);
        t.start();
    }

    synchronized void scanStop() {
        scanning = false;
        if (beaconIn != null) { beaconIn.close(); beaconIn = null; }
        if (mlock != null) { try { mlock.release(); } catch (Exception ignored) { } mlock = null; }
    }

    /** Matches heard in the last 4 seconds, as a JSON array. */
    String list() {
        JSONArray a = new JSONArray();
        long now = System.currentTimeMillis();
        for (Iterator<Map.Entry<String, Long>> it = foundAt.entrySet().iterator(); it.hasNext(); ) {
            Map.Entry<String, Long> e = it.next();
            if (now - e.getValue() > 4000) { found.remove(e.getKey()); it.remove(); continue; }
            JSONObject o = found.get(e.getKey());
            if (o != null) a.put(o);
        }
        return a.toString();
    }

    static String localIp() {
        String fallback = "", any = "";
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || a.isLoopbackAddress()) continue;
                    String ip = a.getHostAddress();
                    String name = ni.getName();
                    // prefer Wi-Fi / hotspot interfaces over mobile data
                    if (name.startsWith("wlan") || name.startsWith("ap") || name.startsWith("swlan")) return ip;
                    if (fallback.isEmpty() && a.isSiteLocalAddress()) fallback = ip;
                    if (any.isEmpty()) any = ip;
                }
            }
        } catch (Exception ignored) { }
        return fallback.isEmpty() ? any : fallback;
    }
}
