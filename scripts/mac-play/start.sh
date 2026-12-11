#!/bin/bash
set -euo pipefail
umask 077
bundle="$(cd "$(dirname "$0")" && pwd)"
repo="$(git -C "$bundle" rev-parse --show-toplevel)"
state="${VICA_QA44_DATA_DIR:-$HOME/Library/Application Support/VICA-QA-44}"
case "$state" in /*) ;; *) echo "전용 데이터 폴더에는 절대 경로가 필요합니다." >&2; exit 1;; esac
. "$bundle/docker.sh"
mkdir -p "$state"; chmod 700 "$state"
. "$bundle/instance.sh"
exec 9>>"$state/launch.lock"
if ! try_install_lock; then
  if [ -s "$state/owner-ready" ]; then
    echo "이 설치에서 실행 중인 게임 주소 — $(cat "$state/owner-ready")"
  else
    echo '게임을 준비하고 있습니다. 처음 실행한 터미널에 게임 주소가 표시됩니다.'
  fi
  exit 0
fi
rm -f "$state/owner-ready" "$state/phone-link"
if previous="$(legacy_runner)"; then
  echo '같은 저장 폴더를 쓰는 이전 체험판을 종료하고 새 버전을 시작합니다.'
  parent="$(ps -p "$previous" -o ppid= | tr -d ' ')" || parent=""
  case "$(ps -p "${parent:-0}" -o command= 2>/dev/null)" in
    *scripts/mac-play/start.sh*) previous="$parent" ;;
  esac
  touch "$state/stop-request"
  for ((i=0; i<60; i++)); do
    kill -0 "$previous" 2>/dev/null || break
    sleep 1
  done
  if kill -0 "$previous" 2>/dev/null; then
    echo '이전 체험판을 실행한 터미널에서 Control-C를 누른 뒤 다시 실행해 주세요.' >&2
    exit 1
  fi
fi
rm -f "$state/stop-request"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || ! command -v npm >/dev/null; then
  if [ "$(uname -s)" != Darwin ]; then echo 'Node.js 24 이상이 필요합니다.' >&2; exit 1; fi
  case "$(uname -m)" in
    arm64) arch=arm64; sha=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd ;;
    x86_64) arch=x64; sha=977614af0504c81045e7fd85596dbca0e5f951b96681516dadafedcca8c447f7 ;;
    *) echo '지원하지 않는 CPU입니다.' >&2; exit 1 ;;
  esac
  if [ ! -x "$state/node/bin/node" ]; then
    tmp="$(mktemp -d "$state/node-install.XXXXXX")"
    curl -fLsS --retry 3 "https://nodejs.org/dist/v24.22.3/node-v24.22.3-darwin-$arch.tar.gz" -o "$tmp/node.tgz"
    (cd "$tmp" && echo "$sha  node.tgz" | shasum -a 256 -c -)
    tar -xzf "$tmp/node.tgz" -C "$tmp"
    mv "$tmp/node-v24.22.3-darwin-$arch" "$state/node"
    rm "$tmp/node.tgz"; rmdir "$tmp"
  fi
  export PATH="$state/node/bin:$PATH"
fi
# Leave existing installations in place. The new client shares only the
# installation's synthetic credentials and Docker volume with the older one.
revision="$(git -C "$repo" rev-parse HEAD)"
active="$state/source"
if [ -d "$active" ] && [ ! -f "$active/.revision-$revision" ]; then
  active="$state/source-$revision"
fi
if [ ! -d "$active" ]; then
  stage="$(mktemp -d "$state/source-install.XXXXXX")"
  git -C "$repo" archive "$revision" | tar -x -C "$stage"
  if [ "$active" != "$state/source" ]; then
    if [ ! -d "$state/source/backend/local" ]; then
      echo '기존 설치 위치를 확인할 수 없습니다.' >&2; exit 1
    fi
    mkdir -p "$state/source/backend/.local"
    ln -s "$state/source/backend/.local" "$stage/backend/.local"
  fi
  touch "$stage/.revision-$revision"
  mv "$stage" "$active"
fi
cd "$active"
export NEXT_TELEMETRY_DISABLED=1
export VICA_O2O_PREVIEW=1
export npm_config_cache="$state/npm-cache"
if [ ! -f .local06-build-ready ]; then
  echo '처음 한 번 게임을 준비합니다. 인터넷 연결이 필요합니다.'
  npm ci --no-audit --no-fund
  (cd backend && npm ci --no-audit --no-fund)
  NEXT_PUBLIC_LOCAL_O2O_PREVIEW=1 NEXT_PUBLIC_LOCAL_HOME_PREVIEW=1 NEXT_PUBLIC_API_BASE_URL=/owner-api NEXT_PUBLIC_SUPABASE_ANON_KEY='' NEXT_PUBLIC_SUPABASE_URL='' npm run build
  touch .local06-build-ready
fi
node "$active/scripts/mac-play/prepare.mjs" "$repo" "$revision"
cd backend
if [ -f "$state/stop-request" ]; then exit 0; fi
cleanup(){ rm -f "$state/owner-ready" "$state/phone-link"; node local/dev.mjs stop >/dev/null 2>&1 || true; }
trap cleanup EXIT
echo '‘현실 미션 체험판 준비 완료’ 옆에 표시되는 주소를 Chrome에서 여세요. 종료는 Control-C입니다.'
node local/dev.mjs start &
runner=$!
trap 'kill -TERM "$runner" 2>/dev/null || true; wait "$runner" || true; exit 0' INT TERM HUP
wait "$runner"
