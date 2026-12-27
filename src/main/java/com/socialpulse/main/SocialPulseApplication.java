package com.socialpulse.main;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class SocialPulseApplication {

	public static void main(String[] args) {
		System.setProperty("jdk.httpclient.keepalive.timeout", System.getProperty("jdk.httpclient.keepalive.timeout", "15"));
		System.setProperty("jdk.httpclient.keepalive.timeout.h2", System.getProperty("jdk.httpclient.keepalive.timeout.h2", "15"));
		System.setProperty("jdk.httpclient.connectionPoolSize", System.getProperty("jdk.httpclient.connectionPoolSize", "32"));
		SpringApplication.run(SocialPulseApplication.class, args);
	}

}
