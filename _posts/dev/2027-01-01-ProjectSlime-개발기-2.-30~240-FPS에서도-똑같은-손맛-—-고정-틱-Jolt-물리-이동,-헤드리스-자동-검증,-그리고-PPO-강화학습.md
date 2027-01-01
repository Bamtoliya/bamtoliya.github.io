---
layout: post
title: "ProjectSlime 개발기 2. 30~240 FPS에서도 똑같은 손맛 — 고정 틱 Jolt 물리 이동, 헤드리스 자동 검증, 그리고 PPO 강화학습"
category: dev
date: 2027-01-01 09:31
last_modified_at: 2027-01-01 11:18
tags: [ProjectSlime,Dev,BamEngine,GameEngine,자체엔진,]
---

물리 기반 3D 플랫포머에서 가장 흔한 실패는 **"개발자 PC(120 FPS)에서는 잘 넘어가던 점프가 유저 PC(30/60 FPS)에서는 씹히거나, 고속으로 달리다 얇은 벽을 뚫고 지나가는 문제"**입니다.


`ProjectSlime`에서는 **Jolt Physics** 위에 고정 틱(`60 / 120 Hz`) 중심의 아케이드 이동 시스템을 올리고, 에디터를 띄우지 않고도 CLI에서 물리 회귀를 100% 자동 검증하는 **헤드리스 검사기(`SlimeHeadlessCheck`)**와 **강화학습(PPO) 테스트베드**를 함께 구축했습니다.


<figure><img loading="lazy" style="max-width:100%;height:auto" alt="별빛 초원 고속 주행 실플레이 — 46 km/h 속도계, 54 kg 질량 HUD, 바람길·리본 트레일 연동" src="{{ '/assets/img/notion/44890b2f-7c8f-81eb-8524-dd7515d9148a.png' | relative_url }}?v=ab4f53aab4b6"><figcaption>별빛 초원 고속 주행 실플레이 — 46 km/h 속도계, 54 kg 질량 HUD, 바람길·리본 트레일 연동</figcaption></figure>


---


## 1. 책임 분리 아키텍처 & 고정 틱 입력 소비


초기에는 단일 거대 파일이던 이동 로직을 유지보수와 테스트 가능성을 위해 5개의 책임별 모듈로 분리했습니다.

- `SlimeMovementSystem.cpp` — 고정 틱 루프 오케스트레이션 및 이벤트 발행
- `SlimeMovementContacts.cpp` — 바닥/벽/천장 접촉 판정, 경사 스냅, 하방 Sweep 착지 보정
- `SlimeMovementLocomotion.cpp` — 호핑, 구르기, 관성 슬라이딩, 새총, 이중 촉수 스윙
- `SlimeMovementSplitMerge.cpp` — 질량 균등 분열, 선형 운동량 보존 합체, 추락 자동 회수
- `SlimeMovementSoftBody.cpp` / `Visuals.cpp` — GPU MPM 파라미터 동기화, VFX·카메라 연출

입력은 `Config/InputActions.json`으로 추상화하고, `FixedUpdate`에서만 소비되는 **고정 틱 액션 래치(`WasActionPressedInFixedUpdate` / `WasActionReleasedInFixedUpdate`)**를 도입했습니다.

- 한 프레임에 물리 틱이 0번 도는 고주사율(240 FPS)에서는 입력이 버려지지 않고 다음 틱까지 보존(`zero-tick-preserve`)됩니다.
- 한 프레임에 물리 틱이 여러 번 도는 저프레임(30 FPS)에서는 점프나 분열이 중복 발동하지 않고 1회만 소비(`multi-tick-once`)됩니다.

---


## 2. 아케이드 손맛을 만드는 물리 디테일

