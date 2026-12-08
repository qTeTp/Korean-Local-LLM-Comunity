package lab.localai.accounts;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
class SecurityConfiguration {
    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http) throws Exception {
        return http
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/error", "/api/session").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/register").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/posts/*/views").permitAll()
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.GET, "/api/posts", "/api/posts/**").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/lab/catalog", "/api/lab/experiments", "/api/lab/experiments/*").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/feed", "/api/feed/*").permitAll()
                .requestMatchers(HttpMethod.GET, "/", "/index.html", "/assets/**", "/healthz",
                    "/community", "/community/*", "/posts/*", "/lab", "/lab/**",
                    "/my/devices", "/my/profile", "/feed", "/feed/*", "/admin", "/admin/feed").permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(errors -> errors.authenticationEntryPoint(
                (request, response, exception) -> response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
            .requestCache(cache -> cache.disable())
            .formLogin(login -> login.loginProcessingUrl("/api/login").permitAll()
                .successHandler((request, response, authentication) -> response.setStatus(204))
                .failureHandler((request, response, exception) -> response.setStatus(401)))
            .logout(logout -> logout.logoutUrl("/api/logout")
                .logoutSuccessHandler((request, response, authentication) -> response.setStatus(204)))
            .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    UserDetailsService userDetailsService(JdbcClient database) {
        return username -> database.sql("SELECT username, password_hash, role FROM users WHERE username = :username")
            .param("username", username)
            .query((row, index) -> User.withUsername(row.getString("username"))
                .password(row.getString("password_hash")).roles(row.getString("role")).build())
            .optional()
            .orElseThrow(() -> new UsernameNotFoundException("Unknown account"));
    }
}
