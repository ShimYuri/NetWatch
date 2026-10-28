package com.netwatch.backend.monitoring;

import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class PingCollector {

    private static final Pattern LATENCY_PATTERN =
            Pattern.compile(
                    "(?:time|시간)[=<]\\s*(\\d+)\\s*ms",
                    Pattern.CASE_INSENSITIVE
            );

    public PingResult ping(String ipAddress) {

        try {
            ProcessBuilder pingProcessBuilder = new ProcessBuilder(
                    "ping",
                    "-n", "1",
                    "-w", "1000",
                    ipAddress
            );

            pingProcessBuilder.redirectErrorStream(true);

            Process pingProcess = pingProcessBuilder.start();

            StringBuilder pingOutput = new StringBuilder();

            try (BufferedReader pingOutputReader = new BufferedReader(
                    new InputStreamReader(
                            pingProcess.getInputStream(),
                            Charset.defaultCharset()
                    )
            )) {

                String outputLine;

                while ((outputLine = pingOutputReader.readLine()) != null) {
                    pingOutput.append(outputLine).append("\n");
                }
            }

            int pingExitCode = pingProcess.waitFor();

            if (pingExitCode != 0) {
                return new PingResult(false, null);
            }

            Long latencyMs = extractLatency(pingOutput.toString());

            return new PingResult(true, latencyMs);

        } catch (Exception exception) {
            return new PingResult(false, null);
        }
    }

    private Long extractLatency(String pingOutput) {

        Matcher latencyMatcher =
                LATENCY_PATTERN.matcher(pingOutput);

        if (latencyMatcher.find()) {
            return Long.parseLong(latencyMatcher.group(1));
        }

        return null;
    }
}