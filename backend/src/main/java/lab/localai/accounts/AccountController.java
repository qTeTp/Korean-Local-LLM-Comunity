package lab.localai.accounts;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class AccountController {
    private final JdbcClient database;
    private final PasswordEncoder passwords;

    AccountController(JdbcClient database, PasswordEncoder passwords) {
        this.database = database;
        this.passwords = passwords;
    }

    @GetMapping("/session")
    Session session(Authentication authentication, CsrfToken csrf) {
        boolean signedIn = authentication != null && !(authentication instanceof AnonymousAuthenticationToken);
        boolean admin = signedIn && authentication.getAuthorities().stream()
            .anyMatch(authority -> authority.getAuthority().equals("ROLE_ADMIN"));
        return new Session(signedIn ? authentication.getName() : null, admin, csrf.getToken());
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    void register(@RequestBody Credentials credentials) {
        String username = credentials.username();
        String password = credentials.password();
        if (username == null || !username.matches("[a-z0-9_]{3,24}") || password == null
            || password.length() < 12 || password.getBytes(StandardCharsets.UTF_8).length > 72
            || password.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        int created = database.sql("""
            INSERT INTO users (id, username, password_hash) VALUES (:id, :username, :hash)
            ON CONFLICT (username) DO NOTHING
            """)
            .param("id", UUID.randomUUID()).param("username", username)
            .param("hash", passwords.encode(password)).update();
        if (created == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    record Credentials(String username, String password) {}
    record Session(String username, boolean admin, String csrfToken) {}
}
