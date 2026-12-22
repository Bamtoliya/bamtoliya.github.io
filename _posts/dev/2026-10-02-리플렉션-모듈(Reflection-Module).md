---
layout: post
title: 리플렉션 모듈(Reflection Module)
category: dev
date: 2026-10-02 20:40
last_modified_at: 2026-12-22 22:29
tags: []
---
1. 모듈의 목적과 전체 흐름
	- 해결하려는 문제
	- Runtime과 Generator를 나눈 이유
	- 엔진·에디터와의 의존 관계
2. 어노테이션과 사용자 메타데이터
	- CLASS, STRUCT, PROPERTY, FUNCTION, ENUM
	- 일반 컴파일과 Generator 분석에서의 차이
	- 사용자 매크로가 META로 확장되는 과정
3. Generator의 분석 과정
	- 실행 인자와 분석 대상
	- 전처리 단계의 매크로 수집
	- Clang AST의 선언 탐색
	- 매크로와 선언의 연결
	- 메타데이터 해석
4. 분석 결과와 코드 생성
	- ReflectionModel과 ReflectionUnit의 역할
	- 등록 코드 생성
	- private 접근과 REFLECT_BODY
	- 생성 실패와 출력 처리
5. Runtime의 등록과 조회
	- TypeInfo, PropertyInfo, FunctionInfo, EnumInfo
	- Registry의 소유권
	- 중복 등록과 모듈 병합
	- 이름·C++ 타입으로 조회
6. 실제 객체 접근
	- MakeProperty와 멤버 포인터
	- 타입 검사와 읽기·쓰기 콜백
	- ObjectView와 ValueView
	- 중첩 객체 접근
	- 함수 호출
7. 벡터 접근과 편집
	- 기능별 지원 조건
	- 읽기·쓰기·크기 변경·추가·삽입·삭제
	- 뷰와 포인터의 무효화
8. 빌드와 검증
	- CMake에서 Generator 실행
	- 생성 파일과 의존성 파일
	- 내부 Example과 외부 Consumer
	- Runtime 설치 패키지

## 2026-12-23 · 기술 블로그 시리즈 검토 및 작성 현황


코드 기준: [BamEngine 522b5a27](https://github.com/Bamtoliya/BamEngine/commit/522b5a27d286ced801ed7fb623e24effa5495498). Reflection README, 생성기, 공개 Runtime API, 검증 기록을 대조했다. 이번 작업은 정적 검토이며 새로운 빌드/테스트는 수행하지 않았다.


### 기존 1·2편 검토

- 1편: 타입 정보와 실제 객체의 값을 분리하고, 빌드 단계 Generator와 Runtime의 관계를 예제로 설명한 구성이 좋다. 현재 구현과 핵심 설명이 일치한다. NAME은 사용자 정의 매크로로 전제되어 있지만 처음 보는 독자가 바로 이해하도록 `#define NAME(value) META("DisplayName", value)` 예시를 넣으면 좋다. FindType은 DisplayName이 아니라 정규 C++ 이름을 조회한다는 점도 보강 권장.
- 2편: 빈 어노테이션 매크로, 확장된 인자 수집, META 리터럴 파싱, 중복 키 오류, 소비자 정책 분리와 const 제약을 정확하게 설명한다. 특히 Editable이 실제 멤버의 const를 바꾸지 않는다는 예제가 좋다. 메타데이터 예시가 실제 Inspector 구현을 의미하는 것은 아니라는 기존 설명을 유지한다.
- 공통 보완: 종결형을 통일하고 맨 위 TL;DR 2~3문장, 하단 정리, 코드 근거 및 다음 편 연결을 더하면 읽기 쉽다. 1·2편은 Publish가 이미 켜져 있으므로 이번에는 원본을 수정하거나 재게시하지 않았다.

### 전체 목록


| 글                                                                     | 상태                         |
| --------------------------------------------------------------------- | -------------------------- |
| [Untitled](https://app.notion.com/p/3ed90b2f7c8f80489c21d4b551bce548) | 게시 설정 유지                   |
| [Untitled](https://app.notion.com/p/3ed90b2f7c8f80e6a280c09ad1f9841c) | 게시 설정 유지                   |
| [Untitled](https://app.notion.com/p/43e90b2f7c8f81bb9dbfc65c7453e59a) | 작성 완료 · 검토 중 · Publish OFF |
| [Untitled](https://app.notion.com/p/43e90b2f7c8f81699ec9d01f8869aae2) | 작성 완료 · 검토 중 · Publish OFF |
| [Untitled](https://app.notion.com/p/43e90b2f7c8f81788004eb09c076cce3) | 작성 완료 · 검토 중 · Publish OFF |
| [Untitled](https://app.notion.com/p/43e90b2f7c8f81acab88fd528efa0d93) | 작성 완료 · 검토 중 · Publish OFF |
| [Untitled](https://app.notion.com/p/43e90b2f7c8f81f18c53db8aad6d66ed) | 작성 완료 · 검토 중 · Publish OFF |
| [Untitled](https://app.notion.com/p/43e90b2f7c8f8193941de6533432455a) | 작성 완료 · 검토 중 · Publish OFF |

undefined
3~8편은 실제 소스 함수·파일을 확인하여 기존 목차 순서대로 초안을 작성했다. 글마다 핵심 요약, 설명 도식 또는 표, 예제, 한계, 마지막 정리를 넣었다. 기존 10월 검증 결과는 당시 기록임을 표시했고 현재 검증 결과로 표현하지 않았다.


게시 전 확인: 예제 컴파일(원하는 경우), 코드 링크 및 Mermaid/코드 블록의 블로그 렌더링 확인, 각 글 검토 후 수동 Publish.


### 2026-12-23 · 1·2편 보완 적용


사용자 승인에 따라 기존 게시글 1·2편도 원래 예제를 보존하면서 상단 TL;DR, 구조 도식, 표, 마무리 및 고정 커밋 코드 근거를 추가했다. 1편에는 NAME 정의 예시와 정규 이름 조회·DisplayName의 차이를 보강했고 2편에는 빈 메타데이터 키의 오류 및 지원 값 표를 추가했다. 1·2편의 Publish 설정은 기존대로 유지했고 3~8편에는 변경하지 않았다. 웹사이트 재배포 버튼은 누르지 않았다.

