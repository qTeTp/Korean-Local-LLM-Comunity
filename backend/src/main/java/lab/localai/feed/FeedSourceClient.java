package lab.localai.feed;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.URI;

import org.springframework.stereotype.Component;

@Component
class FeedSourceClient {
    private static final int MAX_BYTES = 256_000;

    byte[] download(URI address, String accept) throws IOException {
        HttpURLConnection http = openHttps(address);
        http.setInstanceFollowRedirects(false);
        http.setConnectTimeout(5000);
        http.setReadTimeout(5000);
        http.setRequestProperty("Accept", accept);
        http.setRequestProperty("User-Agent", "Local-AI-Lab-Feed-Reader");
        try {
            if (http.getResponseCode() != 200) throw new IOException("Unexpected source status");
            return readResponse(http);
        } finally {
            http.disconnect();
        }
    }

    static HttpURLConnection openHttps(URI address) throws IOException {
        String proxyUrl = System.getenv("HTTPS_PROXY");
        if (proxyUrl == null || proxyUrl.isBlank()) {
            return (HttpURLConnection) address.toURL().openConnection();
        }
        URI proxy = URI.create(proxyUrl);
        if (!"http".equalsIgnoreCase(proxy.getScheme()) || proxy.getHost() == null
            || proxy.getRawUserInfo() != null) throw new IOException("Unsupported HTTPS proxy");
        var route = new Proxy(Proxy.Type.HTTP,
            new InetSocketAddress(proxy.getHost(), proxy.getPort() == -1 ? 80 : proxy.getPort()));
        return (HttpURLConnection) address.toURL().openConnection(route);
    }

    static byte[] readResponse(HttpURLConnection http) throws IOException {
        try (var stream = http.getInputStream()) {
            byte[] payload = stream.readNBytes(MAX_BYTES + 1);
            if (payload.length > MAX_BYTES) throw new IOException("Source response too large");
            return payload;
        }
    }
}
