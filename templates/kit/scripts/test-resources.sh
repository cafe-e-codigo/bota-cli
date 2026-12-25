#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
cd "$ROOT"

MANIFEST="$ROOT/.bota/tmp/test-resources.tsv"
TAB=$(printf '\t')

info() {
  printf '[test-resources] %s\n' "$*"
}

warn() {
  printf '[test-resources] aviso: %s\n' "$*" >&2
}

usage() {
  cat <<'EOF'
Uso: test-resources.sh <comando> [argumentos]

Comandos:
  register-process <pid> [rotulo] [porta]
  register-port <porta> [rotulo]
  register-file <caminho> [rotulo]
  register-dir <caminho> [rotulo]
  register-container <id|nome> [rotulo]
  register-volume <nome> [rotulo]
  register-network <nome> [rotulo]
  cleanup

O manifesto fica em .bota/tmp/test-resources.tsv e é consumido pelo finish-check.
Somente recursos registrados explicitamente são encerrados/removidos.
EOF
}

clean_field() {
  printf '%s' "${1:-}" | tr '\t\n\r' '   '
}

ensure_manifest() {
  mkdir -p "${MANIFEST%/*}"
  touch "$MANIFEST"
}

append_entry() {
  local kind id identity meta label
  kind=$(clean_field "$1")
  id=$(clean_field "$2")
  identity=$(clean_field "$3")
  meta=$(clean_field "$4")
  label=$(clean_field "$5")
  ensure_manifest
  printf '%s\t%s\t%s\t%s\t%s\n' "$kind" "$id" "$identity" "$meta" "$label" >> "$MANIFEST"
}

is_pid() {
  case "${1:-}" in
    ''|*[!0-9]*) return 1 ;;
    *) return 0 ;;
  esac
}

process_state() {
  local pid="$1"
  if [ -r "/proc/$pid/stat" ]; then
    sed 's/.*) //' "/proc/$pid/stat" 2>/dev/null | awk '{print $1}'
  else
    ps -o stat= -p "$pid" 2>/dev/null | tr -d ' '
  fi
}

process_identity() {
  local pid="$1"
  if [ -r "/proc/$pid/stat" ]; then
    sed 's/.*) //' "/proc/$pid/stat" 2>/dev/null | awk '{print $20}'
  else
    ps -p "$pid" -o lstart= 2>/dev/null | tr -s ' ' '_' | sed 's/^_//;s/_$//'
  fi
}

process_alive() {
  local pid="$1" state
  if ! kill -0 "$pid" 2>/dev/null; then
    return 1
  fi
  state=$(process_state "$pid")
  case "$state" in
    ''|Z*) return 1 ;;
  esac
  return 0
}

descendants_of() {
  local parent="$1" child
  for child in $(ps -eo pid=,ppid= 2>/dev/null | awk -v p="$parent" '$2 == p {print $1}'); do
    descendants_of "$child"
    printf '%s\n' "$child"
  done
}

find_pid_for_port() {
  local port="$1" pid=""
  if command -v ss >/dev/null 2>&1; then
    pid=$(ss -ltnp "sport = :$port" 2>/dev/null | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | head -n 1)
  fi
  if [ -z "$pid" ] && command -v lsof >/dev/null 2>&1; then
    pid=$(lsof -nP -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -n 1)
  fi
  if [ -n "$pid" ]; then
    printf '%s\n' "$pid"
  fi
}

