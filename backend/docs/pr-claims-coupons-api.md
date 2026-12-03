# 현실 행동 보상과 테스트 쿠폰

## API 범위

공식 계약의 8개 경로에서 9개 HTTP 작업을 처리한다. 교환 후 상태와 코드는 생성 응답의 `id`를 사용해 단건 조회한다. 교환 목록이 필요하면 별도 계약 변경이 필요하다. [공식 OpenAPI](../../docs/api-contract.yaml)

| 작업 | 호출 주체 | 결과 |
|---|---|---|
| `POST /v1/evidence/uploads` | 사용자 | 15분 동안 유효한 개인 업로드 주소와 증빙 ID |
| `POST /v1/claims` | 사용자 | 제출 시 202, 같은 요청을 재전송하면 200과 최초 결과 |
| `GET /v1/claims`, `GET /v1/claims/{claimId}` | 사용자 | 본인 이력의 커서 페이지와 개별 검증 결과 |
| `GET /v1/coupon-offers` | 사용자 | 현재 가격 버전과 본인이 교환할 수 있는 수량 |
| `POST /v1/redemptions`, `GET /v1/redemptions/{redemptionId}` | 사용자 | 예약 시 201, 재전송 시 200, 단건 조회로 발급 상태 확인 |
| `POST /v1/internal/simulated-claims` | 개발용 시뮬레이터 | 중복 증빙을 검사해 SIM_COIN과 식사 효과 지급 |
| `POST /v1/internal/partner-events` | 서명한 파트너 | 구매 완료·취소 또는 쿠폰 사용 처리 |

## 증빙 제출과 검증

1. 클라이언트가 `content_type`으로 자리를 예약한다. 응답의 `upload_url`에 같은 사용자의 Bearer 토큰, 프로젝트 공개 `apikey`, 예약한 `Content-Type`을 붙여 이미지 바이트를 POST한다. JPEG·PNG·WebP를 최대 5 MiB까지 받을 수 있다. 분당 신규 예약 한도는 사용자당 5개다.
2. `evidence_ref`와 행동을 제출하면 `pending_verification` 상태가 된다. 각 POST에는 별도의 UUID `Idempotency-Key`를 사용한다. 네트워크 재시도에는 원래 요청의 키를 재사용한다.
3. 신뢰하는 검수자가 이미지의 거래·행동 분류를 확인하고 서비스 역할로 `public.bind_reward_evidence(claim_id, merchant, receipt)`를 호출한다. `receipt`는 제휴처 원거래 ID다. 걷기 검증에는 검수한 고유 활동 구간 ID와 네 번째 인자 `walk_verified_at`을 사용한다. 구매는 검수와 서명된 구매 완료 이벤트가 모두 도착한 뒤 적립한다. 두 작업은 어느 순서로 도착해도 된다. 이번 구현은 수동 검수 연결점을 제공한다.
4. 식사 적립에는 성장 행동 3회에 적용되는 XP 2배 효과가 붙는다. 버거의 기본 적립은 120 COIN이며 식사·카페·걷기 각각의 설정에서 감쇠와 일일 한도를 읽는다. 모든 현실·시뮬레이터 적립은 교환 불가 lot으로 기록한다. 구매 취소는 남은 버프를 중단하고 회수 분개를 남긴다. 이미 쓴 금액은 미회수액으로 기록해 이후 검증된 행동 적립 시 교환 불가 잔액에서 충당한다.

## 내부 인증과 쿠폰 발급

Edge 런타임에는 Supabase URL·공개 키 외에 서버 전용 `SUPABASE_SERVICE_ROLE_KEY`를 설정한다. 외부에서 접근 가능한 Storage 주소가 내부 URL과 다르면 `PUBLIC_SUPABASE_URL`을 설정한다.

