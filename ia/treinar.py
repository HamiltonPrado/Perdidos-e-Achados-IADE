# Treina (afina) o modelo de IA com os exemplos de dados/treino.csv (ver dados/LEIA-ME.md).
#
# Parte do modelo original e ensina-lhe, em cada exemplo, que a descrição de quem perdeu
# («perdido») tem de ficar perto da de quem encontrou («achado») e longe das outras,
# sobretudo do «negativo» (um objeto parecido, mas diferente).
# O resultado fica na pasta modelo-afinado/, que o site passa a usar (modelo.py).
#
# Uso (na pasta ia/):  .venv-ai/bin/python treinar.py      (cerca de 30 segundos)
# Depois, para ver se melhorou:  .venv-ai/bin/python comparar.py

import tempfile
from pathlib import Path

from datasets import load_dataset
from sentence_transformers import SentenceTransformer, SentenceTransformerTrainer, SentenceTransformerTrainingArguments
from sentence_transformers.sentence_transformer.losses import MultipleNegativesRankingLoss
from sentence_transformers.sentence_transformer.training_args import BatchSamplers

from modelo import NOME, REVISAO

PASTA = Path(__file__).resolve().parent

# Os exemplos: só as três colunas que o treino usa.
exemplos = load_dataset("csv", data_files=str(PASTA / "dados/treino.csv"))["train"]
exemplos = exemplos.select_columns(["perdido", "achado", "negativo"])

# O ponto de partida: o modelo original, na mesma versão que modelo.py.
modelo = SentenceTransformer(NOME, revision=REVISAO)

# Como treinar: poucas voltas aos exemplos (3) e passos pequenos, para o modelo aprender
# o vocabulário dos perdidos e achados sem esquecer o português que já sabe.
regras = SentenceTransformerTrainingArguments(
    output_dir=tempfile.mkdtemp(),                  # pasta de trabalho exigida; não guarda nada lá
    num_train_epochs=3,                             # voltas completas aos exemplos
    per_device_train_batch_size=32,                 # exemplos comparados entre si de cada vez
    learning_rate=2e-5,                             # tamanho dos passos
    warmup_ratio=0.1,                               # começa devagar
    batch_sampler=BatchSamplers.NO_DUPLICATES,      # o mesmo texto não aparece duas vezes no lote
    save_strategy="no",
    report_to="none",
    seed=42,                                        # o mesmo resultado em cada treino
)

treino = SentenceTransformerTrainer(
    model=modelo,
    args=regras,
    train_dataset=exemplos,
    loss=MultipleNegativesRankingLoss(modelo),      # perto do achado certo, longe dos outros
)
treino.train()

modelo.save(str(PASTA / "modelo-afinado"))
print("Modelo afinado gravado em modelo-afinado/")
