package app.tabletmenu.offline;

import android.content.Context;
import android.net.DhcpInfo;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Orders between tablets on the restaurant's own Wi-Fi. Plain TCP with length-prefixed JSON
 * messages (no HTTP, no internet). The kitchen tablet runs the server; table tablets send.
 * Every message carries the kitchen's pairing key, which the JavaScript side checks.
 * UDP broadcast on port+1 lets table tablets find the kitchen without typing an address.
 */
@CapacitorPlugin(name = "Lan")
public class LanPlugin extends Plugin {
    private static final int MAX_FRAME = 512 * 1024;
    private static final String PROBE = "TMENU?";
    private static final String REPLY = "TMENU!";

    private ServerSocket server;
    private DatagramSocket udp;
    private volatile String info = "{}";
    private final Map<String, String[]> pending = new ConcurrentHashMap<>();
    private final Map<String, CountDownLatch> latches = new ConcurrentHashMap<>();

    private static byte[] readFrame(DataInputStream in) throws IOException {
        int len = in.readInt();
        if (len < 0 || len > MAX_FRAME) throw new IOException("Message too large");
        byte[] buf = new byte[len];
        in.readFully(buf);
        return buf;
    }

    private static void writeFrame(DataOutputStream out, byte[] body) throws IOException {
        out.writeInt(body.length);
        out.write(body);
        out.flush();
    }

