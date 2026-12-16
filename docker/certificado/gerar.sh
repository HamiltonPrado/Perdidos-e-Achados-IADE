#!/bin/sh
# Gera o certificado HTTPS do site (autoassinado, para localhost), só se ainda não existir.
# Corre uma vez antes do nginx-front (serviço «certificado» no docker-compose.yml) e guarda
# o certificado no volume «certificados». A chave privada nunca vai para o GitHub.
# Para gerar um novo: docker compose down && docker volume rm <projeto>_certificados
set -e

PASTA=/certificados

if [ -s "$PASTA/site.crt" ] && [ -s "$PASTA/site.key" ]; then
    echo "Certificado já existe: $PASTA/site.crt"
    exit 0
fi

# Curva elíptica P-256 (chave pequena e rápida, suportada por todos os browsers), válido 825
# dias (o máximo que o Safari aceita). O SAN diz para que nomes vale: localhost e 127.0.0.1.
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
    -days 825 \
    -subj "/CN=localhost/O=Perdidos e Achados IADE" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
    -addext "keyUsage=digitalSignature" \
    -addext "extendedKeyUsage=serverAuth" \
    -keyout "$PASTA/site.key" -out "$PASTA/site.crt"

# A chave só pode ser lida pelo dono; o nginx lê-a como root antes de mudar de utilizador.
chmod 600 "$PASTA/site.key"
chmod 644 "$PASTA/site.crt"

echo "Certificado criado:"
openssl x509 -in "$PASTA/site.crt" -noout -subject -enddate
