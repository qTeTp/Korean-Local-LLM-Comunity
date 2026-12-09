# 데이터베이스 설계 초안

Flyway `V1__create_posts.sql`은 PostgreSQL에 `posts`를 생성한다. UUID PK, 카테고리 문자열과 허용값 제약, 제목, 본문, 생성 시각을 가진다. `(created_at DESC, id DESC)` 인덱스로 목록 순서를 지원한다. V2는 `users`와 nullable `posts.author_id` FK를 추가한다. 기존 익명 글은 조회할 수 있으며 작성자가 없는 글은 회원이 수정·삭제할 수 없다. 댓글의 복합 FK는 부모와 자식이 같은 글에 속하도록 보장한다. 추천은 글·회원 복합 PK, 신고는 글·신고자 유일 제약을 사용한다. 글 삭제 시 댓글·추천은 함께 삭제되며 신고는 제목 스냅숏과 처리 이력을 유지한다.

V3는 `lab_gpus`, `lab_models` 초기 카탈로그와 `lab_devices`, `lab_environments`, `lab_experiments`를 추가한다. 장치 수정은 환경 스냅숏의 GPU·CPU·RAM·연결 방식을 바꾸지 않는다. 장치 제거는 보관 처리로 새 제보를 막으며, 해당 장치로 이미 발행한 제보는 유지한다. 모델 리비전과 양자화 형식은 카탈로그 모델과 함께 실행 결과에 기록한다. 측정값은 미측정 시 NULL로 저장하고, 실패 시 생성 속도는 기록하지 않는다.

V4는 `feed_articles`에 편집 내용, 원문 출처·날짜·정규화 URL, 상태, 리비전, 발행 일시와 관리자 FK를 보존한다. 원문 URL은 유일하며 공개 목록에는 발행 상태 부분 인덱스를 사용한다.

V7은 `feed_import_runs`에 출처, 수동·정기 구분, 시작·종료 시각, 성공·실패와 추가·중복 건수를 기록한다. 정기 수집은 출처와 예약 시각 조합을 유일하게 유지한다. 실패 사유에는 분류 코드만 저장한다.

V8은 `feed_articles.draft_edited_at`에 초안 수정 성공 시각을 기록한다. 관리자 목록에서는 편집 요약이 저장된 초안이 먼저 표시된다. 각 초안 그룹은 수정 시각으로 정렬하며, 이력이 없는 기존 초안과 새로 생성한 초안은 생성 시각을 사용한다.

V9는 `users.display_name`을 추가한다. 기본값인 NULL이면 게시글과 댓글에서 로그인 아이디를 표시한다. 표시 이름은 기존 글·댓글에도 반영되며 회원 식별자, 작성자 FK와 권한은 기존 값을 사용한다.

V10은 `posts.view_count`를 추가하며 기존 글은 0부터 시작한다. 조회수는 게시글 상세 화면에서 요청할 때 DB에서 원자적으로 증가한다. 같은 HTTP 세션의 최근 128개 게시글을 최대 30분 동안 기억해 새로고침과 연속 조회를 중복 집계하지 않는다. 읽기 전용 GET은 조회수를 증가시키지 않는다.

V11은 `comment_reports`를 추가한다. 댓글·신고자 조합은 유일하며, 게시글 제목과 댓글 본문은 신고 당시 값으로 보존한다. 글이나 댓글이 삭제되면 해당 FK만 NULL로 바뀐다. 기존 게시글 신고의 유일 제약과 처리 이력은 그대로 사용한다.

V12는 `posts`에 GPU, 모델, 공개 LAB 실험을 가리키는 선택적 FK를 추가한다. 참조 대상이 삭제되면 해당 연결만 해제된다. 게시글 수정 요청에서 `lab`을 생략하면 기존 연결을 유지하고, 빈 객체를 보내면 연결을 모두 해제한다.

아래 ERD와 테이블 표는 이후 확장 설계다. 이름과 필드는 API 계약과 함께 검토한다.

