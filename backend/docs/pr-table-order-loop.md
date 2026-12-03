# feat/server-table-order-loop

두 사람이 가입해서 의뢰를 올리고, 식탁을 제작·납품·배치하고, 그 식탁에서 각자 만든 음식을 먹는 웹 API를 구현했다. 기존 백엔드 b26fb39를 프론트 main 위의 backend/에 통합했다. 공유 OpenAPI 원본은 저장소 루트의 docs/api-contract.yaml이다.

## 클라이언트 연결

Supabase Edge Function 이름은 `api`다. 계약의 서버 주소 뒤에 `/v1/orders` 같은 경로를 붙인다. 매 요청에 사용자 Bearer 토큰을 보내고, POST마다 UUID 형식의 Idempotency-Key를 사용한다. Edge에서 Supabase Auth의 사용자 조회로 토큰을 검증하고, 같은 토큰과 공개 anon 키로 PostgREST를 호출한다. DB 함수는 auth.uid()로 캐릭터를 결정한다.

프로토타입의 마을·공간 ID는 환경마다 같다. 클라이언트는 아래 ID로 getSpace를 호출해 권한과 시설 배치 ID를 조회할 수 있다.

| 장소 | ID | 처음 할 수 있는 일 |
|---|---|---|
| 첫 마을 | 00000000-0000-4000-8000-000000000001 | 마을 의뢰 게시판 조회 |
| 공동 부엌·식당 | 00000000-0000-4000-8000-000000000101 | 공용 화구로 기본 식사 조리, 공용 식탁에서 식사 |
| 시장·광장 | 00000000-0000-4000-8000-000000000102 | 목재 채집 |
| 공방 | 00000000-0000-4000-8000-000000000103 | 목재 2개로 식탁 1개 제작 |
| 집·빈 점포 | 00000000-0000-4000-8000-000000000104 | 소유한 식탁 배치, 다른 캐릭터 초대 |

빈 지갑으로 첫 의뢰에 도달할 수 있도록 채집에 프로토타입 공공 일감을 연결했다. 기본 지급은 목재 1개와 교환 불가 25코인이고, 해당 코인은 한국 시간 하루 최대 300개다. 성공한 채집 사이에는 30초를 두며, 한도를 채운 뒤에는 한국 시간 자정까지 코인·목재·XP 지급이 함께 중단된다. 한도나 쿨다운으로 거절되면 429와 Retry-After를 반환한다. 빈 점포는 첫 마을 주민이 함께 쓰는 공간이다. 개인 주택 임대와 잠금은 후속 범위다. 무료 기본 식사는 공동 부엌에서 만들고, 가상 브랜드 음식 ITEM_MEAL_BURGER는 지급된 아이템을 먹는 경로를 구현했다. 브랜드 지급 연동 전에는 테스트 픽스처로 가방에 넣어 볼 수 있다.

프론트의 src/lib/api/constants.ts에는 백엔드 시드와 다른 마을·공간 ID가 들어 있다. 현재 프론트 테스트는 모의 어댑터를 사용한다. 실제 HTTP 연동 시 위 ID와 프론트 상수를 일치시켜야 한다.

## 검수 보완

- 기존 0001~0003을 적용한 DB에는 0004_review_limits.sql 한 파일로 업그레이드한다. 타일 좌표는 공간별 너비와 높이로 검사하며 초기 네 공간은 16×16이다. 유효 범위는 각 축 0~15다. 의뢰 만료 시각은 DB 요청 시각 이후부터 최대 168시간, 모임 시작은 요청 시각 이상이어야 한다. 시간 입력에는 시간대가 필요하다.
- 과거에 기록된 배치와 모임은 유지한다. 이관 전 범위 밖 배치는 운영자가 `SELECT p.id, p.x, p.y FROM world.placements p WHERE p.x NOT BETWEEN 0 AND 15 OR p.y NOT BETWEEN 0 AND 15;`로 점검할 수 있다.
- 의뢰 수락에는 공간의 act 권한을 요구한다. 기존 0002 원장 함수의 search_path는 업그레이드에서 pg_temp를 마지막에 명시한다.
- 루트 프론트의 package.json, 잠금 파일, README, .gitignore, tsconfig를 유지했다. 백엔드는 독립 패키지이며 TypeScript ES 모듈의 .mts 확장자를 사용한다. 따라서 프론트의 기존 `**/*.ts` 파일 검색에 Deno 전용 코드가 섞이지 않는다.
- 공유 계약에 추가된 422 응답은 이전 승인분이다. 이번 범위 검증과 채집 제한은 기존 422·429 응답을 사용한다.

