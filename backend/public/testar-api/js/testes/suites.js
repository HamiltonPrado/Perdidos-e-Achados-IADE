// As 6 suites de testes e os dados de teste que cada uma cria.

import {
  $,
  assert,
  checkNoSecrets,
  foundReference,
  lostReference,
  positiveId,
  setVar,
  state,
  vars,
} from '../comum.js';
import { api, ensure, login, refData } from '../pedidos.js';
import { common, verificationBody } from '../rotas.js';
import { Skip, pause, step } from './execucao.js';

function fixture(ctx, kind) {
  return {
    ...common(),
    titulo: `[LAB ${ctx.run}] ${kind} — carteira preta`,
    descricao: 'Carteira preta com fecho vermelho perdida ou encontrada na biblioteca.',
  };
}

function verificationFixture(ctx) {
  return { ...verificationBody(), pergunta_secreta: `[LAB ${ctx.run}] Que palavra está no interior?` };
}

function receptionFixture(ctx) {
  return {
    ...verificationFixture(ctx),
    ponto_recolha_id: Number(vars.point_id),
    localizacao_stock: 'LAB ' + ctx.run,
    observacoes_internas: 'Objeto criado pelo cenário do painel.',
  };
}

async function createLost(ctx) {
  await ensure('student');
  const r = await api('POST', '/api/items/lost', fixture(ctx, 'Perdido'), 201);
  const id = positiveId(r.data?.item?.id, 'perdido');
  assert(r.data.item.referencia === lostReference(id), 'O perdido não recebeu a referência esperada.');
  ctx.created.push({ tipo: 'lost', id, referencia: r.data.item.referencia });
  return id;
}

async function createFound(ctx, staff = false) {
  await ensure(staff ? 'admin' : 'student');
  const b = fixture(ctx, staff ? 'Achado da equipa' : 'Achado por entregar');
  if (staff) Object.assign(b, verificationFixture(ctx), { ponto_recolha_id: Number(vars.point_id) });
  const r = await api('POST', staff ? '/api/admin/items/found' : '/api/items/found', b, 201);
  const id = positiveId(r.data?.item?.id, 'achado');
  if (staff) {
    assert(
      r.data.item.referencia === foundReference(id) && r.data.item.estado_recepcao === 'na_recepcao',
      'O achado da equipa não recebeu a referência de inventário.',
    );
    assert(r.data.ia_agendada === true, 'A API não confirmou o agendamento da IA.');
  } else
    assert(
      r.data.item.referencia === 'ENT-' + String(id).padStart(6, '0'),
      'Um achado por entregar deve ter só a referência provisória ENT- (a de inventário ACH- vem na receção).',
    );
  ctx.created.push({ tipo: 'found', id, ...(staff ? { referencia: r.data.item.referencia } : {}) });
  return id;
}

async function receive(ctx, id) {
  await ensure('admin');
  const r = await api('POST', `/api/admin/items/${id}/receive`, receptionFixture(ctx));
  assert(r.data?.item?.estado_recepcao === 'na_recepcao', 'A receção não foi confirmada.');
  assert(
    r.data.item.referencia === foundReference(id) && r.data.ia_agendada === true,
    'A receção não devolveu a referência e o agendamento da IA.',
  );
  return r;
}

async function claim(ctx, found, lost = null) {
  await ensure('student');
  const r = await api(
    'POST',
    `/api/items/${found}/claims`,
    { resposta: 'IADE', informacao_adicional: 'A palavra está escrita no interior.', item_perdido_id: lost },
    201,
  );
  const id = positiveId(r.data?.reclamacao?.id, 'reclamação');
  assert(r.data.reclamacao.estado === 'pendente', 'A reclamação não começou pendente.');
  ctx.created.push({ tipo: 'reclamacao', id });
  return id;
}

function png() {
  const b = atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQKI0GAAGpAPFC0V5fAAAAAElFTkSuQmCC',
  );
  return new Blob([Uint8Array.from(b, (c) => c.charCodeAt(0))], { type: 'image/png' });
}

function photoForm() {
  const f = new FormData();
  f.append('foto', png(), 'teste-lab.png');
  return f;
}

