#!/bin/sh
# Gera o certificado HTTPS do site (para localhost), só se ainda não existir.
# Corre uma vez antes do nginx-front (serviço «certificado» no docker-compose.yml) e guarda
# tudo no volume «certificados». As chaves privadas nunca vão para o GitHub.
#
# São dois certificados, como faz o mkcert:
#   ca.crt   uma autoridade (CA) local, «Perdidos e Achados IADE (local)». É nesta que o
#            computador passa a confiar (docker/certificado/confiar.sh), e assim o browser
#            deixa de mostrar o aviso. Só pode assinar certificados para localhost e
#            127.0.0.1 (nameConstraints) e a chave dela é apagada logo a seguir a assinar:
#            mesmo que alguém copie o volume, não consegue fazer certificados para outros sites.
#   site.crt o certificado que o nginx-front usa, assinado pela CA (com a CA a seguir, em cadeia).
#
# Para gerar um novo: docker compose down && docker volume rm <projeto>_certificados
# (depois é preciso correr outra vez o confiar.sh, porque a CA nova é outra).
set -e

PASTA=/certificados

if [ -s "$PASTA/site.crt" ] && [ -s "$PASTA/site.key" ] && [ -s "$PASTA/ca.crt" ]; then
    echo "Certificado já existe: $PASTA/site.crt"
    exit 0
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# Curva elíptica P-256 (chave pequena e rápida, suportada por todos os browsers).

# 1. CA local, limitada a localhost e 127.0.0.1.
cat > "$TMP/ca.cnf" <<'EOF'
[req]
distinguished_name = dn
prompt = no
x509_extensions = ca
[dn]
CN = Perdidos e Achados IADE (local)
O = Perdidos e Achados IADE
[ca]
basicConstraints = critical, CA:TRUE, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical, permitted;DNS:localhost, permitted;IP:127.0.0.1/255.255.255.255
EOF
openssl req -x509 -config "$TMP/ca.cnf" -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
    -days 825 -keyout "$TMP/ca.key" -out "$TMP/ca.crt"

# 2. Certificado do site, assinado pela CA. Válido 825 dias (o máximo que o Safari aceita);
#    o SAN diz para que nomes vale: localhost e 127.0.0.1.
cat > "$TMP/site.ext" <<'EOF'
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature
extendedKeyUsage = serverAuth
subjectAltName = DNS:localhost, IP:127.0.0.1
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid
EOF
openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
    -subj "/CN=localhost/O=Perdidos e Achados IADE" \
    -keyout "$TMP/site.key" -out "$TMP/site.csr"
openssl x509 -req -in "$TMP/site.csr" -CA "$TMP/ca.crt" -CAkey "$TMP/ca.key" -CAcreateserial \
    -days 825 -sha256 -extfile "$TMP/site.ext" -out "$TMP/site.pem"

# 3. Guarda: o nginx envia o site.crt com a CA a seguir (cadeia completa). A chave da CA não
#    é guardada (o trap apaga a pasta temporária).
cat "$TMP/site.pem" "$TMP/ca.crt" > "$PASTA/site.crt"
cp "$TMP/site.key" "$PASTA/site.key"
cp "$TMP/ca.crt" "$PASTA/ca.crt"

# A chave só pode ser lida pelo dono; o nginx lê-a como root antes de mudar de utilizador.
chmod 600 "$PASTA/site.key"
chmod 644 "$PASTA/site.crt" "$PASTA/ca.crt"

echo "Certificado criado:"
openssl x509 -in "$PASTA/site.crt" -noout -subject -issuer -enddate
