# 마이홈 생활 API 연결 및 배포

프론트 기준은 `feat/vica-home-01-living-home`의 `f1f9b424efe5b8ba5ab23a03969e8acfae0a9ae5`입니다. 해당 커밋의 `src/world/systems/homeLiving.ts`에 있는 기본값, 책·레시피 키와 표시값을 사용합니다. 응답은 그 파일의 `HomeLivingState`에 직접 대입할 수 있습니다. API 정의는 루트 `docs/api-contract.yaml`에 있습니다.

## 프론트 연결

로그인 후 `resolveMyHomeSpaceId()`로 본인의 개인 공간 UUID를 얻습니다. 아래 경로의 공통 접두사는 `/v1/spaces/{spaceId}/living`입니다. 모든 호출에 사용자 Bearer JWT를 사용하고, POST에는 UUID 형식의 `Idempotency-Key`와 JSON 본문을 보냅니다. 성공은 모두 HTTP 200과 전체 상태입니다.

| 동작 | 메서드와 접미 경로 | JSON 본문 | 서버 반영 |
| --- | --- | --- | --- |
| 입장·재접속 | GET, 접미 경로 없음 | 없음 | 현재 계정 상태. 최초에는 기본 테마, 빈 기록, 빈 식탁 |
| 휴식 완료 | POST `/rest` | `{}` | 완료 1회당 휴식 횟수 +1, 마지막 휴식일은 한국 날짜 |
| 독서 완료 | POST `/read` | `{"book_key":"book.woodcraft"}` | 완료마다 지식 +10, 읽은 책 키는 최초 1회만 목록에 추가 |
| 요리 완료 | POST `/cook` | `{"dish_key":"fish_stew"}` | 재료 소비와 식탁 표시를 함께 저장. 유통 가능한 스튜·수프만 인벤토리에 1개 지급 |
| 테마 변경 | POST `/theme` | `{"themePreset":"forest_study","lightingId":"daylight","floorTintHex":"#d5ebd8"}` | 프리셋 버튼은 세 값을 함께 보냄. 조명·바닥 개별 버튼은 바뀐 필드만 보냄. 바닥 기본값은 명시적 null |
| 테마 되돌리기 | POST `/theme/undo` | `{}` | 직전 스냅샷 복원 후 비움. 스냅샷이 없으면 현재 상태 반환 |

- `WorldCanvas.tsx`의 입장 시 `loadHomeLiving()`과 완료 시 로컬 누적 처리를 위 호출로 연결합니다. 계정 변경 시 이전 집 ID와 화면 상태를 비우고 새 계정의 상태를 조회합니다. 공용 기기의 기존 localStorage에는 소유자 식별자가 없으므로 서버로 가져오지 않습니다.
- 작업을 시작할 때 키 하나를 만들고 애니메이션 완료 콜백과 네트워크 재시도에서 재사용합니다. 한 작업이 진행 중일 때 추가 탭은 같은 작업에 연결합니다. 같은 키·같은 본문은 최초 응답을 반환합니다. 같은 명령·키로 본문을 바꾸면 409 `request_payload_conflict`입니다. 실패 응답 자동 키 회전 기능을 사용하는 클라이언트라면 동일 작업 재시도에 `preserveKeyOnRetry: true`를 사용합니다.
- 성공한 요리 뒤에는 서버 응답으로 식탁을 그리고 `getInventory()`를 새로 호출합니다. 기존 `handleHomeActionComplete`의 홈 조리 분기에서 공동 부엌의 `runAction` 호출을 교체합니다. 두 경로를 함께 호출하면 두 건의 별도 조리가 됩니다. 타임아웃 때도 다른 경로로 재전송하지 않습니다.
- 변경 요청을 순서대로 처리하고, 늦게 도착한 이전 응답으로 더 최근 상태를 덮어쓰지 않습니다. 연결 복구 시 미확정 명령을 같은 키로 재시도한 뒤 GET으로 최신 상태를 확인합니다.
- 휴식·독서는 프론트 애니메이션 완료 시 기록합니다. 서버는 경과 시간이나 실제 가구 배치를 증명하지 않습니다. 지식은 집 전용 수치이고 모든 홈 동작의 코인 보상은 0입니다. 읽을 수 있는 책은 `book.woodcraft`, `book.seasonal_cook`, `book.lantern_tales`입니다.

### Antigravity 조리 버튼 연결

요청 키와 응답 구조는 기존과 같습니다. 아래 표를 기준으로 재료 목록·버튼 활성화·성공 문구를 갱신합니다. 스튜·수프는 기존 부엌의 최신 행동 정의를 사용합니다. 프론트는 로그인한 캐릭터의 `GET /v1/action-defs`에서 해당 행동의 `consumes` 배열을 표시하고, 정의가 없으면 해금·시설 상태를 확인합니다. 홈에서는 이 응답의 공동 부엌 코인·XP 보상을 표시하지 않습니다.

| 집 레시피 키 | 재료와 해금 | 결과 |
| --- | --- | --- |
| fish_stew | 생선 1개 **및 당근 1개**, `cook.fish_stew` | 식탁 표시 + `ITEM_FISH_STEW` 1개 |
| mushroom_soup | 버섯 2개, 요리 Lv3(100 XP)의 `mastery.cooking`, `cook.mushroom_soup` | 식탁 표시 + `ITEM_MUSHROOM_SOUP` 1개 |
| carrot_bread | 당근 1개 | **식탁 전시 전용**. 인벤토리 지급·도감 발견·시장 판매·첫 빵 굽기 퀘스트 진행 없음 |

