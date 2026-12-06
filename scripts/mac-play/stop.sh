#!/bin/bash
set -euo pipefail
umask 077
bundle="$(cd "$(dirname "$0")" && pwd)"
state="${VICA_LOCAL_DATA_DIR:-$HOME/Library/Application Support/VICA-Integrated-Preview-01}"
if [ ! -f "$state/compose-project" ]; then echo '실행 기록이 없습니다.'; exit 0; fi
. "$bundle/docker.sh"
project="$(cat "$state/compose-project")"
[[ "$project" =~ ^vica-home-local06-[a-f0-9]{12}$ ]] || exit 1
touch "$state/stop-request"
for ((i=0; i<20; i++)); do
  if ! curl -fsS --max-time 1 http://127.0.0.1:46270/ >/dev/null 2>&1; then break; fi
  sleep 1
done
for id in $(docker ps --filter "label=com.docker.compose.project=$project" --format '{{.ID}}'); do
  docker stop "$id" >/dev/null
done
echo '이 설치의 로컬 테스트를 종료했습니다. 저장한 집은 그대로 있습니다.'
