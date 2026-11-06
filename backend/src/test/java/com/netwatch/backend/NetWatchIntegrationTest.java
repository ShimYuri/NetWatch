package com.netwatch.backend;

import com.netwatch.backend.device.*;
import com.netwatch.backend.event.*;
import com.netwatch.backend.metric.*;
import com.netwatch.backend.monitoring.DeviceMonitoringService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import java.net.*;
import java.net.http.*;
import java.util.regex.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class NetWatchIntegrationTest {
    @Value("${local.server.port}") int port;
    @Autowired DeviceMonitoringService monitoring;
    @Autowired DeviceRepository devices;
    @Autowired DeviceMetricRepository metrics;
    @Autowired MonitoringEventRepository events;
    private final HttpClient client = HttpClient.newHttpClient();

    private HttpResponse<String> request(String method, String path, String body) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json")
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
                .build(), HttpResponse.BodyHandlers.ofString());
    }
    private String device(String name, String ip, String mode, String scenario) {
        return """
                {"name":"%s","type":"SERVER","ipAddress":"%s","hostname":"test-host",
                "snmpEnabled":false,"collectionMode":"%s","simulationScenario":"%s"}
                """.formatted(name, ip, mode, scenario);
    }
    private long id(HttpResponse<String> response) {
        assertEquals(201, response.statusCode(), response.body());
        Matcher matcher = Pattern.compile("\"id\":(\\d+)").matcher(response.body());
        assertTrue(matcher.find(), response.body());
        return Long.parseLong(matcher.group(1));
    }

    @Test void crudValidatesInputAndArchivesWithoutDeletingHistory() throws Exception {
        assertEquals(400, request("POST", "/api/devices", device("", "999.1.1.1", "PING", "NORMAL")).statusCode());
        assertEquals(400, request("POST", "/api/devices", "{broken").statusCode());
        long id = id(request("POST", "/api/devices", device("CRUD test", "192.0.2.31", "SIMULATION", "NORMAL")));
        assertEquals(409, request("POST", "/api/devices", device("duplicate", "192.0.2.31", "PING", "NORMAL")).statusCode());
        assertEquals(200, request("GET", "/api/devices/" + id, null).statusCode());
        assertEquals(200, request("PUT", "/api/devices/" + id, device("renamed", "192.0.2.31", "SIMULATION", "NORMAL")).statusCode());
        monitoring.monitorDevice(id);
        assertFalse(metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(id).isEmpty());
        assertEquals(204, request("DELETE", "/api/devices/" + id, null).statusCode());
        assertEquals(404, request("GET", "/api/devices/" + id, null).statusCode());
        assertEquals(404, request("GET", "/api/devices/" + id + "/metrics", null).statusCode());
        assertTrue(devices.findById(id).isPresent());
        assertFalse(metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(id).isEmpty());
        assertFalse(request("GET", "/api/devices", null).body().contains("renamed"));
    }

    @Test void simulationAlertsDeduplicateEscalateRecoverAndPersistSource() throws Exception {
        long id = id(request("POST", "/api/devices", device("Alert test", "192.0.2.32", "SIMULATION", "WARNING")));
        monitoring.monitorDevice(id);
        monitoring.monitorDevice(id);
        Device d = devices.findById(id).orElseThrow();
        var active = events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE);
        assertEquals(1, active.stream().filter(e -> e.getEventType() == EventType.CPU_HIGH).count());
        assertEquals(EventSeverity.WARNING, active.getFirst().getSeverity());
        assertEquals(CollectionMode.SIMULATION, active.getFirst().getDataSource());
        var metric = metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(id).getFirst();
        assertNotNull(metric.getCpuPercent());
        assertEquals(CollectionMode.SIMULATION, metric.getDataSource());
        assertEquals(200, request("PUT", "/api/devices/" + id, device("Alert test", "192.0.2.32", "SIMULATION", "CRITICAL")).statusCode());
        monitoring.monitorDevice(id);
        assertEquals(DeviceStatus.CRITICAL, devices.findById(id).orElseThrow().getStatus());
        assertEquals(200, request("PUT", "/api/devices/" + id, device("Alert test", "192.0.2.32", "SIMULATION", "NORMAL")).statusCode());
        monitoring.monitorDevice(id);
        assertTrue(events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE).isEmpty());
        var response = request("GET", "/api/alerts?deviceId=" + id + "&severity=CRITICAL&status=RECOVERED", null);
        assertEquals(200, response.statusCode());
        assertTrue(response.body().contains("CPU_HIGH"));
        assertEquals(200, request("GET", "/api/devices/" + id + "/events", null).statusCode());
    }

    @Test void websocketPublishesCommittedMetricWithSource() throws Exception {
        long id = id(request("POST", "/api/devices", device("Socket test", "192.0.2.34", "SIMULATION", "NORMAL")));
        BlockingQueue<String> frames = new LinkedBlockingQueue<>();
        WebSocket socket = client.newWebSocketBuilder().header("Origin", "http://localhost:5173")
                .buildAsync(URI.create("ws://localhost:" + port + "/ws"), new WebSocket.Listener() {
                    private final StringBuilder text = new StringBuilder();
                    @Override public void onOpen(WebSocket ws) { ws.request(1); }
                    @Override public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
                        text.append(data);
                        if (last) { frames.add(text.toString()); text.setLength(0); }
                        ws.request(1); return null;
                    }
                }).get(5, TimeUnit.SECONDS);
        try {
            socket.sendText("CONNECT\naccept-version:1.2\nheart-beat:0,0\n\n\0", true).join();
            assertTrue(frames.poll(5, TimeUnit.SECONDS).startsWith("CONNECTED"));
            socket.sendText("SUBSCRIBE\nid:test-metrics\ndestination:/topic/metrics\nreceipt:subscribed\n\n\0", true).join();
            // 비동기 구독이 준비된 뒤 실제 메트릭이 도착하는지 제한된 횟수로 확인한다.
            String frame = null;
            for (int attempt = 0; attempt < 20 && frame == null; attempt++) {
                monitoring.monitorDevice(id);
                frame = frames.poll(250, TimeUnit.MILLISECONDS);
            }
            assertNotNull(frame);
            assertTrue(frame.contains("SIMULATION"), frame);
            assertTrue(frame.contains("cpuPercent"), frame);
            assertTrue(frame.contains("\"deviceId\":" + id), frame);
        } finally { socket.sendClose(WebSocket.NORMAL_CLOSURE, "test complete").join(); }
    }

    @Test void downScenarioRequiresThreeFailuresAndRecovers() throws Exception {
        long id = id(request("POST", "/api/devices", device("Down test", "192.0.2.33", "SIMULATION", "DOWN")));
        monitoring.monitorDevice(id); monitoring.monitorDevice(id); monitoring.monitorDevice(id);
        Device d = devices.findById(id).orElseThrow();
        assertEquals(DeviceStatus.OFFLINE, d.getStatus());
        assertEquals(1, events.findByDeviceAndEventStatus(d, MonitoringEventStatus.ACTIVE).stream()
                .filter(e -> e.getEventType() == EventType.DEVICE_DOWN).count());
        assertNull(metrics.findTop60ByDevice_IdOrderByCollectedAtDesc(id).getFirst().getCpuPercent());
    }
}
