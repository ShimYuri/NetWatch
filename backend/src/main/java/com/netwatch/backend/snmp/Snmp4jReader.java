package com.netwatch.backend.snmp;

import com.netwatch.backend.snmp.SnmpModels.*;
import com.netwatch.backend.traffic.TrafficModels.*;
import jakarta.annotation.PreDestroy;
import java.math.BigInteger;
import java.net.InetAddress;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.snmp4j.*;
import org.snmp4j.mp.*;
import org.snmp4j.security.*;
import org.snmp4j.smi.*;
import org.snmp4j.transport.DefaultUdpTransportMapping;
import org.springframework.stereotype.Component;

@Component
public class Snmp4jReader implements SnmpReader {
  static final String IF_INDEX = "1.3.6.1.2.1.2.2.1.1";
  static final String[] COLUMNS = {
    "1.3.6.1.2.1.31.1.1.1.1",
    "1.3.6.1.2.1.2.2.1.2",
    "1.3.6.1.2.1.2.2.1.8",
    "1.3.6.1.2.1.31.1.1.1.6",
    "1.3.6.1.2.1.31.1.1.1.10",
    "1.3.6.1.2.1.2.2.1.10",
    "1.3.6.1.2.1.2.2.1.16",
    "1.3.6.1.2.1.31.1.1.1.19",
    "1.3.6.1.2.1.2.2.1.14",
    "1.3.6.1.2.1.2.2.1.20",
    "1.3.6.1.2.1.2.2.1.13",
    "1.3.6.1.2.1.2.2.1.19"
  };
  private final Set<Snmp> sessions = ConcurrentHashMap.newKeySet();
  private volatile boolean closing;

  private static class Failure extends RuntimeException {
    final State state;
    final String code;

    Failure(State state, String code) {
      this.state = state;
      this.code = code;
    }
  }

  @Override
  public Result read(SnmpProperties.Profile profile, Runnable guard) throws Exception {
    if (closing || !profile.ready()) throw new IllegalStateException("SNMP_NOT_READY");
    // 세션마다 USM을 분리해 다른 장비의 사용자·엔진 정보를 공유하지 않는다.
    var protocols = new SecurityProtocols(SecurityProtocols.SecurityProtocolSet.none);
    protocols.addAuthenticationProtocol(new AuthHMAC192SHA256());
    protocols.addPrivacyProtocol(new PrivAES128());
    var usm = new USM(protocols, new OctetString(MPv3.createLocalEngineID()), 0);
    var dispatcher = new MessageDispatcherImpl();
    dispatcher.addMessageProcessingModel(new MPv2c());
    dispatcher.addMessageProcessingModel(new MPv3(usm));
    var transport = new DefaultUdpTransportMapping();
    Snmp snmp = new Snmp(dispatcher, transport);
    sessions.add(snmp);
    Target<UdpAddress> target;
    if (profile.getVersion().equals("V3")) {
      usm.addUser(
          new UsmUser(
              new OctetString(profile.getSecurityName()),
              AuthHMAC192SHA256.ID,
              new OctetString(profile.getAuthPassword()),
              PrivAES128.ID,
              new OctetString(profile.getPrivPassword())));
      var user = new UserTarget<UdpAddress>();
      user.setSecurityName(new OctetString(profile.getSecurityName()));
      user.setSecurityLevel(SecurityLevel.AUTH_PRIV);
      user.setVersion(SnmpConstants.version3);
      target = user;
    } else {
      var community = new CommunityTarget<UdpAddress>();
      community.setCommunity(new OctetString(profile.getCommunity()));
      community.setVersion(SnmpConstants.version2c);
      target = community;
    }
    target.setAddress(
        new UdpAddress(InetAddress.getByName(profile.getExpectedIp()), profile.getPort()));
    target.setRetries(profile.getRetries());
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(6);
    List<Observation> rows = new ArrayList<>();
    String descr = null;
    Long uptime = null;
    try {
      snmp.listen();
      PDU system =
          request(
              snmp,
              target,
              profile,
              guard,
              deadline,
              PDU.GET,
              List.of("1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0"));
      descr = text(system.get(0));
      uptime = system.get(1).getVariable() instanceof TimeTicks ticks ? ticks.toLong() : null;
      PDU indexes = request(snmp, target, profile, guard, deadline, PDU.GETBULK, List.of(IF_INDEX));
      Set<Integer> ids = new LinkedHashSet<>();
      OID root = new OID(IF_INDEX);
      for (var binding : indexes.getVariableBindings()) {
        if (binding.isException() || !binding.getOid().startsWith(root)) break;
        int id = binding.getOid().last();
        if (id > 0) ids.add(id);
        if (ids.size() >= profile.getMaxInterfaces()) break;
      }
      if (ids.isEmpty())
        return new Result(State.UNSUPPORTED, descr, uptime, List.of(), "IF_MIB_UNSUPPORTED");
      for (int id : ids) {
        PDU response =
            request(
                snmp,
                target,
                profile,
                guard,
                deadline,
                PDU.GET,
                Arrays.stream(COLUMNS).map(o -> o + "." + id).toList());
        rows.add(decode(id, response));
      }
      return new Result(
          State.CONNECTED,
          descr,
          uptime,
          rows,
          ids.size() == profile.getMaxInterfaces() ? "INTERFACE_LIMIT_REACHED" : null);
    } catch (Failure ex) {
      return new Result(ex.state, descr, uptime, rows, ex.code);
    } finally {
      sessions.remove(snmp);
      snmp.close();
    }
  }

