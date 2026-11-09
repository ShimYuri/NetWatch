package com.netwatch.backend.monitoring;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class DevicePacketLossTrackerTest {
    @Test
    void representsOnePercentLossWithOneHundredSamples() {
        DevicePacketLossTracker tracker = new DevicePacketLossTracker();
        tracker.recordAndCalculatePacketLoss(1L, false);
        PacketLossResult result = null;
        for (int i = 0; i < 99; i++) {
            result = tracker.recordAndCalculatePacketLoss(1L, true);
        }
        assertNotNull(result);
        assertEquals(100, result.sampleCount());
        assertEquals(1.0, result.packetLossPercent());
        assertTrue(result.hasEnoughSamples());
    }

    @Test
    void evictsTheOldestSampleWithoutMixingDevices() {
        DevicePacketLossTracker tracker = new DevicePacketLossTracker();
        tracker.recordAndCalculatePacketLoss(1L, false);
        for (int i = 0; i < 99; i++) tracker.recordAndCalculatePacketLoss(1L, true);
        tracker.recordAndCalculatePacketLoss(2L, false);

        PacketLossResult result = tracker.recordAndCalculatePacketLoss(1L, true);
        assertEquals(100, result.sampleCount());
        assertEquals(0.0, result.packetLossPercent());
        assertEquals(100.0, tracker.recordAndCalculatePacketLoss(2L, false).packetLossPercent());
    }

    @Test
    void forgetStartsANewSamplingWindow() {
        DevicePacketLossTracker tracker = new DevicePacketLossTracker();
        tracker.recordAndCalculatePacketLoss(1L, false);
        tracker.forget(1L);

        PacketLossResult result = tracker.recordAndCalculatePacketLoss(1L, true);
        assertEquals(1, result.sampleCount());
        assertEquals(0.0, result.packetLossPercent());
        assertFalse(result.hasEnoughSamples());
    }
}
