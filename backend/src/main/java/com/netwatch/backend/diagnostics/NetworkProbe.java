package com.netwatch.backend.diagnostics;
import com.netwatch.backend.diagnostics.DiagnosticModels.*;
import com.netwatch.backend.monitoring.PingResult;
import java.util.List;
public interface NetworkProbe {
    Interfaces interfaces(int timeoutMs) throws Exception;
    PingResult ping(String ip);
    long tcp(String ip, int port, int timeoutMs) throws Exception;
    List<String> dns(String domain, int timeoutMs) throws Exception;
}
