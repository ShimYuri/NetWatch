package com.netwatch.backend.snmp;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;
import org.snmp4j.*;
import org.snmp4j.mp.*;
import org.snmp4j.security.*;
import org.snmp4j.smi.*;
import org.snmp4j.transport.DefaultUdpTransportMapping;

class SnmpAgentTest {
  static final String AUTH = "TestOnlyAuthPassword42";
  static final String PRIV = "TestOnlyPrivPassword42";

  static SnmpProperties.Profile profile() {
    var p = new SnmpProperties.Profile();
    p.setDeviceId(1);
    p.setExpectedIp("127.0.0.1");
    p.setSecurityName("test-user");
    p.setAuthPassword(AUTH);
    p.setPrivPassword(PRIV);
    p.setTimeoutMs(400);
    return p;
  }

  @Test
  void isolatedLoopbackAgentAcceptsV3AuthPrivAndReturnsCounter64() throws Exception {
    var protocols = new SecurityProtocols(SecurityProtocols.SecurityProtocolSet.none);
    protocols.addAuthenticationProtocol(new AuthHMAC192SHA256());
    protocols.addPrivacyProtocol(new PrivAES128());
    var usm = new USM(protocols, new OctetString(MPv3.createLocalEngineID()), 1);
    usm.addUser(
        new UsmUser(
            new OctetString("test-user"),
            AuthHMAC192SHA256.ID,
            new OctetString(AUTH),
            PrivAES128.ID,
            new OctetString(PRIV)));
    var dispatcher = new MessageDispatcherImpl();
    dispatcher.addMessageProcessingModel(new MPv3(usm));
    var transport = new DefaultUdpTransportMapping(new UdpAddress("127.0.0.1/0"));
    try (var agent = new Snmp(dispatcher, transport)) {
      agent.addCommandResponder(
          new CommandResponder() {
            public <A extends Address> void processPdu(CommandResponderEvent<A> event) {
              try {
                PDU response = (PDU) event.getPDU().clone();
                response.setType(PDU.RESPONSE);
                response.clear();
                response.setRequestID(event.getPDU().getRequestID());
                if (event.getPDU().getType() == PDU.GETBULK)
                  response.add(
                      new VariableBinding(new OID(Snmp4jReader.IF_INDEX + ".1"), new Integer32(1)));
                else
                  for (var binding : event.getPDU().getVariableBindings()) {
                    String oid = binding.getOid().toString();
                    Variable value =
                        oid.endsWith("1.1.0")
                            ? new OctetString("Test-only agent")
                            : oid.endsWith("1.3.0")
                                ? new TimeTicks(100000)
                                : oid.equals(Snmp4jReader.COLUMNS[2] + ".1")
                                    ? new Integer32(1)
                                    : oid.equals(Snmp4jReader.COLUMNS[0] + ".1")
                                            || oid.equals(Snmp4jReader.COLUMNS[1] + ".1")
                                        ? new OctetString("test-eth")
                                        : oid.equals(Snmp4jReader.COLUMNS[7] + ".1")
                                            ? new TimeTicks(0)
                                            : new Counter64(1234567890123L);
                    response.add(new VariableBinding(binding.getOid(), value));
                  }
                event
                    .getMessageDispatcher()
                    .returnResponsePdu(
                        event.getMessageProcessingModel(),
                        event.getSecurityModel(),
                        event.getSecurityName(),
                        event.getSecurityLevel(),
                        response,
                        event.getMaxSizeResponsePDU(),
                        event.getStateReference(),
                        new StatusInformation());
                event.setProcessed(true);
              } catch (Exception ex) {
                throw new AssertionError(ex);
              }
            }
          });
      agent.listen();
      var p = profile();
      p.setPort(transport.getListenAddress().getPort());
      try (var reader = new ReaderResource()) {
        var result = reader.value.read(p, () -> {});
        assertEquals(SnmpModels.State.CONNECTED, result.state(), result.errorCode());
        assertEquals("Test-only agent", result.sysDescr());
        assertEquals(1, result.interfaces().size());
        assertEquals(64, result.interfaces().getFirst().counterBits());
        assertEquals("1234567890123", result.interfaces().getFirst().rxBytes().toString());
        p.setAuthPassword("WrongTestPassword42");
        var rejected = reader.value.read(p, () -> {});
        assertNotEquals(SnmpModels.State.CONNECTED, rejected.state());
      }
    }
  }

  static class ReaderResource implements AutoCloseable {
    final Snmp4jReader value = new Snmp4jReader();

    public void close() {
      value.close();
    }
  }

  @Test
  void reportSeparatesAuthenticationFailure() {
    PDU report = new PDU();
    report.setType(PDU.REPORT);
    report.add(new VariableBinding(new OID("1.3.6.1.6.3.15.1.1.5.0"), new Counter32(1)));
    assertEquals(SnmpModels.State.AUTH_FAILED, Snmp4jReader.reportState(report));
  }

  @Test
  void v2RequiresExplicitOptInAndNonemptyCommunity() {
    var p = profile();
    p.setVersion("V2C");
    assertFalse(p.ready());
    p.setAllowInsecureV2c(true);
    assertFalse(p.ready());
    p.setCommunity("test-only-community");
    assertTrue(p.ready());
  }

  @Test
  void missingOperStatusIsUnsupportedRatherThanDeviceDown() {
    var pdu = new PDU();
    for (var oid : Snmp4jReader.COLUMNS)
      pdu.add(new VariableBinding(new OID(oid + ".1"), Null.noSuchInstance));
    var observation = Snmp4jReader.decode(1, pdu);
    assertEquals("OPER_STATUS_UNSUPPORTED", observation.errorCode());
    assertNull(observation.rxBytes());
  }
}
