# 리얼라이프 월드 아트 바이블 v1 — "종이 팝업북 동네"

> 이 문서는 그래픽을 만드는 모든 사람·AI(Gemini, ChatGPT, Antigravity, Vica)가 **매번** 따르는 규칙이에요.
> 그림을 요청할 때마다 ① 아래 **STYLE BLOCK**을 그대로 붙이고 ② `references/` 폴더의 기준 이미지를 **항상 첨부**해요.
> 이 두 가지를 빼먹으면 그림체가 바로 흔들려요.

---

## 0. 한 줄 정의
**"한국 동네를 종이로 오려 붙인 팝업북 미니어처"** — 따뜻하고, 손으로 만든 듯하고, 귀엽지만 흔하지 않게.

## 1. STYLE BLOCK (모든 이미지 프롬프트에 그대로 복사, 수정 금지)
```
STYLE: Paper cut-out pop-up book diorama. Every building, tree, prop and character looks like layered cut craft paper with clean visible paper edges, a very subtle paper fiber texture, and thin soft drop shadows between paper layers (shadow falls down-right). Flat fills with at most 2 tones per surface, no hard black outlines. Warm muted pastel palette only (cream, peach, coral, brick red, mustard, sage green, leaf green, dusty blue, warm wood). Single soft light from the TOP-LEFT. Camera: top-down 3/4 orthographic view, looking down about 60 degrees, no perspective distortion, NOT isometric diamond. Characters are cute 2-head-tall chibi with round faces, small dot eyes and soft blush. Korean neighborhood (dongne) setting. Handmade and charming. NOT pixel art, NOT 3D render, NOT photorealistic. No text, no letters, no UI, no watermark.
```

## 2. 카메라·각도
- **탑다운 3/4 정사영(orthographic)**: 위에서 약 60° 내려다봄. 원근감 없음(멀리 있어도 크기 동일).
- 건물은 **지붕 윗면 + 정면 벽**이 보이고, 옆면은 거의 안 보임.
- 마름모(아이소메트릭) 금지. 모든 에셋이 같은 각도여야 해요.

## 3. 빛과 그림자
- 광원: **왼쪽 위** 하나. 밝은 면은 왼쪽·위, 어두운 면은 오른쪽·아래.
- 종이층 그림자: 오른쪽 아래로 짧게(48px 타일 기준 2~3px), 색 `#5B3A29`, 투명도 20~30%.
- 바닥 접지 그림자: 에셋 발밑에 납작한 타원. 게임에서는 `fx_soft_shadow`로 따로 깔기 때문에 **에셋 시트에는 바닥 그림자를 넣지 않아요.**
- 빛 번짐, 글로우, 블룸, 렌즈 플레어 금지(밤 조명은 게임 엔진에서 처리).

## 4. 팔레트 (이 16색에서 크게 벗어나지 않기)
| 이름 | HEX | 쓰임 |
|---|---|---|
| 종이 흰색 | `#FBF6EE` | 하이라이트, 창틀 |
| 크림 | `#F6EBD9` | 바닥, 벽 밝은 면 |
| 돌 | `#D8CDBB` | 보도블록, 담 |
| 피치 | `#F4B998` | 피부, 따뜻한 벽 |
| 코랄 | `#E8846B` | 포인트, 볼터치 |
| 벽돌 | `#B65A47` | 빌라 벽돌, 지붕 |
| 머스터드 | `#E3B85C` | 차양, 간판, 붕어빵 |
| 세이지 | `#9CB98A` | 풀, 화분 |
| 잎 초록 | `#6E9A6A` | 나무 잎 |
| 짙은 초록 | `#46704F` | 잎 그림자, 문 |
| 더스티 블루 | `#8FAFC6` | 차양 줄무늬, 옷 |
| 물빛 | `#9CCBD6` | 물, 유리 |
| 나무 | `#B98557` | 평상, 수레 |
| 짙은 나무 | `#7A5238` | 나무 그림자 |
| 남색 선 | `#3E4A5C` | 눈, 전선, 아주 어두운 디테일 |
| 그림자 갈색 | `#5B3A29` | 종이층 그림자(투명도로 사용) |