- **코요테 타임(****`0.10 s`** **/** **`0.75 m`****) & 점프 버퍼(****`0.12 s`****)**
	- 짧은 탭 즉시 점프와 홀드 충전 점프를 단일 키로 통합하면서, 절벽 이탈 직후 시간과 거리를 동시에 검사(`PhysicsProfile::CanUseCoyoteJump`)합니다.
	- 발동 즉시 `JumpConsumedWhileHeld` 가드를 걸어 2단 점프 오발동을 차단하고, 대시·새총·벽 점프·리셋 시 코요테/버퍼를 일괄 정리합니다.
- **급경사 구르기 & 관성 슬라이딩**
	- 법선 `y >= 0.55`는 바닥, 미만은 벽으로 빈 구간 없이 연결하고, `30°` 이상 급경사(`y < 0.866`)에서는 무입력 제동을 꺼서 자연스럽게 미끄러지게 했습니다.
	- 지상 관성 슬라이딩·구르기 중에는 Jolt 기본 `LinearDamping`을 `0.02`로 낮춰 이중 제동을 제거함으로써, `32°` 급경사 가속이 `80 m/s` 상한(`HardSpeedLimit`)까지 시원하게 뻗어 나가도록 교정했습니다.
- **수면 상호작용 & 하이드로플래닝 (****`SlimeWaterInteractionSystem`****)**
	- 엔진의 `Engine::WaterQuery`를 1차 수면 권위로 조회하고, `SlimeWaterReservoirComponent`로 급류 유속(`11.5~15.5 m/s`)과 항력을 제어합니다.
	- 수면 고속 주행 시 GPU `waterWakeCS` iWave 항적과 단일 드로우콜 동적 3D 액체 스플래시 메시(`SplashCrown`, `SplashWing`, `SurfaceRipple`)가 동시에 반응합니다.
- **운동량·질량 보존 분열/합체**
	- 본체 `50 kg`(최대 합체 `150 kg`, 코어 최소 `5 kg`, 조각 최소 `1 kg`, 최대 8개) 규칙 아래, 합체 시 본체와 클론의 선형 운동량 합($\frac{\sum m \cdot v}{\sum m}$)을 그대로 보존합니다.
	- 분열 클론이 낙사 한계(`Stage_FallLimit`) 아래로 떨어지면 본체 질량으로 자동 회수해 영구 질량 유실을 원천 차단했습니다.

---


## 3. 헤드리스 결정론 자동 검증 (`SlimeHeadlessCheck.exe`)


이동 코드를 수정할 때마다 수동으로 모든 조작을 테스트할 수는 없습니다. 그래서 렌더러 없이 씬과 물리만 고속 실행하는 **`SlimeHeadlessCheck.exe`**를 만들어 핵심 물리 계약을 수치로 검증했습니다.


| 검증 항목                           | 테스트 내용                                                      | 실측 통과 기준                                                       |
| ------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| **`T01`** **프레임 독립성**           | `60 / 120 Hz` × `30 / 60 / 120 / 144 / 240 FPS` 동일 입력 점프 비교 | `DiscardS = 0`, `Hops = 1`, `60/120/144 FPS` 최고점 오차 `0.0000 m` |
| **`T02`** **고속 CCD & 트리거**      | `80 m/s` 속도로 `0.1 m` 얇은 벽 + `0.4 m` 트리거 게이트 충돌              | 4방향 8/8 통과, 벽 관통 `0건`, 트리거 누락 `0건`, 중복 반발 `0건`                 |
| **`T03`** **촉수 & 일시정지**         | 이중 촉수 앵커 비활성화, 새총 충전 중 일시정지, 동적 상자 발사                       | `NaN` 0건, 일시정지 후 `GravityScale = 1.00` 정상 복원                   |
| **`T06`** **분열·합체 스트레스**        | `120 Hz`에서 **1,000회** 연속 분열·회수·합체 반복                        | `leftover = 0`, 최대 질량 오차 **`0.00000 kg`**                      |
| **데모 결정론 회귀 (****`twice`****)** | `last.demo.csv` 138스텝 재생 후 리셋 재실행                           | 1·2회차 최종 위치 최대 오차 `0.002043 m`                                 |


---


## 4. PPO 강화학습(RL) 테스트베드 (`Tools/` & `SlimeRLMonitor`)


레벨 난이도와 이동 물리 밸런스를 사람 손으로만 확인하는 한계를 넘기 위해, **Stable-Baselines3 PPO** 기반 강화학습 파이프라인(`train_slime_ppo.py`, `slime_gym_env.py`)도 연결했습니다.

- **`SlimeRLServer`** **↔** **`SlimeEnv`** **(Gymnasium)**: 게임 내 물리 서버가 슬라임의 위치·속도·접촉·장애물 레이 관측 벡터를 보내고, PPO 정책이 이동/점프 액션을 반환합니다.
- **`VecNormalize`** **& 이어 학습**: 관측 정규화 통계(`final_vecnormalize.pkl`)와 체크포인트를 함께 저장해, 코스 변경 후에도 기존 정책에서 이어 학습할 수 있습니다.
- **에디터 실시간 모니터링 (****`Plugins/SlimeRLMonitor`****)**: 학습 중 `status.json`을 통해 최근 50에피소드 이동 평균 리턴·코스 진행 거리·종료 사유를 TensorBoard와 에디터 패널에서 실시간으로 확인하고, `control.txt`로 학습 중단·즉시 체크포인트 저장을 제어합니다.
