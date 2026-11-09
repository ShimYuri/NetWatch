package com.netwatch.backend.monitoring;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PingCollectorTest {
    @Test void parsesEnglishAndKoreanReplies() {
        assertEquals(new PingResult(true, 0L), PingCollector.parseResult(0, "Reply: bytes=32 time<1ms TTL=64"));
        assertEquals(new PingResult(true, 12L), PingCollector.parseResult(0, "응답: 바이트=32 시간=12ms TTL=64"));
    }
    @Test void rejectsUnreachableWithZeroExitCode() {
        assertFalse(PingCollector.parseResult(0, "Reply from 192.168.0.1: Destination host unreachable.").reachable());
        assertFalse(PingCollector.parseResult(1, "Request timed out.").reachable());
    }
    @Test void rejectsCommandInjectionBeforeExecution() {
        assertFalse(new PingCollector().ping("127.0.0.1 & whoami").reachable());
    }
}