async function suiteRead(ctx) {
  await step(ctx, 'PHP e ligação à base de dados', async () => {
    for (const p of ['/api/health', '/api/health/database']) {
      const r = await api('GET', p);
      assert(r.data?.estado === 'ok', 'Estado inesperado em ' + p);
    }
    return 'As duas rotas devolveram 200 e estado=ok.';
  });
  await step(ctx, 'Login do aluno, sessão e referências', async () => {
    await login('student');
    const me = await api('GET', '/api/me');
    assert(
      Number(me.data?.utilizador?.id) === Number(state.user.id),
      'A conta da sessão não corresponde ao login.',
    );
    await refData();
    return 'Aluno autenticado; categorias e pontos de recolha encontrados.';
  });
  await step(ctx, 'Catálogos, artigos próprios, reclamações e notificações', async () => {
    for (const [p, key] of [
      ['/api/items/found?pagina=1', 'artigos'],
      ['/api/items/mine', 'artigos'],
      ['/api/claims/mine', 'reclamacoes'],
      ['/api/notifications', 'notificacoes'],
    ]) {
      const r = await api('GET', p);
      assert(Array.isArray(r.data?.[key]), 'Resposta sem ' + key + '[] em ' + p);
      if (!p.endsWith('/mine') || p === '/api/claims/mine') checkNoSecrets(r.data);
    }
    return 'Quatro listagens válidas; campos privados verificados nas respostas públicas e de reclamações.';
  });
  await step(ctx, 'Aluno impedido de consultar a área da equipa', async () => {
    for (const p of ['/api/admin/items', '/api/admin/claims', '/api/admin/returns', '/api/admin/users?q=ab'])
      await api('GET', p, undefined, 403);
    return 'As quatro rotas devolveram 403.';
  });
  await step(ctx, 'Equipa autorizada e histórico acessível', async () => {
    await login('admin');
    for (const [p, key] of [
      ['/api/admin/items', 'artigos'],
      ['/api/admin/claims', 'reclamacoes'],
      ['/api/admin/returns', 'devolucoes'],
    ]) {
      const r = await api('GET', p);
      assert(Array.isArray(r.data?.[key]), 'Resposta sem ' + key + '[].');
    }
    return 'Login da equipa e três listagens confirmados.';
  });
  await step(ctx, 'Sessão terminada e acesso não autenticado bloqueado', async () => {
    await api('POST', '/api/logout');
    await api('GET', '/api/claims/mine', undefined, 401);
    await api('GET', '/api/me', undefined, 401);
    await api('GET', '/api/lab-rota-inexistente', undefined, 404);
    return 'Logout 200; consultas privadas 401; rota inexistente 404.';
  });
}