규칙: **순수 검정 `#000`·순수 흰색 `#FFF` 금지**, 형광색 금지, 채도 높은 원색 금지. 새 색이 꼭 필요하면 위 색들 사이 중간톤으로.

## 5. 선·질감
- 검은 외곽선 없음. 형태는 **종이 가장자리(1px 밝은 테두리) + 아래쪽 그림자**로 구분.
- 질감은 아주 약한 종이 결만. 크레용·수채 번짐·노이즈 과다 금지.
- 디테일은 "가위로 오릴 수 있는 정도"까지만. 너무 잘게 그리면 게임 화면에서 뭉개져요.

## 6. 크기·비율 (게임 논리 타일 48px 기준, 원본은 3배 = 144px)
| 대상 | 크기(타일) | 비고 |
|---|---|---|
| 바닥 타일 | 1×1 | 이음새 없이 반복되게 |
| 캐릭터 | 폭 1, 높이 약 1.5 | 2등신, 머리:몸 = 1:1 |
| 펫(강아지·고양이) | 약 0.8×0.7 | 캐릭터 무릎~허리 높이 |
| 작은 소품(화분, 대야, 의자) | 1×1 이하 | |
| 평상·벤치·수레 | 2×1 ~ 2×2 | |
| 나무 | 2×3 | |
| 전봇대 | 1×4 | |
| 작은 가게 | 3×3 | 문 높이 = 캐릭터 키 × 1.4 |
| 빌라·큰 건물 | 4×4 ~ 5×4 | |
- **항상 기준 캐릭터(ref 이미지의 아이)와 나란히 놓고 크기 확인.** 건물이 캐릭터보다 터무니없이 크면 안 돼요(지금 게임의 큰 문제).

## 7. 캐릭터 규칙
- 2등신, 둥근 얼굴, **점 눈 + 작은 하이라이트**, 볼터치(코랄), 입은 아주 작게 또는 생략.
- 손은 벙어리장갑처럼 단순하게. 옷은 2~3색.
- 애니메이션: 4방향(아래·왼쪽·오른쪽·위) × 걷기 4프레임, 대기 2프레임(살짝 위아래 숨쉬기).
- 모든 프레임에서 키·머리 크기·옷이 완전히 같아야 해요.

## 8. 소재 사전 — "한국 동네"
빌라(벽돌, 빨래 건조대, 실외기), 편의점, 붕어빵·호떡 수레, 분식집, 세탁소, 미용실, 철물점, 전봇대와 늘어진 전선, 평상, 빨간 고무 대야, 스티로폼 화분 텃밭, 우체통(빨강), 마을버스 정류장, 놀이터(미끄럼틀·그네), 공원 운동기구, 골목 고양이, 파란 재활용통, 시장 좌판, 목욕탕 굴뚝, 한강·개천 산책로.
**피할 것:** 서양 판타지 소품(오크나무 숲, 중세 우물, 체크 식탁보), 스타듀밸리 그대로 같은 농장 소품.

## 9. 금지 목록 (하나라도 걸리면 다시 뽑기)
- 픽셀 아트, 아이소메트릭 마름모, 3D 렌더 느낌, 실사
- 검은 외곽선, 글로우·블룸
- 이미지 안의 글자·간판 문구·워터마크 (간판은 빈 판으로, 글자는 게임에서 넣음)
- 에셋마다 다른 각도나 빛 방향
- 팔레트 밖의 강한 색

## 10. 제작 순서 (파이프라인)
1. **생성 (Gemini 앱 이미지 생성 또는 ChatGPT)**
   - STYLE BLOCK + 템플릿(11장) + `references/` 이미지 2~3장 첨부.
   - 시트 하나에 **6~8개**만. 많으면 모양이 뭉개져요.
   - 배경은 **단색 마젠타 `#FF00FF`** (잘라내기 쉽게).
2. **선별**: 12장 체크리스트 통과한 것만 채택. 애매하면 버리고 다시.
3. **후처리 (Antigravity 코딩 에이전트)**: 마젠타 제거 → 에셋별 자르기 → 이름 붙이기 → 아틀라스(png+json) + anchors.json(바닥 중심 기준점) → 미리보기 시트.
4. **게임 적용**: 기존 `world-atlas-2d-v1` 키 규칙과 48px 그리드, `setScale(1/3)`에 맞춰 교체.
5. **골든 세트 업데이트**: 잘 나온 결과물은 `references/`에 추가해서 다음 생성 때 참고 이미지로 사용.

