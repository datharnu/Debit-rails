#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
logs=$(mktemp -d "${TMPDIR:-/tmp}/invoiceflow-done.XXXXXX")
printf 'Verification logs: %s\n' "$logs"
failed=0

check() {
  name=$1
  shift
  printf '\n== %s ==\n' "$name"
  if "$@" >"$logs/$name.log" 2>&1; then
    printf 'PASS %s\n' "$name"
  else
    printf 'FAIL %s\n' "$name"
    failed=1
    case "$name" in
      secret-*) printf 'See the redacted scanner log.\n' ;;
      *) tail -n 15 "$logs/$name.log" ;;
    esac
  fi
}

docs() {
  if grep -Ein '(^|[^[:alnum:]_])(todo|fixme|tbd|placeholder(s)?)([^[:alnum:]_]|$)' README.md JUDGES.md LIMITS.md JUDGE_WALKTHROUGH.md; then
    return 1
  else
    [ "$?" -eq 1 ]
  fi
}

tracked_secrets() {
  mkdir "$logs/tracked"
  git ls-files -z | tar -cf "$logs/tracked.tar" --null -T -
  tar -xf "$logs/tracked.tar" -C "$logs/tracked"
  gitleaks dir --redact=100 --no-banner "$logs/tracked"
}

run_judge_commands() {
  awk '
    $0 == "```sh judge-checks" { blocks++; inside=1; next }
    $0 == "```" && inside { inside=0; next }
    inside && NF { print; commands++ }
    END { if (inside || blocks != 1 || commands == 0) exit 1 }
  ' JUDGES.md > "$logs/judge-commands.sh" || {
    printf 'FAIL judge command block is missing or malformed.\n'
    return 1
  }
  result=0
  n=0
  while IFS= read -r command; do
    n=$((n + 1))
    printf '\nCommand %d: %s\n' "$n" "$command"
    check "judge-$n" sh -eu -c "$command"
    [ "$failed" -eq 0 ] || result=1
  done < "$logs/judge-commands.sh"
  return "$result"
}

export PREPROD_RECEIPTS="${PREPROD_RECEIPTS:-evidence/preprod/receipts.jsonl}"
check submission-docs docs
check secret-history gitleaks git --redact=100 --no-banner .
check secret-tracked tracked_secrets
run_judge_commands || failed=1
printf '\n'
if [ "$failed" -ne 0 ]; then
  printf 'RESULT FAIL. One or more submission requirements were not verified.\n'
  exit 1
fi
printf 'RESULT PASS. All submission requirements verified.\n'
