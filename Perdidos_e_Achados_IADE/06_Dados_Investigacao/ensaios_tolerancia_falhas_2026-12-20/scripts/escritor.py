# Escritor de ensaio: corre dentro do contentor «ia» (tem PyMySQL e chega aos 3 nós).
# Faz uma escrita a cada 100 ms numa base de dados própria (teste_falhas) e regista cada tentativa.
# Como o PHP: liga ao nó em uso; se falhar, tenta os seguintes com 2 s de timeout.
import os, sys, time, pymysql
NOS = ["galera1", "galera2", "galera3"]
dur = float(sys.argv[1]); atual = 0; bd = None
def ligar():
    global atual
    for k in range(3):
        h = NOS[(atual + k) % 3]
        try:
            c = pymysql.connect(host=h, user="root", password=os.environ["RP"], database="teste_falhas",
                                connect_timeout=2, read_timeout=3, write_timeout=3, autocommit=True)
            atual = (atual + k) % 3; return c
        except Exception: pass
    return None
t0 = time.time(); n = 0
while time.time() - t0 < dur:
    n += 1; ini = time.time(); ok = 0; erro = ""
    try:
        if bd is None: bd = ligar()
        if bd is None: raise RuntimeError("nenhum no disponivel")
        with bd.cursor() as c: c.execute("INSERT INTO escritas (seq, no) VALUES (%s, %s)", (n, NOS[atual]))
        ok = 1
    except Exception as e:
        erro = type(e).__name__
        try: bd and bd.close()
        except Exception: pass
        bd = None; atual = (atual + 1) % 3
    print(f"{ini - t0:.3f}\t{ok}\t{NOS[atual]}\t{(time.time() - ini) * 1000:.0f}\t{erro}", flush=True)
    time.sleep(max(0, 0.1 - (time.time() - ini)))
