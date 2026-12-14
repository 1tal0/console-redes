#!/usr/bin/env python3
"""Atribui as caixas do laboratório aos dois usuários aprovados, pela API HTTPS."""
import argparse
import getpass
import json
import ssl
import sys
from urllib import error, request
from urllib.parse import urlsplit

CAIXAS = {"aluno@empresa.test", "suporte@empresa.test"}
ALVOS = {"admin": "admin", "operador": "operador"}


class ErroDeAtribuicao(Exception):
    """Diagnóstico próprio que pode ser apresentado ao operador."""


class SemRedirecionamento(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--origem", default="https://console.empresa.test:3443")
    cli.add_argument("--ca", help="PEM da CA do laboratório, se ainda não integrada à confiança do sistema")
    cli.add_argument("--verificar", action="store_true", help="somente conferir o estado")
    cli.add_argument("--sessao-stdin", action="store_true", help="ler token de sessão administrativa existente de um pipe privado")
    args = cli.parse_args()
    origin = urlsplit(args.origem)
    if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or origin.path not in ("", "/") or origin.query or origin.fragment:
        cli.error("Informe somente uma origem HTTPS.")
    ctx = ssl.create_default_context(cafile=args.ca)
    client = request.build_opener(SemRedirecionamento(), request.HTTPSHandler(context=ctx))
    token = None

    def api(method, endpoint, body=None):
        headers = {"Content-Type": "application/json", "X-Session-Activity": "1"}
        if token:
            headers["Authorization"] = "Bearer " + token
        req = request.Request(args.origem.rstrip("/") + "/api/" + endpoint, method=method,
                              data=json.dumps(body).encode() if body is not None else None,
                              headers=headers)
        with client.open(req, timeout=30) as response:
            raw = response.read()
            return json.loads(raw) if raw else None

    def targets():
        result = api("GET", "users")
        if not CAIXAS.issubset(result.get("mailboxOptions", [])):
            raise ErroDeAtribuicao("O catálogo da API ainda não oferece as duas caixas.")
        rows = {row["username"]: row for row in result["users"] if row["username"] in ALVOS}
        for username, role in ALVOS.items():
            row = rows.get(username)
            if not row or row.get("role") != role or not isinstance(row.get("mailboxes"), list):
                raise ErroDeAtribuicao("Conta ou perfil incompatível: " + username)
        return rows

    if args.sessao_stdin:
        if sys.stdin.isatty():
            cli.error("Use um pipe privado para a sessão ou faça login interativo.")
        token = sys.stdin.readline().strip()
        if not token:
            raise ErroDeAtribuicao("Sessão vazia.")
    else:
        if not sys.stdin.isatty():
            cli.error("O login requer terminal interativo.")
        account = input("Usuário administrativo para esta execução: ").strip()
        token = api("POST", "auth/login", {"username": account, "password": getpass.getpass("Senha do painel: ")})["token"]

    try:
        if api("GET", "auth/me")["user"]["role"] != "admin":
            raise ErroDeAtribuicao("A operação requer uma sessão administrativa.")
        rows = targets()  # valida os dois alvos antes da primeira escrita
        if not args.verificar:
            for username, row in rows.items():
                before = set(row["mailboxes"])
                if not CAIXAS.issubset(before):
                    api("PUT", "users/" + str(row["id"]), {
                        "expectedUsername": username, "expectedRole": ALVOS[username],
                        "mailboxes": sorted(before | CAIXAS)})
        for username, row in targets().items():
            if rows[username]["id"] != row["id"] or not CAIXAS.issubset(row["mailboxes"]):
                raise ErroDeAtribuicao("Atribuição ainda pendente: " + username)
            print(username + " — " + ", ".join(sorted(row["mailboxes"])))
    finally:
        if not args.sessao_stdin:
            api("POST", "auth/logout")


if __name__ == "__main__":
    try:
        main()
    except error.HTTPError as exc:
        sys.exit("A API recusou a operação (HTTP " + str(exc.code) + "). Confira a sessão e o estado pelo modo --verificar.")
    except ErroDeAtribuicao as exc:
        sys.exit(str(exc))
    except (error.URLError, OSError, ValueError, KeyError):
        sys.exit("Falha de conexão, sessão ou resposta da API. Confira a origem HTTPS, o certificado e a sessão.")

