package lab.localai.web;

import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@Profile("render")
class RenderWebConfiguration implements WebMvcConfigurer {
    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        for (String path : new String[] {
            "/", "/community", "/community/{category}", "/posts/{id}",
            "/lab", "/lab/compatibility", "/lab/hardware", "/lab/models", "/lab/benchmark",
            "/lab/experiments/{id}", "/my/devices", "/my/profile", "/feed", "/feed/{id}",
            "/admin", "/admin/feed"
        }) {
            registry.addViewController(path).setViewName("forward:/index.html");
        }
    }
}
