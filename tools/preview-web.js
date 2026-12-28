// Gera a prévia do sistema para o navegador: preview/index.html (um único arquivo).
// Usa o mesmo HTML, CSS e JS do aplicativo, com uma API simulada na memória (dados de exemplo).
// Uso: node tools/preview-web.js
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(raiz, 'src', 'renderer', f), 'utf8');
const svgUri = (f) => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(raiz, 'src', 'renderer', 'img', f)).toString('base64');
const uris = { 'logo-acai-da-gi.svg': svgUri('logo-acai-da-gi.svg'), 'brand-mark.svg': svgUri('brand-mark.svg'), 'finance-illustration.svg': svgUri('finance-illustration.svg'), 'background-waves.svg': svgUri('background-waves.svg') };
const trocaImgs = (s) => s.replace(/img\/([\w-]+\.svg)/g, (_m, n) => uris[n]);

// corpo da página (sem <head>, sem <script src>)
let corpo = R('index.html').split('<body>')[1].split('</body>')[0];
corpo = corpo.replace(/<script src="[^"]+"><\/script>\s*/g, '');
corpo = trocaImgs(corpo);
corpo = corpo.replace('<span>Controle Financeiro</span></header>', '<span>Controle Financeiro</span><em class="prev-tag">Prévia no navegador · dados de exemplo</em></header>');
corpo = corpo.replace('<p id="lAjuda"', '<p class="prev-hint">Nesta prévia, qualquer usuário e senha entram.</p>\n        <p id="lAjuda"');

const css = trocaImgs(R('style.css')) + `
/* ----- ajustes só da prévia ----- */
body { overflow: auto; }
.prev-tag { margin-left: auto; margin-right: 1rem; font-style: normal; font-size: .75rem; padding: .15rem .6rem; border-radius: 999px; background: rgba(192,132,252,.25); color: #F1E6FF; white-space: nowrap; }
.prev-hint { margin: .6rem 0 0; text-align: center; font-size: .8rem; color: #CDB5F0; }
#login, #app { min-height: 560px; }
#prevExtrato { position: fixed; inset: 0; z-index: 200; background: rgba(30,10,60,.6); display: flex; flex-direction: column; align-items: center; padding: 1rem; gap: .6rem; }
#prevExtrato .pe-barra { width: min(52rem, 100%); display: flex; justify-content: space-between; align-items: center; gap: 1rem; color: #fff; font-weight: 600; }
#prevExtrato .pe-folha { width: min(52rem, 100%); flex: 1; overflow: auto; border-radius: 8px; background: #fff; color: #222; }
@media (max-width: 760px) {
  #main { padding: 1rem; }
  .table-wrap { overflow-x: auto; }
  .banner { padding: .8rem; }
  .banner h1 { font-size: 1.2rem; }
  .banner-actions { width: 100%; }
  #main { overflow-x: hidden; }
  .kpi .v { font-size: 1.3rem; }
  .prev-tag { display: none; }
  #toast { max-width: 92vw; }
  .modal { width: 92vw; }
}
`;