- 시뮬레이터는 별도의 `SIMULATOR_SERVICE_KEY`를 `X-Service-Key`에 사용한다. 영수증 지문에 쓰는 `RECEIPT_HMAC_SECRET`은 Python 어댑터와 같은 값으로 설정한다(32바이트 이상).
- `REWARD_PARTNER_KEYS`는 파트너 ID별 서명 비밀을 담는 JSON 객체다. `X-Partner-Timestamp`에 Unix 초, `X-Partner-Id`에 파트너 ID, `X-Partner-Signature`에 타임스탬프 문자열과 원본 JSON 본문을 연이어 HMAC-SHA256 처리한 16진수 값을 보낸다. 시간 허용 범위는 5분이다. 재전송할 때는 원래 이벤트 ID·본문과 새 서명을 사용한다. 구매 이벤트의 `reference`는 원거래 ID, 쿠폰 사용 이벤트의 `reference`는 교환 ID다.
- 테스트 쿠폰 가격은 `economy_config`의 `coupon.prototype` 설정을 읽는다. 최초 설정은 2,000 COIN, 원가 상한 700원, 액면 1,000원이다. 초기 테스트 재고는 3장, 예산은 2,100원이다. 예약은 상품 행과 지갑을 잠그고 재고 배정·예산 차감·교환 가능 코인 예치를 한 트랜잭션으로 처리한다.
- `pg_cron`이 있으면 매분 테스트 쿠폰을 발급한다. 다른 환경에서는 신뢰하는 작업자가 `SELECT public.issue_reserved_test_coupons();`를 호출한다. 발급이 끝나면 본인 단건 조회에서 `TEST-` 코드를 확인할 수 있다. 해당 코드는 시제품 전용이며 실제 매장 사용에는 제휴처 발급 연동이 필요하다.

## 적용과 검증

0004까지 적용한 Supabase에서 0005를 적용한 뒤 `api` Edge Function을 배포한다. 개발용 PostgreSQL에서는 빈 DB에 `tests/local_auth_stub.sql`을 먼저 적용하고 마이그레이션을 파일명 순서대로 실행한다. Auth·Storage를 제공하는 Supabase에서는 대역 SQL을 생략한다. [로컬 DB 준비 명령](pr-table-order-loop.md)

`backend/`에서 재현한다. `TEST_DATABASE_URL`은 이관 테스트용 임시 DB를 생성할 수 있는 로컬 관리자 접속 주소다.

```sh
npm ci
npm run generate
npm run check
npx deno check --config supabase/functions/api/deno.json supabase/functions/api/index.mts
npm test
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

실제 HTTP 검증은 신규 가입이 즉시 승인되는 로컬 Auth, PostgREST, Storage, Deno Edge 서버에서 `npm run test:live`로 실행한다. `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TABLE_LOOP_EDGE_URL`, 서버 전용 서비스 키와 `prototype` 파트너 서명 키를 테스트 프로세스에 제공한다. 루트에서는 `npm run build`를 실행한다.

## 롤백

0005 적용 중 오류가 발생하면 PostgreSQL이 해당 트랜잭션을 되돌린다. 적용 후 기능을 중지하려면 이전 Edge 버전으로 복귀하고 신규 요청·검수·파트너 입력과 쿠폰 발급 작업을 일시 중지한다. DB에서도 아래와 같이 쓰기 권한을 회수한다. 예약·발급 상태와 예치금은 보존한다.

```sql
REVOKE EXECUTE ON FUNCTION public.reward_command(text,jsonb,uuid) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.simulated_reward(uuid,uuid,text,timestamptz),
  public.bind_reward_evidence(uuid,text,text,timestamptz),
  public.apply_reward_event(text,jsonb), public.issue_reserved_test_coupons() FROM service_role;
-- pg_cron을 사용하는 설치에서 실행한다.
-- SELECT cron.unschedule('issue-test-coupons');
SELECT status, count(*) FROM rewards.redemptions GROUP BY status;
SELECT * FROM economy.wallet_lot_audit WHERE NOT valid;
```

원장에 거래가 생긴 뒤에는 새 객체나 분개를 삭제하지 않는다. 스키마 복원이 필요하면 적용 직전 백업을 별도 DB에 복구해 이후 적립·취소·예약과 대조한 뒤 전환한다.