### 파일 이름 규칙
`bld_` 건물 · `prop_` 소품 · `tile_` 바닥 · `tree_` 나무·식물 · `chr_` 캐릭터 · `pet_` 펫 · `npc_` 주민 · `fx_` 효과 · `ui_` 아이콘
예: `bld_convenience_store`, `prop_bungeoppang_cart`, `chr_player_walk_down_0`

### 원본 규격
- 투명 PNG, 원본은 게임 크기의 **3배**(타일 1칸 = 144px).
- 에셋 기준점은 **바닥 가운데**.

## 11. 프롬프트 템플릿

**A. 장면(분위기 확인용)**
```
Use the attached images as the exact style reference.
[STYLE BLOCK]
Scene: a small Korean neighborhood area with [장면 내용]. Include the reference chibi character for scale.
Aspect ratio 16:9.
```

**B. 소품·건물 시트**
```
Use the attached images as the exact style reference.
[STYLE BLOCK]
Create a game asset sprite sheet of: [항목 6~8개].
Every item in the same top-down 3/4 orthographic angle and the same top-left light as the reference.
Each item fully separated with generous empty space, no overlap, no cropping.
Plain flat solid #FF00FF magenta background, no ground, no floor, no cast shadow on the background.
Scale: [예: the store is 3 tiles wide; a tile is the width of the chibi character].
```

**C. 캐릭터 걷기 시트**
```
Use the attached images as the exact style reference.
[STYLE BLOCK]
Character sprite sheet of one 2-head-tall chibi: [외형·옷·머리색].
4×4 grid: rows = down, left, right, up; columns = 4 walking frames.
Identical size, proportions, outfit in every frame. Solid #FF00FF background. No text.
```

**D. 바닥 타일**
```
Use the attached images as the exact style reference.
[STYLE BLOCK]
Seamless tileable ground textures viewed from directly above, each a square tile: [예: cobblestone alley, asphalt with faded lines, grass, dirt path, wooden deck, water]. 3×2 grid, each tile clearly separated. Must tile seamlessly on all four edges. No objects, no shadows.
```

**E. UI 아이콘**
```
Use the attached images as the exact style reference.
[STYLE BLOCK]
Set of small game UI icons, front view, each like a tiny paper cut-out sticker: [예: coin, fish, wood log, carrot, bread, heart, map, backpack]. 4×2 grid, solid #FF00FF background, no text.
```

## 12. 검수 체크리스트 (채택 전 전부 ✔)
- [ ] 각도가 탑다운 3/4이고 기준 이미지와 같다
- [ ] 빛이 왼쪽 위에서 온다, 그림자가 오른쪽 아래
- [ ] 팔레트 안의 색이다 (순수 검정·형광 없음)
- [ ] 검은 외곽선이 없고 종이 가장자리 느낌이 있다
- [ ] 기준 캐릭터 옆에 놓았을 때 크기가 6장 표와 맞다
- [ ] 글자·워터마크가 없다
- [ ] 배경이 깨끗한 단색 마젠타이고 에셋끼리 안 붙어 있다
- [ ] 한국 동네 소재다 (서양 판타지 소품 아님)
- [ ] 기존 채택 에셋들과 나란히 놓아도 어색하지 않다

## 13. 역할 분담
- **그림 생성**: Gemini 앱(이미지 생성) 또는 ChatGPT — 이 문서 + references 첨부 필수.
- **자르기·아틀라스·게임 적용**: Antigravity(Gemini 코딩) — 게임 코드는 미리보기 확인 후에만 수정.
- **최종 검수**: 오람 + Vica — 12장 체크리스트 기준.

## 14. references 폴더 관리
- `ref-01-style-master-papercut.jpg`: **스타일 기준 원본. 절대 교체하지 않음.**
- 채택된 결과물은 `ref-02-...`, `ref-03-...`처럼 번호를 붙여 추가.
- 생성할 때는 ref-01 + 같은 종류의 최근 채택본 1~2장을 첨부 (총 3장 이하).
