package com.netwatch.backend.snmp;

import com.netwatch.backend.snmp.SnmpModels.Result;

public interface SnmpReader {
  Result read(SnmpProperties.Profile profile, Runnable guard) throws Exception;
}
