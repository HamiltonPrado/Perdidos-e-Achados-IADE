# Compara o modelo original com o afinado (modelo-afinado/), com exemplos que o treino não viu:
#  A) dados/teste.csv: 7 tipos de objeto que ficaram fora do treino;
#  B) 12 perdidos e 17 achados escritos à mão pelo grupo (5 achados são «armadilhas» sem par).
# Cada perdido é comparado com todos os achados, e conta-se:
#  - quantas vezes o achado certo ficou em 1.º lugar;
#  - quantas sugestões o site faria (nota ≥ LIMIAR): as certas e as erradas.
#
# Uso (na pasta ia/):  .venv-ai/bin/python comparar.py

import csv
from pathlib import Path

from sentence_transformers import SentenceTransformer

from modelo import LIMIAR, NOME, REVISAO

PASTA = Path(__file__).resolve().parent

# B) O perdido n.º i corresponde ao achado n.º i; os últimos 5 achados não correspondem a nenhum.
PERDIDOS_B = [
    "Carteira preta\nPerdi uma carteira de pele preta com fecho vermelho na biblioteca.",
    "Guarda-chuva vermelho\nGuarda-chuva vermelho, desdobrável, esquecido numa sala do piso 2.",
    "Auscultadores sem fios\nAuscultadores brancos sem fios, dentro de uma caixa de carregamento.",
    "Chaves de casa\nMolho de três chaves com um porta-chaves em forma de golfinho azul.",
    "Cartão de estudante\nCartão de estudante do IADE em nome de Ana Ribeiro.",
    "Carregador de portátil\nCarregador de portátil USB-C de 65 W, cinzento, com cabo comprido.",
    "Garrafa de água\nGarrafa térmica de aço inoxidável verde-escura com autocolantes.",
    "Óculos de ver\nÓculos de ver com armação redonda dourada, numa capa castanha.",
    "Casaco de ganga\nCasaco de ganga azul-claro, tamanho M, com um pin no bolso.",
    "Calculadora científica\nCalculadora Casio fx-570 preta, com o nome escrito a marcador atrás.",
    "Mochila\nMochila cinzenta da Eastpak com um portátil e cadernos lá dentro.",
    "Telemóvel\niPhone com capa transparente e um cartão do metro guardado na capa.",
]
ACHADOS_B = [
    "Carteira escura\nFoi encontrada na biblioteca uma carteira preta com um pequeno fecho vermelho.",
    "Chapéu de chuva\nChapéu de chuva vermelho dobrável deixado numa sala de aula.",
    "Auriculares bluetooth\nAuriculares brancos sem fio com o estojo de carregar.",
    "Porta-chaves com chaves\nTrês chaves presas a um porta-chaves de golfinho azul.",
    "Cartão IADE\nCartão de aluno da universidade com o nome Ana Ribeiro.",
    "Transformador de computador\nCarregador cinzento USB-C para computador portátil, 65 W.",
    "Termo verde\nGarrafa de metal verde escura cheia de autocolantes.",
    "Óculos graduados\nÓculos dourados redondos dentro de um estojo castanho.",
    "Blusão de ganga\nBlusão de ganga azul claro, tamanho M, com um pin.",
    "Máquina de calcular\nCalculadora científica Casio preta com um nome escrito na parte de trás.",
    "Mochila Eastpak\nMochila cinzenta encontrada com um computador e cadernos.",
    "Smartphone\nTelemóvel iPhone numa capa transparente com um passe do metro.",
    # armadilhas: parecidas com algum perdido, mas não são o mesmo objeto
    "Carteira castanha\nCarteira de pele castanha com fecho dourado, encontrada na cantina.",
    "Guarda-chuva azul\nGuarda-chuva azul grande encontrado à entrada.",
    "Auscultadores pretos\nAuscultadores pretos com fio, de encaixar na cabeça.",
    "Chaves de carro\nChave de carro Renault sem porta-chaves.",
    "Garrafa de plástico\nGarrafa de plástico transparente da marca da cantina.",
]


def conjunto_a():
    # O perdido n.º i corresponde ao achado n.º i; os negativos entram como armadilhas.
    linhas = list(csv.DictReader(open(PASTA / "dados/teste.csv", encoding="utf-8")))
    return [l["perdido"] for l in linhas], [l["achado"] for l in linhas] + [l["negativo"] for l in linhas]


def medir(modelo, perdidos, achados):
    # notas[i][j]: semelhança (0 a 1) do perdido i com o achado j (o mesmo cálculo do site).
    vp = modelo.encode(perdidos, normalize_embeddings=True)
    va = modelo.encode(achados, normalize_embeddings=True)
    notas = (vp @ va.T).clip(0, 1)

    primeiro = sum(notas[i].argmax() == i for i in range(len(perdidos)))
    certas = sum(notas[i, i] >= LIMIAR for i in range(len(perdidos)))
    erradas = int((notas >= LIMIAR).sum()) - certas
    return primeiro, certas, erradas


def main():
    original = SentenceTransformer(NOME, revision=REVISAO, device="cpu")
    afinado = SentenceTransformer(str(PASTA / "modelo-afinado"), device="cpu")

    for titulo, (perdidos, achados) in [("A) dados/teste.csv", conjunto_a()),
                                        ("B) exemplos escritos à mão", (PERDIDOS_B, ACHADOS_B))]:
        n = len(perdidos)
        o, a = medir(original, perdidos, achados), medir(afinado, perdidos, achados)
        print(f"\n{titulo}: {n} perdidos × {len(achados)} achados")
        print(f"{'':38}{'original':>10}{'afinado':>10}")
        print(f"{'achado certo em 1.º lugar':38}{f'{o[0]}/{n}':>10}{f'{a[0]}/{n}':>10}")
        print(f"{f'sugestões certas (nota ≥ {LIMIAR})':38}{f'{o[1]}/{n}':>10}{f'{a[1]}/{n}':>10}")
        print(f"{f'sugestões erradas (nota ≥ {LIMIAR})':38}{o[2]:>10}{a[2]:>10}")


if __name__ == "__main__":
    main()
