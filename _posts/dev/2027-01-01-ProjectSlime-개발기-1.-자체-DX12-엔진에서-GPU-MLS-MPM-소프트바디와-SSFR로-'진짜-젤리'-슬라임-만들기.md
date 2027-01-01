---
layout: post
title: "ProjectSlime 개발기 1. 자체 DX12 엔진에서 GPU MLS-MPM 소프트바디와 SSFR로 '진짜 젤리' 슬라임 만들기"
category: dev
date: 2027-01-01 09:31
last_modified_at: 2027-01-01 11:18
tags: [ProjectSlime,Dev,BamEngine,GameEngine,자체엔진,]
---

슬라임 액션 게임을 만들 때 가장 먼저 부딪히는 벽은 **"어떻게 하면 진짜 젤리처럼 출렁이고, 좁은 유리 파이프에 끼여 압출되고, 로프를 관통해 미끄러지며, 찢어졌다가 다시 합쳐지게 만들 것인가?"**입니다.


단순 본 스키닝이나 버텍스 셰이더 찌그러뜨리기만으로는 충돌면에 맞춰 부피가 보존되는 연속체 변형이나 유기적인 분열·합체를 표현하기 어렵습니다. 그래서 **ProjectSlime**에서는 자체 C++/DX12 엔진(**BamEngine**) 위에 **순수 GPU MLS-MPM(Moving Least Squares Material Point Method)** 점탄성 소프트바디 플러그인(`Plugins/SlimeMpm`)을 직접 구축했습니다.


<figure><img loading="lazy" style="max-width:100%;height:auto" alt="별빛 초원 오프닝 실플레이 화면 — GPU MLS-MPM + SSFR로 합성된 반투명 라임 슬라임과 내부 4갈래 별 코어" src="{{ '/assets/img/notion/44890b2f-7c8f-811e-863f-f7d6144c3373.png' | relative_url }}?v=6516c288a159"><figcaption>별빛 초원 오프닝 실플레이 화면 — GPU MLS-MPM + SSFR로 합성된 반투명 라임 슬라임과 내부 4갈래 별 코어</figcaption></figure>


---


## 1. 왜 MLS-MPM인가? — 데이터 레이아웃과 컴퓨트 파이프라인


MPM은 **입자(Lagrangian)**와 **배경 격자(Eulerian)**를 결합한 하이브리드 연속체 시뮬레이션입니다. 입자가 질량·변형 구배(`F`)·아핀 속도 행렬(`C`)을 들고 다니고, 매 서브스텝마다 배경 격자로 운동량을 모았다가(P2G) 격자에서 충돌·외력을 푼 뒤 다시 입자로 돌려보냅니다(G2P).


`ProjectSlime`의 `mpmFluid.hlsli`에서는 **12,288개 입자**와 **64³ 이동 격자(`262,144` 셀, 셀 크기 `0.052 m`, 약 `3.33 m` 로컬 창)**를 사용합니다. 분열 시에는 `GridScaleMultiplier`를 `1.0 → 2.0`으로 자동 확장해 약 `6.6 m` 창까지 커버합니다.



{% raw %}
```javascript
// 입자 1개당 128바이트 (8 x float4, 16바이트 정렬)
struct MpmParticle
{
    float4 PosMass;    // xyz: 월드 위치, w: 입자 질량 (kg)
    float4 VelVol;     // xyz: 월드 속도, w: 초기 부피 V0 (m^3)
    float4 C0, C1, C2; // APIC 아핀 속도 행렬 C (C0.w: 변형률 시각화)
    float4 F0, F1, F2; // 변형 구배 행렬 F (탄성/소성 복원 계산)
};
```
{% endraw %}



매 물리 서브스텝은 아래 순서의 컴퓨트 셰이더 파이프라인으로 실행됩니다.

1. **`mpmGridClearCS`**: `64³` 격자 셀의 고정소수점(`MPM_FIXED_SCALE = 32768.0`) 질량·운동량 누적 버퍼 초기화
2. **`mpmP2GCS`**: 각 입자의 변형 구배 `F`로부터 라메 상수(`LambdaLame`, `MuLame`) 기반 점탄성 응력을 계산하고, Quadratic B-Spline 가중치로 주변 `3×3×3` 격자 셀에 원자적 누적
3. **`mpmGridUpdateCS`**: 격자 단위 중력·사용자 제어 가속(`ControlAccelWorld`)·표면장력·장애물 충돌(해석적 Box/Sphere/Capsule 최대 32개 + `32×32` 로컬 지형 높이맵 + `32³` 로컬 메시 SDF) 처리
4. **`mpmG2PCS`**: 격자 속도를 입자로 보간하고 `C`, `F`를 갱신하며, 소성 완화(`PlasticityRelaxation`)와 무외력 3D 젤리 형상 복원(`ShapeRecoveryGain`), 특수 변형 채널 적용
5. **GPU → CPU 비동기 리드백**: 입자 무게중심(`LiveCenterOfMass`), 속도(`LiveVelocity`), 접촉 법선(`LiveContactNormal`)을 비동기 리드백해 카메라·트리거·트레일·수중 판정과 동기화