async function suiteLifecycle(ctx) {
  let lost, found, claimId, code, studentId;
  await step(ctx, 'Preparar categorias e criar o perdido com referência', async () => {
    await ensure('student');
    await refData();
    studentId = Number(state.user.id);
    lost = await createLost(ctx);
    return 'Perdido de teste ' + lostReference(lost) + ' · ID ' + lost;
  });
  await step(ctx, 'Referência igual nas consultas do aluno e da equipa', async () => {
    const expected = lostReference(lost);
    const mine = await api('GET', '/api/items/mine');
    assert(
      mine.data.artigos.find((x) => Number(x.id) === lost)?.referencia === expected,
      'Referência em falta ou diferente em /api/items/mine',
    );
    const own = await api('GET', `/api/items/${lost}`);
    assert(own.data.artigo.referencia === expected, 'Referência em falta no detalhe do aluno.');
    await ensure('admin');
    const all = await api('GET', '/api/admin/items');
    assert(
      all.data.artigos.find((x) => Number(x.id) === lost)?.referencia === expected,
      'Referência em falta no inventário da equipa.',
    );
    const detail = await api('GET', `/api/admin/items/${lost}`);
    assert(detail.data.artigo.referencia === expected, 'Referência em falta no detalhe da equipa.');
    await ensure('student');
    return expected + ' confirmada em cinco consultas.';
  });
  await step(ctx, 'CSRF e dados do objeto obrigatórios', async () => {
    await api('POST', '/api/items/found', fixture(ctx, 'Sem CSRF'), 403, { csrf: false });
    const invalid = fixture(ctx, 'Categoria inválida');
    invalid.category_id = 0;
    await api('POST', '/api/items/found', invalid, 422);
    return 'Sem CSRF: 403. Categoria inválida: 422.';
  });
  await step(ctx, 'Aluno regista achado sem definir a verificação', async () => {
    found = await createFound(ctx);
    const d = await api('GET', `/api/items/${found}`);
    assert(d.data?.artigo?.estado_recepcao === 'por_entregar', 'Achado não ficou por entregar.');
    assert(d.data.artigo.ponto_recolha_id === null, 'Achado pendente já tem ponto de recolha.');
    assert(d.data.artigo.pergunta_secreta === null, 'O aluno definiu a pergunta de verificação.');
    checkNoSecrets(d.data);
    return 'Achado #' + found + ' criado sem pergunta, resposta esperada ou ponto de recolha.';
  });
  await step(ctx, 'Aluno impedido de validar a entrada ou editar a verificação', async () => {
    await api('POST', `/api/admin/items/${found}/receive`, receptionFixture(ctx), 403);
    await api(
      'PUT',
      `/api/admin/items/${found}`,
      {
        ...fixture(ctx, 'Edição proibida'),
        ...verificationFixture(ctx),
        ponto_recolha_id: Number(vars.point_id),
      },
      403,
    );
    return 'Receção e edição pela conta do aluno bloqueadas com 403.';
  });
  await step(ctx, 'Receção exige pergunta e resposta definidas pela equipa', async () => {
    await ensure('admin');
    const b = receptionFixture(ctx);
    delete b.pergunta_secreta;
    delete b.resposta_esperada;
    await api('POST', `/api/admin/items/${found}/receive`, b, 422);
    const d = await api('GET', `/api/admin/items/${found}`);
    assert(
      d.data?.artigo?.estado_recepcao === 'por_entregar' &&
        d.data.artigo.recebido_por === null &&
        d.data.artigo.resposta_esperada === null,
      'A tentativa inválida alterou o achado.',
    );
    return 'Entrada sem dados de verificação bloqueada com 422; objeto mantém-se por entregar.';
  });
  await step(ctx, 'Equipa define a verificação, confirma a receção e impede repetição', async () => {
    await receive(ctx, found);
    await api('POST', `/api/admin/items/${found}/receive`, receptionFixture(ctx), 409);
    const inv = await api('GET', '/api/admin/items');
    const i = inv.data.artigos.find((x) => Number(x.id) === found);
    assert(
      i?.estado_recepcao === 'na_recepcao' && Number(i.recebido_por) === Number(state.user.id),
      'Inventário não confirma estado e responsável pela receção.',
    );
    const d = await api('GET', `/api/admin/items/${found}`);
    assert(
      d.data?.artigo?.pergunta_secreta === verificationFixture(ctx).pergunta_secreta &&
        d.data.artigo.resposta_esperada === 'IADE',
      'A verificação definida pela equipa não foi guardada.',
    );
    return 'Pergunta e resposta da equipa guardadas; receção e responsável confirmados; segunda entrada bloqueada.';
  });
  await step(ctx, 'Referência do achado disponível depois da entrada na receção', async () => {
    const expected = foundReference(found);
    const detail = await api('GET', `/api/admin/items/${found}`);
    assert(detail.data.artigo.referencia === expected, 'Referência em falta no detalhe da equipa.');
    const inventory = await api('GET', '/api/admin/items');
    assert(
      inventory.data.artigos.find((x) => Number(x.id) === found)?.referencia === expected,
      'Referência em falta no inventário.',
    );
    await ensure('student');
    for (const path of ['/api/items/mine', '/api/items/found?pagina=1']) {
      const r = await api('GET', path);
      assert(
        r.data.artigos.find((x) => Number(x.id) === found)?.referencia === expected,
        'Referência em falta em ' + path,
      );
    }
    const publicDetail = await api('GET', `/api/items/${found}`);
    assert(publicDetail.data.artigo.referencia === expected, 'Referência em falta no detalhe do aluno.');
    checkNoSecrets(publicDetail.data);
    return expected + ' confirmada no inventário, no catálogo e nos detalhes.';
  });
  await step(ctx, 'Aluno envia reclamação e não consegue repetir a resposta', async () => {
    await ensure('student');
    const d = await api('GET', `/api/items/${found}`);
    checkNoSecrets(d.data);
    claimId = await claim(ctx, found, lost);
    await api(
      'POST',
      `/api/items/${found}/claims`,
      { resposta: 'Uma tentativa diferente', item_perdido_id: lost },
      409,
    );
    const own = await api('GET', '/api/claims/mine');
    const c = own.data.reclamacoes.find((x) => Number(x.id) === claimId);
    assert(
      c?.estado === 'pendente' && c.resposta === 'IADE',
      'A tentativa repetida alterou a resposta ou a reclamação não aparece.',
    );
    checkNoSecrets(own.data);
    return 'Reclamação #' + claimId + ' pendente; resposta original preservada.';
  });
  await step(ctx, 'Código bloqueado antes da aprovação e decisão reservada à equipa', async () => {
    await api('POST', `/api/claims/${claimId}/collection-request`, undefined, 409);
    await api('PATCH', `/api/admin/claims/${claimId}`, { estado: 'aprovada' }, 403);
    return 'Sem aprovação: código 409; aluno a decidir: 403.';
  });
  await step(ctx, 'Equipa consulta as provas e aprova uma única vez', async () => {
    await ensure('admin');
    const all = await api('GET', '/api/admin/claims');
    const c = all.data.reclamacoes.find((x) => Number(x.id) === claimId);
    assert(
      c?.resposta === 'IADE' && c.resposta_esperada === 'IADE',
      'A equipa não recebeu a resposta e a prova esperada.',
    );
    await api('PATCH', `/api/admin/claims/${claimId}`, {
      estado: 'aprovada',
      motivo_decisao: 'Prova de teste conferida.',
    });
    await api('PATCH', `/api/admin/claims/${claimId}`, { estado: 'aprovada' }, 409);
    return 'Provas consultadas; decisão guardada; repetição bloqueada.';
  });
  await step(ctx, 'Emitir código e renovar ao repetir', async () => {
    await ensure('student');
    const a = await api('POST', `/api/claims/${claimId}/collection-request`, undefined, 201);
    const antigo = a.data?.pedido?.codigo;
    assert(/^[A-HJ-NP-Z2-9]{8}$/.test(antigo), 'Código não tem o formato esperado.');
    const b = await api('POST', `/api/claims/${claimId}/collection-request`, undefined, 200);
    code = b.data?.pedido?.codigo;
    assert(
      /^[A-HJ-NP-Z2-9]{8}$/.test(code) && code !== antigo && b.data.pedido.id === a.data.pedido.id,
      'Ao repetir, o pedido devia manter-se e o código ser novo.',
    );
    await ensure('admin');
    await api('GET', `/api/admin/collection-requests/${antigo}`, undefined, 404);
    await ensure('student');
    return 'Código de 8 caracteres emitido; ao repetir sai um novo e o anterior deixa de valer (a BD só guarda o HMAC).';
  });
  await step(ctx, 'Entrega reservada à equipa e código de utilização única', async () => {
    await api('POST', `/api/admin/collection-requests/${code}/confirm`, undefined, 403);
    await ensure('admin');
    const p = await api('GET', `/api/admin/collection-requests/${code}`);
    assert(
      Number(p.data?.pedido?.achado?.id) === found && Number(p.data.pedido.aluno.id) === studentId,
      'Código associado ao objeto ou aluno errado.',
    );
    const d = await api('POST', `/api/admin/collection-requests/${code}/confirm`, undefined, 201);
    assert(d.data?.pedido?.estado === 'utilizado', 'Código não ficou utilizado.');
    ctx.created.push({ tipo: 'devolucao', id: positiveId(d.data?.devolucao?.id, 'devolução') });
    await api('POST', `/api/admin/collection-requests/${code}/confirm`, undefined, 409);
    return 'Aluno impedido de confirmar a entrega com 403; equipa confirma; segunda utilização bloqueada com 409.';
  });
  await step(ctx, 'Histórico sem duplicados e artigos devolvidos', async () => {
    const hist = await api('GET', '/api/admin/returns');
    const rows = hist.data.devolucoes.filter((x) => Number(x.item_achado_id) === found);
    assert(rows.length === 1, 'Esperada exatamente uma devolução para este achado.');
    for (const id of [found, lost]) {
      const d = await api('GET', `/api/items/${id}`);
      assert(d.data?.artigo?.estado === 'devolvido', 'O artigo #' + id + ' não ficou devolvido.');
      assert(
        d.data.artigo.referencia === (id === lost ? lostReference(lost) : foundReference(found)),
        'A referência mudou depois da entrega.',
      );
    }
    return 'Uma devolução no histórico; perdido e achado devolvidos; referências preservadas.';
  });
}