  private PDU request(
      Snmp snmp,
      Target<UdpAddress> target,
      SnmpProperties.Profile profile,
      Runnable guard,
      long deadline,
      int type,
      List<String> oids)
      throws Exception {
    guard.run();
    if (closing || Thread.currentThread().isInterrupted()) throw new InterruptedException();
    long remaining = TimeUnit.NANOSECONDS.toMillis(deadline - System.nanoTime());
    if (remaining < 50) throw new Failure(State.TIMEOUT, "TOTAL_TIMEOUT");
    target.setTimeout(
        Math.min(profile.getTimeoutMs(), Math.max(1, remaining / (profile.getRetries() + 1))));
    PDU pdu = target.getVersion() == SnmpConstants.version3 ? new ScopedPDU() : new PDU();
    pdu.setType(type);
    if (type == PDU.GETBULK) {
      pdu.setMaxRepetitions(profile.getMaxInterfaces());
      pdu.setNonRepeaters(0);
    }
    for (String oid : oids) pdu.add(new VariableBinding(new OID(oid)));
    var event = snmp.send(pdu, target);
    if (event == null || event.getResponse() == null)
      throw new Failure(State.TIMEOUT, "NO_RESPONSE_AUTH_OR_POLICY_POSSIBLE");
    PDU result = event.getResponse();
    if (result.getType() == PDU.REPORT) throw new Failure(reportState(result), "SECURITY_REPORT");
    if (result.getErrorStatus() != PDU.noError)
      throw new Failure(
          result.getErrorStatus() == PDU.authorizationError
                  || result.getErrorStatus() == PDU.noAccess
              ? State.AUTH_FAILED
              : State.UNSUPPORTED,
          "READ_ACCESS_OR_MIB_ERROR");
    return result;
  }

  static State reportState(PDU result) {
    return result.getVariableBindings().stream()
            .anyMatch(
                v ->
                    Set.of(
                            "1.3.6.1.6.3.15.1.1.3.0",
                            "1.3.6.1.6.3.15.1.1.5.0",
                            "1.3.6.1.6.3.15.1.1.6.0")
                        .contains(v.getOid().toString()))
        ? State.AUTH_FAILED
        : State.STALE;
  }

  static Observation decode(int id, PDU pdu) {
    if (pdu.size() < COLUMNS.length) throw new Failure(State.UNSUPPORTED, "INCOMPLETE_IF_MIB");
    boolean hc =
        pdu.get(3).getVariable() instanceof Counter64
            && pdu.get(4).getVariable() instanceof Counter64;
    String name = text(pdu.get(0));
    if (name == null) name = text(pdu.get(1));
    if (name == null) name = "ifIndex " + id;
    String epoch =
        pdu.get(7).isException() ? "UNKNOWN_DISCONTINUITY" : pdu.get(7).getVariable().toString();
    // 32비트 카운터는 보존하되 다중 wrap을 확정할 수 없어 속도 계산을 지원하지 않는다.
    return new Observation(
        "ifIndex:" + id,
        name.substring(0, Math.min(300, name.length())),
        "SNMP_INTERFACE",
        false,
        pdu.get(2).getVariable() instanceof Integer32 status && status.getValue() == 1,
        counter(pdu.get(hc ? 3 : 5)),
        counter(pdu.get(hc ? 4 : 6)),
        null,
        null,
        sum(pdu.get(8), pdu.get(9)),
        sum(pdu.get(10), pdu.get(11)),
        hc ? 64 : 32,
        epoch,
        Instant.now(),
        Source.SNMP,
        pdu.get(2).getVariable() instanceof Integer32 ? null : "OPER_STATUS_UNSUPPORTED");
  }

  static BigInteger counter(VariableBinding v) {
    return v.isException()
        ? null
        : v.getVariable() instanceof Counter64
            ? new BigInteger(v.getVariable().toString())
            : v.getVariable() instanceof Counter32 n ? BigInteger.valueOf(n.toLong()) : null;
  }

  private static BigInteger sum(VariableBinding a, VariableBinding b) {
    var x = counter(a);
    var y = counter(b);
    return x == null || y == null ? null : x.add(y);
  }

  private static String text(VariableBinding v) {
    if (v.isException() || !(v.getVariable() instanceof OctetString s)) return null;
    String value =
        new String(s.getValue(), java.nio.charset.StandardCharsets.UTF_8)
            .replaceAll("[\\p{Cntrl}]", "");
    return value.substring(0, Math.min(512, value.length()));
  }

  @PreDestroy
  public void close() {
    closing = true;
    sessions.forEach(
        s -> {
          try {
            s.close();
          } catch (java.io.IOException ignored) {
          }
        });
  }
}
