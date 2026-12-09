package lab.localai.community;

import java.net.URI;
import java.security.Principal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import jakarta.servlet.http.HttpSession;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.WebUtils;

@RestController
@RequestMapping("/api/posts")
public class PostController {
    private static final String RECENT_VIEWS = PostController.class.getName() + ".recentViews";
    private static final int MAX_RECENT_VIEWS = 128;
    private static final long VIEW_INTERVAL_SECONDS = 30 * 60;
    private static final String POSTS = """
        SELECT p.id, p.category, p.title, p.body, p.created_at, u.username AS author,
            u.display_name AS author_display_name, p.view_count,
            p.lab_gpu_id, pg.name AS lab_gpu_name, p.lab_model_id, pm.name AS lab_model_name,
            p.lab_experiment_id, xg.name || ' · ' || xm.name || ' · ' || x.measured_on::text AS lab_experiment_name,
            (SELECT count(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
            (SELECT count(*) FROM comments c WHERE c.post_id = p.id) AS comments
        FROM posts p LEFT JOIN users u ON u.id = p.author_id
        LEFT JOIN lab_gpus pg ON pg.id = p.lab_gpu_id
        LEFT JOIN lab_models pm ON pm.id = p.lab_model_id
        LEFT JOIN lab_experiments x ON x.id = p.lab_experiment_id
        LEFT JOIN lab_environments e ON e.id = x.environment_id
        LEFT JOIN lab_gpus xg ON xg.id = e.gpu_id
        LEFT JOIN lab_models xm ON xm.id = x.model_id
        """;
    private static final Set<String> CATEGORIES = Set.of(
        "local-llm", "troubleshooting", "hardware", "image-video"
    );
    private final JdbcClient database;

    PostController(JdbcClient database) {
        this.database = database;
    }

    @GetMapping
    public List<Post> list() {
        return database.sql(POSTS + " ORDER BY p.created_at DESC, p.id DESC")
            .query(this::readPost).list();
    }

    @GetMapping("/{id}")
    public Post find(@PathVariable UUID id) {
        return database.sql(POSTS + " WHERE p.id = :id")
            .param("id", id).query(this::readPost).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @PostMapping("/{id}/views")
    ViewCount recordView(@PathVariable UUID id, HttpSession session) {
        synchronized (WebUtils.getSessionMutex(session)) {
            if (!(session.getAttribute(RECENT_VIEWS) instanceof RecentViews)) {
                session.setAttribute(RECENT_VIEWS, new RecentViews(new LinkedHashMap<>()));
            }
            var recorded = ((RecentViews) session.getAttribute(RECENT_VIEWS)).timestamps();
            Instant now = Instant.now();
            Instant boundary = now.minusSeconds(VIEW_INTERVAL_SECONDS);
            recorded.values().removeIf(previous -> !previous.isAfter(boundary));
            boolean duplicate = recorded.containsKey(id);
            String sql = duplicate
                ? "SELECT view_count FROM posts WHERE id = :id"
                : "UPDATE posts SET view_count = view_count + 1 WHERE id = :id RETURNING view_count";
            long views = database.sql(sql).param("id", id).query(Long.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
            if (!duplicate) {
                recorded.put(id, now);
                if (recorded.size() > MAX_RECENT_VIEWS) recorded.pollFirstEntry();
            }
            return new ViewCount(views);
        }
    }

    @PostMapping(consumes = "application/json")
    public ResponseEntity<Post> create(@RequestBody PostInput request, Principal member) {
        UUID id = UUID.randomUUID();
        writePost(database.sql("""
            INSERT INTO posts (id, category, title, body, author_id, lab_gpu_id, lab_model_id, lab_experiment_id)
            SELECT :id, :category, :title, :body, id, :gpu, :model, :experiment FROM users WHERE username = :member
            """), id, request, member);
        return ResponseEntity.created(URI.create("/api/posts/" + id)).body(find(id));
    }

    @PutMapping(value = "/{id}", consumes = "application/json")
    public Post update(@PathVariable UUID id, @RequestBody PostInput request, Principal member) {
        int updated = writePost(database.sql("""
            UPDATE posts SET category = :category, title = :title, body = :body,
                lab_gpu_id = CASE WHEN :replaceLab THEN :gpu ELSE lab_gpu_id END,
                lab_model_id = CASE WHEN :replaceLab THEN :model ELSE lab_model_id END,
                lab_experiment_id = CASE WHEN :replaceLab THEN :experiment ELSE lab_experiment_id END
            WHERE id = :id AND author_id = (SELECT id FROM users WHERE username = :member)
            """).param("replaceLab", request.lab() != null), id, request, member);
        requireOwnerChange(id, updated);
        return find(id);
    }

    private int writePost(JdbcClient.StatementSpec statement, UUID id, PostInput request, Principal member) {
        validateCategory(request.category());
        LabInput lab = request.lab();
        try {
            return statement.param("id", id).param("member", member.getName()).param("category", request.category())
                .param("title", requiredText(request.title(), 120)).param("body", requiredText(request.body(), 10_000))
                .param("gpu", catalogId(lab == null ? null : lab.gpuId()), Types.VARCHAR)
                .param("model", catalogId(lab == null ? null : lab.modelId()), Types.VARCHAR)
                .param("experiment", lab == null ? null : lab.experimentId(), Types.OTHER)
                .update();
        } catch (DataIntegrityViolationException invalidLink) {
            if (invalidLink.getMostSpecificCause() instanceof SQLException failure
                && "23503".equals(failure.getSQLState())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown LAB reference");
            }
            throw invalidLink;
        }
    }

    private static String catalogId(String value) {
        return value == null ? null : requiredText(value, 80);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, Principal member) {
        int deleted = database.sql("""
                DELETE FROM posts WHERE id = :id
                AND author_id = (SELECT id FROM users WHERE username = :member)
                """)
            .param("id", id).param("member", member.getName()).update();
        requireOwnerChange(id, deleted);
    }

    private void requireOwnerChange(UUID id, int changed) {
        if (changed == 0) {
            find(id);
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    private static void validateCategory(String category) {
        if (category == null || !CATEGORIES.contains(category)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown category");
        }
    }

    static String requiredText(String value, int maxLength) {
        String text = value == null ? "" : value.strip();
        if (text.isBlank() || text.length() > maxLength || text.indexOf(0) >= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid post text");
        }
        return text;
    }

    private Post readPost(ResultSet row, int rowNumber) throws SQLException {
        return new Post(row.getObject("id", UUID.class), row.getString("category"),
            row.getString("title"), row.getString("body"),
            row.getObject("created_at", OffsetDateTime.class),
            row.getString("author"), row.getString("author_display_name"),
            row.getLong("likes"), row.getLong("comments"), row.getLong("view_count"),
            new LabLinks(labReference(row, "gpu"), labReference(row, "model"), labReference(row, "experiment")));
    }

    private static LabReference labReference(ResultSet row, String kind) throws SQLException {
        String id = row.getString("lab_" + kind + "_id");
        return id == null ? null : new LabReference(id, row.getString("lab_" + kind + "_name"));
    }

    public record PostInput(String category, String title, String body, LabInput lab) {}
    public record LabInput(String gpuId, String modelId, UUID experimentId) {}
    public record LabReference(String id, String name) {}
    public record LabLinks(LabReference gpu, LabReference model, LabReference experiment) {}

    public record Post(UUID id, String category, String title, String body, OffsetDateTime createdAt,
                       String author, String authorDisplayName, long likes, long comments, long views, LabLinks lab) {}

    record ViewCount(long views) {}
    private record RecentViews(LinkedHashMap<UUID, Instant> timestamps) {}
}
