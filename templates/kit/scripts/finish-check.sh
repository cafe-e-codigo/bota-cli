#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
cd "$ROOT"

MODE="check"
PROFILE="full"
for arg in "$@"; do
  case "$arg" in
    --fix) MODE="fix" ;;
    --quick) PROFILE="quick" ;;
    --full) PROFILE="full" ;;
    *) printf '\n[bota finish] BLOQUEADO: opção desconhecida: %s\n' "$arg" >&2; exit 1 ;;
  esac
done

log() {
  printf '\n[bota finish] %s\n' "$*"
}

block() {
  printf '\n[bota finish] BLOQUEADO: %s\n' "$*" >&2
  exit 1
}

now() {
  date +%s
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

TOTAL_START=$(now)

run_step() {
  label=$1
  shift
  log "$label: $*"
  step_start=$(now)
  if ! "$@"; then
    block "$label falhou"
  fi
  log "$label: concluído em $(( $(now) - step_start ))s"
}

run_in_dir() {
  label=$1
  dir=$2
  shift 2
  log "$label: (cd $dir && $*)"
  step_start=$(now)
  if ! (cd "$ROOT/$dir" && "$@"); then
    block "$label falhou em $dir"
  fi
  log "$label: concluído em $(( $(now) - step_start ))s"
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

changed_files() {
  if ! command -v git >/dev/null 2>&1 || ! git rev-parse --verify HEAD >/dev/null 2>&1; then
    return 1
  fi
  {
    git diff --name-only HEAD 2>/dev/null || true
    git ls-files --others --exclude-standard 2>/dev/null || true
  } | grep -v '^\.bota/tmp/' || true
}

quick_test_targets() {
  changed=$(changed_files) || return 1
  [ -n "$changed" ] || return 1
  dirs=""
  root_changed=0
  old_ifs=$IFS
  IFS='
'
  for file in $changed; do
    case "$file" in
      docs/*|*.md) ;;
      apps/*/*)
        id=${file#apps/}
        id=${id%%/*}
        dirs="$dirs apps/$id"
        ;;
      packages/*/*) root_changed=1 ;;
      *) root_changed=1 ;;
    esac
  done
  IFS=$old_ifs
  [ "$root_changed" = "0" ] || return 1
  [ -n "$dirs" ] || return 1
  printf '%s\n' $dirs | sort -u
}

run_quick_tests() {
  pm=$1
  if targets=$(quick_test_targets); then
    log "perfil quick: testes afetados por diretório"
    ran=0
    for dir in $targets; do
      if [ -f "$dir/package.json" ] && has_pkg_script "$dir/package.json" test; then
        run_in_dir "script test" "$dir" "$pm" run test
        ran=1
      else
        log "script test: sem script em $dir"
      fi
    done
    if [ "$ran" = "1" ]; then
      return
    fi
    log "perfil quick: nenhum app afetado tem script test; usando a suíte do pacote raiz"
  fi
  run_pkg_script_optional "$pm" test
}

tree_hash() {
  if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    if git diff --quiet >/dev/null 2>&1; then
      untracked=$(git ls-files --others --exclude-standard 2>/dev/null | grep -v '^\.bota/tmp/' || true)
      if [ -z "$untracked" ]; then
        git write-tree 2>/dev/null || true
      fi
    fi
  fi
}

cache_file="$ROOT/.bota/tmp/verified-tree-$PROFILE"
if [ "$MODE" != "fix" ]; then
  CACHE_HASH=$(tree_hash)
  if [ -n "$CACHE_HASH" ] && [ -f "$cache_file" ] && [ "$(cat "$cache_file")" = "$CACHE_HASH" ]; then
    log "cache: árvore $CACHE_HASH já verificada em $PROFILE; pulando"
    log "OK — finish check ($PROFILE) reutilizado do cache"
    exit 0
  fi
fi

is_docs_only() {
  changed=$(changed_files) || return 1
  [ -n "$changed" ] || return 1
  non_docs=$(printf '%s\n' "$changed" | grep -v -E '^(docs/|.*\.md$)' || true)
  [ -z "$non_docs" ]
}

DOCS_ONLY=0
if [ "$PROFILE" = "quick" ] && is_docs_only; then
  DOCS_ONLY=1
fi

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

if [ "$DOCS_ONLY" = "1" ]; then
  log "perfil quick: alteração apenas de documentação; pulando checks de código"
else
  if [ -f package.json ]; then
    PM=$(detect_pm)
    if [ -z "$PM" ]; then
      block "package.json presente mas nenhum gerenciador de pacotes foi encontrado"
    fi
    if [ "$PROFILE" = "quick" ]; then
      for script_name in format:check lint typecheck; do
        run_pkg_script_optional "$PM" "$script_name"
      done
      run_quick_tests "$PM"
    else
      for script_name in format:check lint typecheck test build; do
        run_pkg_script_optional "$PM" "$script_name"
      done
    fi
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
    if [ "$PROFILE" = "full" ]; then
      run_step "go build" go build ./...
    fi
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
    if [ "$PROFILE" = "full" ]; then
      run_step "cargo build" cargo build
    fi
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
fi

LOCAL_HOOK="$ROOT/.bota/finish-check.local.sh"
if [ -f "$LOCAL_HOOK" ]; then
  if [ -x "$LOCAL_HOOK" ]; then
    run_step "check local" "$LOCAL_HOOK"
  else
    run_step "check local" sh "$LOCAL_HOOK"
  fi
fi

FINAL_TREE_HASH=$(tree_hash)
if [ -n "$FINAL_TREE_HASH" ]; then
  mkdir -p "$ROOT/.bota/tmp"
  printf '%s\n' "$FINAL_TREE_HASH" > "$cache_file"
fi

log "tempo total: $(( $(now) - TOTAL_START ))s"
if [ "$PROFILE" = "quick" ]; then
  log "OK — finish check quick passou"
else
  log "OK — finish check completo passou"
fi
