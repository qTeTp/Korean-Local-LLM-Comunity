package lab.localai.feed;

import java.net.URI;
import java.net.URISyntaxException;
import java.security.Principal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class FeedController {
    private static final String PUBLIC_FIELDS = "id, title, summary, category, source_name, source_url, source_date, published_at";
    private static final Set<String> CATEGORIES = Set.of("MODEL", "RUNTIME", "HARDWARE", "DEVELOPMENT");

    private final JdbcClient database;
    private final ReleaseCollector collector;

    FeedController(JdbcClient database, ReleaseCollector collector) {
        this.database = database;
        this.collector = collector;
    }

    @GetMapping("/api/feed")
    List<Article> list() {
        return database.sql("SELECT " + PUBLIC_FIELDS + " " + """
            FROM feed_articles WHERE status = 'PUBLISHED'
            ORDER BY published_at DESC, id DESC LIMIT 100
            """).query(Article.class).list();
    }

    @GetMapping("/api/feed/{id}")
    Article detail(@PathVariable UUID id) {
        return database.sql("SELECT " + PUBLIC_FIELDS + " FROM feed_articles WHERE id = :id AND status = 'PUBLISHED'")
            .param("id", id).query(Article.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @GetMapping("/api/admin/feed")
    List<Draft> drafts() {
        return database.sql("SELECT " + PUBLIC_FIELDS + " " + """
            , status, revision FROM feed_articles
            ORDER BY CASE status WHEN 'DRAFT' THEN 0 WHEN 'PUBLISHED' THEN 1 ELSE 2 END,
                created_at DESC, id DESC
            """).query(Draft.class).list();
    }

    @PostMapping("/api/admin/feed")
    ResponseEntity<Created> create(@RequestBody DraftInput input) {
        UUID id = UUID.randomUUID();
        if (insert(id, normalize(input)) == 0) throw conflict();
        return ResponseEntity.status(HttpStatus.CREATED).body(new Created(id));
    }

    @PutMapping("/api/admin/feed/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void update(@PathVariable UUID id, @RequestBody DraftInput input) {
        DraftInput draft = normalize(input);
        try {
            int changed = database.sql("""
                UPDATE feed_articles SET title = :title, summary = :summary, category = :category,
                    source_name = :source, source_url = :url, source_date = :date, revision = revision + 1
                WHERE id = :id AND status = 'DRAFT' AND revision = :revision
                """).param("id", id).param("revision", draft.revision())
                .param("title", draft.title()).param("summary", draft.summary()).param("category", draft.category())
                .param("source", draft.sourceName()).param("url", draft.sourceUrl()).param("date", draft.sourceDate())
                .update();
            if (changed == 0) throw conflict();
        } catch (org.springframework.dao.DuplicateKeyException duplicate) {
            throw conflict();
        }
    }

    @PutMapping("/api/admin/feed/{id}/publish")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void publish(@PathVariable UUID id, @RequestBody Revision version, Principal member) {
        int changed = database.sql("""
            UPDATE feed_articles SET status = 'PUBLISHED', published_at = CURRENT_TIMESTAMP,
                published_by = (SELECT id FROM users WHERE username = :member), revision = revision + 1
            WHERE id = :id AND status = 'DRAFT' AND revision = :revision AND summary <> ''
            """).param("id", id).param("revision", version.revision()).param("member", member.getName()).update();
        if (changed == 0) throw conflict();
    }

    @PutMapping("/api/admin/feed/{id}/archive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void archive(@PathVariable UUID id, @RequestBody Revision version) {
        int changed = database.sql("""
            UPDATE feed_articles SET status = 'ARCHIVED', revision = revision + 1
            WHERE id = :id AND status IN ('DRAFT', 'PUBLISHED') AND revision = :revision
            """).param("id", id).param("revision", version.revision()).update();
        if (changed == 0) throw conflict();
    }

    @PostMapping("/api/admin/feed/import/{source}")
    ImportResult importReleases(@PathVariable String source) {
        List<ReleaseCollector.Release> releases = collector.fetch(source);
        int added = 0;
        for (var release : releases) {
            added += insert(UUID.randomUUID(), new DraftInput(release.title(), "", "RUNTIME",
                release.sourceName(), canonicalUrl(release.sourceUrl()), release.sourceDate(), null));
        }
        return new ImportResult(added, releases.size() - added);
    }

    private int insert(UUID id, DraftInput draft) {
        return database.sql("""
            INSERT INTO feed_articles (id, title, summary, category, source_name, source_url, source_date)
            VALUES (:id, :title, :summary, :category, :source, :url, :date)
            ON CONFLICT (source_url) DO NOTHING
            """).param("id", id).param("title", draft.title()).param("summary", draft.summary())
            .param("category", draft.category()).param("source", draft.sourceName())
            .param("url", draft.sourceUrl()).param("date", draft.sourceDate()).update();
    }

    private static DraftInput normalize(DraftInput input) {
        if (input.category() == null || !CATEGORIES.contains(input.category()) || input.sourceDate() == null
            || input.sourceDate().getYear() < 2000
            || input.sourceDate().isAfter(LocalDate.now(ZoneOffset.UTC).plusDays(1))) {
            throw invalid();
        }
        return new DraftInput(text(input.title(), 160, true), text(input.summary(), 3000, false),
            input.category(), text(input.sourceName(), 100, true),
            canonicalUrl(text(input.sourceUrl(), 1500, true)), input.sourceDate(), input.revision());
    }

    private static String canonicalUrl(String value) {
        try {
            URI uri = new URI(value).normalize();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                || uri.getRawUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) {
                throw invalid();
            }
            String host = uri.getHost().toLowerCase(Locale.ROOT);
            String path = uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
            String query = uri.getRawQuery();
            if ("github.com".equals(host) && path.matches("/[^/]+/[^/]+/releases/tag/.+")) query = null;
            String canonical = new URI("https://" + host + path + (query == null ? "" : "?" + query)).toASCIIString();
            if (canonical.length() > 1500) throw invalid();
            return canonical;
        } catch (URISyntaxException exception) {
            throw invalid();
        }
    }

    private static String text(String value, int limit, boolean required) {
        String cleaned = value == null ? "" : value.strip();
        if (cleaned.length() > limit || cleaned.indexOf(0) >= 0 || required && cleaned.isBlank()) throw invalid();
        return cleaned;
    }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid article fields");
    }

    private static ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Duplicate source URL or article state changed");
    }

    record Article(UUID id, String title, String summary, String category, String sourceName,
                   String sourceUrl, LocalDate sourceDate, OffsetDateTime publishedAt) {}
    record Draft(UUID id, String title, String summary, String category, String sourceName,
                 String sourceUrl, LocalDate sourceDate, OffsetDateTime publishedAt, String status, int revision) {}
    record DraftInput(String title, String summary, String category, String sourceName, String sourceUrl,
                      LocalDate sourceDate, Integer revision) {}
    record Revision(Integer revision) {}
    record Created(UUID id) {}
    record ImportResult(int added, int skipped) {}
}
