package uk.finalkilometer.game;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

// Two-phone link for the game: Google Nearby Connections finds the other phone and connects over
// Bluetooth and Wi-Fi Direct by itself, with no Wi-Fi network, hotspot or internet needed.
@CapacitorPlugin(
    name = "Nearby",
    permissions = {
        @Permission(alias = "nearbyNew", strings = {
            Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE,
            Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.NEARBY_WIFI_DEVICES,
            Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "nearby12", strings = {
            Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_ADVERTISE,
            Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "nearbyOld", strings = {
            Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class NearbyPlugin extends Plugin {
    private static final String SERVICE_ID = "uk.finalkilometer.game.race";
    private static final Strategy STRATEGY = Strategy.P2P_CLUSTER;
    private ConnectionsClient client;
    private String peer = null;

    private ConnectionsClient c() {
        if (client == null) client = Nearby.getConnectionsClient(getContext());
        return client;
    }

    private String alias() {
        if (Build.VERSION.SDK_INT >= 33) return "nearbyNew";
        if (Build.VERSION.SDK_INT >= 31) return "nearby12";
        return "nearbyOld";
    }

    private void emit(String event, JSObject data) { notifyListeners(event, data, true); }

    private void fail(String where, Exception e) {
        JSObject o = new JSObject();
        o.put("where", where);
        o.put("message", e == null ? "" : String.valueOf(e.getMessage()));
        emit("error", o);
    }

    @PluginMethod
    public void ensurePermissions(PluginCall call) {
        if (getPermissionState(alias()) == PermissionState.GRANTED) { call.resolve(); return; }
        requestPermissionForAlias(alias(), call, "permsDone");
    }

    @PermissionCallback
    private void permsDone(PluginCall call) {
        if (getPermissionState(alias()) == PermissionState.GRANTED) call.resolve();
        else call.reject("Nearby devices permission was not given. Allow it in the app's settings.");
    }

    private final PayloadCallback payloads = new PayloadCallback() {
        @Override public void onPayloadReceived(String endpointId, Payload payload) {
            if (payload.getType() != Payload.Type.BYTES || payload.asBytes() == null) return;
            JSObject o = new JSObject();
            o.put("data", new String(payload.asBytes(), StandardCharsets.UTF_8));
            emit("message", o);
        }
        @Override public void onPayloadTransferUpdate(String endpointId, PayloadTransferUpdate update) {}
    };

    private final ConnectionLifecycleCallback lifecycle = new ConnectionLifecycleCallback() {
        @Override public void onConnectionInitiated(String endpointId, ConnectionInfo info) {
            // Both phones accept straight away: the players are sitting next to each other.
            c().acceptConnection(endpointId, payloads).addOnFailureListener(e -> fail("accept", e));
        }
        @Override public void onConnectionResult(String endpointId, ConnectionResolution result) {
            if (result.getStatus().getStatusCode() == ConnectionsStatusCodes.STATUS_OK) {
                peer = endpointId;
                c().stopAdvertising();
                c().stopDiscovery();
                JSObject o = new JSObject();
                o.put("id", endpointId);
                emit("connected", o);
            } else {
                JSObject o = new JSObject();
                o.put("where", "connect");
                o.put("message", "The other phone didn't connect (code " + result.getStatus().getStatusCode() + ")");
                emit("error", o);
            }
        }
        @Override public void onDisconnected(String endpointId) {
            if (endpointId.equals(peer)) peer = null;
            JSObject o = new JSObject();
            o.put("id", endpointId);
            emit("disconnected", o);
        }
    };

    @PluginMethod
    public void host(PluginCall call) {
        String name = call.getString("name", "Host");
        c().stopAllEndpoints();
        c().stopDiscovery();
        advertise(call, name, 0);
    }

    // Some phones refuse the normal advert, so fall back to a plainer one (Bluetooth Low Energy only), then
    // to an advert without switching to faster Wi-Fi later. The joining phone finds all of them.
    private void advertise(PluginCall call, String name, int attempt) {
        AdvertisingOptions.Builder b = new AdvertisingOptions.Builder().setStrategy(STRATEGY);
        if (attempt == 1) b.setLowPower(true);
        if (attempt == 2) b.setDisruptiveUpgrade(false);
        c().stopAdvertising();
        c().startAdvertising(name, SERVICE_ID, lifecycle, b.build())
            .addOnSuccessListener(v -> call.resolve())
            .addOnFailureListener(e -> {
                if (attempt < 2) { advertise(call, name, attempt + 1); return; }
                call.reject("Couldn't start hosting (" + e.getMessage() + "). Try switching Bluetooth off and on again, or let the other phone host.");
            });
    }

    @PluginMethod
    public void join(PluginCall call) {
        c().stopAllEndpoints();
        c().stopAdvertising();
        c().startDiscovery(SERVICE_ID, new EndpointDiscoveryCallback() {
            @Override public void onEndpointFound(String endpointId, DiscoveredEndpointInfo info) {
                JSObject o = new JSObject();
                o.put("id", endpointId);
                o.put("name", info.getEndpointName());
                emit("found", o);
            }
            @Override public void onEndpointLost(String endpointId) {
                JSObject o = new JSObject();
                o.put("id", endpointId);
                emit("lost", o);
            }
        }, new DiscoveryOptions.Builder().setStrategy(STRATEGY).build())
            .addOnSuccessListener(v -> call.resolve())
            .addOnFailureListener(e -> call.reject("Couldn't start looking for the host (" + e.getMessage() + "). Check Bluetooth, Wi-Fi and Location are switched on, then try again."));
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String id = call.getString("id");
        String name = call.getString("name", "Guest");
        if (id == null) { call.reject("No phone chosen"); return; }
        c().requestConnection(name, id, lifecycle)
            .addOnSuccessListener(v -> call.resolve())
            .addOnFailureListener(e -> call.reject("Couldn't connect: " + e.getMessage()));
    }

    @PluginMethod
    public void send(PluginCall call) {
        String data = call.getString("data");
        if (peer == null || data == null) { call.reject("Not connected"); return; }
        c().sendPayload(peer, Payload.fromBytes(data.getBytes(StandardCharsets.UTF_8)));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        c().stopAdvertising();
        c().stopDiscovery();
        c().stopAllEndpoints();
        peer = null;
        call.resolve();
    }
}
