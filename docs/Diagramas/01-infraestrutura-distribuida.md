# 1. Infraestrutura distribuída

O sistema corre em contentores Docker ligados por uma rede interna. A base de dados está distribuída
por três nós MariaDB Galera iguais, cada um no seu contentor e com o seu volume de dados. Para fora
ficam abertos o nginx-front (https://127.0.0.1:8443, o site; a porta 8080 só redireciona para HTTPS), o
nginx-api (127.0.0.1:8081, só a API) e os três nós (3307–3309, para ferramentas de administração).

```mermaid
flowchart TB
    U(["Browser · https://localhost:8443"]) -- "HTTPS (TLS 1.2/1.3)" --> NF["nginx-front<br/>porta de entrada · HTTPS"]
    CERT["certificado<br/>gera o certificado no arranque"] -.-> NF
    NF -- "/api/" --> NA["nginx-api<br/>balanceador da API · :8081"]

    subgraph APP["Aplicação"]
        direction LR
        FE["frontend1 · frontend2<br/>nginx · site"]
        API["api1 · api2<br/>PHP · API REST"]
        IA["ia<br/>sugestões e avisos"]
        FE ~~~ API ~~~ IA
    end

    subgraph GAL["Cluster MariaDB Galera"]
        direction LR
        G1[("galera1<br/>:3307")] <--> G2[("galera2<br/>:3308")] <--> G3[("galera3<br/>:3309")]
    end

    subgraph APOIO["Apoio"]
        direction LR
        BK["backup"]
        CT["controlo<br/>árbitro"]
        AH["autoheal"]
        BK ~~~ CT ~~~ AH
    end

    NF -- "/" --> FE
    NA --> API
    API --> GAL
    IA --> GAL
    APOIO -.-> GAL
    NF -- "/controlo/" --> CT

    classDef entrada fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef app fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef dados fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef apoio fill:#f3f4f6,stroke:#9ca3af,color:#374151
    class U,NF,NA entrada
    class FE,API,IA app
    class G1,G2,G3 dados
    class BK,CT,AH,CERT apoio
    style APP fill:#f9fafb,stroke:#d1d5db,color:#374151
    style GAL fill:#f9fafb,stroke:#d1d5db,color:#374151
    style APOIO fill:#f9fafb,stroke:#d1d5db,color:#374151
```

| Nó | Função |
|---|---|
| nginx-front | Porta de entrada do site, em HTTPS (:8443; a :8080 redireciona para lá): reparte as páginas pelas réplicas do frontend e passa `/api/` ao nginx-api. O browser usa sempre o mesmo endereço, por isso a sessão e o CSRF funcionam sem configuração extra. Passa `/controlo/` ao contentor controlo (painel testar-api). |
| certificado | Corre uma vez no arranque: cria uma CA local, só válida para `localhost` e `127.0.0.1`, e assina o certificado do nginx-front. O `confiar.sh` põe essa CA nos certificados de confiança do Mac. |
| nginx-api | Balanceador da API (:8081): reparte os pedidos pelas réplicas da api e, se uma falhar, passa à outra. |
| frontend1, frontend2 | Duas réplicas iguais do site (HTML, CSS, JS), cada uma com o seu nginx. Não falam com a base de dados. |
| api1, api2 | Duas réplicas iguais da API REST em PHP. Não guardam estado (sessões e fotos estão na BD), por isso qualquer uma atende qualquer pedido. |
| ia | Compara o texto dos perdidos com o dos achados, grava as sugestões (nota ≥ 0,65) e avisa o dono do perdido. |
| galera1, galera2, galera3 | Três nós da base de dados, cada um com uma cópia completa dos dados. |
| backup · controlo · autoheal | Cópias de hora a hora · árbitro do cluster e painel de contentores · reinicia contentores doentes. |
