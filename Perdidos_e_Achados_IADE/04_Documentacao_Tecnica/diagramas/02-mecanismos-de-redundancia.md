# 2. Mecanismos de redundância

Os dados existem em três cópias completas, mantidas iguais por replicação síncrona: uma escrita só é
confirmada quando o cluster a aceita. Quem usa a base de dados conhece os três nós e passa ao seguinte
se um falhar. Além disso, há cópias de segurança fora dos contentores.

```mermaid
flowchart TB
    subgraph CLI["Clientes da base de dados"]
        direction LR
        API["api1 · api2"]
        IA["ia"]
        BK["backup"]
        API ~~~ IA ~~~ BK
    end

    subgraph GAL["3 cópias dos dados"]
        direction LR
        G1[("galera1")] <-- "replicação<br/>síncrona" --> G2[("galera2")] <-- "replicação<br/>síncrona" --> G3[("galera3")]
    end

    CLI -- "failover: usa o 1.º nó<br/>sincronizado que responde" --> GAL
    GAL -- "dump de hora a hora" --> CP[("./backups<br/>24 cópias")]
    VE[("estado_galera<br/>última transação de cada nó")] -.- GAL

    classDef app fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef dados fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef apoio fill:#dcfce7,stroke:#16a34a,color:#14532d
    class API,IA,BK app
    class G1,G2,G3 dados
    class CP,VE apoio
    style CLI fill:#f9fafb,stroke:#d1d5db,color:#374151
    style GAL fill:#f9fafb,stroke:#d1d5db,color:#374151
```

| O que está duplicado | Como |
|---|---|
| Dados | 3 cópias completas (galera1, galera2, galera3) com replicação síncrona; nenhum nó é o «principal». |
| Réplicas da aplicação | 2 réplicas da api e 2 do frontend, cada grupo com o seu nginx (nginx-api e nginx-front). Cada nginx reparte os pedidos e, se uma réplica não responder, repete o pedido na outra e tira-a da rotação durante 10 s. As réplicas têm IPs fixos na rede do Docker, para o failover funcionar mesmo num crash. |
| Acesso à base de dados | As réplicas da api e a IA recebem a lista `galera1,galera2,galera3`; o backup recebe a ordem inversa (`galera3,galera2,galera1`), por isso lê primeiro de um nó diferente do que a api usa primeiro. Todos usam o primeiro nó sincronizado que responder (o PHP desiste de um nó em 2 s). |
| Recuperação de um nó | Um nó que volta recebe só o que perdeu (IST, histórico `gcache` de 128 MB) ou uma cópia completa (SST com `mariabackup`). |
| Estado do cluster | O volume `estado_galera` guarda a última transação de cada nó, para escolher quem refunda o cluster. |
| Cópias de segurança | `mariadb-dump` de hora a hora, 24 cópias guardadas fora dos contentores (`./backups`). |
| Registo de auditoria | Cada ação importante fica em dois sítios independentes: na tabela `auditoria` (replicada pelos 3 nós; os triggers não deixam alterar nem apagar linhas) e nos logs dos contentores da api (linhas `AUDITORIA`), fora da base de dados. |
