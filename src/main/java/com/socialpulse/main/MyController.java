package com.socialpulse.main;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;


@Controller
public class MyController {
	@GetMapping({"/Login", "/Signup"})
	public String app() {
		return "forward:/index.html";
	}
}


