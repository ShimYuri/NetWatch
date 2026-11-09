package com.netwatch.backend.snmp;

import java.util.*;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "netwatch.snmp")
public class SnmpProperties {
  private Map<String, Profile> profiles = new HashMap<>();

  public Map<String, Profile> getProfiles() {
    return profiles;
  }

  public void setProfiles(Map<String, Profile> profiles) {
    this.profiles = profiles;
  }

  // 자격 증명은 서버 설정에서만 읽는다. 이 객체를 응답·로그·DB로 직렬화하지 않는다.
  public static class Profile {
    private long deviceId;
    private String expectedIp;
    private String version = "V3";
    private String securityName;
    private String authPassword;
    private String privPassword;
    private String community;
    private boolean allowInsecureV2c;
    private int port = 161;
    private int timeoutMs = 1000;
    private int retries = 0;
    private int maxInterfaces = 16;

    public long getDeviceId() {
      return deviceId;
    }

    public void setDeviceId(long v) {
      deviceId = v;
    }

    public String getExpectedIp() {
      return expectedIp;
    }

    public void setExpectedIp(String v) {
      expectedIp = v;
    }

    public String getVersion() {
      return version;
    }

    public void setVersion(String v) {
      version = v;
    }

    public String getSecurityName() {
      return securityName;
    }

    public void setSecurityName(String v) {
      securityName = v;
    }

    public String getAuthPassword() {
      return authPassword;
    }

    public void setAuthPassword(String v) {
      authPassword = v;
    }

    public String getPrivPassword() {
      return privPassword;
    }

    public void setPrivPassword(String v) {
      privPassword = v;
    }

    public String getCommunity() {
      return community;
    }

    public void setCommunity(String v) {
      community = v;
    }

    public boolean isAllowInsecureV2c() {
      return allowInsecureV2c;
    }

    public void setAllowInsecureV2c(boolean v) {
      allowInsecureV2c = v;
    }

    public int getPort() {
      return port;
    }

    public void setPort(int v) {
      port = v;
    }

    public int getTimeoutMs() {
      return timeoutMs;
    }

    public void setTimeoutMs(int v) {
      timeoutMs = v;
    }

    public int getRetries() {
      return retries;
    }

    public void setRetries(int v) {
      retries = v;
    }

    public int getMaxInterfaces() {
      return maxInterfaces;
    }

    public void setMaxInterfaces(int v) {
      maxInterfaces = v;
    }

    public boolean ready() {
      return deviceId > 0
          && expectedIp != null
          && port >= 1
          && port <= 65535
          && timeoutMs >= 250
          && timeoutMs <= 1500
          && retries >= 0
          && retries <= 1
          && maxInterfaces >= 1
          && maxInterfaces <= 16
          && ("V3".equals(version)
              ? valid(securityName, 1, 32)
                  && valid(authPassword, 8, 128)
                  && valid(privPassword, 8, 128)
              : "V2C".equals(version) && allowInsecureV2c && valid(community, 1, 128));
    }

    private boolean valid(String s, int min, int max) {
      return s != null && s.length() >= min && s.length() <= max;
    }
  }
}