- `HOME_DISHES`의 단일 `ingredientAsset/ingredientQty` 대신 재료 배열 전체를 검사합니다. 버섯 수프는 재료가 있어도 해금 전이면 잠금으로 표시합니다. 당근 빵의 `producedAsset`은 비우고 성공 문구는 “식탁에 올렸어요”로 표시합니다. 유통용 `ITEM_BREAD`는 기존 베이커리에서 밀가루 1개로 굽습니다.
- 스튜와 수프는 같은 마을에서 해당 재료를 조리할 권한과 시설이 있는 부엌을 서버가 확인합니다. 사용 가능한 부엌이 없으면 422 `invalid_facility`, 스킬 미해금은 403 `missing_skill`입니다. 두 레시피의 현재 쿨다운은 0초입니다. 추후 타이머가 설정되면 홈·공동 부엌의 동일 행동 기록이 공유되며 대기 중에는 429 `rate_limited`를 반환합니다.
- 완성한 스튜·수프는 기존 시장에서 판매할 수 있습니다. 판매자의 교환 가능분은 기존 구매자 lot 정산을 따릅니다. 당근 빵 전시는 원장에서 당근만 소모하며 `bake.bread` 실행이나 음식 지급을 기록하지 않습니다.

식탁은 마지막으로 만든 요리의 전시 상태입니다. 같은 완성품을 식탁에서 다시 수령할 수 없습니다. 공동 부엌과 베이커리는 기존 `/v1/actions` 레시피와 보상을 계속 사용합니다. 이웃집 가구 배치 방문은 기존 `GET /v1/spaces/{spaceId}`를 사용합니다. 개인 생활 정보와 식탁 상태는 본인 전용입니다.

**실패 처리** — 인증 누락은 401, 다른 캐릭터의 집은 403 `not_permitted`, 일반 공간·없는 집은 404 `not_found`입니다. 지원하지 않는 책·요리는 각각 422 `invalid_book`·`invalid_recipe`, 재료 부족은 422 `insufficient_balance`입니다. 클라이언트 재료·보상·캐릭터 ID를 추가하거나 테마 값이 잘못되면 422입니다. 재료 부족 후 재료를 모아 새로 요리할 때는 새 키를 사용합니다.

## 운영 반영 순서

1. 통합 커밋에서 프론트가 HTTP 모드로 위 경로를 사용하는지 확인합니다. 스테이징에서 신규·기존 계정 로그인, 중복 콜백, 인벤토리와 식탁 재조회, 이웃집 쓰기 거절을 확인합니다. 세션별 합성 DB 테스트는 `backend/`에서 `npm test`, 로컬 서비스 검증은 `./backend/dev.sh test-live`와 `./backend/dev.sh smoke`입니다.
2. 대상 DB의 마이그레이션 이력과 적용 예정 SQL을 확인합니다. 이번 0013은 미적용 대상 전용입니다. 구버전 0013이 적용된 환경은 이 파일을 재실행하지 않고 후속 마이그레이션을 별도로 준비합니다. 현 main에는 0011까지 있으며 0012는 별도 O2O PR #27용입니다. 두 PR을 함께 출시하면 0012 다음에 0013을 적용합니다. 0013은 0012를 참조하지 않으며, 두 적용 순서(0011→0013, 0011→0012→0013)를 격리 DB에서 검증했습니다. 출시 도구가 번호순을 요구하는 경우에는 병합된 마이그레이션 순서를 먼저 확정합니다.
3. `backend/supabase/migrations/0013_home_living.sql`을 한 트랜잭션으로 적용합니다. 신규 테이블은 `world.home_recipes`(시드 3개), `world.home_living`(첫 성공 명령 때 캐릭터별 1행)입니다. 신규 공개 RPC는 `public.living_read(text,uuid,jsonb)`, `public.living_command(text,uuid,jsonb,uuid)`입니다. 두 테이블은 RLS 적용, 직접 쓰기 차단, RPC는 authenticated 실행 권한만 허용합니다. 기존 유저 일괄 수정은 없습니다.
4. `NOTIFY pgrst, 'reload schema';`로 스키마 캐시를 갱신한 뒤 통합 커밋의 `api` Edge Function을 배포합니다. 승인된 스테이징 계정에서 GET, 재료 1회 소비, 재로그인 시 복원을 확인한 후 프론트를 배포합니다.

**복구** — SQL 적용 중 오류는 트랜잭션 전체를 롤백합니다. 출시 후에는 프론트에서 새 쓰기 동작을 중지하고 아래 권한을 회수한 뒤 이전 Edge와 프론트를 복원합니다. 관련 없는 더 최신 Edge 변경이 있으면 이 기능의 라우트만 비활성화합니다.

```sql
REVOKE EXECUTE ON FUNCTION public.living_read(text,uuid,jsonb),
  public.living_command(text,uuid,jsonb,uuid) FROM authenticated;
NOTIFY pgrst, 'reload schema';
```

기존 생활 상태, 지급 원장·인벤토리, 멱등 기록은 유지합니다. 재활성화는 같은 두 함수에 `GRANT EXECUTE ... TO authenticated` 후 캐시 갱신, Edge·프론트 순입니다. 이미 지급된 완성품을 복제하거나 재료를 일괄 환불하지 않습니다.