## 마이그레이션과 정산

- 0002는 기존 계정·원장 제약을 확장하고 wallet_lots와 lot_movements를 추가한다. 원장 쓰기를 잠근 상태에서 기존 코인 이동을 순서대로 이관하고 앞으로의 지급에도 같은 분배 함수를 적용한다. 이미 지급된 120 SIM_COIN에 새 지급 원장을 만들지 않는다.
- 0003은 가입 계정당 캐릭터 하나를 연결하고 기존 계정도 이관한다. 경제·아이템·XP·효과·멱등 결과는 같은 SQL 트랜잭션에 기록된다. 설정은 불변 버전이고 의뢰는 생성 당시의 목표, 보상, 행동 정의, 수수료를 고정한다.
- 견적은 서버 설정과 정확히 일치해야 한다. 수수료와 실수령액이 각각 1 이상이어야 설정을 저장할 수 있다. 현재 제작 의뢰는 COIN 100개, 수수료는 2,000bps다. 쿠폰 가격 2,000, 원가 상한 700원, 액면 1,000원은 economy_config에 저장한다. 이 PR에서 현실 쿠폰을 발행하는 경로는 다루지 않는다.
- 일반 지출은 교환 불가 lot부터 사용한다. 예치 금액은 사용 가능 잔액에서 빠진다. 취소·만료 시 같은 lot ID와 자격을 복구한다. 지급·수수료·식탁 이전은 하나의 정산 journal에 들어간다. 확인 쿼리는 `SELECT * FROM economy.wallet_lot_audit WHERE NOT valid;`이며 정상 결과는 0행이다.
- 모임 주최자는 정원에 포함된다. 초대받은 사람은 join 성공 후 같은 공간의 식탁에서 자기 음식만 먹는다. 식탁 ID를 생략하면 해당 공간의 배치를 검사한다. 브랜드 음식 두 개를 먹으면 2배 효과 두 개가 대기열에 들어간다. 성공한 성장 행동당 맨 앞 효과를 한 번만 사용한다.
- POST 키는 계정·명령별로 처리하고 경로 대상과 JSON 본문을 비교한다. 완료·업무상 거절 결과를 최초 요청 그대로 저장한다. 예상치 못한 DB 장애는 트랜잭션 전체가 취소되어 같은 키로 재시도할 수 있다.
- 내부 만료 함수 world.expire_due_orders()는 만료 시각을 지난 opened·accepted 의뢰를 최대 100건씩 잠가 정리한다. 미납품 물건은 제작자가 보유한다. pg_cron이 이미 활성화된 프로젝트에서는 0003이 분당 작업을 등록한다. 일반 PostgreSQL에서는 작업 스케줄러가 같은 함수를 분당 호출해야 한다. 로컬 테스트에서는 함수를 직접 호출해 검증했다.

## 공식 계약 보완 제안과 반영 결과

입력 검증 실패를 일관되게 처리하도록 이번 범위에서 422가 빠졌던 작업에 기존 Unprocessable 응답 참조를 추가하는 제안이 승인됐다. 대상 13개는 getWallet, listWalletEntries, listOrders, getOrder, acceptOrder, cancelOrder, listActionDefs, getInventory, listEffects, getSpace, placeItem, createGathering, joinGathering이다. 첨부 원문과 파싱해서 비교했을 때 이 13개의 응답 추가가 전체 차이다.

OpenAPI에서 TypeScript 타입과 요청·성공 응답용 Zod 스키마를 생성한다. 의뢰·행동 생성은 최초 201, 멱등 재요청 200이다. 배치·모임 생성은 재요청도 201이다. 엔드포인트별 처리 중복을 줄이기 위해 생성된 16개 경로 정의를 하나의 Deno 핸들러에서 사용한다.

## 적용 및 테스트 재현

Node 24, Docker, Python 3.11 이상을 사용한다. 아래 명령은 모노레포 루트에서 시작하며 새 로컬 PostgreSQL을 사용한다. Vitest의 이관 테스트는 무작위 이름의 별도 임시 DB를 만들고 종료 시 정리하므로 로컬 계정에 CREATEDB 권한이 필요하다.

