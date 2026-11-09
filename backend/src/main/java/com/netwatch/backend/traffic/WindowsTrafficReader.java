package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;

import com.netwatch.backend.localnetwork.LocalNetworkSnapshot;
import jakarta.annotation.PreDestroy;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.stereotype.Component;
import tools.jackson.databind.*;

@Component
public class WindowsTrafficReader implements LocalTrafficReader {
  // 외부 문자열을 명령에 삽입하지 않는다. uint64는 JSON 문자열로 보내 JS/부동소수 정밀도 손실을 피한다.
  static final String SCRIPT =
      """
$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false);
function SumCounts($values){[decimal]$total=0;foreach($v in $values){if($null -eq $v){return $null};$total += [decimal]$v};return [string]$total}
$items=@(Get-NetAdapter -IncludeHidden | Sort-Object -Property @{Expression={if($_.InterfaceIndex -eq [int]$env:NETWATCH_TRAFFIC_IFINDEX){0}else{1}}} | Select-Object -First 32 | ForEach-Object {
  $a=$_; $s=$null; try {$s=$a | Get-NetAdapterStatistics -ErrorAction Stop} catch {}
  function CountValue($v){ if($null -eq $v){return $null};return [string]$v }
  [pscustomobject]@{id=[string]$a.InterfaceGuid;index=[int]$a.InterfaceIndex;name=[string]$a.Name;up=([int]$a.InterfaceOperationalStatus -eq 1);virtual=[bool]$a.Virtual;type=[int]$a.InterfaceType;
   rx=(CountValue $s.ReceivedBytes);tx=(CountValue $s.SentBytes);rxPackets= (SumCounts @($s.ReceivedUnicastPackets,$s.ReceivedMulticastPackets,$s.ReceivedBroadcastPackets));txPackets= (SumCounts @($s.SentUnicastPackets,$s.SentMulticastPackets,$s.SentBroadcastPackets));
   errors= (SumCounts @($s.ReceivedPacketErrors,$s.OutboundPacketErrors));
   discards= (SumCounts @($s.ReceivedDiscardedPackets,$s.OutboundDiscardedPackets));
   epoch=([string]$a.InterfaceGuid+':'+[string]$a.MediaConnectionState);at=[DateTime]::UtcNow.ToString('o');error= $(if($null -eq $s){'STATISTICS_UNAVAILABLE'}else{$null})}
}); ConvertTo-Json -InputObject $items -Depth 4 -Compress
""";
  private final ObjectMapper mapper;
  private final Set<Process> processes = ConcurrentHashMap.newKeySet();
  private volatile boolean closing;

  public WindowsTrafficReader(ObjectMapper mapper) {
    this.mapper = mapper;
  }

  @Override
  public List<Observation> read(LocalNetworkSnapshot network) throws Exception {
    if (closing || !System.getProperty("os.name").toLowerCase(Locale.ROOT).contains("win"))
      throw new IllegalStateException("WINDOWS_COLLECTOR_UNAVAILABLE");
    var builder =
        new ProcessBuilder(
                "powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", SCRIPT)
            .redirectErrorStream(true);
    if (network.interfaceIndex() != null && network.interfaceIndex() > 0)
      builder.environment().put("NETWATCH_TRAFFIC_IFINDEX", network.interfaceIndex().toString());
    Process p = builder.start();
    processes.add(p);
    FutureTask<byte[]> bytes = new FutureTask<>(() -> p.getInputStream().readNBytes(131073));
    Thread.ofVirtual().start(bytes);
    try {
      if (closing) throw new InterruptedException();
      if (!p.waitFor(4, TimeUnit.SECONDS)) throw new TimeoutException();
      var data = bytes.get(1, TimeUnit.SECONDS);
      if (p.exitValue() != 0 || data.length > 131072)
        throw new java.io.IOException("OS_STATISTICS_ERROR");
      return parse(new String(data, StandardCharsets.UTF_8), network);
    } finally {
      bytes.cancel(true);
      processes.remove(p);
      p.destroyForcibly();
      p.getInputStream().close();
    }
  }

  List<Observation> parse(String json, LocalNetworkSnapshot network) {
    JsonNode rows = mapper.readTree(json);
    if (!rows.isArray() || rows.size() > 32)
      throw new IllegalArgumentException("INVALID_OS_STATISTICS");
    List<Observation> result = new ArrayList<>();
    for (JsonNode row : rows) {
      String id = row.path("id").asString();
      if (id.startsWith("{") && id.endsWith("}")) id = id.substring(1, id.length() - 1);
      id = id.toLowerCase(Locale.ROOT);
      if (!id.matches("[0-9a-fA-F-]{36}"))
        throw new IllegalArgumentException("INVALID_INTERFACE_ID");
      int type = row.path("type").asInt();
      String kind =
          type == 131 || type == 23
              ? "VPN"
              : row.path("virtual").asBoolean()
                  ? "VIRTUAL"
                  : type == 71 ? "WIFI" : type == 6 ? "ETHERNET" : "UNKNOWN";
      String epoch =
          row.path("epoch").asString()
              + ":"
              + Objects.toString(network.ipv4(), "")
              + ":"
              + Objects.toString(network.gateway(), "");
      result.add(
          new Observation(
              id,
              row.path("name").asString(),
              kind,
              Objects.equals(row.path("index").asInt(), network.interfaceIndex()),
              row.path("up").asBoolean(),
              count(row, "rx"),
              count(row, "tx"),
              count(row, "rxPackets"),
              count(row, "txPackets"),
              count(row, "errors"),
              count(row, "discards"),
              64,
              epoch,
              Instant.parse(row.path("at").asString()),
              Source.LOCAL_OS,
              row.path("error").isNull() ? null : row.path("error").asString()));
    }
    return result;
  }

  private BigInteger count(JsonNode row, String key) {
    JsonNode value = row.path(key);
    if (value.isNull() || value.isMissingNode()) return null;
    String text = value.asString();
    if (!text.matches("[0-9]{1,20}")) throw new IllegalArgumentException("INVALID_COUNTER");
    return new BigInteger(text);
  }

  @PreDestroy
  public void close() {
    closing = true;
    processes.forEach(Process::destroyForcibly);
  }
}
