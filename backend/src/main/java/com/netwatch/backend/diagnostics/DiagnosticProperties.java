package com.netwatch.backend.diagnostics;

import jakarta.validation.constraints.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Component
@Validated
@ConfigurationProperties(prefix="netwatch.diagnostics")
public class DiagnosticProperties {
    @Pattern(regexp="(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])")
    private String externalIp="1.1.1.1";
    @Min(1) @Max(65535) private int externalPort=443;
    @Pattern(regexp="(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}")
    private String dnsName="example.com";
    @Min(100) @Max(10000) private int checkTimeoutMs=4000;
    @Min(1000) @Max(60000) private int totalTimeoutMs=20000;
    @Min(1000) @Max(3600000) private int cooldownMs=30000;
    private boolean externalIcmp=false;
    public String getExternalIp(){return externalIp;} public void setExternalIp(String v){externalIp=v;}
    public int getExternalPort(){return externalPort;} public void setExternalPort(int v){externalPort=v;}
    public String getDnsName(){return dnsName;} public void setDnsName(String v){dnsName=v;}
    public int getCheckTimeoutMs(){return checkTimeoutMs;} public void setCheckTimeoutMs(int v){checkTimeoutMs=v;}
    public int getTotalTimeoutMs(){return totalTimeoutMs;} public void setTotalTimeoutMs(int v){totalTimeoutMs=v;}
    public int getCooldownMs(){return cooldownMs;} public void setCooldownMs(int v){cooldownMs=v;}
    public boolean isExternalIcmp(){return externalIcmp;} public void setExternalIcmp(boolean v){externalIcmp=v;}
}
