---
version: alpha
name: Local AI Lab
description: 로컬 AI 실행 사례와 소식을 읽고 공유하는 한국어 커뮤니티
colors:
  background: "#1d1e20"
  surface: "#252629"
  raised: "#303237"
  text: "#f1f1f2"
  muted: "#bdc0c7"
  primary: "#a9c2e5"
  accent-surface: "#2a394b"
  accent-hover: "#364a60"
  lab-accent: "#a2cdbd"
  lab-surface: "#283b36"
  feed-accent: "#c8b9df"
  feed-surface: "#3b3249"
  question-accent: "#bac0e3"
  question-surface: "#35394e"
  success: "#a4cbb2"
  success-surface: "#293b31"
  danger: "#f0a7a1"
typography:
  control:
    fontFamily: 'system-ui, "Noto Sans KR", "Noto Sans CJK KR", sans-serif'
    fontSize: 13px
    fontWeight: 700
rounded:
  control: 7px
spacing:
  header-inset: 24px
  control-gap: 8px
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.text}"
  panel:
    backgroundColor: "{colors.surface}"
  button-primary:
    backgroundColor: "{colors.accent-surface}"
    textColor: "{colors.primary}"
    rounded: "{rounded.control}"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.primary}"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
  tag:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.muted}"
  local-llm-tag:
    backgroundColor: "{colors.lab-surface}"
    textColor: "{colors.lab-accent}"
  troubleshooting-tag:
    backgroundColor: "{colors.question-surface}"
    textColor: "{colors.question-accent}"
  image-video-tag:
    backgroundColor: "{colors.feed-surface}"
    textColor: "{colors.feed-accent}"
  success-message:
    backgroundColor: "{colors.success-surface}"
    textColor: "{colors.success}"
  error-message:
    backgroundColor: "#3a292b"
    textColor: "{colors.danger}"
---

# Local AI Lab

## Overview

홈에서는 글 제목과 분류를 빠르게 훑을 수 있게 한다. 커뮤니티 글, LAB 실측 사례, 소식은 사용자가 다음 행동을 찾기 쉬운 순서로 배치한다. 관리자 화면에서는 초안 상태와 처리할 작업을 먼저 보이게 한다. 공통 색상과 조작 요소는 [기본 CSS](src/style.css), 관리자 배치는 [관리자 CSS](src/admin.css)를 따른다.

## Colors

차콜 배경과 패널의 명도 차이로 영역을 구분한다. 스틸 블루는 링크와 주요 동작, 민트는 LAB, 라벤더는 소식에 쓴다. 질문에는 청보라, 성공에는 녹색, 오류에는 옅은 적색을 사용한다. 분류·검증·오류 상태는 눈에 보이는 텍스트로도 표시한다. 문서의 `primary`는 CSS의 `--accent`에 대응한다.

## Typography

시스템 글꼴과 Noto Sans KR 계열을 사용한다. 제목은 본문보다 굵게, 출처·시각·태그는 작은 보조 정보로 배치한다. 한글과 영문 모델명이 섞인 제목은 모바일에서도 줄바꿈해 읽을 수 있게 한다.

## Layout

기본 본문 최대 폭은 1172px, 관리자 작업 화면은 1120px이다. 모바일에서는 패널을 세로로 배치하고 필터와 버튼이 줄바꿈되게 한다. LAB 비교표는 표 영역 안에서 가로로 스크롤할 수 있다. 320px과 390px에서 긴 제목·출처·버튼이 화면 밖으로 밀리는지 확인한다.

## Elevation & Depth

기본 화면은 단색 면과 테두리로 층을 구분한다. 패널 테두리는 `--line` (`#414348`), 공통 조작 요소의 강조 테두리는 `--control-border` (`#666971`)를 사용한다. 편집 대화상자는 본문 위에 열고, 입력과 저장에 집중할 수 있게 한다.

## Components

- 홈 상단은 게시글·실행 사례 검색과 LAB 바로가기를 배치한다. 게시글과 최신 소식은 데스크톱에서 나란히, 모바일에서 차례로 표시한다.
- 사이트 메뉴는 현재 영역을 표시하고, 모바일 펼침 메뉴에서 탐색과 계정 작업을 제공한다.
- 기본 버튼은 화면에서 가장 중요한 작업에 사용한다. 보조 작업은 외곽 버튼 또는 텍스트 링크를 쓴다.
- 필터, 편집기, 목록 행에는 읽을 수 있는 레이블을 붙인다. 키보드 포커스를 표시하고 편집 창을 닫으면 가능한 경우 열었던 버튼으로 포커스를 돌려준다.
- 소식 편집 화면은 저장한 요약이 있는 초안을 우선 표시한다. 요약 제안의 적용, 초안 저장, 발행은 각각 이름이 분명한 동작으로 표시한다.
- LAB에서는 사양 기반 추정, 사용자 제보, 확인된 결과를 읽을 수 있는 상태 표시로 구분한다. 비교표에는 측정 조건을 함께 보여준다.
