#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
cd "$ROOT"

MODE="check"
if [ "${1:-}" = "--fix" ]; then
  MODE="fix"
fi

log() {
  printf '\n[bota finish] %s\n' "$*"
}

block() {
  printf '\n[bota finish] BLOQUEADO: %s\n' "$*" >&2
  exit 1
}

cleanup_registered_resources() {
  rc=$?
  trap - EXIT
  cleanup_script="$ROOT/.bota/kit/scripts/test-resources.sh"
  if [ -f "$cleanup_script" ] && [ -f "$ROOT/.bota/tmp/test-resources.tsv" ]; then
    log "limpeza de recursos de teste"
    if ! sh "$cleanup_script" cleanup; then
      log "AVISO: recursos de teste ainda pendentes; veja as mensagens de limpeza acima"
    fi
  fi
  exit "$rc"
}
trap cleanup_registered_resources EXIT

run_step() {
  label=$1
  shift
  log "$label: $*"
  if ! "$@"; then
    block "$label falhou"
  fi
}

run_in_dir() {
  label=$1
  dir=$2
  shift 2
  log "$label: (cd $dir && $*)"
  if ! (cd "$ROOT/$dir" && "$@"); then
    block "$label falhou em $dir"
  fi
}

has_pkg_script() {
  pkg_file=$1
  script_name=$2
  if [ ! -f "$pkg_file" ]; then
    return 1
  fi
  if command -v node >/dev/null 2>&1; then
    node -e "const fs=require('fs');let p={};try{p=JSON.parse(fs.readFileSync(process.argv[1],'utf8'))}catch{process.exit(1)};process.exit(p.scripts&&Object.prototype.hasOwnProperty.call(p.scripts,process.argv[2])?0:1)" "$pkg_file" "$script_name"
  else
    grep -q "\"$script_name\"[[:space:]]*:" "$pkg_file"
  fi
}

detect_pm() {
  if [ -f pnpm-lock.yaml ] || [ -f pnpm-workspace.yaml ] || grep -q '"packageManager"[[:space:]]*:[[:space:]]*"pnpm@' package.json 2>/dev/null; then
    if command -v pnpm >/dev/null 2>&1; then
      printf 'pnpm'
      return
    fi
  fi
  if [ -f yarn.lock ] && command -v yarn >/dev/null 2>&1; then
    printf 'yarn'
    return
  fi
  if command -v npm >/dev/null 2>&1; then
    printf 'npm'
  fi
}

run_pkg_script_optional() {
  pm=$1
  script_name=$2
  if [ -f package.json ] && has_pkg_script package.json "$script_name"; then
    run_step "script $script_name" "$pm" run "$script_name"
    return
  fi
  for dir in apps/* packages/*; do
    if [ -f "$dir/package.json" ] && has_pkg_script "$dir/package.json" "$script_name"; then
      run_in_dir "script $script_name" "$dir" "$pm" run "$script_name"
    fi
  done
}

BOTA_BIN=${BOTA_BIN:-bota}
if ! command -v "$BOTA_BIN" >/dev/null 2>&1 && [ ! -x "$BOTA_BIN" ]; then
  block "BOTA CLI não encontrado. Instale bota-cli ou defina BOTA_BIN=/caminho/do/bota"
fi

if [ "$MODE" = "fix" ]; then
  run_step "doctor --fix" "$BOTA_BIN" doctor "$ROOT" --fix

  if [ -f package.json ]; then
    PM=$(detect_pm)
    if [ -n "$PM" ]; then
      for script_name in format lint:fix fix; do
        run_pkg_script_optional "$PM" "$script_name"
      done
    fi
  fi

  if [ -f go.mod ] && command -v gofmt >/dev/null 2>&1; then
    go_files=$(find . -name '*.go' -not -path './vendor/*' -not -path './.git/*')
    if [ -n "$go_files" ]; then
      log "gofmt -w"
      if ! gofmt -w $go_files; then
        block "gofmt -w falhou"
      fi
    fi
  fi

  if [ -f Cargo.toml ] && command -v cargo >/dev/null 2>&1 && cargo fmt --version >/dev/null 2>&1; then
    run_step "cargo fmt" cargo fmt
  fi

  if [ -f pyproject.toml ] && command -v uv >/dev/null 2>&1 && grep -q 'ruff' pyproject.toml; then
    run_step "ruff --fix" uv run ruff check . --fix
  fi
fi

run_step "doctor" "$BOTA_BIN" doctor "$ROOT"

if [ -f package.json ]; then
  PM=$(detect_pm)
  if [ -z "$PM" ]; then
    block "package.json presente mas nenhum gerenciador de pacotes foi encontrado"
  fi
  for script_name in format:check lint typecheck test build; do
    run_pkg_script_optional "$PM" "$script_name"
  done
fi

if [ -f go.mod ]; then
  if ! command -v go >/dev/null 2>&1; then
    block "go.mod presente mas go não está instalado"
  fi
  if command -v gofmt >/dev/null 2>&1; then
    go_files=$(find . -name '*.go' -not -path './vendor/*' -not -path './.git/*')
    if [ -n "$go_files" ]; then
      unformatted=$(gofmt -l $go_files)
      if [ -n "$unformatted" ]; then
        block "arquivos Go fora do padrão gofmt: $unformatted"
      fi
    fi
  fi
  run_step "go vet" go vet ./...
  run_step "go test" go test ./...
  run_step "go build" go build ./...
fi

if [ -f Cargo.toml ]; then
  if ! command -v cargo >/dev/null 2>&1; then
    block "Cargo.toml presente mas cargo não está instalado"
  fi
  if cargo fmt --version >/dev/null 2>&1; then
    run_step "cargo fmt --check" cargo fmt -- --check
  fi
  if cargo clippy --version >/dev/null 2>&1; then
    run_step "cargo clippy" cargo clippy --all-targets -- -D warnings
  fi
  run_step "cargo test" cargo test
  run_step "cargo build" cargo build
fi

if [ -f pyproject.toml ]; then
  if command -v uv >/dev/null 2>&1; then
    if grep -q 'ruff' pyproject.toml; then
      run_step "ruff check" uv run ruff check .
    fi
    if [ -f manage.py ]; then
      run_step "django check" uv run python manage.py check
    elif [ -f main.py ] && grep -q -i 'fastapi' pyproject.toml; then
      run_step "fastapi import" uv run python -c "import main"
    fi
    if grep -q 'pytest' pyproject.toml; then
      test_files=$(find . -path './.venv' -prune -o \( -name 'test_*.py' -o -name '*_test.py' \) -print)
      if [ -n "$test_files" ]; then
        run_step "pytest" uv run pytest
      fi
    fi
  fi
fi

if [ -f composer.json ] && command -v composer >/dev/null 2>&1; then
  run_step "composer validate" composer validate --no-check-publish
fi
if [ -f artisan ] && command -v php >/dev/null 2>&1; then
  run_step "artisan test" php artisan test
fi
if [ -x vendor/bin/phpunit ]; then
  run_step "phpunit" ./vendor/bin/phpunit
fi
if [ -f bin/phpunit ] && command -v php >/dev/null 2>&1; then
  run_step "phpunit" php bin/phpunit
fi

LOCAL_HOOK="$ROOT/.bota/finish-check.local.sh"
if [ -f "$LOCAL_HOOK" ]; then
  if [ -x "$LOCAL_HOOK" ]; then
    run_step "check local" "$LOCAL_HOOK"
  else
    run_step "check local" sh "$LOCAL_HOOK"
  fi
fi

log "OK — finish check completo passou"
