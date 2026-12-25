#!/bin/sh
set -eu

MSG_FILE=${1:-}
if [ -z "$MSG_FILE" ] || [ ! -f "$MSG_FILE" ]; then
  printf '[bota commit] BLOQUEADO: arquivo de mensagem de commit ausente\n' >&2
  exit 1
fi

subject=$(grep -v '^#' "$MSG_FILE" | sed '/^[[:space:]]*$/d' | head -n 1 || true)
if [ -z "$subject" ]; then
  printf '[bota commit] BLOQUEADO: mensagem de commit vazia\n' >&2
  exit 1
fi

case "$subject" in
  'Merge branch '*|'Merge pull request '*|'Merge remote-tracking branch '*)
    ;;
  *)
    if ! printf '%s\n' "$subject" | grep -Eq '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._/-]+\))?!?: .+'; then
      printf '[bota commit] BLOQUEADO: use Conventional Commits (ex.: feat(api): resumo)\n' >&2
      printf '[bota commit] Assunto recebido: %s\n' "$subject" >&2
      exit 1
    fi
    ;;
esac

if grep -Eiq '^[[:space:]]*co-authored-by:[[:space:]]*' "$MSG_FILE"; then
  printf '[bota commit] BLOQUEADO: commits não podem conter trailer Co-Authored-By\n' >&2
  exit 1
fi

exit 0
