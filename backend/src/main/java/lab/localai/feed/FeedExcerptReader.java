package lab.localai.feed;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Pattern;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.hc.core5.http.ContentType;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class FeedExcerptReader {
    private static final int LIMIT = 6000;
    private static final Pattern STORY_ID = Pattern.compile("(?:^|&)id=([1-9][0-9]{0,11})(?:&|$)");
    private static final String HN_ITEMS = "https://hacker-news.firebaseio.com/v0/item/";
    private static final String ARTICLE_TYPES = "text/html, application/xhtml+xml, text/plain";
    private static final String NOISE = "script, style, nav, header, footer, aside, form, iframe, svg, noscript, "
        + "[hidden], [aria-hidden=true], [role=navigation], .sidebar, .comments, .cookie-banner";

    private final FeedArticleClient articles;
    private final ObjectMapper mapper;

    FeedExcerptReader(FeedArticleClient articles, ObjectMapper mapper) {
        this.articles = articles;
        this.mapper = mapper;
    }

    Excerpt read(String sourceUrl) {
        if (sourceUrl == null || sourceUrl.isBlank() || sourceUrl.length() > 1500) throw invalidUrl();
        URI requested;
        try {
            requested = FeedArticleClient.validate(URI.create(sourceUrl.strip()));
        } catch (IllegalArgumentException failure) {
            throw invalidUrl();
        }

        try {
            URI target = requested;
            if ("news.ycombinator.com".equalsIgnoreCase(requested.getHost()) && "/item".equals(requested.getPath())) {
                var storyId = STORY_ID.matcher(requested.getRawQuery() == null ? "" : requested.getRawQuery());
                if (!storyId.find()) throw invalidUrl();
                var reply = articles.fetch(URI.create(HN_ITEMS + storyId.group(1) + ".json"), "application/json");
                if (!reply.contentType().toLowerCase(Locale.ROOT).startsWith("application/json")) throw unavailable();
                var story = mapper.readTree(reply.body());
                if (story == null || !"story".equals(story.path("type").asText())
                    || story.path("dead").asBoolean() || story.path("deleted").asBoolean()) throw insufficient();
                String url = story.path("url").asText("");
                if (url.isBlank()) {
                    var fragment = Jsoup.parseBodyFragment(story.path("text").asText(""));
                    String body = extract(fragment);
                    if (body.isBlank()) body = fragment.body().text();
                    return excerpt(body, requested);
                }
                target = URI.create(url);
            }

            var page = articles.fetch(target, ARTICLE_TYPES);
            ContentType type = ContentType.parse(page.contentType());
            if ("text/plain".equals(type.getMimeType())) {
                var charset = type.getCharset();
                return excerpt(new String(page.body(), charset == null ? StandardCharsets.UTF_8 : charset), page.address());
            }
            if (!"text/html".equals(type.getMimeType()) && !"application/xhtml+xml".equals(type.getMimeType())) {
                throw insufficient();
            }
            var charset = type.getCharset();
            var document = Jsoup.parse(new ByteArrayInputStream(page.body()), charset == null ? null : charset.name(),
                page.address().toASCIIString());
            if (restricted(document)) throw insufficient();
            return excerpt(extract(document), page.address());
        } catch (IOException | IllegalArgumentException failure) {
            throw unavailable();
        }
    }

    private boolean restricted(Document document) {
        for (Element script : document.select("script[type=application/ld+json]")) {
            try {
                var json = mapper.readTree(script.data());
                if (json != null && json.findValues("isAccessibleForFree").stream()
                        .anyMatch(value -> "false".equalsIgnoreCase(value.asText()))) return true;
            } catch (IOException ignored) {
                // Pages often include unrelated or malformed structured metadata.
            }
        }
        return document.selectFirst("input[type=password]") != null
            && document.selectFirst("article, main") == null;
    }

    private static String extract(Document document) {
        document.select(NOISE).remove();
        Element area = document.selectFirst("[itemprop=articleBody], article, .markdown-body");
        if (area == null) area = document.selectFirst("main, [role=main]");
        if (area == null) area = document.body();

        var content = new StringBuilder();
        for (Element element : area.select("p, li, pre, blockquote, h1, h2, h3")) {
            if ((element.tagName().equals("li") || element.tagName().equals("blockquote"))
                && element.selectFirst("p") != null) continue;
            String text = element.text().strip();
            if (text.isEmpty()) continue;
            if (!content.isEmpty()) content.append("\n\n");
            content.append(text);
            if (content.length() >= LIMIT) break;
        }
        // Text-only posts can omit paragraph tags.
        return content.isEmpty() && area != document.body() ? area.text() : content.toString();
    }

    private static Excerpt excerpt(String text, URI address) {
        String cleaned = text.replace("\u0000", "").strip();
        if (cleaned.length() < 30) throw insufficient();
        if (cleaned.length() > LIMIT) {
            int end = Character.isHighSurrogate(cleaned.charAt(LIMIT - 1)) ? LIMIT - 1 : LIMIT;
            cleaned = cleaned.substring(0, end).stripTrailing();
        }
        return new Excerpt(cleaned, address.toASCIIString());
    }

    private static ResponseStatusException invalidUrl() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "A public HTTPS article URL is required");
    }

    private static ResponseStatusException insufficient() {
        return new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "No readable public article text");
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Article unavailable");
    }

    record Excerpt(String excerpt, String sourceUrl) {}
}
