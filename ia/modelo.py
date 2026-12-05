# Modelo de IA: transforma o texto de cada objeto numa lista de números (um «vetor») e compara
# esses vetores; a nota vai de 0 (nada parecido) a 1 (igual).
#
# Usa o modelo afinado pelo grupo (pasta modelo-afinado/, criada por treinar.py). Se essa pasta
# não existir, usa o modelo original, de onde o treino partiu.
#
# Testar sem base de dados (na pasta ia/):  .venv-ai/bin/python modelo.py

from pathlib import Path

from sentence_transformers import SentenceTransformer

# O modelo original, numa versão fixa para as notas não mudarem.
NOME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
REVISAO = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42"

AFINADO = Path(__file__).resolve().parent / "modelo-afinado"
TEM_AFINADO = (AFINADO / "model.safetensors").is_file()

# Nome gravado em cada sugestão (coluna modelo_ia), para se saber que modelo a encontrou.
ID_MODELO = "texto-v2:minilm-l12-afinado-2026-12-05" if TEM_AFINADO else f"texto-v1:minilm-multilingual-l12-v2@{REVISAO}"

# Nota mínima para dois objetos serem «parecidos» (escolhida com testes; ver comparar.py).
LIMIAR = 0.65


# O texto comparado de cada objeto: título + descrição.
def texto_do_objeto(objeto):
    return f"{objeto['titulo'].strip()}\n{(objeto['descricao'] or '').strip()}"


class Modelo:
    def __init__(self):
        # Carrega o modelo uma vez (só ficheiros .safetensors, que não podem trazer código).
        if TEM_AFINADO:
            self.modelo = SentenceTransformer(str(AFINADO), device="cpu", model_kwargs={"use_safetensors": True})
        else:
            self.modelo = SentenceTransformer(NOME, revision=REVISAO, device="cpu", model_kwargs={"use_safetensors": True})

    # Nota (0 a 1) do texto contra cada um dos outros.
    def notas(self, texto, outros):
        if not outros:
            return []
        vetores = self.modelo.encode([texto] + outros, normalize_embeddings=True)
        # Com vetores normalizados, multiplicá-los dá a semelhança; abaixo de 0 conta como 0.
        return (vetores[1:] @ vetores[0]).clip(0, 1).tolist()


# Exemplo: a carteira parecida dá ~0,84 (parecido) e o guarda-chuva ~0,00 (diferente).
if __name__ == "__main__":
    modelo = Modelo()
    perdido = "Perdi uma carteira preta com fecho vermelho na biblioteca."
    achados = [
        "Foi encontrada na biblioteca uma carteira preta com um pequeno fecho vermelho.",
        "Foi encontrado um guarda-chuva azul na cantina.",
    ]
    for achado, nota in zip(achados, modelo.notas(perdido, achados)):
        print(f"{nota:.3f}  {'parecido' if nota >= LIMIAR else 'diferente':<9}  {achado}")
