---
layout: post
title: "ProjectSlime 개발기 4. RTX 4090에서 14 FPS까지 추락한 이유 — 프로파일링으로 136 FPS(+4.1배) 복구 & 핫리로드 5~9배 단축기"
category: dev
date: 2027-01-01 09:31
last_modified_at: 2027-01-01 11:18
tags: [ProjectSlime,Dev,BamEngine,GameEngine,자체엔진,]
---

대규모 룩데브 개편(엔진 HLSL + 클라이언트 셰이더 그래프 + V3 절삭 에셋) 직후, **RTX 4090 Release 빌드**인데도 프레임이 **14~31 FPS (`DeltaMs` 31.7~44.9 ms)**까지 추락하고, 모듈 핫리로드 실패와 매 빌드 583개 타깃 전체 재컴파일이 연쇄 발생하는 대형 사고가 터졌습니다.


추측으로 고치지 않고 `PerfCapture` 60프레임 CSV, `RenderGraph` 패스 타이밍, `build.ninja` / `.ninja_deps` 바이너리 디코딩으로 **6가지 근본 원인**을 하나씩 분리해 해결한 과정을 정리합니다.


---


## 1. 최종 결과 요약 (RTX 4090 · DX12 · 1920×1080 · 917 엔티티)


| 지표 (60프레임 평균)                     | 문제 발생 직후             | 최적화 완료 후                  | 개선율                  |
| --------------------------------- | -------------------- | ------------------------- | -------------------- |
| **평균 FPS (실시간)**                  | ~31 FPS (스파이크 14~21) | **127 FPS (실시간 136 FPS)** | **+4.1배**            |
| **프레임 시간 (****`DeltaMs`****)**    | `31.73 ms`           | **`7.86 ms`**             | **-75.2%**           |
| **전체 CPU (****`TotalCPUMs`****)** | `24.24 ms`           | **`6.83 ms`**             | **-71.8%**           |
| **전체 GPU (****`TotalGPUMs`****)** | `7.94 ms`            | **`3.93 ms`**             | **-50.5% (2.0×)**    |
| **`GeometryPass.GPU`**            | `5.00 ms`            | **`1.96 ms`**             | **-60.9% (2.6×)**    |
| **`ShadowPass.CPU`**              | `5.29 ms`            | **`0.96 ms`**             | **-81.8%**           |
| **`PointShadowPass.CPU`**         | `0.82 ms`            | **`0.00 ms`** **(패스 제거)** | **-100%**            |
| **VRAM Peak**                     | `3,093 MB`           | **`2,453 MB`**            | **-640 MB (-20.7%)** |


---


## 2. 원인별 트러블슈팅


### ① 범인 1: CMake 버전 혼용으로 Release 빌드 `/O2` 최적화 증발 (`TotalCPUMs` 24.2 → 6.8 ms)

- **증상**: GPU보다 CPU가 먼저 터졌습니다(`TotalCPUMs 24.2~38.4 ms`). 동시에 에디터 핫리로드에서 `External SDK currently requires Windows x64 MSVC` 오류가 발생했습니다.
- **원인**: Visual Studio 2026 내장 **CMake `4.3.1-msvc1`**로 만든 캐시 위에, 터미널 PATH의 **CMake `4.2.3`**이 덮어쓰면서 `CMakeCache.txt`의 `CMAKE_CXX_FLAGS_RELEASE`가 빈 문자열(`""`)로 초기화되었습니다. `build.ninja`를 검사해 보니 **`/O2`** **0건,** **`/DNDEBUG`** **0건** — 즉, Release 빌드가 통째로 MSVC 기본값 **`/Od`(무최적화, Debug 수준 속도)**로 컴파일되고 있었습니다.
- **해결**:
	1. `BamEngine/CMakeLists.txt`에 `$<$<CONFIG:Release>:/O2 /Ob2 /DNDEBUG>`를 영구 명시해 캐시가 변질되어도 `/Od`로 떨어지지 않도록 차단했습니다.
	2. 에디터 `ModuleBuildManager.cpp`에 `CMAKE_COMMAND` 일치 검사를 추가해 버전이 다르면 캐시를 자동 정리 후 재구성하도록 방어 코드를 넣었습니다.
	3. VS 2026 CMake로 클린 재구성 후 `build.ninja` 내 `/O2`가 **`0건 → 1,227건`**으로 복구된 것을 확인했습니다.

### ② 범인 2: ShaderGraph 코드젠 CSE(공통 부분식 제거) 부재 (`GeometryPass.GPU` 5.00 → 1.96 ms)