const mock = `
(function () {
  const C = window.Core;
  const guardar = (f) => { try { return f(); } catch (_) { return null; } };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const iso = (mesesAtras, dia) => { const h = new Date(); const d = new Date(h.getFullYear(), h.getMonth() - mesesAtras, dia); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };

  // dados de exemplo
  let data = C.emptyData();
  ['Projeto', 'Invictus', 'Delivery', 'Loja', 'Contecnica'].forEach((n) => C.addEstab(data, n));
  const mov = [
    [0,0,3,'entrada','1.250,00','Pix'],[0,0,5,'saida','320,00','Dinheiro'],[0,0,9,'entrada','780,50','Cartão Débito'],
    [1,0,2,'entrada','2.350,00','Pix'],[1,0,6,'saida','780,40','Boleto'],[1,0,9,'entrada','1.890,90','Cartão Crédito'],
    [2,0,3,'entrada','960,00','Dinheiro'],[2,0,12,'saida','410,00','Transferência'],
    [3,0,5,'entrada','4.120,00','Pix'],[3,0,14,'saida','1.250,00','Boleto'],
    [4,0,8,'entrada','2.780,00','Cartão Débito'],[4,0,16,'saida','530,90','Dinheiro'],
    [0,1,4,'entrada','1.700,00','Pix'],[0,1,18,'saida','620,00','Dinheiro'],[3,1,10,'entrada','3.300,00','Pix'],[3,1,22,'saida','890,00','Transferência'],
  ];
  mov.forEach(([i, m, d, tipo, valor, forma]) => C.addLanc(data, { estabId: data.estabelecimentos[i].id, data: iso(m, d), tipo, valor, forma }));

  // vendas de exemplo da Planilha Principal (nomes fictícios)
  const CLIENTES = ['ANA PAULA', 'BRUNO', 'CARLA', 'DIEGO', 'EDUARDA', 'FÁBIO', 'GABRIELA', 'HENRIQUE', 'ÍRIS', 'JOÃO'];
  const PRODUTOS = [['1 CAFE', '2,50'], ['1 SAND', '10,00'], ['1 AGUA', '3,00'], ['1 AÇAÍ 300ML', '12,00'], ['1 SUCO LATA', '7,00'], ['1 BARRINHA', '6,00'], ['1 AGUA C/ GÁS', '4,00'], ['1 PAÇOCA', '1,00'], ['1 AÇAÍ 500ML', '17,00']];
  let semente = 7; const sorteio = (n) => { semente = (semente * 16807) % 2147483647; return semente % n; };
  const hoje = new Date().getDate();
  [[0, Math.max(1, Math.min(hoje, 28)), 45], [1, 28, 60]].forEach(([m, ultimoDia, qtd]) => {
    for (let k = 0; k < qtd; k++) {
      const dia = 1 + Math.floor((k * ultimoDia) / qtd);
      const itens = []; const n = 1 + sorteio(3);
      for (let j = 0; j < n; j++) { const p = PRODUTOS[sorteio(PRODUTOS.length)]; itens.push({ produto: p[0], valor: p[1] }); }
      C.addVenda(data, { cliente: CLIENTES[sorteio(CLIENTES.length)], data: iso(m, dia), itens });
    }
  });

  // extrato: no aplicativo vira PDF; na prévia abre por cima da tela
  function mostrarExtrato(html) {
    const velho = document.getElementById('prevExtrato'); if (velho) velho.remove();
    const el = document.createElement('div'); el.id = 'prevExtrato';
    el.innerHTML = '<div class="pe-barra"><span>Prévia do extrato. No aplicativo, ele é salvo em PDF para enviar.</span><button class="btn small" type="button">Fechar</button></div><div class="pe-folha"></div>';
    // o extrato é um documento inteiro: o estilo e o corpo dele vão para um bloco isolado da tela
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const estilo = [...doc.querySelectorAll('style')].map((x) => x.textContent).join(' ').split('body {').join('.pe-corpo {');
    const raiz = el.querySelector('.pe-folha').attachShadow({ mode: 'open' });
    raiz.innerHTML = '<style>' + estilo + '</style><div class="pe-corpo">' + doc.body.innerHTML + '</div>';
    el.querySelector('button').onclick = () => el.remove();
    document.body.appendChild(el);
  }

  const OPS = {
    addEstab: (d, p) => C.addEstab(d, p.nome),
    addEstabs: (d, p) => { let criados = 0; for (const nome of p.nomes || []) { if (!d.estabelecimentos.some((e) => C.norm(e.nome) === C.norm(nome))) { C.addEstab(d, nome); criados++; } } return { criados }; },
    renameEstab: (d, p) => C.renameEstab(d, p.id, p.nome),
    removeEstab: (d, p) => C.removeEstab(d, p.id),
    addLanc: (d, p) => C.addLanc(d, p),
    updateLanc: (d, p) => C.updateLanc(d, p.id, p),
    deleteLanc: (d, p) => C.deleteLanc(d, p.id),
    addVenda: (d, p) => C.addVenda(d, p),
    updateVenda: (d, p) => C.updateVenda(d, p.id, p),
    deleteVenda: (d, p) => C.deleteVenda(d, p.id),
  };
  let logado = false;
  let aoAtualizar = null;
  const NOTAS = ['Extrato em PDF para enviar aos clientes (Planilha Principal) e aos estabelecimentos, com o total a pagar.', 'Marque nas listas só as vendas ou os lançamentos que devem entrar no extrato.'];
  const NOTAS_ANTIGAS = ['Agora você pode alterar o usuário e a senha: clique no seu nome no menu lateral ou use o cartão "Acesso ao sistema" em Estabelecimentos.', 'Corrigido o nome do usuário padrão para acai.giselle (o acesso antigo continua funcionando até você trocá-lo).', 'Este aviso agora mostra o que mudou em cada atualização.'];
  // na prévia, o aviso de nova versão aparece sozinho alguns segundos depois do login
  function simularAtualizacao() {
    const e = (o) => { if (aoAtualizar) aoAtualizar(Object.assign({ atual: '1.1.11', versao: '1.1.12', pct: 0, notas: NOTAS }, o)); };
    setTimeout(() => e({ estado: 'baixando', pct: 40 }), 5000);
    setTimeout(() => e({ estado: 'pronta', pct: 100 }), 8000);
  }
  const conta = { usuario: 'acai.giselle', senha: 'senho123456' };   // na prévia a senha atual de teste é senho123456
  let bk = null; // backup automático simulado
  const bkStatus = () => ({ ok: true, pasta: bk ? bk.pasta : null, ultimo: bk ? bk.ultimo : null, erro: null, aviso: null, ligado: !!bk });
  const SEM_ARQUIVO = { ok: false, error: 'Na prévia não dá para salvar ou abrir arquivos. No aplicativo instalado isso funciona normalmente.' };
  const ok = (v) => Promise.resolve(v);

  window.api = {
    authStatus: () => ok({ logado }),
    login: (usuario, senha, lembrar) => {
      if (!String(usuario || '').trim() || !String(senha || '')) return ok({ ok: false, error: 'Usuário ou senha incorretos.' });
      logado = true; simularAtualizacao();
      guardar(() => { if (lembrar) localStorage.setItem('prev_acesso', JSON.stringify({ usuario, senha })); else localStorage.removeItem('prev_acesso'); });
      return ok({ ok: true });
    },
    lembrado: () => ok(guardar(() => JSON.parse(localStorage.getItem('prev_acesso'))) || null),
    logout: () => { logado = false; return ok({ ok: true }); },
    getState: () => ok(logado ? { data: clone(data), recovered: null, dataDir: '(prévia)', version: '1.0.0' } : { ok: false, auth: true, error: 'Faça login para continuar.' }),
    op: (name, payload) => {
      const fn = OPS[name]; if (!fn) return ok({ ok: false, error: 'Operação desconhecida.' });
      const antes = clone(data);
      try { const result = fn(data, payload || {}); return ok({ ok: true, data: clone(data), result }); }
      catch (e) { data = antes; return ok({ ok: false, error: e.message }); }
    },
    exportExcel: () => ok(SEM_ARQUIVO), exportPdf: () => ok(SEM_ARQUIVO), backupSave: () => ok(SEM_ARQUIVO),
    backupRestore: () => ok(SEM_ARQUIVO), importXlsx: () => ok(SEM_ARQUIVO),
    exportPrincipal: () => ok(SEM_ARQUIVO), importPrincipal: () => ok(SEM_ARQUIVO),
    principalPdf: ({ mes, ano, busca, ids }) => {
      if (!window.Extrato.vendasPorCliente(data, mes, ano, busca, ids).length) return ok({ ok: false, error: busca ? 'Nenhuma venda de "' + busca + '" em ' + C.periodoLabel(mes, ano) + '.' : 'Nenhuma venda em ' + C.periodoLabel(mes, ano) + '.' });
      mostrarExtrato(window.Extrato.extratoClientesHTML(data, mes, ano, busca, undefined, ids)); return ok({ ok: false, canceled: true });
    },
    estabPdf: ({ estabId, mes, ano, ids }) => { mostrarExtrato(window.Extrato.extratoEstabHTML(data, estabId, mes, ano, undefined, ids)); return ok({ ok: false, canceled: true }); },
    updateStatus: () => ok({ estado: 'atualizado', atual: '1.0.0', versao: null, pct: 0 }),
    updateCheck: () => ok({ estado: 'atualizado', atual: '1.0.0', versao: null, pct: 0 }),
    updateInstall: () => ok({ ok: false }), onUpdate: (cb) => { aoAtualizar = cb; },
    backupStatus: () => ok(bkStatus()),
    backupEscolher: () => { bk = { pasta: 'G:\Meu Drive\Financeiro (exemplo)', ultimo: new Date().toISOString(), erro: null }; return ok(bkStatus()); },
    backupAgora: () => { if (bk) bk.ultimo = new Date().toISOString(); return ok(bkStatus()); },
    backupRemover: () => { bk = null; return ok(bkStatus()); },
    showInFolder: () => ok(),
    contaGet: () => ok({ ok: true, usuario: conta.usuario }),
    contaAlterar: (atual, usuario, nova) => {
      if (atual !== conta.senha) return ok({ ok: false, error: 'A senha atual não está correta.' });
      const u = String(usuario || '').trim() || conta.usuario;
      if (u.length < 3) return ok({ ok: false, error: 'O usuário precisa ter de 3 a 40 letras.' });
      if (u.indexOf(" ") >= 0) return ok({ ok: false, error: 'O usuário não pode ter espaços.' });
      if (nova && nova.length < 6) return ok({ ok: false, error: 'A senha nova precisa ter de 6 a 64 caracteres.' });
      if (!nova && u === conta.usuario) return ok({ ok: false, error: 'Nada foi alterado. Escreva um usuário ou uma senha nova.' });
      conta.usuario = u; if (nova) conta.senha = nova;
      return ok({ ok: true, usuario: u });
    },
  };
})();
`;

const html = `<title>Controle Financeiro</title>
<style>
${css}
</style>
${corpo}
<script>${R('core.js')}</script>
<script>window.EXTRATO_LOGO = ${JSON.stringify(uris['logo-acai-da-gi.svg'])};</script>
<script>${fs.readFileSync(path.join(raiz, 'src', 'extrato.js'), 'utf8')}</script>
<script>${mock}</script>
<script>${R('app.js')}</script>
<script>${R('tour.js')}</script>
<script>try { if (window.innerWidth < 760 && window.__cf) window.__cf.setSidebar(true, false); } catch (_) {}</script>
`;
fs.mkdirSync(path.join(raiz, 'preview'), { recursive: true });
fs.writeFileSync(path.join(raiz, 'preview', 'index.html'), html);
console.log('preview/index.html', (html.length / 1024).toFixed(0) + ' KB');