async function suiteRefusal(ctx) {
  let found, cid;
  await step(ctx, 'Criar achado recebido e reclamação de teste', async () => {
    await ensure('admin');
    await refData();
    found = await createFound(ctx, true);
    cid = await claim(ctx, found);
    return 'Achado #' + found + '; reclamação #' + cid + ' sem perdido associado.';
  });
  await step(ctx, 'Equipa recusa com motivo', async () => {
    await ensure('admin');
    await api('PATCH', `/api/admin/claims/${cid}`, {
      estado: 'recusada',
      motivo_decisao: 'A prova apresentada não identifica este objeto.',
    });
    return 'Decisão de recusa guardada.';
  });
  await step(ctx, 'Aluno vê o motivo da recusa', async () => {
    await ensure('student');
    const r = await api('GET', '/api/claims/mine');
    const c = r.data.reclamacoes.find((x) => Number(x.id) === cid);
    assert(
      c?.estado === 'recusada' && c.motivo_decisao === 'A prova apresentada não identifica este objeto.',
      'Estado ou motivo não aparecem na área do aluno.',
    );
    checkNoSecrets(r.data);
    return 'Recusa e motivo apresentados ao autor da reclamação.';
  });
  await step(ctx, 'Recusa bloqueia nova tentativa e emissão de código', async () => {
    await api('POST', `/api/items/${found}/claims`, { resposta: 'Outra tentativa' }, 409);
    await api('POST', `/api/claims/${cid}/collection-request`, undefined, 409);
    const r = await api('GET', '/api/claims/mine');
    const rows = r.data.reclamacoes.filter((x) => Number(x.item_achado_id) === found);
    assert(rows.length === 1 && rows[0].estado === 'recusada', 'A recusa foi alterada ou houve duplicação.');
    return 'Nova resposta e código bloqueados; reclamação mantém-se recusada.';
  });
}

