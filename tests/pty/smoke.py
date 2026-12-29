#!/usr/bin/env python3
"""Smoke tests PTY do wizard do BOTA. Necessário Python 3 e Node."""
import os
import pty
import select
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CLI = os.path.join(ROOT, "dist", "src", "cli.js")


def run_case(name, args, steps, checks, forbidden=(), timeout=30):
    cwd = tempfile.mkdtemp(prefix="bota-pty-")
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(cwd)
        os.environ["TERM"] = "xterm-256color"
        os.environ.pop("NO_COLOR", None)
        os.execvp("node", ["node", CLI, "new", *args])

    data = b""
    idx = 0
    timed_out = False
    exited = False
    eof = False
    status = 1
    deadline = time.time() + timeout
    try:
        while time.time() < deadline:
            ready, _, _ = select.select([fd], [], [], 0.1)
            if ready:
                try:
                    chunk = os.read(fd, 65536)
                except OSError:
                    eof = True
                    break
                if not chunk:
                    eof = True
                    break
                data += chunk
                while idx < len(steps) and steps[idx][0].encode() in data:
                    time.sleep(0.04)
                    os.write(fd, steps[idx][1])
                    idx += 1
            done, exit_status = os.waitpid(pid, os.WNOHANG)
            if done:
                exited = True
                status = exit_status
                break
        if not exited:
            grace_deadline = time.time() + (1.0 if eof else 0.0)
            while time.time() < grace_deadline:
                done, exit_status = os.waitpid(pid, os.WNOHANG)
                if done:
                    exited = True
                    status = exit_status
                    break
                time.sleep(0.05)
        if not exited:
            timed_out = True
            try:
                os.kill(pid, 9)
            except OSError:
                pass
            _, _ = os.waitpid(pid, 0)
            status = 1
    finally:
        try:
            os.close(fd)
        except OSError:
            pass

    text = data.decode("utf-8", "replace")
    code = os.waitstatus_to_exitcode(status)
    missing = [check for check in checks if check not in text]
    bad = [check for check in forbidden if check in text]
    leftovers = [entry for entry in os.listdir(cwd) if entry != ""]
    ok = idx == len(steps) and code == 0 and not missing and not bad and not leftovers
    print(f"=== {name}: steps={idx}/{len(steps)} exit={code} {'PASS' if ok else 'FAIL'}{' TIMEOUT' if timed_out else ''}")
    if timed_out:
        print("  timeout:", timeout)
    if missing:
        print("  missing:", missing)
    if bad:
        print("  forbidden:", bad)
    if leftovers:
        print("  files:", leftovers)
    if not ok:
        print(text[-4000:])
    return ok


def main():
    web_steps = [
        ("Nome do projeto", b"pty-web\r"),
        ("Descrição em uma linha", b"\r"),
        ("Idioma dos nomes internos (código)", b"\r"),
        ("Idioma do contrato externo (rotas, JSON, UI)", b"\r"),
        ("Sistema de referência/paridade", b"\r"),
        ("Documento que manda em conflito de paridade", b"\r"),
        ("Estrutura do projeto", b"\x1b[B\r"),
        ("Stack (linguagem + framework)", b"\x1b[B\r"),
        ("Arquitetura", b"\r"),
        ("Estilização", b"\r"),
        ("Extras", b"\r"),
        ("Harnesses (harness de agente a configurar)", b"\x1b[B \r"),
        ("Inicializar git?", b"\r"),
        ("Executar instalação e criar o projeto?", b"\r"),
    ]
    web_ok = run_case(
        "interativo web + dry-run + seta para Vue",
        ["--dry-run"],
        web_steps,
        checks=[
            "BOTA",
            "TypeScript + Node · Vue + Vite",
            "banco:       nenhum",
            "arquitetura: Clean Architecture + Hexagonal",
            "estilização: Tailwind CSS",
            "extras:      Docker (Dockerfile + docker-compose), CI (GitHub Actions)",
            "harnesses:   opencode, claude-code",
            "pnpm create vite@latest pty-web --template vue-ts",
            "pnpm add tailwindcss @tailwindcss/vite",
            "Dry-run: nenhum comando foi executado",
        ],
    )

    plain_steps = [
        ("Nome do projeto", b"pty-cancel\r"),
        ("Descrição em uma linha", b"\r"),
        ("Idioma dos nomes internos (código)", b"\r"),
        ("Idioma do contrato externo (rotas, JSON, UI)", b"\r"),
        ("Sistema de referência/paridade", b"\r"),
        ("Documento que manda em conflito de paridade", b"\r"),
        ("Estrutura do projeto", b"\r"),
        ("Stack (linguagem + framework)", b"\r"),
        ("Banco de dados", b"\r"),
        ("Arquitetura", b"\r"),
        ("Extras", b"\r"),
        ("Harnesses (harness de agente a configurar)", b"\r"),
        ("Inicializar git?", b"\r"),
        ("Executar instalação e criar o projeto?", b"\x1b[B\r"),
    ]
    plain_ok = run_case(
        "interativo API + --plain + cancelar",
        ["--plain"],
        plain_steps,
        checks=[
            "BOTA",
            "> (*) Backend (API)",
            "> (*) NestJS",
            "> [x] OpenCode",
            "Cancelado. Nada foi criado.",
        ],
        forbidden=("●", "❯", "✓", "◇", "\x1b[36m"),
    )

    return 0 if web_ok and plain_ok else 1


if __name__ == "__main__":
    sys.exit(main())
