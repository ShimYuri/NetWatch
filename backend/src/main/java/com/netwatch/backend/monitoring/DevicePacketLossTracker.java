package com.netwatch.backend.monitoring;

import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class DevicePacketLossTracker {

    private static final int PACKET_LOSS_SAMPLE_SIZE = 100;

    private final Map<Long, Deque<Boolean>> reachabilityHistoryByDevice =
            new ConcurrentHashMap<>();

    public void forget(Long deviceId) { reachabilityHistoryByDevice.remove(deviceId); }

    public PacketLossResult recordAndCalculatePacketLoss(
            Long deviceId,
            boolean reachable
    ) {

        Deque<Boolean> reachabilityHistory =
                reachabilityHistoryByDevice.computeIfAbsent(
                        deviceId,
                        id -> new ArrayDeque<>()
                );

        synchronized (reachabilityHistory) {

            if (
                    reachabilityHistory.size()
                            >= PACKET_LOSS_SAMPLE_SIZE
            ) {
                reachabilityHistory.removeFirst();
            }

            reachabilityHistory.addLast(reachable);

            long failedPingCount =
                    reachabilityHistory.stream()
                            .filter(pingSucceeded -> !pingSucceeded)
                            .count();

            double packetLossPercent =
                    failedPingCount
                            * 100.0
                            / reachabilityHistory.size();

            return new PacketLossResult(
                    packetLossPercent,
                    reachabilityHistory.size()
            );
        }
    }
}