```bash
cd backend
npm ci
npm run generate
npm run check
npx deno check --config supabase/functions/api/deno.json supabase/functions/api/index.mts

docker run -d --rm --name table-loop-local -p 127.0.0.1:55433:5432 \
  -e POSTGRES_PASSWORD=local_test -e POSTGRES_DB=table_loop postgres:17-alpine
until docker exec table-loop-local pg_isready -h 127.0.0.1 -U postgres -d table_loop; do sleep 1; done
docker exec -i table-loop-local psql -X -v ON_ERROR_STOP=1 -U postgres -d table_loop < tests/local_auth_stub.sql
for file in supabase/migrations/*.sql; do
  docker exec -i table-loop-local psql -X -v ON_ERROR_STOP=1 -U postgres -d table_loop < "$file" || exit 1
done
export TEST_DATABASE_URL=postgresql://postgres:local_test@127.0.0.1:55433/table_loop
npm test
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m unittest discover -s tests -v
docker stop table-loop-local
```

Supabase에는 기존 0001 적용 여부를 확인한 후 0002 → 0003 → 0004 순으로 적용하고 api 함수를 배포한다. tests/local_auth_stub.sql은 빈 로컬 PostgreSQL 전용이다. 운영 마이그레이션 전에 백업 또는 복구 지점을 확보한다. 0002는 원장을 잠그고 이관하므로 기존 원장 크기에 맞춰 작업 시간을 확보한다.

프론트 테스트와 빌드는 저장소 루트에서 `npm ci && npm run typecheck && npm test && npm run build`로 실행한다. 실제 HTTP 통합 테스트는 이메일 가입과 즉시 로그인이 가능한 로컬 Supabase와 실행 중인 api 함수가 필요하다. 해당 환경의 SUPABASE_URL과 SUPABASE_ANON_KEY를 설정한 뒤 `npm run test:live`를 실행한다. 함수 호스트를 분리했다면 TABLE_LOOP_EDGE_URL에 함수의 기본 주소를 지정한다. 이 테스트는 공개 API로 가입·플레이하고 DB 관리자 접속을 사용하지 않는다.

## 검증 결과

| 검증 | 환경과 결과 |
|---|---|
| Vitest + PostgreSQL | PostgreSQL 17.12에서 19개 통과. 이전 버전 비어 있지 않은 원장 이관, 원본 lot 반환, 이중 지출·중복 수락 경합, 납품 run 제한, 모임 정원, 효과 대기열, 422, RLS를 포함한다. |
| 강제 중간 실패 | 수수료 이전 직전 실패하면 식탁과 지급도 되돌아갔다. 음식 차감 후 효과 생성에서 실패해도 음식이 남았다. 각각 같은 요청 키로 재시도해 한 번만 완료했다. |
| 실제 HTTP | Vitest 2개 통과. 인증된 PostgREST 직접 호출에서 좌표·기간·과거 시작 거절도 확인했다. GoTrue 2.177.0, PostgREST 12.2.12, Deno 2.9.6, PostgreSQL 17.12로 두 사용자 가입부터 식탁 공동 식사까지 통과했다. |
| 프론트 | 기존 Vitest 9개, 타입 검사, Next.js 프로덕션 빌드 통과. |
| 기존 회귀·타입 | 기존 Python 테스트 9개, TypeScript 타입 검사, Deno 진입점 검사 통과. |

## 롤백

새 기능을 중지하려면 Edge 함수 트래픽을 중단하고 아래 권한을 회수한다. 진행 중 거래가 끝난 뒤 활성 의뢰와 escrow를 대조한다. 만료 작업은 남은 예치금을 반환할 수 있도록 유지한다. 이미 제작·납품한 자산과 원장은 보존한다.

```sql
REVOKE EXECUTE ON FUNCTION public.table_loop_command(text,uuid,jsonb,uuid) FROM authenticated;
SELECT status, count(*) FROM world.orders GROUP BY status;
SELECT * FROM economy.wallet_lot_audit WHERE NOT valid;
```

읽기까지 중지할 경우 public.table_loop_read(text,uuid,jsonb)의 EXECUTE도 회수한다. 재개 시 회수했던 함수만 authenticated에 GRANT EXECUTE한다. 각 마이그레이션 내부 실패는 해당 파일의 트랜잭션 단위로 되돌아간다. 0003 적용 실패 후 0002는 유지한 채 수정한 0003부터 재시도할 수 있다. 데이터까지 적용 전 상태로 복원해야 하면 백업을 별도 DB에 복구해 이관 이후의 거래와 대조한 뒤 전환한다.
