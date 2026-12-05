# Imagem da IA (serviço «ia»), com o modelo lá dentro. Depois de mudar ia/: docker compose up -d --build ia
# Usa o modelo afinado (ia/modelo-afinado/, criado com treinar.py). Se essa pasta não existir,
# descarrega o modelo original durante a construção da imagem.

FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    HF_HOME=/opt/modelo

WORKDIR /app

# PyTorch só para CPU (a versão normal traz vários GB de bibliotecas NVIDIA).
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch

COPY requirements.txt .
RUN pip install -r requirements.txt

# O código e, se existir, o modelo afinado (o .dockerignore deixa de fora o ambiente local,
# os dados e os ficheiros de treino).
COPY . .

# Carrega o modelo uma vez para confirmar que funciona; sem o afinado, descarrega o original
# (cerca de 470 MB) para dentro da imagem.
RUN mkdir -p /opt/modelo \
    && python -c "from modelo import Modelo, ID_MODELO; Modelo(); print('Modelo na imagem:', ID_MODELO)" \
    && chmod -R a+rX /opt/modelo /app

# A partir daqui o modelo vem da imagem, nunca da internet.
ENV HF_HUB_OFFLINE=1

# Não corre como administrador do contentor.
RUN useradd --create-home ia
USER ia

CMD ["python", "worker.py"]
