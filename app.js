// TirzaFit Pro: painel web do profissional (base). Sem build e sem biblioteca: fala direto com o Supabase.
// A chave abaixo é a "anon" (PÚBLICA por desenho). Quem protege os dados é a RLS do banco:
// o profissional só vê paciente com consulta confirmada E só o que o paciente autorizou. Tudo que ele abre vai para o log.
// Todo texto vindo do banco entra por textContent (nunca innerHTML).
'use strict';
const SUPA = 'https://yktmogpfkewnswbiyqtq.supabase.co';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlrdG1vZ3Bma2V3bnN3Yml5cXRxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg1MTIyMzcsImV4cCI6MjExNDA4ODIzN30.YEHhhqYLypmxJ1Idt36tQajiJNIz-lvhtf09MLs-nSI';
const OCIOSO_MS = 30 * 60 * 1000; // sai sozinho depois de 30 min parado
const KEY = 'tirzafit.pro.sessao';

const $ = (id) => document.getElementById(id);
let sessao = null;
let pro = null;
let cfg = {};
let ocioso = null;

// ------------------------------------------------------------------ util
function el(tag, attrs, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat(Infinity)) if (f != null && f !== false) e.append(f instanceof Node ? f : document.createTextNode(String(f)));
  return e;
}
function encher(box, ...filhos) {
  box.replaceChildren(...filhos.flat(Infinity).filter((f) => f != null && f !== false));
}
function novaAba() { // abre já no clique (senão o navegador bloqueia) e corta o acesso de volta ao painel
  const w = window.open('about:blank', '_blank');
  if (w) w.opener = null;
  return w;
}
const p2 = (n) => String(n).padStart(2, '0');
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const quando = (iso) => { const d = new Date(iso); return `${DIAS[d.getDay()]}, ${p2(d.getDate())}/${p2(d.getMonth() + 1)} às ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const dataHora = (iso) => { const d = new Date(iso); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const preco = (c) => (c ? 'R$ ' + (c / 100).toFixed(2).replace('.', ',') : 'Sem custo');
const STATUS = {confirmada: 'Confirmada', concluida: 'Concluída', cancelada: 'Cancelada', aguardando_pagamento: 'Aguardando pagamento', expirada: 'Expirada'};
const ESC = {ficha: 'Ficha', avaliacao: 'Avaliação física', doses: 'Aplicações', sintomas: 'Sintomas', exames: 'Exames'};
const SN = {nao: 'Não', sim: 'Sim', nao_sei: 'Não sabe'};
const GEST = {nao: 'Não', gestante: 'Gestante', amamentando: 'Amamentando', tentando: 'Tentando engravidar', nao_se_aplica: 'Não se aplica'};

async function api(path, {method = 'GET', body, headers = {}} = {}) {
  if (sessao && sessao.expira - Date.now() < 60000) await renovar();
  const r = await fetch(SUPA + path, {
    method,
    headers: {apikey: ANON, 'Content-Type': 'application/json', ...(sessao ? {Authorization: 'Bearer ' + sessao.access} : {}), ...headers},
    body: body == null ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  let j = null;
  try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; }
  if (r.status === 401 && sessao) { sair('Sua sessão venceu. Entre de novo.'); throw new Error('sessao'); }
  return {ok: r.ok, status: r.status, json: j};
}
const rpc = (fn, args) => api('/rest/v1/rpc/' + fn, {method: 'POST', body: args || {}});
const msgErro = (r) => String((r.json && (r.json.message || r.json.msg || r.json.error_description)) || 'Não deu certo. Tente de novo.');

// ------------------------------------------------------------------ sessão
function guardar(j) {
  sessao = {access: j.access_token, refresh: j.refresh_token, expira: Date.now() + (j.expires_in || 3600) * 1000, email: j.user && j.user.email};
  sessionStorage.setItem(KEY, JSON.stringify(sessao)); // some ao fechar a aba
}
async function renovar() {
  const r = await fetch(SUPA + '/auth/v1/token?grant_type=refresh_token', {method: 'POST', headers: {apikey: ANON, 'Content-Type': 'application/json'}, body: JSON.stringify({refresh_token: sessao.refresh})});
  if (r.ok) guardar(await r.json()); else sair('Sua sessão venceu. Entre de novo.');
}
function sair(msg) {
  if (sessao) fetch(SUPA + '/auth/v1/logout', {method: 'POST', headers: {apikey: ANON, Authorization: 'Bearer ' + sessao.access}}).catch(() => {});
  sessao = null; pro = null;
  sessionStorage.removeItem(KEY);
  $('tela-app').hidden = true; $('tela-login').hidden = false;
  $('erro-login').textContent = msg || '';
}
function mexeu() {
  clearTimeout(ocioso);
  ocioso = setTimeout(() => sessao && sair('Saímos por segurança (30 min sem uso).'), OCIOSO_MS);
}
['click', 'keydown', 'scroll'].forEach((ev) => document.addEventListener(ev, mexeu, {passive: true}));

$('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('erro-login').textContent = '';
  const r = await fetch(SUPA + '/auth/v1/token?grant_type=password', {method: 'POST', headers: {apikey: ANON, 'Content-Type': 'application/json'},
    body: JSON.stringify({email: $('email').value.trim().toLowerCase(), password: $('senha').value})});
  if (!r.ok) { $('erro-login').textContent = r.status === 400 ? 'E-mail ou senha não conferem.' : 'Não deu certo. Tente de novo.'; return; }
  guardar(await r.json());
  $('senha').value = '';
  iniciar();
});
$('sair').addEventListener('click', () => sair());

// ------------------------------------------------------------------ início
async function iniciar() {
  const r = await api('/rest/v1/profissionais?select=*&limit=1&user_id=eq.' + encodeURIComponent(await meuId()));
  pro = r.ok && r.json && r.json[0];
  if (!pro) { sair('Esta conta não tem perfil de profissional.'); return; }
  const c = await api('/rest/v1/tele_config?select=chave,valor');
  cfg = {}; (c.json || []).forEach((x) => (cfg[x.chave] = x.valor));
  $('faixa-teste').hidden = !(cfg.modo === 'teste' || pro.teste);
  $('pro-nome').textContent = pro.nome;
  $('pro-reg').textContent = `${pro.conselho} ${pro.registro}/${pro.uf} · ${pro.status === 'verificado' ? 'registro conferido' : 'aguardando conferência do registro'}`;
  $('tela-login').hidden = true; $('tela-app').hidden = false;
  mexeu();
  aba('agenda');
}
async function meuId() {
  const r = await api('/auth/v1/user');
  return r.ok && r.json ? r.json.id : '';
}

document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => aba(b.dataset.aba)));
$('voltar').addEventListener('click', () => aba('agenda'));
function aba(nome) {
  document.querySelectorAll('.abas button').forEach((b) => b.classList.toggle('on', b.dataset.aba === nome));
  ['agenda', 'paciente', 'horarios', 'perfil'].forEach((a) => ($('aba-' + a).hidden = a !== nome));
  if (nome === 'agenda') carregarAgenda();
  if (nome === 'horarios') carregarHorarios();
  if (nome === 'perfil') carregarPerfil();
}

// ------------------------------------------------------------------ agenda
async function carregarAgenda() {
  const box = $('lista-agenda');
  encher(box, el('p', {class: 'sub'}, 'Carregando...'));
  const r = await rpc('pro_agenda');
  if (!r.ok) { encher(box, el('p', {class: 'erro'}, msgErro(r))); return; }
  const agora = Date.now();
  const lista = r.json || [];
  const prox = lista.filter((c) => c.status === 'confirmada' && Date.parse(c.fim) + 2 * 3600000 > agora).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const resto = lista.filter((c) => !prox.includes(c));
  encher(box, 
    el('h3', {}, `Próximas (${prox.length})`),
    prox.length ? prox.map(cardConsulta) : el('p', {class: 'sub'}, 'Nenhuma consulta confirmada por enquanto.'),
    resto.length ? el('h3', {class: 'mt24'}, 'Histórico') : null,
    resto.slice(0, 50).map(cardConsulta),
  );
}
function cardConsulta(c) {
  const ativa = c.status === 'confirmada';
  return el('div', {class: 'card cons'},
    el('div', {class: 'q'}, el('b', {}, c.paciente_nome), quando(c.inicio),
      el('div', {}, (c.autorizacoes || []).length ? c.autorizacoes.map((a) => el('span', {class: 'tag'}, ESC[a] || a)) : el('span', {class: 'tag nao'}, 'nada autorizado'))),
    el('span', {class: 'pill ' + c.status}, STATUS[c.status] || c.status),
    el('button', {class: 'btn-linha', onclick: () => abrirPaciente(c)}, 'Abrir paciente'),
    ativa ? el('button', {class: 'btn', onclick: () => entrarVideo(c.consulta_id)}, 'Entrar no vídeo') : null,
  );
}
async function entrarVideo(id) {
  const w = novaAba();
  const r = await rpc('entrar_sala', {p_consulta: id});
  if (!r.ok) { if (w) w.close(); alert(msgErro(r)); return; }
  const url = r.json + '#config.prejoinConfig.enabled=true&userInfo.displayName=' + encodeURIComponent(JSON.stringify(pro.nome.replace(/\s*\[TESTE\]/, '')));
  if (w) w.location.href = url; else alert('Libere as janelas (pop-up) deste site para abrir o vídeo.');
}

// ------------------------------------------------------------------ paciente
async function abrirPaciente(c) {
  aba('paciente');
  const box = $('paciente');
  encher(box, el('p', {class: 'sub'}, 'Carregando...'));
  const r = await rpc('pro_ver_paciente', {p_paciente: c.paciente_id});
  if (!r.ok) { encher(box, el('p', {class: 'erro'}, 'Sem acesso a este paciente.')); return; }
  const d = r.json;
  const f = d.ficha;
  const nao = (o) => el('p', {class: 'bloq'}, `O paciente não autorizou ${o}.`);
  const ativa = c.status === 'confirmada';
  encher(box, 
    el('div', {class: 'card cons'},
      el('div', {class: 'q'}, el('h2', {}, c.paciente_nome), quando(c.inicio) + ' · ' + (STATUS[c.status] || c.status)),
      ativa ? el('button', {class: 'btn', onclick: () => entrarVideo(c.consulta_id)}, 'Entrar no vídeo') : null,
      ativa ? el('button', {class: 'btn-linha', onclick: () => concluir(c)}, 'Marcar como concluída') : null,
      ativa ? el('button', {class: 'btn-linha btn-perigo', onclick: () => cancelar(c)}, 'Cancelar') : null),
    el('div', {}, 'Autorizou: ', (d.autorizacoes || []).length ? d.autorizacoes.map((a) => el('span', {class: 'tag'}, ESC[a] || a)) : el('span', {class: 'tag nao'}, 'nada')),
    el('div', {class: 'card'}, el('h3', {}, 'Ficha pré-consulta'), f ? fichaDl(f, d) : nao('a ficha')),
    el('div', {class: 'grid2'},
      el('div', {class: 'card'}, el('h3', {}, 'Avaliação física e peso'), d.avaliacao ? tabelaAvaliacao(d.avaliacao) : nao('a avaliação física')),
      el('div', {class: 'card'}, el('h3', {}, 'Aplicações registradas'), d.doses ? tabelaDoses(d.doses) : nao('o histórico de aplicações'))),
    el('div', {class: 'card'}, el('h3', {}, 'Sintomas'), d.sintomas ? tabelaSintomas(d.sintomas) : nao('os sintomas')),
    pro.tipo === 'medico' ? el('div', {class: 'card'}, el('h3', {}, 'Receita digital'),
      el('p', {class: 'sub'}, 'A prescrição é feita por você na Memed, com seu certificado ICP-Brasil (o TirzaFit não sugere remédio nem dose).'),
      el('button', {class: 'btn-linha', disabled: true, title: 'Integração em preparação'}, 'Prescrever na Memed (em preparação)')) : null,
    blocoNotas(c, d.notas || []),
  );
}
function fichaDl(f, d) {
  const linhas = [
    ['Nome', f.nome], ['Nascimento', f.nascimento ? f.nascimento.split('-').reverse().join('/') : '-'], ['Sexo', {f: 'Feminino', m: 'Masculino', outro: 'Outro'}[f.sexo] || '-'],
    ['Doenças', f.comorbidades], ['Remédios em uso', f.remedios], ['Alergias', f.alergias], ['Cirurgias', f.cirurgias],
    ['Gravidez/amamentação', GEST[f.gestacao]], ['Pancreatite', SN[f.pancreatite]], ['Câncer medular de tireoide/MEN2 (pessoal ou família)', SN[f.tireoide_men2_familia]],
    ['Pressão', f.pressao], ['Glicemia', f.glicemia], ['Objetivo', f.objetivo],
  ];
  const ex = Array.isArray(f.exames) ? f.exames : [];
  return el('div', {},
    el('dl', {}, linhas.map(([k, v]) => [el('dt', {}, k), el('dd', {}, v || '-')])),
    el('p', {class: 'mini'}, `Preenchida em ${dataHora(f.criado_em)} · ${d.fichas_versoes || 1} versão(ões) guardada(s). Respostas do paciente, sem interpretação automática.`),
    el('h3', {class: 'mt14'}, 'Exames'),
    !ex.length ? el('p', {class: 'sub'}, 'Nenhum exame anexado.') : !d.exames_ok ? el('p', {class: 'bloq'}, 'O paciente não autorizou abrir os exames.') :
      ex.map((x) => el('button', {class: 'btn-linha m4', onclick: () => abrirExame(x, f, d)}, '📄 ' + x.nome)),
  );
}
async function abrirExame(x, f) {
  const w = novaAba();
  const r = await api('/storage/v1/object/sign/exames/' + x.path.split('/').map(encodeURIComponent).join('/'), {method: 'POST', body: {expiresIn: 120}});
  if (!r.ok || !r.json || !r.json.signedURL) { if (w) w.close(); alert('Não foi possível abrir (autorização retirada?).'); return; }
  rpc('registrar_acesso', {p_paciente: f.paciente_id || x.path.split('/')[0], p_acao: 'viu_exame', p_detalhe: x.nome});
  const url = SUPA + '/storage/v1' + r.json.signedURL;
  if (w) w.location.href = url; else alert('Libere as janelas (pop-up) deste site para abrir o exame.');
}
function tabela(cab, linhas) {
  if (!linhas.length) return el('p', {class: 'sub'}, 'Sem registros no período.');
  return el('table', {}, el('thead', {}, el('tr', {}, cab.map((h) => el('th', {}, h)))), el('tbody', {}, linhas.map((l) => el('tr', {}, l.map((v) => el('td', {}, v == null ? '-' : String(v)))))));
}
const rodape = (b) => el('p', {class: 'mini'}, `Enviado pelo paciente em ${dataHora(b.em)} · período ${b.conteudo.periodo || '-'} · ${b.conteudo.origem || ''}`);
function tabelaAvaliacao(b) {
  const c = b.conteudo;
  return el('div', {}, tabela(['Data', 'Peso', 'Gordura (faixa)', 'Método', 'Cintura'], (c.avaliacoes || []).map((a) => [a.data, a.pesoKg ? a.pesoKg + ' kg' : '-', a.gordura, a.metodo, a.cintura])),
    (c.pesos || []).length ? el('p', {class: 'mini'}, 'Peso: ' + c.pesos.map((p) => `${p.data} ${p.kg} kg`).join(' · ')) : null, rodape(b));
}
function tabelaDoses(b) {
  const c = b.conteudo;
  const rx = c.receita;
  return el('div', {}, rx ? el('p', {class: 'mini'}, `Receita cadastrada pelo paciente: ${rx.doseMg} mg · ${rx.aparelho}${rx.medico ? ' · ' + rx.medico : ''}`) : null,
    tabela(['Data', 'mg', 'UI', 'Aparelho', 'Local'], (c.doses || []).map((d) => [d.data, d.mg, d.ui, d.aparelho, d.local])), rodape(b));
}
function tabelaSintomas(b) {
  const c = b.conteudo;
  return el('div', {}, tabela(['Data', 'Nota do dia', 'Resumo', 'Obs.'], (c.sintomas || []).map((s) => [s.data, s.nota, s.resumo, s.obs])), rodape(b));
}
function blocoNotas(c, notas) {
  const daConsulta = notas.filter((n) => n.consulta_id === c.consulta_id);
  const outras = notas.filter((n) => n.consulta_id !== c.consulta_id);
  const ultima = daConsulta[0];
  const txt = el('textarea', {rows: 6, maxlength: 20000, placeholder: 'Anotações da consulta (anamnese, conduta, orientações). Fica guardado por 20 anos: não se apaga, cada correção vira uma nova versão.'});
  if (ultima) txt.value = ultima.texto;
  const msg = el('p', {class: 'ok'});
  const salvar = el('button', {class: 'btn', onclick: async () => {
    if (!txt.value.trim()) return;
    salvar.disabled = true;
    const r = await rpc('nova_nota', {p_consulta: c.consulta_id, p_texto: txt.value.trim()});
    salvar.disabled = false;
    if (!r.ok) { msg.className = 'erro'; msg.textContent = msgErro(r); return; }
    msg.className = 'ok'; msg.textContent = 'Salvo como nova versão.';
    abrirPaciente(c);
  }}, ultima ? 'Salvar nova versão' : 'Salvar nota');
  return el('div', {class: 'card'}, el('h3', {}, 'Prontuário · notas desta consulta'),
    c.status === 'confirmada' || c.status === 'concluida' ? [txt, el('div', {class: 'mt10'}, salvar), msg] : el('p', {class: 'sub'}, 'Consulta cancelada: sem novas notas.'),
    daConsulta.map((n, i) => el('div', {class: 'nota' + (i ? ' antiga' : '')}, el('div', {class: 'mini'}, `Versão ${n.versao} · ${dataHora(n.em)}${i ? ' (substituída)' : ''}`), n.texto)),
    outras.length ? el('h3', {class: 'mt18'}, 'Consultas anteriores') : null,
    outras.map((n) => el('div', {class: 'nota antiga'}, el('div', {class: 'mini'}, `Versão ${n.versao} · ${dataHora(n.em)}`), n.texto)));
}
async function concluir(c) {
  if (!confirm('Marcar a consulta como concluída?')) return;
  const r = await rpc('concluir_consulta', {p_consulta: c.consulta_id});
  if (!r.ok) return alert(msgErro(r));
  c.status = 'concluida'; abrirPaciente(c);
}
async function cancelar(c) {
  const motivo = prompt('Motivo do cancelamento (o paciente vê):', 'Imprevisto do profissional');
  if (motivo == null) return;
  const r = await rpc('cancelar_consulta', {p_consulta: c.consulta_id, p_motivo: motivo});
  if (!r.ok) return alert(msgErro(r));
  aba('agenda');
}

// ------------------------------------------------------------------ horários
async function carregarHorarios() {
  const box = $('lista-horarios');
  const de = new Date(Date.now() - 3600000).toISOString();
  const r = await api(`/rest/v1/horarios?select=id,inicio,fim,status&profissional_id=eq.${pro.id}&inicio=gt.${encodeURIComponent(de)}&order=inicio&limit=400`);
  if (!r.ok) { encher(box, el('p', {class: 'erro'}, msgErro(r))); return; }
  const porDia = {};
  (r.json || []).forEach((h) => { const k = h.inicio.slice(0, 10); (porDia[k] = porDia[k] || []).push(h); });
  encher(box, ...Object.entries(porDia).map(([, hs]) => el('div', {class: 'card'},
    el('h3', {}, quando(hs[0].inicio).split(' às ')[0] + ` · ${hs.filter((h) => h.status === 'livre').length} livres`),
    hs.map((h) => el('span', {class: 'hor ' + h.status}, quando(h.inicio).split(' às ')[1] + (h.status === 'reservado' ? ' · reservado' : h.status === 'bloqueado' ? ' · bloqueado' : ''),
      h.status !== 'reservado' ? el('button', {title: h.status === 'livre' ? 'Bloquear' : 'Liberar', onclick: () => trocarHorario(h)}, h.status === 'livre' ? '⏸' : '▶') : null,
      h.status !== 'reservado' ? el('button', {title: 'Apagar', onclick: () => apagarHorario(h)}, '✕') : null)))));
  if (!Object.keys(porDia).length) encher(box, el('p', {class: 'sub'}, 'Nenhum horário aberto.'));
}
async function trocarHorario(h) {
  await api(`/rest/v1/horarios?id=eq.${h.id}`, {method: 'PATCH', body: {status: h.status === 'livre' ? 'bloqueado' : 'livre'}, headers: {Prefer: 'return=minimal'}});
  carregarHorarios();
}
async function apagarHorario(h) {
  await api(`/rest/v1/horarios?id=eq.${h.id}`, {method: 'DELETE'});
  carregarHorarios();
}
$('form-horario').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ini = new Date(`${$('h-dia').value}T${$('h-ini').value}:00`);
  if (!(ini > new Date())) return alert('Escolha um horário no futuro.');
  const fim = new Date(ini.getTime() + (pro.duracao_min || 30) * 60000);
  const r = await api('/rest/v1/horarios', {method: 'POST', body: {profissional_id: pro.id, inicio: ini.toISOString(), fim: fim.toISOString()}, headers: {Prefer: 'return=minimal'}});
  if (!r.ok) alert(r.status === 409 ? 'Esse horário já existe.' : msgErro(r));
  carregarHorarios();
});

// ------------------------------------------------------------------ perfil
function carregarPerfil() {
  $('p-esp').value = pro.especialidade || '';
  $('p-bio').value = pro.bio || '';
  $('p-preco').value = Math.round((pro.preco_centavos || 0) / 100);
  $('p-dur').value = pro.duracao_min || 30;
  $('perfil-ok').textContent = '';
}
$('form-perfil').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {especialidade: $('p-esp').value.trim() || null, bio: $('p-bio').value.trim() || null,
    preco_centavos: Math.max(0, Math.round(Number($('p-preco').value) * 100)), duracao_min: Math.max(10, Math.min(180, Number($('p-dur').value) || 30))};
  const r = await api(`/rest/v1/profissionais?id=eq.${pro.id}`, {method: 'PATCH', body, headers: {Prefer: 'return=representation'}});
  if (!r.ok || !r.json || !r.json[0]) { $('perfil-ok').className = 'erro'; $('perfil-ok').textContent = msgErro(r); return; }
  pro = r.json[0];
  $('perfil-ok').className = 'ok'; $('perfil-ok').textContent = 'Salvo.';
});

// ------------------------------------------------------------------ abrir
(function () {
  try { sessao = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { sessao = null; }
  if (sessao) iniciar(); else $('tela-login').hidden = false;
}());