---


## 2. SSFR(Screen-Space Fluid Rendering) & 0-지연 내부 피처 합성


12,288개 입자를 그대로 점이나 구로 그리면 젤리가 아니라 거품 덩어리처럼 보입니다. 이를 매끄러운 반투명 젤리 표면으로 만들기 위해 **SSFR 파이프라인**을 결합했습니다.

1. **`mpmSsfrClearCS`** **→** **`mpmSsfrSplatCS`**: 입자를 화면 공간 깊이/두께 버퍼에 스플랫
2. **`mpmSsfrSmoothCS`**: 깊이 불연속 경계를 보존하는 **양방향 필터(Bilateral Filter)**로 표면을 매끄럽게 스무딩
3. **`mpmCompositePS`**: 엔진 코어에서 분리된 외부 후처리 훅(`PostProcessPipeline::RegisterExternalEffectFactory`)으로 등록되어 HDR 씬 위에 최종 합성

<figure><img loading="lazy" style="max-width:100%;height:auto" alt="근접 뷰 — SSFR 두께 기반 흡수색(DeepColor), 굴절(RefractiveIndex = 1.36), 분산(Dispersion), 내부 4갈래 별 코어" src="{{ '/assets/img/notion/44890b2f-7c8f-81c8-893f-ffe7707b092f.png' | relative_url }}?v=da9e1b79dc4b"><figcaption>근접 뷰 — SSFR 두께 기반 흡수색(DeepColor), 굴절(RefractiveIndex = 1.36), 분산(Dispersion), 내부 4갈래 별 코어</figcaption></figure>


여기서 실무적으로 가장 효과가 좋았던 디테일이 두 가지 있습니다.

- **0-지연 GPU 3D 광택 눈 & 별 코어**: 눈과 내부 별 코어를 별도 CPU 엔티티로 따라다니게 하면 GPU 리드백 지연 때문에 고속 이동 시 눈이 슬라임 밖으로 밀려납니다. 이를 `mpmCompositePS` 내부에서 `LiveCom` 기준으로 **0프레임 지연 직접 합성**하고, 가속 관성 뒤쏠림(`InnerInertiaOffsetWorld`)과 구르기 회전(`FeatureRollAngle`)을 셰이더에서 바로 반영해 해결했습니다.
- **Reversed-Z 깊이 정합화**: 엔진이 Reversed-Z(`Near = 1.0, Far = 0.0`)를 사용하므로, `depthConvention.hlsli`의 `HasSceneSurface`를 공통 적용해 하늘(깊이 `0.0`)과 지형 경계에서 젤리 실루엣이 깨지지 않도록 맞췄습니다.

---


## 3. 액션별 특수 변형 채널 — 파이프 압출 · 로프 관통 · 3D 출렁임


일반 물리 시뮬레이션만으로는 게임플레이 기믹(좁은 유리 파이프, 로프 활주, 내려찍기, 낙하산)의 과장된 실루엣을 안정적으로 만들기 어렵습니다. 그래서 `MpmSimParams`(`MpmViscoelasticComponent.h`)에 액션 전용 변형 파라미터와 **특수 변형 채널**을 설계했습니다.


<figure><img loading="lazy" style="max-width:100%;height:auto" alt="내경 0.60 m 곡면 유리 파이프 근접 샷 — 진입 시 부피 보존 원통 플러그로 압착되고 출구에서 탄성 복원된다" src="{{ '/assets/img/notion/44890b2f-7c8f-81e0-8526-f7b618f138a3.png' | relative_url }}?v=dc58f178525a"><figcaption>내경 0.60 m 곡면 유리 파이프 근접 샷 — 진입 시 부피 보존 원통 플러그로 압착되고 출구에서 탄성 복원된다</figcaption></figure>

- **좁은 곡면 파이프 압착·노즐 압출 (****`TorqueStrength = -15.0`** **채널)**: 내경 `0.60 m` 파이프에 진입하면 부피 보존 반길이(`0.78~1.85 m`)의 원통 플러그로 밀착 변형되고, 출구 이탈 직후 `0.88 s` 동안 4박자 탄성 복원(Pop Recoil)이 일어납니다.
- **표면장력 로프 관통 활주 (****`TorqueStrength = -25.0`** **채널)**: 로프가 슬라임 중심을 관통하며 앞뒤로 오목한 점액 메니스커스 슬리브가 형성됩니다. 이때 CPU 스프링(`RopeDynamicSway`)이 로프 스플라인 제어점을 실시간 처지게 변형하고, 슬라임이 그 변형된 스플라인을 추종해 로프와 슬라임이 1:1로 함께 출렁입니다.
- **분열 젤리 동일 MPM 렌더링**: 활성 볼륨 상한을 `10`개로 두고 `0 = 본체(별 코어)`, `1 = Q 분열체(4,096+ 입자)`, `2 = 고속 충돌 산란 미니 조각(1,536 입자)` 우선순위로 스케줄링합니다. 모든 조각이 본체와 동일한 셰이딩·굴절을 공유하며, 본체와 물리적으로 접촉할 때 메타볼처럼 자연스럽게 재흡수됩니다.
