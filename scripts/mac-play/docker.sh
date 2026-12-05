export PATH="/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  echo 'Docker Desktop을 켠 뒤 다시 실행해 주세요.' >&2; exit 1
fi
endpoint="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}' "$(docker context show)")}"
case "$endpoint" in unix://*) ;; *) echo '로컬 Docker 소켓을 선택해 주세요.' >&2; exit 1;; esac
unset DOCKER_CONTEXT
export DOCKER_HOST="$endpoint"
if ! docker info --format '{{.ServerVersion}}' >/dev/null 2>&1; then
  echo 'Docker Desktop이 준비되면 다시 실행해 주세요.' >&2; exit 1
fi
