package com.netwatch.backend.monitoring;

import jakarta.annotation.PreDestroy;
import org.slf4j.*;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.*;

@Component
public class PingCollector {
    private static final Logger log = LoggerFactory.getLogger(PingCollector.class);
    private static final Pattern LATENCY = Pattern.compile("([=<])\\s*(\\d+)\\s*ms", Pattern.CASE_INSENSITIVE);
    private static final Pattern TTL = Pattern.compile("TTL\\s*=\\s*\\d+", Pattern.CASE_INSENSITIVE);
    private static final Pattern NEGATIVE_REPLY = Pattern.compile("(?:\\d{1,3}\\.){3}\\d{1,3}:");
    private static final Pattern IPV4 = Pattern.compile("(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])");
    @FunctionalInterface interface ProcessStarter { Process start(String ip) throws IOException; }
    private final ProcessStarter starter;
    private final Set<Process> active = ConcurrentHashMap.newKeySet();
    private final AtomicBoolean closing = new AtomicBoolean();

    public PingCollector() {
        this(ip -> new ProcessBuilder("ping", "-4", "-n", "1", "-w", "1000", ip).redirectErrorStream(true).start());
    }
    PingCollector(ProcessStarter starter) { this.starter = starter; }

    public PingResult ping(String ipAddress) {
        if (closing.get()) return PingResult.error("COLLECTOR_STOPPED");
        // 검증된 주소만 쉘 없이 단일 인자로 넘긴다.
        if (ipAddress == null || !IPV4.matcher(ipAddress).matches()) return PingResult.error("INVALID_ADDRESS");
        Process process = null;
        try {
            process = starter.start(ipAddress);
            active.add(process);
            if (closing.get()) return PingResult.error("COLLECTOR_STOPPED");
            if (!process.waitFor(2500, TimeUnit.MILLISECONDS)) return PingResult.error("PROCESS_TIMEOUT");
            // ASCII인 TTL·숫자·ms만 분석하므로 Windows OEM/ANSI/UTF-8 차이에 영향받지 않는다.
            String output = new String(process.getInputStream().readNBytes(16384), StandardCharsets.ISO_8859_1);
            return parseResult(process.exitValue(), output);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return PingResult.error("INTERRUPTED");
        } catch (IOException | RuntimeException ex) {
            log.warn("Ping 수집기 실행 오류: {} ({})", ipAddress, ex.toString());
            return PingResult.error("EXECUTION_ERROR");
        } finally {
            if (process != null) {
                active.remove(process);
                if (process.isAlive()) process.destroyForcibly();
                try { process.getInputStream().close(); process.getErrorStream().close(); process.getOutputStream().close(); }
                catch (IOException ignored) { /* 종료된 프로세스의 스트림 정리 */ }
            }
        }
    }

    static PingResult parseResult(int exitCode, String output) {
        if (output == null || output.isBlank()) return PingResult.error("UNRECOGNIZED_OUTPUT");
        for (String line : output.split("\\R")) {
            Matcher latency = LATENCY.matcher(line);
            if (exitCode == 0 && TTL.matcher(line).find() && latency.find()) {
                try {
                    // time<1ms는 정수 ms 해상도의 0으로 저장하고 UI에서 1ms 미만으로 표시한다.
                    return new PingResult(true, "<".equals(latency.group(1)) ? 0L : Long.parseLong(latency.group(2)));
                } catch (NumberFormatException ex) { return PingResult.error("UNRECOGNIZED_OUTPUT"); }
            }
        }
        // Windows는 ICMP 도달 불가에도 0을 반환하므로 TTL 없는 통계의 ms를 응답으로 사용하지 않는다.
        if (exitCode == 1 || (exitCode == 0 && NEGATIVE_REPLY.matcher(output).find())) return new PingResult(false, null);
        return PingResult.error("UNRECOGNIZED_OUTPUT");
    }

    @PreDestroy
    public void close() {
        closing.set(true);
        active.forEach(Process::destroyForcibly);
    }
}
