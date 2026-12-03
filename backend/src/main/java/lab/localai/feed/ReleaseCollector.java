package lab.localai.feed;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.URI;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.w3c.dom.Element;
import org.xml.sax.SAXException;

@Component
class ReleaseCollector {
    private static final String ATOM = "http://www.w3.org/2005/Atom";
    private static final int MAX_BYTES = 256_000;
    private static final Map<String, Source> SOURCES = Map.of(
        "ollama", new Source("Ollama", "ollama/ollama"),
        "llama-cpp", new Source("llama.cpp", "ggml-org/llama.cpp")
    );

    List<Release> fetch(String key) {
        Source source = SOURCES.get(key);
        if (source == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        try {
            return parse(source, download(source));
        } catch (IOException | ParserConfigurationException | SAXException | IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Release feed unavailable");
        }
    }

    private byte[] download(Source source) throws IOException {
        URI address = URI.create("https://github.com/" + source.repository() + "/releases.atom");
        String proxyUrl = System.getenv("HTTPS_PROXY");
        HttpURLConnection http;
        if (proxyUrl == null || proxyUrl.isBlank()) {
            http = (HttpURLConnection) address.toURL().openConnection();
        } else {
            URI proxy = URI.create(proxyUrl);
            if (!"http".equalsIgnoreCase(proxy.getScheme()) || proxy.getHost() == null
                || proxy.getRawUserInfo() != null) throw new IOException("Unsupported HTTPS proxy");
            var route = new Proxy(Proxy.Type.HTTP,
                new InetSocketAddress(proxy.getHost(), proxy.getPort() == -1 ? 80 : proxy.getPort()));
            http = (HttpURLConnection) address.toURL().openConnection(route);
        }
        http.setInstanceFollowRedirects(false);
        http.setConnectTimeout(5000);
        http.setReadTimeout(5000);
        http.setRequestProperty("Accept", "application/atom+xml");
        http.setRequestProperty("User-Agent", "Local-AI-Lab-Release-Reader");
        try {
            if (http.getResponseCode() != 200) throw new IOException("Unexpected source status");
            try (var stream = http.getInputStream()) {
                byte[] payload = stream.readNBytes(MAX_BYTES + 1);
                if (payload.length > MAX_BYTES) throw new IOException("Release feed too large");
                return payload;
            }
        } finally {
            http.disconnect();
        }
    }

    private List<Release> parse(Source source, byte[] payload)
        throws ParserConfigurationException, IOException, SAXException {
        var factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        Element root = factory.newDocumentBuilder().parse(new ByteArrayInputStream(payload)).getDocumentElement();
        if (!ATOM.equals(root.getNamespaceURI()) || !"feed".equals(root.getLocalName())) {
            throw new SAXException("Expected Atom feed");
        }
        var entries = root.getElementsByTagNameNS(ATOM, "entry");
        List<Release> result = new ArrayList<>();
        String prefix = "/"+ source.repository() + "/releases/tag/";
        for (int index = 0; index < entries.getLength() && result.size() < 20; index++) {
            Element entry = (Element) entries.item(index);
            var links = entry.getElementsByTagNameNS(ATOM, "link");
            var updated = entry.getElementsByTagNameNS(ATOM, "updated").item(0);
            if (updated == null) continue;
            LocalDate date;
            try {
                date = OffsetDateTime.parse(updated.getTextContent()).atZoneSameInstant(ZoneOffset.UTC).toLocalDate();
            } catch (java.time.format.DateTimeParseException invalidDate) {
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
                result.add(new Release(title, source.name() + " · GitHub Releases", "https://github.com" + url.getRawPath(), date));
                break;
            }
        }
        return result;
    }

    record Source(String name, String repository) {}
    record Release(String title, String sourceName, String sourceUrl, LocalDate sourceDate) {}
}
