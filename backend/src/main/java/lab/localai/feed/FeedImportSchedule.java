package lab.localai.feed;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(name = "feed.auto-import.enabled", havingValue = "true")
class FeedImportSchedule {
    private static final Logger log = LoggerFactory.getLogger(FeedImportSchedule.class);

    private final FeedImporter importer;

    FeedImportSchedule(FeedImporter importer) {
        this.importer = importer;
    }

    @Scheduled(cron = "${feed.auto-import.cron}", zone = "Asia/Seoul")
    void collect() {
        OffsetDateTime slot = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MINUTES);
        for (String source : FeedCollector.SOURCE_KEYS) {
            try {
                importer.run(source, slot);
            } catch (RuntimeException failure) {
                log.warn("Scheduled feed import failed for {} ({})", source, failure.getClass().getSimpleName());
            }
        }
    }
}
