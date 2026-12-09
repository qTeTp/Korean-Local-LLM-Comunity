package lab.localai.community;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import static lab.localai.community.PostController.requiredText;

@RestController
@RequestMapping("/api/posts/{postId}")
class PostActivityController {
    private final JdbcClient database;

    PostActivityController(JdbcClient database) {
        this.database = database;
    }

    @GetMapping("/activity")
    Activity activity(@PathVariable UUID postId, Principal member) {
        requirePost(postId, false);
        List<Comment> comments = database.sql("""
            SELECT c.id, c.parent_id, u.username, u.display_name, c.body, c.created_at
            FROM comments c JOIN users u ON u.id = c.author_id
            WHERE c.post_id = :post ORDER BY c.created_at, c.id
            """)
            .param("post", postId)
            .query((row, index) -> new Comment(row.getObject("id", UUID.class),
                row.getObject("parent_id", UUID.class), row.getString("username"),
                row.getString("display_name"),
                row.getString("body"), row.getObject("created_at", OffsetDateTime.class))).list();
        LikeStatus likes = database.sql("""
            SELECT count(*) AS likes, count(*) FILTER (WHERE u.username = :member) > 0 AS liked
            FROM post_likes l JOIN users u ON u.id = l.user_id WHERE l.post_id = :post
            """)
            .param("post", postId).param("member", member == null ? null : member.getName())
            .query((row, index) -> new LikeStatus(row.getLong("likes"), row.getBoolean("liked"))).single();
        return new Activity(comments, likes.likes(), likes.liked());
    }

    @PostMapping(value = "/comments", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public void comment(@PathVariable UUID postId, @RequestBody CommentInput input, Principal member) {
        requirePost(postId, true);
        if (input.parentId() != null) {
            boolean validParent = database.sql("""
                SELECT EXISTS (SELECT 1 FROM comments WHERE id = :parent AND post_id = :post
                    AND parent_id IS NULL)
                """).param("parent", input.parentId()).param("post", postId).query(Boolean.class).single();
            if (!validParent) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid parent comment");
        }
        database.sql("""
            INSERT INTO comments (id, post_id, author_id, parent_id, body)
            SELECT :id, :post, id, :parent, :body FROM users WHERE username = :member
            """).param("id", UUID.randomUUID()).param("post", postId).param("parent", input.parentId())
            .param("body", requiredText(input.body(), 2000)).param("member", member.getName()).update();
    }

    @PutMapping("/like")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void like(@PathVariable UUID postId, Principal member) {
        requirePost(postId, true);
        database.sql("""
            INSERT INTO post_likes (post_id, user_id)
            SELECT :post, id FROM users WHERE username = :member
            ON CONFLICT DO NOTHING
            """).param("post", postId).param("member", member.getName()).update();
    }

    @DeleteMapping("/like")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlike(@PathVariable UUID postId, Principal member) {
        database.sql("""
            DELETE FROM post_likes WHERE post_id = :post
            AND user_id = (SELECT id FROM users WHERE username = :member)
            """).param("post", postId).param("member", member.getName()).update();
    }

    @PostMapping(value = "/reports", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public void report(@PathVariable UUID postId, @RequestBody ReportInput input, Principal member) {
        String title = requirePost(postId, true);
        int created = database.sql("""
            INSERT INTO post_reports (id, post_id, post_title, reporter_id, reason)
            SELECT :id, :post, :title, id, :reason FROM users WHERE username = :member
            ON CONFLICT (post_id, reporter_id) DO NOTHING
            """).param("id", UUID.randomUUID()).param("post", postId).param("title", title)
            .param("reason", requiredText(input.reason(), 500)).param("member", member.getName()).update();
        if (created == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    @PostMapping(value = "/comments/{commentId}/reports", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public void reportComment(@PathVariable UUID postId, @PathVariable UUID commentId,
                              @RequestBody ReportInput input, Principal member) {
        String title = requirePost(postId, true);
        String body = database.sql("SELECT body FROM comments WHERE id = :id AND post_id = :post FOR KEY SHARE")
            .param("id", commentId).param("post", postId).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        int created = database.sql("""
            INSERT INTO comment_reports (id, post_id, post_title, comment_id, comment_body, reporter_id, reason)
            SELECT :id, :post, :title, :comment, :body, id, :reason FROM users WHERE username = :member
            ON CONFLICT (comment_id, reporter_id) DO NOTHING
            """).param("id", UUID.randomUUID()).param("post", postId).param("title", title)
            .param("comment", commentId).param("body", body)
            .param("reason", requiredText(input.reason(), 500)).param("member", member.getName()).update();
        if (created == 0) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }

    private String requirePost(UUID postId, boolean lock) {
        return database.sql("SELECT title FROM posts WHERE id = :id" + (lock ? " FOR KEY SHARE" : ""))
            .param("id", postId).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    record CommentInput(String body, UUID parentId) {}
    record ReportInput(String reason) {}
    record LikeStatus(long likes, boolean liked) {}
    record Comment(UUID id, UUID parentId, String author, String authorDisplayName, String body, OffsetDateTime createdAt) {}
    record Activity(List<Comment> comments, long likes, boolean liked) {}
}
