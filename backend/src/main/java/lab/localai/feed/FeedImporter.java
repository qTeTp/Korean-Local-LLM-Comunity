package lab.localai.feed;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
class FeedImporter {
    private final JdbcClient database;
    private final FeedCollector collector;
    private final TransactionTemplate transaction;

    FeedImporter(JdbcClient database, FeedCollector collector, TransactionTemplate transaction) {
        this.database = database;
        this.collector = collector;
        this.transaction = transaction;
    }

    ImportResult run(String source, OffsetDateTime scheduledAt) {
        if (!FeedCollector.SOURCE_KEYS.contains(source)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        database.sql("""
            UPDATE feed_import_runs SET status = 'FAILED', finished_at = CURRENT_TIMESTAMP, failure = 'INTERRUPTED'
            WHERE status = 'RUNNING' AND started_at < CURRENT_TIMESTAMP - interval '30 minutes'
            """).update();
        var run = database.sql("""
            INSERT INTO feed_import_runs (source_key, scheduled_at) VALUES (:source, :scheduled)
            ON CONFLICT (source_key, scheduled_at) DO NOTHING RETURNING id
            """).param("source", source).param("scheduled", scheduledAt).query(Long.class).optional();
        if (run.isEmpty()) return new ImportResult(0, 0);
        long id = run.get();
        try {
            var items = collector.fetch(source);
            return transaction.execute(status -> {
                int added = 0;
                for (var item : items) added += insert(UUID.randomUUID(), item, "");
                int skipped = items.size() - added;
                database.sql("""
                    UPDATE feed_import_runs SET status = 'SUCCEEDED', finished_at = CURRENT_TIMESTAMP,
                        added = :added, skipped = :skipped WHERE id = :id
                    """).param("added", added).param("skipped", skipped).param("id", id).update();
                return new ImportResult(added, skipped);
            });
        } catch (RuntimeException failure) {
            String reason = failure instanceof ResponseStatusException upstream && upstream.getStatusCode().value() == 502
                ? "SOURCE_UNAVAILABLE" : "IMPORT_FAILED";
            database.sql("""
                UPDATE feed_import_runs SET status = 'FAILED', finished_at = CURRENT_TIMESTAMP,
                    failure = :reason WHERE id = :id
                """).param("reason", reason).param("id", id).update();
            throw failure;
        }
    }

    List<Run> recentRuns() {
        return database.sql("""
            SELECT id, source_key, scheduled_at, started_at, finished_at, status, added, skipped, failure
            FROM feed_import_runs ORDER BY id DESC LIMIT 30
            """).query(Run.class).list();
    }

    int insert(UUID id, FeedCollector.Item item, String summary) {
        return database.sql("""
            INSERT INTO feed_articles (id, title, summary, category, source_name, source_url, source_date)
            VALUES (:id, :title, :summary, :category, :source, :url, :date)
            ON CONFLICT (source_url) DO NOTHING
            """).param("id", id).param("title", item.title()).param("summary", summary)
            .param("category", item.category()).param("source", item.sourceName()).param("url", item.sourceUrl())
            .param("date", item.sourceDate()).update();
    }

    record ImportResult(int added, int skipped) {}
    record Run(long id, String sourceKey, OffsetDateTime scheduledAt, OffsetDateTime startedAt,
               OffsetDateTime finishedAt, String status, Integer added, Integer skipped, String failure) {}
}
