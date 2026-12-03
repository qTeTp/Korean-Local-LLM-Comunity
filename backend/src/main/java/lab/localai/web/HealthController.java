package lab.localai.web;

import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("render")
class HealthController {
    @GetMapping("/healthz")
    ResponseEntity<Void> health() {
        return ResponseEntity.ok().build();
    }
}
