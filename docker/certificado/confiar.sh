#!/bin/sh
# Faz este Mac confiar no HTTPS local do projeto (https://localhost:8443), para o browser deixar
# de mostrar «A ligação não é privada». Corre-se uma vez por computador, na pasta do projeto,
# com os contentores a correr:
#
#     sh docker/certificado/confiar.sh
#
# Junta às «Chaves» (porta-chaves de sessão, só deste utilizador) a CA local criada pelo
# serviço «certificado». O macOS pede a password para confirmar. Essa CA só serve para
# localhost e 127.0.0.1 e a chave dela já foi apagada (ver gerar.sh).
#
# Depois fecha e volta a abrir o browser. Se o volume «certificados» for apagado, a CA muda e
# é preciso correr isto outra vez.
#
# Para tirar: Acesso a Chaves → Sessão → Certificados → «Perdidos e Achados IADE (local)» → apagar.
# No Windows (PowerShell, na pasta do projeto):
#     docker compose exec -T nginx-front cat /etc/nginx/certificados/ca.crt > ca.crt
#     certutil -user -addstore Root ca.crt
set -e

if [ "$(uname)" != "Darwin" ]; then
    echo "Este script é para macOS. No Windows, ver os comandos no início deste ficheiro." >&2
    exit 1
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

if ! docker compose exec -T nginx-front cat /etc/nginx/certificados/ca.crt > "$TMP/ca.crt" 2>/dev/null \
    || [ ! -s "$TMP/ca.crt" ]; then
    echo "Não encontrei a CA no nginx-front. Os contentores estão a correr (docker compose up -d)?" >&2
    exit 1
fi

echo "Vou confiar nesta CA (só vale para localhost e 127.0.0.1):"
openssl x509 -in "$TMP/ca.crt" -noout -subject -enddate -fingerprint -sha256

security add-trusted-cert -r trustRoot -p ssl -k "$HOME/Library/Keychains/login.keychain-db" "$TMP/ca.crt"

echo "Feito. Fecha e volta a abrir o browser e abre https://localhost:8443"
