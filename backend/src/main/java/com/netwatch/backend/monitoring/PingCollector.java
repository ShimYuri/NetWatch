package com.netwatch.backend.monitoring;

import org.slf4j.*;
import org.springframework.stereotype.Component;
import java.nio.charset.Charset;
import java.util.concurrent.TimeUnit;
import java.util.regex.*;

@Component
public class PingCollector {
    private static final Logger log = LoggerFactory.getLogger(PingCollector.class);
    private static final Pattern LATENCY = Pattern.compile("[=<]\\s*(\\d+)\\s*ms", Pattern.CASE_INSENSITIVE);
    private static final Pattern IPV4 = Pattern.compile("(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])");

    public PingResult ping(String ipAddress) {
        // 쉘을 거치지 않고 검증된 IPv4를 단일 인자로 전달한다.
        if (ipAddress == null || !IPV4.matcher(ipAddress).matches()) return new PingResult(false, null);
        Process process = null;
        try {
            process = new ProcessBuilder("ping", "-n", "1", "-w", "1000", ipAddress)
                    .redirectErrorStream(true).start();
            if (!process.waitFor(2500, TimeUnit.MILLISECONDS)) {
                log.warn("Ping 프로세스 시간 초과: {}", ipAddress);
                return new PingResult(false, null);
            }
            String output = new String(process.getInputStream().readAllBytes(), Charset.defaultCharset());
            return parseResult(process.exitValue(), output);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return new PingResult(false, null);
        } catch (Exception ex) {
            log.warn("Ping 실행 실패: {} ({})", ipAddress, ex.toString());
            return new PingResult(false, null);
        } finally {
            if (process != null && process.isAlive()) process.destroyForcibly();
        }
    }

    static PingResult parseResult(int exitCode, String output) {
        Matcher matcher = LATENCY.matcher(output);
        // Windows는 도달 불가 응답에도 종료 코드 0을 반환할 수 있어 지연시간도 확인한다.
        if (exitCode != 0 || !matcher.find()) return new PingResult(false, null);
        return new PingResult(true, Long.parseLong(matcher.group(1)));
    }
}
