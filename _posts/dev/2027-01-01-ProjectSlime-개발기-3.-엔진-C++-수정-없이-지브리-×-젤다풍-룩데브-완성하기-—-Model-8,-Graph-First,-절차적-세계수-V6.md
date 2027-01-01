---
layout: post
title: "ProjectSlime 개발기 3. 엔진 C++ 수정 없이 지브리 × 젤다풍 룩데브 완성하기 — Model 8, Graph-First, 절차적 세계수 V6"
category: dev
date: 2027-01-01 09:31
last_modified_at: 2027-01-01 11:18
tags: [ProjectSlime,Dev,BamEngine,GameEngine,자체엔진,]
---

실사 PBR 엔진에서 스튜디오 지브리나 _젤다의 전설: 야생의 숨결_ 같은 **"따뜻하게 감싸는 부드러운 빛"**을 뽑아내는 것은 생각보다 까다롭습니다. 표준 PBR + `AgX Base` 조합은 음영 경계가 지나치게 딱딱하거나 화면 전체가 뿌옇게 탈색되기 쉽습니다.


`ProjectSlime`에서는 **엔진 C++ 코드를 한 줄도 건드리지 않고**, 클라이언트 셰이딩 훅(`BAM_PROJECT_SHADING_MODELS`)과 **Graph & Asset First** 원칙, 그리고 **Python 절차적 glTF 생성 파이프라인**만으로 별빛 초원 오프닝 씬(`SlimeOpening_Fresh.bamscene.json`, 859 엔티티)을 완성했습니다.


<figure><img loading="lazy" style="max-width:100%;height:auto" alt="별빛 초원 오프닝 최종 전경 — Model 8 Wrap PBR, 황금 종 아치, 강, 풍차, 거대 세계수" src="{{ '/assets/img/notion/44890b2f-7c8f-8105-ac77-d688c455dc5c.png' | relative_url }}?v=4ce4455b59b2"><figcaption>별빛 초원 오프닝 최종 전경 — Model 8 Wrap PBR, 황금 종 아치, 강, 풍차, 거대 세계수</figcaption></figure>


---


## 1. 엔진 수정 0건으로 구현한 `Project Shading Model 8 (Soft Painterly Wrap PBR)`


BamEngine의 공식 프로젝트 셰이딩 훅(`BAM_PROJECT_SHADING_MODELS`)을 사용해 클라이언트 측 `Assets/Shader/hlsl/projectShadingModels.hlsli`에 **Model 8**을 직접 정의하고 `projectLightingPS.cso`로 프리컴파일했습니다.

- **핵심 셰이딩 구성**
	- **에너지 보존 Wrap Diffuse + Burley Grazing Softening**: 빛이 물체 곡면을 부드럽게 감싸도록 음영 경계를 완화합니다.
	- **따뜻한 아침 터미네이터(Warm Terminator) &** **`wrapShadow`**: 그림자 경계에 따뜻한 색조 이동을 주고, 그림자 내부가 검게 죽지 않도록 연화합니다.
	- **황금 태양 림 + 초원 잔디 바운스(****`ProjectAmbientLight`****)**: 풀밭 위 오브젝트 하단에 은은한 초록빛 반사광을 올려 전경과 배경을 자연스럽게 묶습니다.
	- **머티리얼별 파라미터 노출**: `ShadingParams = (wrap, warmTerminator, rimStrength)` 3채널을 머티리얼 인스펙터에 노출해 건축·유적·징검다리·풍차·나무 수관 20개 핵심 머티리얼을 실시간 튜닝했습니다.
- **라이팅 & 톤매핑 스위트 스팟 (****`07 Sweet Spot`****)**
	- `Sun Pitch 28° / Intensity 4.8 / ShadowStrength 0.52`, `Sky IBL 1.16`, `CloudShadow 0.24`
	- `ToneMapping Mode 5 (AgX Punchy)` + `Exposure 0.85` + `LutPreset 3 (14%)` 조합으로 색이 바래지 않으면서도 화사한 파스텔 톤을 확보했습니다.

---


## 2. Graph & Asset First — 셰이더 그래프 · 로직 그래프 · 속도감 연출


엔진 에디터로 만들 수 있는 것은 C++/HLSL에 하드코딩하지 않고 **재사용 가능한 그래프 에셋(`.bamgraph.json`)**으로 구성했습니다.

