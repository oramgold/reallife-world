#!/bin/bash
set -euo pipefail
umask 077
bundle="$(cd "$(dirname "$0")" && pwd)"
state="${VICA_QA44_DATA_DIR:-$HOME/Library/Application Support/VICA-QA-44}"
if [ ! -d "$state" ]; then echo '실행 기록이 없습니다.'; exit 0; fi
. "$bundle/docker.sh"
touch "$state/stop-request"
. "$bundle/instance.sh"
exec 9>>"$state/launch.lock"
for ((i=0; i<60; i++)); do
  if try_install_lock; then break; fi
  sleep 1
done
if ! try_install_lock; then
  echo '종료 요청을 전달했습니다. 실행 중인 터미널에서 종료 중입니다.'
  exit 0
fi
if previous="$(legacy_runner)"; then
  for ((i=0; i<20; i++)); do
    kill -0 "$previous" 2>/dev/null || break
    sleep 1
  done
fi
if [ ! -f "$state/compose-project" ]; then exit 0; fi
project="$(cat "$state/compose-project")"
[[ "$project" =~ ^vica-qa44-[a-f0-9]{12}$ ]] || exit 1
for id in $(docker ps --filter "label=com.docker.compose.project=$project" --format '{{.ID}}'); do
  docker stop "$id" >/dev/null
done
echo '이 설치의 로컬 테스트를 종료했습니다. 저장한 집은 그대로 있습니다.'