resolve_path() {
  local raw="$1" candidate
  case "$raw" in
    /*) candidate="$raw" ;;
    *) candidate="$ROOT/$raw" ;;
  esac
  if command -v realpath >/dev/null 2>&1; then
    if ! realpath -m -s -- "$candidate" 2>/dev/null; then
      return 1
    fi
    return 0
  fi
  case "$candidate" in
    */../*|*/..|../*|..) return 1 ;;
  esac
  printf '%s\n' "$candidate"
}

is_safe_path() {
  local target="$1" tmp
  tmp=${TMPDIR:-/tmp}
  tmp=${tmp%/}
  case "$target" in
    ''|'/'|'.'|'..'|'/tmp'|"$tmp"|"$ROOT"|"$ROOT/.bota"|"$ROOT/.bota/tmp"|"${HOME:-/}")
      return 1
      ;;
  esac
  case "$target" in
    "$ROOT"/*) return 0 ;;
  esac
  case "$target" in
    "$tmp"/*|'/tmp'/*) return 0 ;;
  esac
  return 1
}

cleanup_process() {
  local pid="$1" identity="$2" port="$3" label="$4"
  local current descendants target i remaining
  if ! process_alive "$pid"; then
    info "já encerrado: processo pid=$pid ($label)"
    return 0
  fi
  current=$(process_identity "$pid")
  if [ -n "$identity" ] && [ "$identity" != "-" ] && [ "$current" != "$identity" ]; then
    info "ignorado: pid=$pid foi reutilizado ($label)"
    return 0
  fi
  info "encerrando processo pid=$pid ($label)"
  descendants=$(descendants_of "$pid" | tr '\n' ' ')
  for target in $descendants; do
    kill -s TERM "$target" 2>/dev/null || true
  done
  kill -s TERM "$pid" 2>/dev/null || true
  i=0
  while process_alive "$pid" && [ "$i" -lt 50 ]; do
    sleep 0.1
    i=$((i + 1))
  done
  if process_alive "$pid"; then
    warn "processo pid=$pid não encerrou com TERM; enviando KILL"
    descendants=$(descendants_of "$pid" | tr '\n' ' ')
    for target in $descendants; do
      kill -s KILL "$target" 2>/dev/null || true
    done
    kill -s KILL "$pid" 2>/dev/null || true
    i=0
    while process_alive "$pid" && [ "$i" -lt 20 ]; do
      sleep 0.1
      i=$((i + 1))
    done
  fi
  if process_alive "$pid"; then
    warn "falha ao encerrar processo pid=$pid ($label)"
    return 1
  fi
  info "limpo: processo pid=$pid ($label)"
  if [ "$port" != "-" ] && [ -n "$port" ]; then
    remaining=$(find_pid_for_port "$port")
    if [ -n "$remaining" ]; then
      warn "porta $port ainda em uso pelo pid=$remaining; não encerrado por não estar no manifesto"
    fi
  fi
  return 0
}

cleanup_path() {
  local kind="$1" target="$2" label="$3"
  if [ -z "$target" ] || ! is_safe_path "$target"; then
    warn "caminho recusado no manifesto: $target ($label)"
    return 1
  fi
  if [ ! -e "$target" ] && [ ! -L "$target" ]; then
    info "já removido: $kind $target ($label)"
    return 0
  fi
  info "removendo $kind: $target ($label)"
  if rm -rf -- "$target" && [ ! -e "$target" ] && [ ! -L "$target" ]; then
    info "limpo: $kind $target ($label)"
    return 0
  fi
  warn "falha ao remover $kind $target ($label)"
  return 1
}

cleanup_docker() {
  local kind="$1" id="$2" label="$3"
  if ! command -v docker >/dev/null 2>&1; then
    warn "docker indisponível para limpar $kind $id ($label)"
    return 1
  fi
  if ! docker info >/dev/null 2>&1; then
    warn "daemon Docker indisponível para limpar $kind $id ($label)"
    return 1
  fi
  case "$kind" in
    docker-container)
      if ! docker container inspect "$id" >/dev/null 2>&1; then
        info "já removido: contêiner $id ($label)"
        return 0
      fi
      info "removendo contêiner: $id ($label)"
      if docker rm -f -- "$id" >/dev/null 2>&1; then
        info "limpo: contêiner $id ($label)"
        return 0
      fi
      ;;
    docker-volume)
      if ! docker volume inspect "$id" >/dev/null 2>&1; then
        info "já removido: volume $id ($label)"
        return 0
      fi
      info "removendo volume: $id ($label)"
      if docker volume rm -f -- "$id" >/dev/null 2>&1 || docker volume rm -- "$id" >/dev/null 2>&1; then
        info "limpo: volume $id ($label)"
        return 0
      fi
      ;;
    docker-network)
      if ! docker network inspect "$id" >/dev/null 2>&1; then
        info "já removido: rede $id ($label)"
        return 0
      fi
      info "removendo rede: $id ($label)"
      if docker network rm -- "$id" >/dev/null 2>&1; then
        info "limpo: rede $id ($label)"
        return 0
      fi
      ;;
    *)
      warn "tipo Docker desconhecido: $kind"
      return 1
      ;;
  esac
  warn "falha ao remover $kind $id ($label)"
  return 1
}

cleanup_all() {
  if [ ! -f "$MANIFEST" ]; then
    return 0
  fi
  local next="$ROOT/.bota/tmp/test-resources.next.$$"
  local failed=0 kind id identity meta label
  mkdir -p "${MANIFEST%/*}"
  : > "$next"

  while IFS="$TAB" read -r kind id identity meta label || [ -n "${kind:-}" ]; do
    [ -n "${kind:-}" ] || continue
    identity=${identity:--}
    meta=${meta:--}
    label=${label:-$kind}
    case "$kind" in
      process)
        if ! cleanup_process "$id" "$identity" "$meta" "$label"; then
          failed=$((failed + 1))
          printf '%s\t%s\t%s\t%s\t%s\n' "$kind" "$id" "$identity" "$meta" "$label" >> "$next"
        fi
        ;;
      docker-container)
        if ! cleanup_docker "$kind" "$id" "$label"; then
          failed=$((failed + 1))
          printf '%s\t%s\t%s\t%s\t%s\n' "$kind" "$id" "$identity" "$meta" "$label" >> "$next"
        fi
        ;;
      *) : ;;
    esac
  done < "$MANIFEST"

  while IFS="$TAB" read -r kind id identity meta label || [ -n "${kind:-}" ]; do
    [ -n "${kind:-}" ] || continue
    identity=${identity:--}
    meta=${meta:--}
    label=${label:-$kind}
    case "$kind" in
      process|docker-container) : ;;
      docker-volume|docker-network)
        if ! cleanup_docker "$kind" "$id" "$label"; then
          failed=$((failed + 1))
          printf '%s\t%s\t%s\t%s\t%s\n' "$kind" "$id" "$identity" "$meta" "$label" >> "$next"
        fi
        ;;
      file|dir)
        if ! cleanup_path "$kind" "$id" "$label"; then
          failed=$((failed + 1))
          printf '%s\t%s\t%s\t%s\t%s\n' "$kind" "$id" "$identity" "$meta" "$label" >> "$next"
        fi
        ;;
      *)
        warn "tipo desconhecido no manifesto: $kind"
        failed=$((failed + 1))
        printf '%s\t%s\t%s\t%s\t%s\n' "$kind" "$id" "$identity" "$meta" "$label" >> "$next"
        ;;
    esac
  done < "$MANIFEST"

  if [ "$failed" -eq 0 ]; then
    rm -f -- "$MANIFEST" "$next"
    return 0
  fi
  mv -- "$next" "$MANIFEST"
  warn "$failed recurso(s) de teste ainda pendente(s); veja as mensagens acima"
  return 1
}

cmd=${1:-}
if [ -z "$cmd" ]; then
  usage >&2
  exit 1
fi
shift

case "$cmd" in
  -h|--help|help)
    usage
    ;;
  register-process)
    pid=${1:-}
    label=${2:-process}
    port=${3:-}
    [ -n "$port" ] || port=-
    if ! is_pid "$pid"; then
      warn "informe um PID numérico"
      exit 1
    fi
    case "$port" in
      -|*[!0-9]*)
        if [ "$port" != "-" ]; then
          warn "porta inválida: $port"
          exit 1
        fi
        ;;
    esac
    if ! kill -0 "$pid" 2>/dev/null; then
      warn "PID $pid não está ativo"
      exit 1
    fi
    identity=$(process_identity "$pid")
    if [ -z "$identity" ]; then
      warn "não foi possível identificar o processo PID $pid"
      exit 1
    fi
    append_entry process "$pid" "$identity" "$port" "$label"
    info "registrado: processo pid=$pid porta=$port ($(clean_field "$label"))"
    ;;
  register-port)
    port=${1:-}
    label=${2:-port}
    if ! is_pid "$port"; then
      warn "informe uma porta numérica"
      exit 1
    fi
    pid=$(find_pid_for_port "$port")
    if [ -z "$pid" ]; then
      warn "nenhum processo escutando na porta $port"
      exit 1
    fi
    identity=$(process_identity "$pid")
    if [ -z "$identity" ]; then
      warn "não foi possível identificar o processo PID $pid da porta $port"
      exit 1
    fi
    append_entry process "$pid" "$identity" "$port" "$label"
    info "registrado: processo pid=$pid porta=$port ($(clean_field "$label"))"
    ;;
  register-file|register-dir)
    kind=${cmd#register-}
    raw=${1:-}
    label=${2:-$kind}
    if [ -z "$raw" ]; then
      warn "informe o caminho"
      exit 1
    fi
    path=$(resolve_path "$raw") || { warn "não foi possível normalizar o caminho: $raw"; exit 1; }
    if ! is_safe_path "$path"; then
      warn "caminho recusado (fora do projeto/tmp ou protegido): $path"
      exit 1
    fi
    append_entry "$kind" "$path" - - "$label"
    info "registrado: $kind $path ($(clean_field "$label"))"
    ;;
  register-container|register-volume|register-network)
    kind=${cmd#register-}
    id=${1:-}
    label=${2:-$kind}
    if [ -z "$id" ]; then
      warn "informe o id/nome do recurso Docker"
      exit 1
    fi
    append_entry "docker-$kind" "$id" - - "$label"
    info "registrado: docker-$kind $id ($(clean_field "$label"))"
    ;;
  cleanup)
    cleanup_all
    ;;
  *)
    warn "comando desconhecido: $cmd"
    usage >&2
    exit 1
    ;;
esac
