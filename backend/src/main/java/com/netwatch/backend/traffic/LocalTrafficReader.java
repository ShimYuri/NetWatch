package com.netwatch.backend.traffic;

import com.netwatch.backend.localnetwork.LocalNetworkSnapshot;
import com.netwatch.backend.traffic.TrafficModels.Observation;
import java.util.List;

public interface LocalTrafficReader {
  List<Observation> read(LocalNetworkSnapshot network) throws Exception;
}
