package com.netwatch.backend.traffic;

import static com.netwatch.backend.traffic.TrafficModels.*;
import static org.junit.jupiter.api.Assertions.*;

import java.math.BigInteger;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class TrafficRateTest {
  Observation sample(
      String id, long seconds, String rx, String tx, String epoch, boolean up, int bits) {
    return new Observation(
        id,
        "LAN",
        "ETHERNET",
        true,
        up,
        new BigInteger(rx),
        new BigInteger(tx),
        null,
        null,
        null,
        null,
        bits,
        epoch,
        Instant.ofEpochSecond(seconds),
        Source.LOCAL_OS,
        null);
  }

  @Test
  void firstCounterHasNoRate() {
    assertEquals(
        Status.BASELINE,
        new TrafficRateCalculator()
            .calculate(1, sample("nic", 10, "100", "200", "boot", true, 64))
            .status());
  }

  @Test
  void ratesUseActualElapsedTimeAndPreserveUnsignedPrecision() {
    var c = new TrafficRateCalculator();
    c.calculate(1, sample("nic", 10, "18446744073700000000", "200", "b", true, 64));
    var r = c.calculate(1, sample("nic", 15, "18446744073705000000", "2700200", "b", true, 64));
    assertEquals(1_000_000d, r.rxBytesPerSecond());
    assertEquals(540_000d, r.txBytesPerSecond());
  }

  @Test
  void decreaseIsResetWithoutNegativeRate() {
    var c = new TrafficRateCalculator();
    c.calculate(1, sample("nic", 10, "100", "200", "b", true, 64));
    var r = c.calculate(1, sample("nic", 20, "2", "3", "b", true, 64));
    assertEquals(Status.COUNTER_RESET, r.status());
    assertNull(r.rxBytesPerSecond());
  }

  @Test
  void disconnectionRemovesBaseline() {
    var c = new TrafficRateCalculator();
    c.calculate(1, sample("nic", 10, "1", "1", "b", true, 64));
    assertEquals(
        Status.DISCONNECTED, c.calculate(1, sample("nic", 20, "2", "2", "b", false, 64)).status());
    assertEquals(
        Status.BASELINE, c.calculate(1, sample("nic", 30, "3", "3", "b", true, 64)).status());
  }

  @Test
  void interfaceOrBootChangesDoNotJoinCounters() {
    var c = new TrafficRateCalculator();
    c.calculate(1, sample("nic", 10, "1", "1", "a", true, 64));
    assertEquals(
        Status.BASELINE, c.calculate(1, sample("other", 20, "2", "2", "a", true, 64)).status());
    assertEquals(
        Status.COUNTER_RESET, c.calculate(1, sample("nic", 20, "2", "2", "b", true, 64)).status());
  }

  @Test
  void gapHasNullRateAndNextObservationUsesNewBaseline() {
    var c = new TrafficRateCalculator();
    c.calculate(1, sample("nic", 10, "1", "1", "b", true, 64));
    assertEquals(
        Status.GAP, c.calculate(1, sample("nic", 60, "101", "101", "b", true, 64)).status());
    assertEquals(
        10d, c.calculate(1, sample("nic", 70, "201", "201", "b", true, 64)).rxBytesPerSecond());
  }

  @Test
  void olderTimestampDoesNotOverwriteBaseline() {
    var c = new TrafficRateCalculator();
    c.calculate(1, sample("nic", 20, "100", "100", "b", true, 64));
    assertEquals(Status.GAP, c.calculate(1, sample("nic", 10, "1", "1", "b", true, 64)).status());
    assertEquals(
        10d, c.calculate(1, sample("nic", 30, "200", "200", "b", true, 64)).rxBytesPerSecond());
  }

  @Test
  void counter32IsVisibleButAmbiguousWrapRateIsNotInvented() {
    var r =
        new TrafficRateCalculator()
            .calculate(1, sample("nic", 10, "4294967290", "2", "b", true, 32));
    assertEquals(Status.UNSUPPORTED, r.status());
    assertNull(r.txBytesPerSecond());
  }
}