```mermaid
erDiagram
    USERS ||--o{ DEVICES : owns
    DEVICES ||--o{ DEVICE_COMPONENTS : includes
    HARDWARE ||--o{ DEVICE_COMPONENTS : identifies
    DEVICES ||--o{ ENVIRONMENTS : snapshots
    ENVIRONMENTS ||--o{ ENVIRONMENT_SOFTWARE : records
    SOFTWARE_VERSIONS ||--o{ ENVIRONMENT_SOFTWARE : identifies
    MODELS ||--o{ MODEL_VARIANTS : has
    ENVIRONMENTS ||--o{ EXPERIMENTS : used_for
    MODEL_VARIANTS ||--o{ EXPERIMENTS : tested_in
    EXPERIMENTS ||--o{ BENCHMARKS : measures
    USERS ||--o{ POSTS : writes
    POSTS ||--o{ COMMENTS : has
    EXPERIMENTS o|--o{ POSTS : referenced_by
    NEWS_ARTICLES ||--o{ NEWS_ARTICLE_MODELS : links
    MODELS ||--o{ NEWS_ARTICLE_MODELS : appears_in
```

| 테이블 | PK / FK 및 주요 필드 |
| --- | --- |
| `users`, `devices` | 각 `id` PK. 장치의 `user_id` FK, 이름, 공개 범위 |
| `hardware`, `device_components` | 카탈로그 `id` PK, 종류·제조사·모델·VRAM. 구성 PK `(device_id, hardware_id)` 및 각각의 FK, 수량·연결 방식 |
| `software_versions`, `environments` | 각 `id` PK. 소프트웨어 식별자·버전, 환경의 `device_id` FK·작성 시점·장치 사양 스냅숏 |
| `environment_software` | PK `(environment_id, software_version_id)`, 각각의 FK, OS·드라이버·실행 엔진 등 역할 |
| `models`, `model_variants` | 각 `id` PK. 변형의 `model_id` FK, 배포 리비전·양자화·파일 크기·런타임 호환 정보, 원본 출처와 라이선스 |
| `experiments` | `id` PK, `environment_id`·`model_variant_id` FK. 측정 시각·출처·실행 방식·성공 여부·검증 상태·오류·증빙 참조 |
| `benchmarks` | `id` PK, `experiment_id` FK. 프로토콜 버전·조건·지표·단위 및 측정값 |
| `posts`, `comments` | 각 `id` PK. 작성자 `user_id` FK, 글의 선택적 `experiment_id` FK, 댓글 `post_id`·선택적 `parent_id` FK |
| `news_articles`, `news_article_models` | 기사 `id` PK, 기사↔모델 연결 PK `(article_id, model_id)` 및 각각의 FK. GPU·소프트웨어는 도메인별 연결 테이블 후보 |
| FEED 보조 테이블 | 수집 출처, 원시 메타데이터, 처리 이력과 발행 상태는 [뉴스 설계](news-curation.md) 참고 |

- 실험은 당시 환경을 참조하고 장치 사양과 버전 수정은 새 환경 스냅숏에 반영한다. 모델은 배포 리비전과 양자화 단위로 식별한다. 참조 중인 버전은 삭제 제한 또는 보존 정책을 적용한다.
- 실행 성공·실패와 검증 상태는 독립 필드다. 제보·로그 확인·재현 등 검증 근거와 처리자를 기록한다. 사양으로 추정한 결과는 실험과 별도로 표현한다. 실패 또는 일부 지표 미수집은 0 대신 NULL과 사유를 사용한다.
- 검증 가능한 단위와 범위를 정의한다. 속도·지연은 명시된 단위로 저장하며 비교에는 모델 변형, 프런트엔드/네이티브 런타임, 프로토콜, 입력·출력 토큰 조건을 함께 적용한다.
- 인덱스 후보는 `experiments(environment_id, measured_at)`, `experiments(model_variant_id, status)`, `device_components(hardware_id, device_id)`, `posts(category_id, created_at)`, `comments(post_id, created_at)`, 발행 기사 `(status, published_at)`이다. 카테고리·태그·신고·추천의 세부 스키마와 조합 인덱스는 쿼리 계약과 실행 계획으로 확정한다.
- 출처와 외부 ID 조합에 유일성 제약을 적용한다. 대댓글은 상위 댓글이 같은 글에 속하도록 확인한다. Flyway 적용 전에 빈 DB와 기존 데이터가 있는 DB에서 검사한다.
