package com.netwatch.backend;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class BackendApplicationTests {

	@org.springframework.beans.factory.annotation.Autowired
	org.springframework.core.env.Environment environment;

	@Test
	void defaultsToLoopbackForLocalOnlyApis() {
		org.junit.jupiter.api.Assertions.assertEquals("127.0.0.1",environment.getProperty("server.address"));
	}

	@Test
	void contextLoads() {
	}

}
