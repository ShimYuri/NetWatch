package com.netwatch.backend.monitoring;

import java.io.*;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PingLifecycleTest {
    @Test void ignoresSummaryLatencyWithoutAnEchoReply() {
        assertFalse(PingCollector.parseResult(0, "Reply from 192.0.2.1: Destination host unreachable.\nAverage = 0ms").reachable());
        assertNotNull(PingCollector.parseResult(0, "unexpected output = 3ms").collectionError());
        assertNotNull(PingCollector.parseResult(0, "Reply time=999999999999999999999999ms TTL=64").collectionError());
    }
    @Test void asciiFieldsSurviveWindowsEncodingDifferences() throws Exception {
        String reply = "192.0.2.1의 응답: 바이트=32 시간=12ms TTL=64";
        for (String encoding : new String[]{"MS949", "UTF-8"}) {
            assertEquals(new PingResult(true, 12L), PingCollector.parseResult(0,
                    new String(reply.getBytes(encoding), java.nio.charset.StandardCharsets.ISO_8859_1)));
        }
    }
    @Test void executionFailuresAreNotNetworkLoss() {
        PingCollector collector = new PingCollector(ip -> { throw new IOException("missing ping executable"); });
        assertEquals("EXECUTION_ERROR", collector.ping("127.0.0.1").collectionError());
        assertEquals("INVALID_ADDRESS", collector.ping("127.0.0.1 & whoami").collectionError());
    }
    private Process process() throws Exception {
        Process process = mock(Process.class);
        when(process.getInputStream()).thenReturn(InputStream.nullInputStream());
        when(process.getErrorStream()).thenReturn(InputStream.nullInputStream());
        when(process.getOutputStream()).thenReturn(OutputStream.nullOutputStream());
        when(process.isAlive()).thenReturn(true);
        return process;
    }
    @Test void processTimeoutDestroysTheChild() throws Exception {
        Process process = process();
        PingCollector collector = new PingCollector(ip -> process);
        assertEquals("PROCESS_TIMEOUT", collector.ping("127.0.0.1").collectionError());
        verify(process).waitFor(2500, TimeUnit.MILLISECONDS);
        verify(process).destroyForcibly();
    }
    @Test void shutdownDestroysInflightWorkAndRejectsNewProbes() throws Exception {
        Process process = process();
        PingCollector collector = new PingCollector(ip -> process);
        when(process.waitFor(2500, TimeUnit.MILLISECONDS)).thenAnswer(invocation -> { collector.close(); return false; });
        collector.ping("127.0.0.1");
        verify(process, atLeastOnce()).destroyForcibly();
        assertEquals("COLLECTOR_STOPPED", collector.ping("127.0.0.1").collectionError());
    }
    @Test void interruptionIsPreservedAndChildIsDestroyed() throws Exception {
        Process process = process();
        when(process.waitFor(2500, TimeUnit.MILLISECONDS)).thenThrow(new InterruptedException());
        try {
            assertEquals("INTERRUPTED", new PingCollector(ip -> process).ping("127.0.0.1").collectionError());
            assertTrue(Thread.currentThread().isInterrupted());
            verify(process).destroyForcibly();
        } finally { Thread.interrupted(); }
    }
}
