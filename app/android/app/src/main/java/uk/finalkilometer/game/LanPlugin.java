package uk.finalkilometer.game;

import android.content.Context;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Two-phone link over a phone hotspot: the phone running the hotspot hosts (a plain TCP server), and the other
// phone joins the hotspot and connects to it (it is the network's gateway). No Google services, no browser rules.
@CapacitorPlugin(name = "Lan")
public class LanPlugin extends Plugin {
    private static final int PORT = 47800;
    private ServerSocket server;
    private Socket sock;
    private BufferedWriter out;
    private final ExecutorService sender = Executors.newSingleThreadExecutor();

    private void emit(String event, JSObject data) { notifyListeners(event, data, true); }

    private synchronized void closeAll() {
        try { if (sock != null) sock.close(); } catch (Exception ignored) {}
        try { if (server != null) server.close(); } catch (Exception ignored) {}
        sock = null; server = null; out = null;
    }

    private void attach(Socket s) throws Exception {
        s.setTcpNoDelay(true);
        s.setKeepAlive(true);
        synchronized (this) {
            sock = s;
            out = new BufferedWriter(new OutputStreamWriter(s.getOutputStream(), StandardCharsets.UTF_8));
        }
        emit("connected", new JSObject());
        new Thread(() -> {
            try {
                BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
                String line;
                while ((line = in.readLine()) != null) {
                    JSObject o = new JSObject();
                    o.put("data", line);
                    emit("message", o);
                }
            } catch (Exception ignored) {}
            emit("disconnected", new JSObject());
        }).start();
    }

    @PluginMethod
    public void host(PluginCall call) {
        closeAll();
        final boolean[] started = { false };
        new Thread(() -> {
            try {
                ServerSocket ss = new ServerSocket();
                ss.setReuseAddress(true);
                ss.bind(new InetSocketAddress(PORT));
                synchronized (this) { server = ss; }
                started[0] = true;
                call.resolve();
                Socket s = ss.accept();
                attach(s);
            } catch (Exception e) {
                if (!started[0]) call.reject("Couldn't start hosting: " + e.getMessage());
            }
        }).start();
    }

    private String gateway() {
        WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        int ip = wm.getDhcpInfo().gateway;
        if (ip == 0) return null;
        return (ip & 0xff) + "." + ((ip >> 8) & 0xff) + "." + ((ip >> 16) & 0xff) + "." + ((ip >> 24) & 0xff);
    }

    @PluginMethod
    public void join(PluginCall call) {
        closeAll();
        String ip = call.getString("ip");
        if (ip == null || ip.isEmpty()) ip = gateway();
        if (ip == null) { call.reject("Join the host's hotspot in Wi-Fi settings first."); return; }
        final String target = ip;
        new Thread(() -> {
            try {
                Socket s = new Socket();
                s.connect(new InetSocketAddress(target, PORT), 6000);
                attach(s);
                JSObject r = new JSObject();
                r.put("ip", target);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Couldn't reach the host at " + target + ". Check this phone is on the host's hotspot and the host has tapped Host. (" + e.getMessage() + ")");
            }
        }).start();
    }

    @PluginMethod
    public void send(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("Nothing to send"); return; }
        sender.execute(() -> {
            try {
                synchronized (this) {
                    if (out == null) return;
                    out.write(data.replace("\n", " "));
                    out.write("\n");
                    out.flush();
                }
            } catch (Exception e) {
                closeAll();
                emit("disconnected", new JSObject());
            }
        });
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        closeAll();
        call.resolve();
    }
}
