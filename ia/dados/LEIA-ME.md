# Exemplos para treinar a IA

Dois ficheiros, que se abrem no Excel ou no Numbers:

| Ficheiro | Para que serve |
|---|---|
| `treino.csv` | exemplos com que o modelo aprende (26 tipos de objeto) |
| `teste.csv` | exemplos para medir o modelo (7 tipos de objeto que **não** estão no treino) |

Cada linha é um exemplo:

| Coluna | O que tem | Exemplo |
|---|---|---|
| `tipo` | o tipo de objeto | carteira |
| `perdido` | como **quem perdeu** descreve o objeto | Perdi uma carteira preta de pele com fecho vermelho na biblioteca. |
| `achado` | como **quem encontrou** descreve **o mesmo** objeto, com outras palavras | Foi encontrada uma carteira escura em pele, com um pequeno fecho vermelho. |
| `negativo` | um objeto **parecido, mas diferente** (o mesmo tipo, com outra cor ou pormenor) | Foi encontrada uma carteira castanha com documentos no interior. |

Com estes exemplos, o modelo aprende que o `perdido` e o `achado` de cada linha são o mesmo objeto,
e que o `negativo` não é.

## Acrescentar exemplos

1. Acrescenta linhas ao `treino.csv`, com as quatro colunas preenchidas.
2. Treina outra vez: `.venv-ai/bin/python treinar.py` (na pasta `ia/`, cerca de 30 segundos).
3. Vê se melhorou: `.venv-ai/bin/python comparar.py`.

Não ponhas no `treino.csv` objetos do tipo dos que estão no `teste.csv`: o teste serve para ver se
o modelo funciona com objetos que nunca viu.