    @PluginMethod
    public void startServer(PluginCall call) {
        int port = call.getInt("port", 8723);
        info = call.getString("info", "{}");
        stop();
        try {
            server = new ServerSocket();
            server.setReuseAddress(true);
            server.bind(new InetSocketAddress(port));
            udp = new DatagramSocket(null);
            udp.setReuseAddress(true);
            udp.setBroadcast(true);
            udp.bind(new InetSocketAddress(port + 1));
        } catch (IOException e) {
            stop();
            call.reject("Could not start the kitchen receiver on port " + port + ": " + e.getMessage());
            return;
        }
        final ServerSocket s = server;
        new Thread(() -> {
            while (!s.isClosed()) {
                try {
                    Socket c = s.accept();
                    new Thread(() -> handle(c)).start();
                } catch (IOException ignored) {}
            }
        }, "lan-server").start();
        final DatagramSocket u = udp;
        new Thread(() -> {
            byte[] buf = new byte[64];
            while (!u.isClosed()) {
                try {
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    u.receive(p);
                    if (PROBE.equals(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8))) {
                        byte[] r = (REPLY + info).getBytes(StandardCharsets.UTF_8);
                        u.send(new DatagramPacket(r, r.length, p.getAddress(), p.getPort()));
                    }
                } catch (IOException ignored) {}
            }
        }, "lan-discovery").start();
        call.resolve();
    }

    private void handle(Socket c) {
        try (Socket sock = c) {
            sock.setSoTimeout(15000);
            DataInputStream in = new DataInputStream(sock.getInputStream());
            DataOutputStream out = new DataOutputStream(sock.getOutputStream());
            String body = new String(readFrame(in), StandardCharsets.UTF_8);
            String id = UUID.randomUUID().toString();
            CountDownLatch latch = new CountDownLatch(1);
            latches.put(id, latch);
            JSObject ev = new JSObject();
            ev.put("id", id);
            ev.put("body", body);
            ev.put("from", sock.getInetAddress().getHostAddress());
            notifyListeners("request", ev);
            String reply = "{\"ok\":false,\"error\":\"timeout\"}";
            if (latch.await(10, TimeUnit.SECONDS) && pending.containsKey(id)) reply = pending.get(id)[0];
            writeFrame(out, reply.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void respond(PluginCall call) {
        String id = call.getString("id");
        String body = call.getString("body", "{}");
        CountDownLatch l = id == null ? null : latches.remove(id);
        if (l != null) {
            pending.put(id, new String[] { body });
            l.countDown();
            // Clean up after the connection thread has read it
            new Thread(() -> {
                try { Thread.sleep(20000); } catch (InterruptedException ignored) {}
                pending.remove(id);
            }).start();
        }
        call.resolve();
    }

    private void stop() {
        try { if (server != null) server.close(); } catch (IOException ignored) {}
        if (udp != null) udp.close();
        server = null;
        udp = null;
    }

    @PluginMethod
    public void stopServer(PluginCall call) {
        stop();
        call.resolve();
    }

    @PluginMethod
    public void send(PluginCall call) {
        String host = call.getString("host");
        int port = call.getInt("port", 8723);
        String body = call.getString("body", "{}");
        int timeout = call.getInt("timeoutMs", 8000);
        new Thread(() -> {
            try (Socket s = new Socket()) {
                s.connect(new InetSocketAddress(host, port), timeout);
                s.setSoTimeout(timeout + 10000);
                writeFrame(new DataOutputStream(s.getOutputStream()), body.getBytes(StandardCharsets.UTF_8));
                String reply = new String(readFrame(new DataInputStream(s.getInputStream())), StandardCharsets.UTF_8);
                JSObject r = new JSObject();
                r.put("body", reply);
                call.resolve(r);
            } catch (SocketTimeoutException e) {
                call.reject("timeout", "TIMEOUT");
            } catch (Exception e) {
                call.reject("unreachable", "UNREACHABLE");
            }
        }).start();
    }

    @PluginMethod
    public void discover(PluginCall call) {
        int port = call.getInt("port", 8723) + 1;
        int timeout = call.getInt("timeoutMs", 2500);
        new Thread(() -> {
            WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            WifiManager.MulticastLock lock = wifi != null ? wifi.createMulticastLock("menu-discovery") : null;
            JSArray found = new JSArray();
            Set<String> seen = new HashSet<>();
            try (DatagramSocket s = new DatagramSocket()) {
                if (lock != null) lock.acquire();
                s.setBroadcast(true);
                s.setSoTimeout(300);
                byte[] probe = PROBE.getBytes(StandardCharsets.UTF_8);
                Set<InetAddress> targets = new HashSet<>();
                targets.add(InetAddress.getByName("255.255.255.255"));
                if (wifi != null) {
                    DhcpInfo d = wifi.getDhcpInfo();
                    if (d != null && d.ipAddress != 0) {
                        int b = (d.ipAddress & d.netmask) | ~d.netmask;
                        byte[] q = new byte[4];
                        for (int k = 0; k < 4; k++) q[k] = (byte) ((b >> (k * 8)) & 0xff);
                        targets.add(InetAddress.getByAddress(q));
                    }
                }
                long end = System.currentTimeMillis() + timeout;
                long nextProbe = 0;
                byte[] buf = new byte[4096];
                while (System.currentTimeMillis() < end) {
                    if (System.currentTimeMillis() >= nextProbe) {
                        for (InetAddress t : targets) {
                            try { s.send(new DatagramPacket(probe, probe.length, t, port)); } catch (IOException ignored) {}
                        }
                        nextProbe = System.currentTimeMillis() + 800;
                    }
                    try {
                        DatagramPacket p = new DatagramPacket(buf, buf.length);
                        s.receive(p);
                        String msg = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
                        String host = p.getAddress().getHostAddress();
                        if (msg.startsWith(REPLY) && seen.add(host)) {
                            JSObject o = new JSObject();
                            o.put("host", host);
                            o.put("info", msg.substring(REPLY.length()));
                            found.put(o);
                        }
                    } catch (SocketTimeoutException ignored) {}
                }
            } catch (Exception e) {
                // fall through with what was found
            } finally {
                if (lock != null && lock.isHeld()) lock.release();
            }
            JSObject r = new JSObject();
            r.put("servers", found);
            call.resolve(r);
        }).start();
    }

    @PluginMethod
    public void getAddresses(PluginCall call) {
        JSArray list = new JSArray();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && !a.isLoopbackAddress()) list.put(a.getHostAddress());
                }
            }
        } catch (Exception ignored) {}
        JSObject r = new JSObject();
        r.put("addresses", list);
        call.resolve(r);
    }

    @Override
    protected void handleOnDestroy() {
        stop();
    }
}
