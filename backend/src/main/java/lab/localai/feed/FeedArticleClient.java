package lab.localai.feed;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import jakarta.annotation.PreDestroy;
import org.apache.hc.client5.http.DnsResolver;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.config.ConnectionConfig;
import org.apache.hc.client5.http.config.RequestConfig;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManagerBuilder;
import org.apache.hc.core5.http.Header;
import org.apache.hc.core5.util.Timeout;
import org.springframework.stereotype.Component;

@Component
class FeedArticleClient {
    private static final Pattern DNS_NAME = Pattern.compile("(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z][a-z0-9-]{1,62}");
    private static final Set<String> PROXIED_PUBLISHERS = Set.of(
        "hacker-news.firebaseio.com", "news.ycombinator.com", "github.com", "huggingface.co"
    );
    private static final Set<String> READABLE_TYPES = Set.of(
        "text/html", "application/xhtml+xml", "text/plain", "application/json"
    );
    private static final int MAX_BYTES = 1_048_576;
    private static final Set<Integer> REDIRECTS = Set.of(301, 302, 303, 307, 308);

    private final CloseableHttpClient direct = HttpClients.custom()
        .setConnectionManager(PoolingHttpClientConnectionManagerBuilder.create()
            .setDnsResolver(new PublicDnsResolver())
            .setDefaultConnectionConfig(ConnectionConfig.custom()
                .setConnectTimeout(Timeout.ofSeconds(4)).setSocketTimeout(Timeout.ofSeconds(5)).build())
            .setMaxConnTotal(8).build())
        .setDefaultRequestConfig(RequestConfig.custom()
            .setConnectionRequestTimeout(Timeout.ofSeconds(3)).setResponseTimeout(Timeout.ofSeconds(5)).build())
        .disableRedirectHandling()
        .disableAutomaticRetries()
        .disableCookieManagement()
        .disableContentCompression()
        .setConnectionReuseStrategy((request, response, context) -> false)
        .build();

    Page fetch(URI address, String accept) throws IOException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
        URI current = address;
        for (int redirects = 0; redirects <= 3; redirects++) {
            current = validate(current);
            if (System.nanoTime() >= deadline) throw new IOException("Article read timed out");
            Reply reply = fetchOnce(current, accept, deadline);
            if (reply.location() == null) return new Page(current, reply.contentType(), reply.body());
            current = current.resolve(reply.location());
        }
        throw new IOException("Too many article redirects");
    }

    private Reply fetchOnce(URI address, String accept, long deadline) throws IOException {
        String proxy = System.getenv("HTTPS_PROXY");
        if (proxy != null && !proxy.isBlank()) {
            // The proxy resolves the destination itself, so only fixed publisher hosts are eligible.
            if (!PROXIED_PUBLISHERS.contains(address.getHost().toLowerCase(Locale.ROOT))) {
                throw new IOException("Article host unavailable through this proxy");
            }
            var connection = FeedSourceClient.openHttps(address);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(5000);
            connection.setRequestProperty("Accept", accept);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("User-Agent", "Local-AI-Lab-Article-Reader");
            try {
                int status = connection.getResponseCode();
                if (REDIRECTS.contains(status)) return redirect(connection.getHeaderField("Location"));
                String type = readable(status, connection.getContentType(), connection.getContentEncoding());
                return new Reply(null, type, read(connection.getInputStream(), deadline));
            } finally {
                connection.disconnect();
            }
        }

        var request = new HttpGet(address);
        request.setHeader("Accept", accept);
        request.setHeader("Accept-Encoding", "identity");
        request.setHeader("User-Agent", "Local-AI-Lab-Article-Reader");
        try (var response = direct.executeOpen(null, request, null)) {
            int status = response.getCode();
            if (REDIRECTS.contains(status)) return redirect(value(response.getFirstHeader("Location")));
            var entity = response.getEntity();
            if (entity == null) throw new IOException("Article response was empty");
            String type = readable(status, entity.getContentType(), entity.getContentEncoding());
            return new Reply(null, type, read(entity.getContent(), deadline));
        }
    }

    static URI validate(URI address) {
        String host = address.getHost();
        if (!"https".equalsIgnoreCase(address.getScheme()) || host == null
            || address.getUserInfo() != null || address.getPort() != -1 && address.getPort() != 443) {
            throw new IllegalArgumentException("Article URL must use public HTTPS");
        }
        String lower = host.toLowerCase(Locale.ROOT);
        if (!DNS_NAME.matcher(lower).matches() || lower.endsWith(".localhost") || lower.endsWith(".local")
            || lower.endsWith(".internal") || lower.endsWith(".onion")) {
            throw new IllegalArgumentException("Article URL must use a public hostname");
        }
        // URI fragments stay in the editor link and are never part of an HTTP request.
        return URI.create(address.toASCIIString().split("#", 2)[0]);
    }

    private static Reply redirect(String location) throws IOException {
        if (location == null || location.isBlank() || location.length() > 1500) throw new IOException("Invalid article redirect");
        return new Reply(location, null, null);
    }

    private static String readable(int status, String type, String encoding) throws IOException {
        boolean compressed = encoding != null && !encoding.equalsIgnoreCase("identity");
        if (status != 200 || compressed || type == null
            || !READABLE_TYPES.contains(type.split(";", 2)[0].strip().toLowerCase(Locale.ROOT))) {
            throw new IOException("Article response is not readable");
        }
        return type;
    }

    private static byte[] read(InputStream stream, long deadline) throws IOException {
        var bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        while (bytes.size() < MAX_BYTES) {
            if (System.nanoTime() >= deadline) throw new IOException("Article read timed out");
            int read = stream.read(buffer, 0, Math.min(buffer.length, MAX_BYTES - bytes.size()));
            if (read < 0) return bytes.toByteArray();
            bytes.write(buffer, 0, read);
        }
        return bytes.toByteArray();
    }

    private static String value(Header header) {
        return header == null ? null : header.getValue();
    }

    @PreDestroy
    void close() throws IOException {
        direct.close();
    }

    private record Reply(String location, String contentType, byte[] body) {}
    record Page(URI address, String contentType, byte[] body) {}

    static final class PublicDnsResolver implements DnsResolver {
        @Override
        public InetAddress[] resolve(String host) throws UnknownHostException {
            InetAddress[] resolved = InetAddress.getAllByName(host);
            // Return the checked addresses to the client so connecting does not resolve the hostname again.
            var addresses = java.util.Arrays.stream(resolved).filter(PublicDnsResolver::publicIpv4).toArray(InetAddress[]::new);
            if (addresses.length == 0) throw new UnknownHostException("No public IPv4 address");
            return addresses;
        }

        @Override
        public String resolveCanonicalHostname(String host) {
            return host;
        }

        static boolean publicIpv4(InetAddress address) {
            if (!(address instanceof Inet4Address) || address.isAnyLocalAddress() || address.isLoopbackAddress()
                || address.isLinkLocalAddress() || address.isSiteLocalAddress() || address.isMulticastAddress()) return false;
            byte[] bytes = address.getAddress();
            int first = Byte.toUnsignedInt(bytes[0]);
            int second = Byte.toUnsignedInt(bytes[1]);
            int third = Byte.toUnsignedInt(bytes[2]);
            if (first == 0 || first >= 224 || first == 100 && second >= 64 && second <= 127) return false;
            if (first == 192 && (second == 0 && (third == 0 || third == 2) || second == 88 && third == 99)) return false;
            if (first == 198 && (second == 18 || second == 19 || second == 51 && third == 100)) return false;
            return first != 203 || second != 0 || third != 113;
        }
    }
}