- **원인**: ShaderGraph 컴파일러(`ShaderNodeLibrary.cpp`)에서 `TriplanarSample`, `TerrainBlend`, `Noise` 노드가 `Hoist = false`여서, 출력 핀이 여러 곳에 연결될 때마다 식 전체가 중복 인라이닝되고 있었습니다.
	- 생성된 `SG_TriplanarRockPS.hlsl`을 열어보니 **픽셀 1개당 텍스처 샘플 ~55회 + 노이즈 9회**가 중복 실행되고 있었습니다.
- **해결**:
	- `ShaderNodeLibrary.cpp`의 고비용 샘플/노이즈 노드에 **`Hoist = true`**를 도입하고, `ShaderGraphExpressions.cpp`에서 `TerrainBlend`의 `color`/`weight` 출력이 단일 로컬 변수를 공유하도록 통합했습니다.
	- 재컴파일 결과 `SG_TriplanarRockPS`가 **~55 taps → ~18 taps (-67%)**, SPIR-V 크기 `157.3 KB → 121.0 KB`로 줄었습니다.
	- 여기에 `slimeTerrainPS.hlsl`의 원거리 과잉 POM 스텝/거리를 경량화하고, 씬 내 290개 엔티티에 **`LODGroupComponent`**를 일괄 연결해 제출 인덱스를 `528만 → 266만 (-49%)`, VRAM을 `-640 MB` 절감했습니다.

### ③ 범인 3: 무광원 `PointShadowPass` 공회전 & 비핵심 섀도 캐스터 (`ShadowPass.CPU` 5.29 → 0.96 ms)

- **원인**:
	1. 씬의 포인트 라이트 10개가 전부 그림자 OFF인데도, 엔진이 매 프레임 503개 캐스터를 `PointShadowPass`에 제출·정렬(`0.82~0.95 ms`)한 뒤 0면 드로우로 폐기하고 있었습니다.
	2. 스폿 섀도에서 잔디 폴리지 48개 배치를 중복 컬링하고 있었고, 파이프 장식·자갈·작은 꽃 등 비핵심 소품 176개가 4개 섀도 패스에 모두 제출되고 있었습니다.
	3. `GpuDrivenGeometry::m_CompareEnabled = true`가 기본값이라 CPU 이중 프러스텀 컬링과 리드백 복사가 매 프레임 돌고 있었습니다.
- **해결**: 유효한 포인트 섀도 광원이 없으면 패스 자체를 스킵(`0.00 ms`), 스폿 섀도 잔디 생략(`skipGrassFoliage = true`), 비핵심 소품 176개 `castShadow = false` 정리, `m_CompareEnabled` 기본값 `false` 전환으로 CPU 그림자 비용을 **-81.8%** 줄였습니다.

### ④ 범인 4: `.ninja_deps` 바이너리 손상 & 핫리로드 증분 빌드 5~9배 단축

- **증상**: 소스를 수정하지 않았는데도 매 빌드마다 583개 타깃이 전부 재컴파일되고, 게임 모듈 핫리로드에 `10~19초`가 걸렸습니다.
- **원인 및 해결**:
	- `.ninja_deps` 바이너리를 디코딩해 오프셋 `459,256` 바이트에서 경로 ID 체크섬 불일치(이전 PCH 잠금 중단으로 끝단 레코드 손상)를 확인하고, `.ninja_deps`를 재생성해 무한 재컴파일 루프를 즉시 끊었습니다.
	- 핫리로드 파이프라인(`ModuleBuildManager` + `ProjectSlime/Source/CMakeLists.txt`)에 **CMake Configure 생략**, `BAM_HOTRELOAD_BUILD=ON` 시 엔진 선행 빌드 생략, MSVC `/MP` 병렬 컴파일 및 **PCH(`target_precompile_headers`)**를 적용해 `.cpp` 1개 수정 증분 빌드를 **`10~19초 → 2.3~2.5초`**(약 5~9배 단축)로 끌어내렸습니다.

---


## 재발 방지 체크리스트

1. **CLI 빌드 시 항상 동일한 CMake 바이너리(VS 내장 CMake) 사용** — 시스템 PATH의 다른 버전과 캐시를 섞지 않는다.
2. **Release CPU가 비정상적으로 느리면** **`build.ninja`****에서** **`/O2`** **건수부터 확인**한다.
3. **Ninja가** **`premature end of file; recovering`** **경고와 함께 전체 재빌드를 반복하면** **`.ninja_deps`****를 삭제 후 재생성**한다.
4. **대규모 ShaderGraph 수정 후에는 생성된** **`*PS.hlsl`****의 텍스처 샘플 중복 여부를 반드시 점검**한다.
