package lab.localai.accounts;

import java.security.Principal;
import java.text.Normalizer;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/profile")
class ProfileController {
    private final JdbcClient database;

    ProfileController(JdbcClient database) {
        this.database = database;
    }

    @GetMapping
    Profile profile(Principal member) {
        return database.sql("SELECT username, display_name FROM users WHERE username = :member")
            .param("member", member.getName()).query(Profile.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @PutMapping
    Profile update(@RequestBody ProfileInput input, Principal member) {
        if (input.displayName() == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String name = Normalizer.normalize(input.displayName(), Normalizer.Form.NFC)
            .replaceAll("(?U)^\\s+|\\s+$", "");
        if (name.length() > 24 || name.codePoints().anyMatch(character ->
                Character.isISOControl(character) || Character.getType(character) == Character.FORMAT)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        return database.sql("""
            UPDATE users SET display_name = NULLIF(:name, '') WHERE username = :member
            RETURNING username, display_name
            """)
            .param("name", name).param("member", member.getName()).query(Profile.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    record Profile(String username, String displayName) {}
    record ProfileInput(String displayName) {}
}