- **Shader Graph (****`Assets/Shaders/Graphs/`****)**: 암반 트리플래너(`SG_TriplanarRock`), 다중 줄기 갓레이(`SG_VolumetricSunbeam`), 스타일라이즈드 폭포(`SG_StylizedWaterfall`), 전방 공기 가르기 원뿔 셸(`SG_AeroWindCone`) 등을 노드로 작성하고, 변형은 Material Instance(`.bammatinst.json`)로 파생했습니다.
- **Logic Graph 기반 오프닝 기믹 4종 (총 12개 이슬 동선)**
	1. **황금 종 아치**: 종 타격 시 `MeadowBellResonance` 이벤트 발행 → 꽃길 개화, 바람길 점등, 세계수 공명 별 회전 점등
	2. **풍차 활성화 & 공중 코스**: 봉인 받침대 활성화 → 로터 가속(`10°/s → 36°/s`) → 3가닥 나선 상승기류 + `20.5 m/s` 반발판 개방
	3. **강 상류 로프 · 하류 급류**: 상류 덩굴 로프 스윙 + 하류 급류 워터슬라이드(`11.5~15.5 m/s`) + 석조 아치 부스트 게이트
	4. **폭포 수차 · 수문 · 비밀 제단**: 스위치 연동 대형 오크 수차 가속(`12°/s → 42°/s`) + 청동 수문 `+4.2 m` 개방 → 최종 이슬 2개
- **소닉/아케이드 속도감 연출(Juice)**
	- 16:9 방사형 보호 반경을 적용해 화면 중앙 슬라임 시인성을 지키면서, 후처리 우선순위를 **`RadialBlur(11~14) → MotionBlur(15) → SpeedLines(22)`** 순으로 배치해 동적 2-레이어 스피드라인이 블러에 뭉개지지 않게 설계했습니다.
	- `TerrainComponent::SplatData`의 지배 레이어를 읽어 고속 주행 시 풀잎(`GrassKick`)·모래(`SandKick`)·먼지(`DustKick`) 파티클이 지형에 맞춰 자동 전환됩니다.

---


## 3. Python 절차적 환경 에셋 생성 & 자동 외향 노말 검증


초원의 랜드마크와 원경은 Python 스크립트로 **glTF 2.0(****`.glb`****)** 메시를 절차적으로 생성하고, 모든 메시가 **RH CCW 외향 100.0% (`inward = 0`)**를 통과하는지 자동 검증했습니다.


<figure><img loading="lazy" style="max-width:100%;height:auto" alt="히어로 나무 수관 V4 → V5 비교 — 속 빈 구멍과 탁한 회녹색을 3D 구름 코어 + 하이브리드 구면 노말 + Model 8로 해결" src="{{ '/assets/img/notion/44890b2f-7c8f-8164-afbc-f10e08be1d28.png' | relative_url }}?v=b52341bee967"><figcaption>히어로 나무 수관 V4 → V5 비교 — 속 빈 구멍과 탁한 회녹색을 3D 구름 코어 + 하이브리드 구면 노말 + Model 8로 해결</figcaption></figure>

- **히어로 나무 수관 V5 (****`build_hero_trees_v3.py`****)**
	- 기존 V4의 속 빈 구멍과 평면 카드 단면을 해결하기 위해 `0.72~0.76x` 3D 다중 주파수 구름 코어를 넣고, 외곽 잎 카드와 **동일한 하이브리드 구면 전이 노말**을 부여해 코어-잎 경계선을 완전히 없앴습니다.
	- `0~360°` 무작위 롤로 잎사귀가 뒤집히던 문제를 `±26°` 이내 자연 지터로 제한해 모든 잎이 하늘/외곽을 향하도록 교정했습니다.
- **360° 3단 원경 산맥 (****`build_horizon_mountains.py`****)**
	- `2D Ridged Multifractal Noise (ridged_fbm)`와 Faceted Normal Blend(`32% smooth + 68% face`)로 3단 산맥 링을 생성하되, 세계수 배후와 강 협곡 시야를 열어두고 전부 `castShadow = false`로 그림자 비용 `0 ms`를 유지했습니다.
- **실지형 밀착 거대 세계수 V6 (****`build_world_tree_v6.py`****)**
	- `SlimeOpening_Fresh_Terrain.bamterrain` 높이맵을 직접 로드해 월드 변환을 역산(`0.0000 m` 오차)하고, 11가닥 거대 뿌리가 2중 고조파 S자 사행으로 **`55~65 m`** 언덕을 타고 내려가며 **땅 위 돌출 → 풀밭 아래 매립 → 언덕 아래 재돌출**하도록 생성했습니다.

<figure><img loading="lazy" style="max-width:100%;height:auto" alt="실플레이 — 여울 수면 리플 위로 달리는 슬라임과 실지형 높이맵에 밀착된 세계수 V6 거대 뿌리" src="{{ '/assets/img/notion/44890b2f-7c8f-81b9-8985-d95e05551f8b.png' | relative_url }}?v=beef50ac0094"><figcaption>실플레이 — 여울 수면 리플 위로 달리는 슬라임과 실지형 높이맵에 밀착된 세계수 V6 거대 뿌리</figcaption></figure>

