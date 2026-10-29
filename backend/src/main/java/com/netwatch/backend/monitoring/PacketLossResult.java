package com.netwatch.backend.monitoring;

public record PacketLossResult(
        double packetLossPercent,
        int sampleCount
) {

    private static final int REQUIRED_SAMPLE_COUNT = 10;

    public boolean hasEnoughSamples() {
        return sampleCount >= REQUIRED_SAMPLE_COUNT;
    }
}