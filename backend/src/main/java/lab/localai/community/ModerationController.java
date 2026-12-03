package lab.localai.community;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/reports")
class ModerationController {
    private final JdbcClient database;

    ModerationController(JdbcClient database) {
        this.database = database;
    }

    @GetMapping
    List<Report> list() {
        return database.sql("""
            SELECT r.id, r.post_id, r.post_title, u.username, r.reason, r.created_at, r.resolved_at
            FROM post_reports r JOIN users u ON u.id = r.reporter_id
            ORDER BY r.resolved_at IS NOT NULL, r.created_at DESC, r.id DESC
            """).query((row, index) -> new Report(row.getObject("id", UUID.class),
            row.getObject("post_id", UUID.class), row.getString("post_title"), row.getString("username"),
            row.getString("reason"), row.getObject("created_at", OffsetDateTime.class),
            row.getObject("resolved_at", OffsetDateTime.class))).list();
    }

    @PutMapping("/{id}/resolve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resolve(@PathVariable UUID id, Principal member) {
        int found = database.sql("""
            UPDATE post_reports SET
                resolved_at = COALESCE(resolved_at, CURRENT_TIMESTAMP),
                resolved_by = COALESCE(resolved_by, (SELECT id FROM users WHERE username = :member))
            WHERE id = :id
            """).param("id", id).param("member", member.getName()).update();
        if (found == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    record Report(UUID id, UUID postId, String postTitle, String reporter, String reason,
                  OffsetDateTime createdAt, OffsetDateTime resolvedAt) {}
}
