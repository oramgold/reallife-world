# The shell keeps fd 9 open through startup, play, and Compose cleanup.
# Both macOS and Linux release this advisory lock when the launcher exits.
try_install_lock() {
  perl -MFcntl=:flock -e 'open(my $fd, ">&=9") or die $!; flock($fd, LOCK_EX | LOCK_NB) or exit 1'
}

# Older releases do not hold the lock. Match their runner by command AND
# working directory, since independent installations use the same command.
legacy_runner() {
  local dir pid cmd
  for dir in "$state/source/backend" "$state"/source-*/backend; do
    [ -d "$dir" ] || continue
    for pid in $(lsof -a -d cwd -t "$dir" 2>/dev/null); do
      cmd="$(ps -p "$pid" -o command= 2>/dev/null)" || continue
      case "$cmd" in
        *"node local/dev.mjs start") echo "$pid"; return 0 ;;
      esac
    done
  done
  return 1
}
