package com.netwatch.backend.monitoring;
import com.netwatch.backend.device.Device;
// 생성 데이터 구현체는 test 소스에만 존재하며 운영 클래스패스에는 포함하지 않는다.
public interface DevelopmentMetricCollector { MonitoringSample collect(Device device); }