async function suitePhotos(ctx) {
  let found, photoId;
  await step(ctx, 'Criar achado por entregar para o teste de fotografias', async () => {
    await ensure('student');
    await refData();
    found = await createFound(ctx);
    return 'Achado #' + found;
  });
  await step(ctx, 'Adicionar PNG gerado pelo painel', async () => {
    const r = await api('POST', `/api/items/${found}/photos`, photoForm(), 201);
    photoId = positiveId(r.data?.foto?.id, 'fotografia');
    return 'Fotografia #' + photoId + ' criada no campo foto.';
  });
  await step(ctx, 'Listar fotografias e obter a imagem real', async () => {
    const list = await api('GET', `/api/items/${found}/photos`);
    assert(
      list.data?.fotos?.some((x) => Number(x.id) === photoId),
      'A fotografia não aparece na listagem.',
    );
    const p = await api('GET', `/api/photos/${photoId}`, undefined, 200, { image: true });
    assert(
      p.image && p.bytes > 0 && p.contentType.startsWith('image/png'),
      'A API não devolveu um PNG binário.',
    );
    return 'Fotografia listada e imagem binária recebida.';
  });
  await step(ctx, 'Remover fotografia e verificar ausência', async () => {
    await api('DELETE', `/api/photos/${photoId}`);
    await api('GET', `/api/photos/${photoId}`, undefined, 404);
    const list = await api('GET', `/api/items/${found}/photos`);
    assert(!list.data.fotos.some((x) => Number(x.id) === photoId), 'Fotografia ainda está na listagem.');
    return 'Remoção confirmada por GET 404 e listagem sem a fotografia.';
  });
  await step(ctx, 'Após a receção, o aluno já não altera as fotografias', async () => {
    await receive(ctx, found);
    await ensure('student');
    await api('POST', `/api/items/${found}/photos`, photoForm(), 404);
    return 'Upload pelo aluno bloqueado após receção.';
  });
}

