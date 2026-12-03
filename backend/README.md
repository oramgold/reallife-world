# 리얼라이프 월드 · 서버 설계와 첫 경제 테스트

[게임·DB 설계서와 ERD](docs/world-design.md)에서 마을의 하루, 직업·공간·의뢰, 보상·회수·현실 쿠폰까지 읽을 수 있다. [API 계약 제안](docs/api-contract-proposal.md)은 기존 계약 파일이 없는 상태에서 작성한 검토용 초안이다.

## 현실 행동과 쿠폰

증빙 업로드, 파트너 검증, 적립과 쿠폰 예약·발급을 연결하는 방법을 정리했다. [적용과 검증 안내](docs/pr-claims-coupons-api.md)

## 식탁 의뢰와 공동 식사

[PR 적용·테스트 안내](docs/pr-table-order-loop.md)와 [공식 v1 API 계약](../docs/api-contract.yaml)에서 현재 서버 구현을 확인할 수 있다. 아래는 ea604d0 시점의 첫 경제 변경 기록이다.

## 첫 변경 단위

브랜치는 feat/server-economy-foundation이다. 한 건의 독립 변경으로 적용한다.

| 산출물 | 위치 | 범위 |
|---|---|---|
| Supabase용 Postgres DDL | [마이그레이션](supabase/migrations/0001_economy.sql) | 자산·계정·설정·증빙·거래·이중 원장, 읽기 RLS, 직접 쓰기 제한, 수동 적립 함수 |
| 검증 어댑터 | [검증 코드](server/verification.py) | VerificationProvider와 수동 공급자, 지문 정규화, DB 제출. OCR은 설계 단계 |
| 자동 테스트 | [테스트 코드](tests/test_economy.py) | 수동 영수증 → 공급자 → 환산 → 원장 커밋 → 인증 역할로 지갑 조회 |
| 운영·인계 | [설계서](docs/world-design.md) | 실제 쿠폰 재고/원가, 성장 음식, 속도 제한, 취소·정산, 단계별 인수 조건 |

검증에 사용한 환경은 PostgreSQL 17.12, Python 3.12, psycopg 3.3.9다. 자동 테스트 9개가 통과했다. 버거 식사 1건은 발행 계정 −120, 소유자 지갑 +120으로 기록됐다. 동시 제출 네 건의 지급량은 120·120·60·0, 총 300이었다. 교차 계정 증빙 중복, 재시도, 감쇠 경계, 미래/기한 초과, DB 롤백, 원장 불변성, 타인 조회·무단 적립 거절을 확인했다. 이 검증의 경계는 내부 서비스에서 DB까지다. 호스팅된 Supabase 인증·Realtime, HTTP, 실물 쿠폰사는 연결되지 않았다.

## 빈 로컬 DB에서 재현

아래는 backend/ 디렉터리에서 실행한다. Docker, Python 3.11 이상이 필요하다. 빈 PostgreSQL에서 auth.users와 세션 역할만 흉내 내며 실제 가입과 로그인은 생략한다. TEST_DATABASE_URL은 테스트용 관리자 접속만 사용한다.

```bash
docker run -d --rm --name rlife-test -p 127.0.0.1:55432:5432 \
  -e POSTGRES_DB=rlife_test -e POSTGRES_PASSWORD=local_test postgres:17-alpine
until docker exec rlife-test pg_isready -h 127.0.0.1 -U postgres -d rlife_test; do sleep 1; done
docker exec -i rlife-test psql -X -v ON_ERROR_STOP=1 -U postgres -d rlife_test < tests/local_auth_stub.sql
docker exec -i rlife-test psql -X -v ON_ERROR_STOP=1 -U postgres -d rlife_test < supabase/migrations/0001_economy.sql
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export TEST_DATABASE_URL=postgresql://postgres:local_test@127.0.0.1:55432/rlife_test
.venv/bin/python -m unittest discover -s tests -v
docker stop rlife-test
```

## 마이그레이션·롤백

마이그레이션은 트랜잭션 하나로 economy 스키마를 생성한다. 대상은 별도의 개발용 DB다. 실제 Supabase 개발 프로젝트에는 플랫폼이 제공하는 auth와 역할을 사용하고, 로컬 인증 대역 SQL은 실행하지 않는다. SQL 적용 후 서버 경로만 service_role로 적립할 수 있게 하고 해당 비밀은 클라이언트에 전달하지 않는다. 실물 교환 경로에는 SIM_COIN을 등록하지 않는다.

적용 도중 오류가 나면 트랜잭션 전체가 롤백된다. 일회용 테스트 DB는 컨테이너를 종료하면 폐기된다. 보존하는 개발 DB에서 기능만 되돌리려면 아래 명령으로 신규 적립 실행 권한을 회수하고 시뮬레이터 호출을 중단한다. 기존 지급 내역은 보존된다.

```sql
REVOKE EXECUTE ON FUNCTION economy.accept_simulated_meal(uuid,uuid,text,timestamptz) FROM service_role;
```

재개하려면 원래 함수와 설정을 확인한 뒤 같은 시그니처에 GRANT EXECUTE를 복원한다. 운영 데이터가 생긴 후 잘못된 지급을 되돌릴 때에는 역분개 기능을 먼저 구현·검증해 사용한다. 실물 운영 전 필수 검증은 설계서 6절에 있다.
