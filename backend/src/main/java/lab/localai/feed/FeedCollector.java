package lab.localai.feed;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

@Component
class FeedCollector {
    static final List<String> SOURCE_KEYS =
        List.of("ollama", "llama-cpp", "hugging-face-blog", "hugging-face-models", "hacker-news");

    private static final String ATOM = "http://www.w3.org/2005/Atom";
    private static final int MAX_ITEMS = 20;
    private static final String HUGGING_FACE = "https://huggingface.co";
    private static final URI BLOG_FEED = URI.create(HUGGING_FACE + "/blog/feed.xml");
    private static final URI MODELS_API = URI.create(HUGGING_FACE
        + "/api/models?pipeline_tag=text-generation&sort=createdAt&direction=-1&limit=" + MAX_ITEMS + "&expand=createdAt");
    private static final Pattern BLOG_PATH = Pattern.compile("/blog/[A-Za-z0-9_-]+/?");
    private static final Pattern MODEL_ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_.-]*(/[A-Za-z0-9][A-Za-z0-9_.-]*)?");
    private static final String HACKER_NEWS_API = "https://hacker-news.firebaseio.com/v0";
    private static final int HACKER_NEWS_SCAN_LIMIT = 15;
    private static final Pattern LOCAL_AI_TOPIC = Pattern.compile(
        "\\b(local (?:ai|llms?)|open[- ]weights?|llms?|ollama|llama\\.cpp|gguf|vllm|"
        + "comfyui|vram|cuda|rocm|webgpu|hugging face|inference|quantization|stable diffusion)\\b",
        Pattern.CASE_INSENSITIVE);
    private static final Map<String, Source> SOURCES = Map.of(
        "ollama", new Source("Ollama", "ollama/ollama"),
        "llama-cpp", new Source("llama.cpp", "ggml-org/llama.cpp")
    );

    private final FeedSourceClient client;
    private final ObjectMapper mapper;

    FeedCollector(FeedSourceClient client, ObjectMapper mapper) {
        this.client = client;
        this.mapper = mapper;
    }

    List<Item> fetch(String key) {
        try {
            return switch (key) {
                case "hugging-face-blog" -> parseBlog(client.download(BLOG_FEED, "application/rss+xml, application/xml"));
                case "hugging-face-models" -> parseModels(client.download(MODELS_API, "application/json"));
                case "hacker-news" -> fetchHackerNews();
                default -> fetchReleases(key);
            };
        } catch (IOException | ParserConfigurationException | SAXException | IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Official source unavailable");
        }
    }

    private List<Item> fetchReleases(String key) throws IOException, ParserConfigurationException, SAXException {
        Source source = SOURCES.get(key);
        if (source == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        URI address = URI.create("https://github.com/" + source.repository() + "/releases.atom");
        return parseReleases(source, client.download(address, "application/atom+xml"));
    }

    private List<Item> parseReleases(Source source, byte[] payload)
        throws ParserConfigurationException, IOException, SAXException {
        Element root = xmlRoot(payload);
        if (!ATOM.equals(root.getNamespaceURI()) || !"feed".equals(root.getLocalName())) {
            throw new SAXException("Expected Atom feed");
        }
        var entries = root.getElementsByTagNameNS(ATOM, "entry");
        List<Item> result = new ArrayList<>();
        String prefix = "/" + source.repository() + "/releases/tag/";
        for (int index = 0; index < entries.getLength() && result.size() < MAX_ITEMS; index++) {
            Element entry = (Element) entries.item(index);
            var links = entry.getElementsByTagNameNS(ATOM, "link");
            var updated = entry.getElementsByTagNameNS(ATOM, "updated").item(0);
            if (updated == null) continue;
            LocalDate date;
            try {
                date = OffsetDateTime.parse(updated.getTextContent()).atZoneSameInstant(ZoneOffset.UTC).toLocalDate();
            } catch (DateTimeParseException invalidDate) {
                continue;
            }
            for (int linkIndex = 0; linkIndex < links.getLength(); linkIndex++) {
                Element link = (Element) links.item(linkIndex);
                if (!"alternate".equals(link.getAttribute("rel"))) continue;
                URI url;
                try {
                    url = URI.create(link.getAttribute("href")).normalize();
                } catch (IllegalArgumentException invalidUrl) {
                    continue;
                }
                if (!"https".equals(url.getScheme()) || !"github.com".equals(url.getRawAuthority())
                    || !url.getRawPath().startsWith(prefix) || url.getRawPath().length() > 700) continue;
                String tag = url.getPath().substring(prefix.length());
                String title = source.name() + " " + tag;
                if (tag.isBlank() || title.length() > 160 || tag.codePoints().anyMatch(Character::isISOControl)) continue;
                result.add(new Item(title, "RUNTIME", source.name() + " · GitHub Releases",
                    "https://github.com" + url.getRawPath(), date));
                break;
            }
        }
        return result;
    }

    private List<Item> parseBlog(byte[] payload) throws ParserConfigurationException, IOException, SAXException {
        Element root = xmlRoot(payload);
        var channels = root.getElementsByTagName("channel");
        if (!"rss".equals(root.getTagName()) || channels.getLength() != 1) {
            throw new SAXException("Expected an RSS channel");
        }
        var entries = ((Element) channels.item(0)).getElementsByTagName("item");
        List<Item> result = new ArrayList<>();
        for (int index = 0; index < entries.getLength() && result.size() < MAX_ITEMS; index++) {
            Element entry = (Element) entries.item(index);
            String title = field(entry, "title");
            if (!validTitle(title)) continue;
            try {
                URI url = URI.create(field(entry, "link"));
                String path = url.getRawPath();
                if (!"https".equals(url.getScheme()) || !"huggingface.co".equals(url.getRawAuthority())
                    || path == null || path.length() > 700 || !BLOG_PATH.matcher(path).matches()) continue;
                LocalDate date = ZonedDateTime.parse(field(entry, "pubDate"), DateTimeFormatter.RFC_1123_DATE_TIME)
                    .withZoneSameInstant(ZoneOffset.UTC).toLocalDate();
                if (!validDate(date)) continue;
                if (path.endsWith("/")) path = path.substring(0, path.length() - 1);
                result.add(new Item(title, "DEVELOPMENT", "Hugging Face Blog", HUGGING_FACE + path, date));
            } catch (IllegalArgumentException | DateTimeParseException invalidEntry) {
                continue;
            }
        }
        return result;
    }

    private List<Item> parseModels(byte[] payload) throws IOException {
        JsonNode models = readJson(payload);
        if (models == null || !models.isArray()) throw new IOException("Expected a model list");
        List<Item> result = new ArrayList<>();
        for (var model : models) {
            if (result.size() >= MAX_ITEMS) break;
            String id = model.path("id").textValue();
            if (id == null || id.length() > 160 || !MODEL_ID.matcher(id).matches()) continue;
            try {
                LocalDate date = OffsetDateTime.parse(model.path("createdAt").asText(""))
                    .atZoneSameInstant(ZoneOffset.UTC).toLocalDate();
                if (!validDate(date)) continue;
                result.add(new Item(id, "MODEL", "Hugging Face Hub", HUGGING_FACE + "/" + id, date));
            } catch (DateTimeParseException invalidDate) {
                continue;
            }
        }
        return result;
    }

    private List<Item> fetchHackerNews() throws IOException {
        var ids = readJson(client.download(URI.create(HACKER_NEWS_API + "/topstories.json"), "application/json"));
        if (ids == null || !ids.isArray()) throw new IOException("Expected a Hacker News story list");
        List<Item> result = new ArrayList<>();
        for (int index = 0; index < Math.min(ids.size(), HACKER_NEWS_SCAN_LIMIT); index++) {
            var value = ids.get(index);
            if (!value.isIntegralNumber() || !value.canConvertToLong() || value.longValue() <= 0) continue;
            long id = value.longValue();
            URI address = URI.create(HACKER_NEWS_API + "/item/" + id + ".json");
            var story = readJson(client.download(address, "application/json"));
            if (story == null || !"story".equals(story.path("type").asText())
                || story.path("id").asLong() != id || story.path("dead").asBoolean() || story.path("deleted").asBoolean()) continue;
            String title = story.path("title").asText("").strip();
            long published = story.path("time").asLong();
            if (!validTitle(title) || !LOCAL_AI_TOPIC.matcher(title).find() || published <= 0
                || published > Instant.now().plusSeconds(86_400).getEpochSecond()) continue;
            LocalDate date = Instant.ofEpochSecond(published).atOffset(ZoneOffset.UTC).toLocalDate();
            if (!validDate(date)) continue;
            result.add(new Item(title, "DEVELOPMENT", "Hacker News",
                "https://news.ycombinator.com/item?id=" + id, date));
        }
        return result;
    }

    private JsonNode readJson(byte[] payload) throws IOException {
        return mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(payload);
    }

    private static String field(Element entry, String name) {
        var node = entry.getElementsByTagName(name).item(0);
        return node == null ? "" : node.getTextContent().strip();
    }

    private static boolean validTitle(String title) {
        return !title.isBlank() && title.length() <= 160 && title.codePoints().noneMatch(Character::isISOControl);
    }

    private static boolean validDate(LocalDate date) {
        return date.getYear() >= 2000 && !date.isAfter(LocalDate.now(ZoneOffset.UTC).plusDays(1));
    }

    private static Element xmlRoot(byte[] payload)
        throws ParserConfigurationException, IOException, SAXException {
        var factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        return factory.newDocumentBuilder().parse(new ByteArrayInputStream(payload)).getDocumentElement();
    }

    private record Source(String name, String repository) {}
    record Item(String title, String category, String sourceName, String sourceUrl, LocalDate sourceDate) {}
}
