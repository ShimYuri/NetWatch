package com.netwatch.backend.traffic;

import static org.junit.jupiter.api.Assertions.*;

import com.netwatch.backend.localnetwork.LocalNetworkSnapshot;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class WindowsTrafficParserTest {
  LocalNetworkSnapshot network() {
    return new LocalNetworkSnapshot(
        List.of(),
        12,
        "Ethernet",
        "ETHERNET",
        "192.168.1.2",
        24,
        "255.255.255.0",
        "192.168.1.1",
        true,
        Instant.now(),
        null,
        "");
  }

  String row =
      "[{\"id\":\"11111111-1111-1111-1111-111111111111\",\"index\":12,\"name\":\"이더넷\",\"up\":true,\"virtual\":false,\"type\":6,\"rx\":\"18446744073709551615\",\"tx\":\"10\",\"epoch\":\"b\",\"at\":\"2026-11-09T00:00:00Z\",\"error\":null}]";

  @Test
  void structuredCountersPreserveUnicodeAndMissingFields() {
    var r = new WindowsTrafficReader(JsonMapper.builder().build()).parse(row, network()).getFirst();
    assertEquals("이더넷", r.interfaceName());
    assertEquals("18446744073709551615", r.rxBytes().toString());
    assertNull(r.errors());
    assertTrue(r.primaryInterface());
  }

  @Test
  void virtualAdapterIsSeparated() {
    var r =
        new WindowsTrafficReader(JsonMapper.builder().build())
            .parse(row.replace("\"virtual\":false", "\"virtual\":true"), network())
            .getFirst();
    assertEquals("VIRTUAL", r.interfaceKind());
  }

  @Test
  void invalidCounterIsNotZero() {
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new WindowsTrafficReader(JsonMapper.builder().build())
                .parse(row.replace("\"tx\":\"10\"", "\"tx\":\"-1\""), network()));
  }

  @Test
  void windowsBracedGuidIsNormalizedToStableId() {
    var reader = new WindowsTrafficReader(JsonMapper.builder().build());
    var canonical = reader.parse(row, network()).getFirst();
    var braced =
        reader
            .parse(
                row.replace(
                    "11111111-1111-1111-1111-111111111111",
                    "{11111111-1111-1111-1111-111111111111}"),
                network())
            .getFirst();
    assertEquals(canonical.interfaceId(), braced.interfaceId());
  }
}