async function suiteManagement(ctx) {
  let editable, resolveId, lost, found, receiver;
  await step(ctx, 'Criar e editar artigo reservado ao cenário', async () => {
    await ensure('admin');
    await refData();
    editable = await createFound(ctx, true);
    const b = {
      ...fixture(ctx, 'Editado'),
      ...verificationFixture(ctx),
      ponto_recolha_id: Number(vars.point_id),
    };
    await api('PUT', `/api/admin/items/${editable}`, b);
    const d = await api('GET', `/api/items/${editable}`);
    assert(d.data?.artigo?.titulo === b.titulo, 'O título não foi atualizado.');
    return 'Artigo #' + editable + ' editado e relido.';
  });
  await step(ctx, 'Arquivar e confirmar idempotência', async () => {
    await api('PATCH', `/api/admin/items/${editable}/archive`);
    await api('PATCH', `/api/admin/items/${editable}/archive`);
    const d = await api('GET', `/api/items/${editable}`);
    assert(d.data?.artigo?.estado === 'arquivado', 'Estado não ficou arquivado.');
    return 'Arquivo e repetição confirmados.';
  });
  await step(ctx, 'Aluno resolve um perdido e pode repetir o pedido', async () => {
    resolveId = await createLost(ctx);
    await api('PATCH', `/api/items/${resolveId}/resolve`);
    await api('PATCH', `/api/items/${resolveId}/resolve`);
    const d = await api('GET', `/api/items/${resolveId}`);
    assert(d.data?.artigo?.estado === 'resolvido', 'Perdido não ficou resolvido.');
    return 'Perdido #' + resolveId + ' resolvido.';
  });
  await step(ctx, 'Preparar os artigos para entrega manual', async () => {
    lost = await createLost(ctx);
    receiver = Number(state.user.id);
    found = await createFound(ctx, true);
    return 'Perdido #' + lost + ' e achado #' + found + ' preparados.';
  });
  await step(ctx, 'Entrega manual única e estado final dos artigos', async () => {
    const b = { recebido_por: receiver, item_perdido_id: lost, match_id: null };
    const d = await api('POST', `/api/admin/items/${found}/return`, b, 201);
    ctx.created.push({ tipo: 'devolucao', id: positiveId(d.data?.devolucao?.id, 'devolução') });
    await api('POST', `/api/admin/items/${found}/return`, b, 409);
    const h = await api('GET', '/api/admin/returns');
    assert(
      h.data.devolucoes.filter((x) => Number(x.item_achado_id) === found).length === 1,
      'Há devoluções em falta ou duplicadas.',
    );
    for (const id of [lost, found]) {
      const r = await api('GET', `/api/items/${id}`);
      assert(r.data?.artigo?.estado === 'devolvido', 'Artigo #' + id + ' não ficou devolvido.');
    }
    return 'Uma entrega no histórico, sem duplicação; ambos os artigos devolvidos.';
  });
}

async function suiteAi(ctx) {
  let lost, found, nid;
  await step(ctx, 'Criar par de artigos semelhantes para a IA', async () => {
    await ensure('student');
    await refData();
    lost = await createLost(ctx);
    found = await createFound(ctx, true);
    await ensure('student');
    return 'Perdido #' + lost + ' e achado recebido #' + found + '. O worker tem de estar ativo.';
  });
  await step(ctx, 'Observar análise e procurar notificação deste perdido', async () => {
    const start = Date.now();
    let analyzed = false;
    while (Date.now() - start < 45000) {
      const own = await api('GET', `/api/items/${lost}`);
      const d = own.data?.artigo;
      if (d?.ia_estado === 'erro') throw new Error('A API indica erro de análise no perdido de teste.');
      analyzed = d?.ia_estado === 'analisado';
      const n = await api('GET', '/api/notifications');
      const hit = n.data?.notificacoes?.find((x) => Number(x.item_id) === lost);
      if (hit) {
        nid = positiveId(hit.id, 'notificação');
        setVar('notification_id', nid);
        return (
          'Notificação #' +
          nid +
          ' recebida para o perdido criado neste cenário. Não comprova qual candidato originou a notificação.'
        );
      }
      $('runDetail').textContent =
        `À espera da IA · ${Math.floor((Date.now() - start) / 1000)} / 45 s · perdido ${analyzed ? 'analisado' : 'a aguardar'}`;
      await pause(2000);
    }
    if (!analyzed)
      throw new Error(
        'O perdido não foi analisado dentro de 45 s. Verifica se o worker está ativo e ligado à mesma base de dados.',
      );
    throw new Skip(
      'Artigo analisado, mas sem notificação observada no prazo. O resultado pode depender dos limiares do comparador.',
    );
  });
  await step(ctx, 'Marcar a notificação criada no cenário como lida', async () => {
    if (!nid) throw new Skip('Não foi observada uma notificação deste cenário.');
    await api('PATCH', `/api/notifications/${nid}/read`);
    const list = await api('GET', '/api/notifications');
    const n = list.data.notificacoes.find((x) => Number(x.id) === nid);
    assert(n && Number(n.lida) === 1, 'A notificação não ficou lida.');
    return 'Apenas a notificação do perdido de teste foi marcada como lida.';
  });
}

const suiteFns = {
  read: suiteRead,
  lifecycle: suiteLifecycle,
  refusal: suiteRefusal,
  photos: suitePhotos,
  management: suiteManagement,
  ai: suiteAi,
};

export { png, suiteFns };
