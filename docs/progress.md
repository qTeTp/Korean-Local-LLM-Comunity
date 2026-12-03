# 진행 현황 및 인수인계

마지막 갱신일은 2026-12-03이다. 5단계 MVP 배포의 격리 환경 검증과 DB 복원 연습까지 진행했다. [배포 및 복구](deployment.md)

| 상태 | 내용 |
| --- | --- |
| 구현 | 회원·커뮤니티, LAB 장치·실행 환경·공개 제보, FEED 수동 편집·발행·공식 릴리스 가져오기 |
| 배포 검증 | Caddy·Spring Boot·PostgreSQL Compose, HTTPS, 동일 출처 API, 상세 URL과 모바일, 별도 DB 복원 |
| 대기 | 실제 운영 서버와 도메인·DNS 접근, 공인 인증서와 외부 접속, 운영 백업 보관·일정·모니터링 |
| 후속 | 정기 수집·추가 출처, LAB 검증 근거와 WebGPU |

## 검증 및 제약

- Node.js 24의 잠금 파일 설치, 타입 검사, API 모드 Vite 빌드와 JDK 21 Maven `verify`가 통과했다. Vite의 의존성 `use client` 경고는 남아 있다.
- 격리 Compose에서 PostgreSQL 17 Flyway V1~V4, 로컬 CA 인증서 체인과 호스트명, HTTP 308에서 HTTPS로 이동, 같은 출처 API를 확인했다.
- Chromium의 로컬 인증서 키 지문을 지정하고 모바일 390px에서 가입·로그인, Secure 세션 쿠키, 게시글·LAB·소식 상세 직접 접근과 새로고침을 확인했다. 외부 폰트 요청은 테스트에서 차단해 대체 글꼴로 검증했다. 정적 자산·API 404도 확인했다.
- PostgreSQL custom dump를 별도 빈 DB에 복원했다. 원본과 복원본의 Flyway 이력 및 회원·게시글·댓글·장치·환경·실험·소식 테이블 건수가 일치했다. 복원본으로 API를 재기동해 기존 계정 로그인과 데이터 조회를 확인했다.
- 클라우드 프록시의 CA를 읽기 전용 JVM truststore로 마운트한 Compose에서 Ollama와 llama.cpp 수집 요청이 모두 HTTP 200을 반환했다. 공인 인증서와 인터넷 공개는 검증 대상에서 남아 있다.

## Render 배포 준비

React 빌드를 Spring Boot에 포함하는 Dockerfile을 추가했다. 컨테이너의 512MB·0.1 CPU 제한과 빈 PostgreSQL DB에서 헬스체크, 상세 URL, API·정적 자산 응답, 보안 세션 쿠키를 확인했다. Render에서 실제 운영 URL과 Neon 연결은 계정 설정 후 검증한다. [Render Free와 Neon](deployment.md#render-free와-neon)

## 다음 세션

운영 서버, 도메인 및 접근 권한이 확보되면 검증한 Compose로 배포하고 공인 HTTPS, 외부 접속과 운영 백업 스케줄을 확인한다. [로드맵](roadmap.md)

## 커뮤니티 다크 테마

메인 페이지를 단색 차콜의 게시글 중심 레이아웃으로 바꾸었다. 상단 검색과 최근 게시글, LAB 바로가기, 인기 주제, 최근 실행 사례 및 소식을 압축 배치했다. 공통 색상 변수로 입력·탭·패널을 어두운 테마에 맞췄다. Chromium에서 홈 검색과 상세 이동, 로그인 입력, LAB 링크, 모바일 메뉴와 320·390·768px 가로 넘침을 확인했다.

포인트 컬러를 스틸 블루·민트·라벤더로 조정했다. 섹션 표식과 게시글 분류에 색을 적용했다. Chromium에서 분류 라벨 4개의 텍스트 대비가 6.3:1 이상임을 확인하고 기존 브라우저 검증을 다시 실행했다.
