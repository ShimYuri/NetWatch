package com.netwatch.backend.metric;
import com.netwatch.backend.device.*;
import com.netwatch.backend.metric.dto.NetworkQualityResponse;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.time.LocalDateTime;

@Service
public class NetworkQualityService {
    private final DeviceRepository devices;
    private final DeviceMetricRepository metrics;
    public NetworkQualityService(DeviceRepository devices, DeviceMetricRepository metrics) { this.devices=devices; this.metrics=metrics; }
    @Transactional(readOnly=true)
    public NetworkQualityResponse getQuality(Long id, int minutes) {
        if (minutes<1 || minutes>1440) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"측정 기간은 1~1440분입니다.");
        Device device=devices.findByIdAndDeletedFalse(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"장비를 찾을 수 없습니다."));
        if(device.getCollectionMode()!=CollectionMode.PING) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"실제 Ping 장비에서만 조회할 수 있습니다.");
        LocalDateTime end=LocalDateTime.now(), start=end.minusMinutes(minutes);
        if(device.getMonitoringStartedAt()!=null && device.getMonitoringStartedAt().isAfter(start)) start=device.getMonitoringStartedAt();
        var totals=metrics.quality(id,start,end);
        long errors=totals.getErrors()==null?0:totals.getErrors(), successes=totals.getSuccesses()==null?0:totals.getSuccesses();
        long samples=totals.getAttempts()-errors, failures=samples-successes;
        // 성공률은 벽시계 가동 시간이 아니라 실제 ICMP 시도 수 기준이다. 수집 오류와 미수집 시간은 분모에서 제외한다.
        return new NetworkQualityResponse(id,minutes,totals.getAttempts(),samples,successes,failures,errors,
                samples==0?null:successes*100.0/samples,samples==0?null:failures*100.0/samples,
                totals.getAverage(),totals.getMinimum(),totals.getMaximum(),totals.getFirstTime(),totals.getLastTime(),start,end);
    }
}
