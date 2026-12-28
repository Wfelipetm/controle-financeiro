(function () {
  'use strict';
  const C = window.Core;
  const api = window.api;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const agora = new Date();
  function novaVendaForm(manterData) {
    return { cliente: '', data: manterData || C.todayISO(), itens: Array.from({ length: C.MAX_ITENS }, () => ({ produto: '', valor: '' })) };
  }
  const S = {
    data: null, info: {},
    view: { name: 'resumo', estabId: null },
    mes: agora.getMonth() + 1, ano: agora.getFullYear(),
    editId: null, flashId: null, focus: null,
    form: { data: C.todayISO(), tipo: 'entrada', forma: 'Dinheiro', valor: '' },
    formError: '', estabError: '', busca: '',
    // Planilha Principal (vendas por cliente) tem período e formulário próprios
    pMes: agora.getMonth() + 1, pAno: agora.getFullYear(), pPag: 1, pBusca: '', pSel: new Set(), eSel: new Set(), pResumoTodos: false, pEditId: null, pFlashId: null, pError: '',
    pForm: novaVendaForm(),
  };
  const PADRAO = ['Projeto', 'Invictus', 'Delivery', 'Loja', 'Contecnica'];

  // ---------- avisos e janelas ----------
  let toastTimer = null; let toastAction = null;
  function toast(msg, opts = {}) {
    const el = $('#toast');
    el.className = opts.erro ? 'erro' : '';
    el.innerHTML = `<span>${esc(msg)}</span>` + (opts.action ? `<button id="toastBtn">${esc(opts.action.label)}</button>` : '');
    toastAction = opts.action ? opts.action.fn : null;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), opts.action ? 9000 : 4200);
  }

  function modal({ title, message = '', input = null, okText = 'OK', cancelText = 'Cancelar', danger = false }) {
    return new Promise((resolve) => {
      const root = $('#modalRoot');
      root.innerHTML = `<div class="overlay"><div class="modal" role="dialog" aria-modal="true">
        <h3>${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ''}
        ${input !== null ? `<input type="text" id="mInput" value="${esc(input)}" maxlength="40">` : ''}
        <div class="btns">${cancelText ? `<button class="btn light" id="mCancel">${esc(cancelText)}</button>` : ''}
        <button class="btn ${danger ? 'danger' : ''}" id="mOk">${esc(okText)}</button></div></div></div>`;
      const done = (ok) => {
        const v = input !== null ? $('#mInput').value : null;
        root.innerHTML = '';
        document.removeEventListener('keydown', onKey, true);
        resolve({ ok, value: v });
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); done(false); }
        else if (e.key === 'Enter') { e.preventDefault(); done(document.activeElement && document.activeElement.id === 'mCancel' ? false : true); }
      };
      document.addEventListener('keydown', onKey, true);
      $('#mOk').onclick = () => done(true);
      if ($('#mCancel')) $('#mCancel').onclick = () => done(false);
      if (input !== null) { $('#mInput').focus(); $('#mInput').select(); }
      else if (danger && $('#mCancel')) $('#mCancel').focus();
      else $('#mOk').focus();
    });
  }

  // ---------- utilidades de período ----------
  function shiftPeriod(d) {
    if (S.mes === 0) { S.ano += d; return; }
    let m = S.mes + d; let a = S.ano;
    if (m < 1) { m = 12; a--; } else if (m > 12) { m = 1; a++; }
    S.mes = m; S.ano = a;
  }
  /** Se o lançamento cai fora do período mostrado, vai para o mês dele. */
  function ajustarPeriodoPara(dataISO) {
    const y = C.yearOf(dataISO); const m = C.monthOf(dataISO);
    if (S.ano !== y || (S.mes !== 0 && S.mes !== m)) { S.ano = y; if (S.mes !== 0) S.mes = m; return true; }
    return false;
  }
  function irParaUltimoLancamentoSeVazio() {
    if (!S.data.lancamentos.length) return;
    const tem = S.data.lancamentos.some((l) => C.inPeriod(l, S.mes, S.ano));
    if (tem) return;
    const ultimo = S.data.lancamentos.map((l) => l.data).sort().pop();
    S.ano = C.yearOf(ultimo); S.mes = C.monthOf(ultimo);
  }
  const centsToInput = (c) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;

  function periodControls() {
    const anos = new Set(C.anosDisponiveis(S.data)); anos.add(S.ano);
    const optAnos = [...anos].sort((a, b) => a - b).map((a) => `<option value="${a}" ${a === S.ano ? 'selected' : ''}>${a}</option>`).join('');
    const optMeses = `<option value="0" ${S.mes === 0 ? 'selected' : ''}>Ano todo</option>` +
      C.MESES.map((m, i) => `<option value="${i + 1}" ${S.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('');
    return `<div class="period">
      <button class="icon-btn" data-action="prevMes" title="Anterior">◀</button>
      <label>Mês <select id="selMes">${optMeses}</select></label>
      <label>Ano <select id="selAno">${optAnos}</select></label>
      <button class="icon-btn" data-action="nextMes" title="Próximo">▶</button>
      <button class="btn light small" data-action="mesAtual">Mês atual</button>
    </div>`;
  }

  // ---------- telas ----------
  const SVG = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const ICO_RESUMO = SVG('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>');
  const ICO_LOJA = SVG('<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0"/><path d="M5 12v8h14v-8M10 20v-5h4v5"/>');
  const ICO_PLANILHA = SVG('<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4v16"/>');
  function navBtn(ativo, acao, extra, icone, texto) {
    return `<button class="nav-btn ${ativo ? 'active' : ''}" data-action="${acao}" ${extra} title="${esc(texto)}" aria-label="${esc(texto)}"><span class="nav-ic">${icone}</span><span class="nav-tx">${esc(texto)}</span></button>`;
  }
  function renderNav() {
    const v = S.view.name;
    $('#nav').innerHTML =
      navBtn(v === 'resumo', 'nav', 'data-view="resumo"', ICO_RESUMO, 'Resumo Mensal') +
      navBtn(v === 'gerenciar' || v === 'estab', 'nav', 'data-view="gerenciar"', ICO_LOJA, 'Estabelecimentos') +
      navBtn(v === 'principal', 'nav', 'data-view="principal"', ICO_PLANILHA, 'Planilha Principal');
  }

  // ---------- backup ----------
  const fmtQuando = (iso) => { try { return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch (_) { return ''; } };
  function avisoBackup() {
    const b = S.backup; if (!b) return '';
    if (b.aviso === 'erro') return `<div class="aviso aviso-erro"><span><b>O backup automático não está funcionando.</b> ${esc(b.erro || '')}</span><button class="btn light small" data-action="irBackup">Ver backup</button></div>`;
    if (b.aviso === 'antigo') return `<div class="aviso aviso-erro"><span><b>O último backup automático foi ${b.ultimo ? 'em ' + esc(fmtQuando(b.ultimo)) : 'há muito tempo'}.</b> Confira se a pasta do backup está acessível.</span><button class="btn light small" data-action="irBackup">Ver backup</button></div>`;
    let dispensado = 0; try { dispensado = Number(localStorage.getItem('cf_aviso_backup')) || 0; } catch (_) { /* ok */ }
    if (!b.ligado && Date.now() - dispensado > 7 * 24 * 3600 * 1000) return `<div class="aviso"><span>Seus dados estão <b>só neste computador</b>. Ligue o backup automático para não perder nada.</span><span class="aviso-b"><button class="btn small" data-action="irBackup">Configurar</button><button class="link-btn" data-action="dispensarBackup">Depois</button></span></div>`;
    return '';
  }
  async function atualizarBackup(rerender) {
    try { S.backup = await api.backupStatus(); } catch (_) { /* sem status */ }
    if (rerender) render();
  }

  function viewResumo() {
    const { linhas, total } = C.resumoGeral(S.data, S.mes, S.ano);
    const head = `<div class="banner"><div><h1>Resumo Mensal por Estabelecimento</h1><div class="sub">${esc(C.periodoLabel(S.mes, S.ano))}</div></div>
      <div class="banner-actions"><button class="btn light" data-action="exportExcel">Exportar Excel</button><button class="btn light" data-action="exportPdf">Exportar PDF</button></div></div>`;
    const headFull = head + avisoBackup();
    if (!S.data.estabelecimentos.length) {
      return headFull + `<div class="card empty" style="margin-top:1.2rem"><h3>Vamos começar!</h3>
        <div>Primeiro cadastre os estabelecimentos. Depois é só lançar as entradas e saídas.</div>
        <div class="row"><button class="btn green" data-action="seedPadrao">Criar: ${PADRAO.join(', ')}</button>
        <button class="btn light" data-action="importXlsx">Importar da planilha</button>
        <button class="btn light" data-action="nav" data-view="gerenciar">Criar outro nome</button></div></div>`;
    }
    const corpo = linhas.map((l) => `<tr class="click" data-action="goEstab" data-id="${esc(l.estabId)}"><td><b>${esc(l.nome)}</b></td>
      <td class="n">${C.fmtBRL(l.entrada)}</td><td class="n">${C.fmtBRL(l.saida)}</td><td class="n ${l.saldo < 0 ? 'neg' : ''}">${C.fmtBRL(l.saldo)}</td></tr>`).join('');
    return headFull + periodControls() + `<div class="table-wrap"><table>
      <thead><tr><th>Estabelecimento</th><th class="n">Total Entrada</th><th class="n">Total Saída</th><th class="n">Saldo</th></tr></thead>
      <tbody>${corpo}</tbody>
      <tfoot><tr><td>Total Geral</td><td class="n">${C.fmtBRL(total.entrada)}</td><td class="n">${C.fmtBRL(total.saida)}</td><td class="n ${total.saldo < 0 ? 'neg' : ''}">${C.fmtBRL(total.saldo)}</td></tr></tfoot></table></div>
      <div class="hint">Clique em um estabelecimento para ver e lançar as movimentações dele.</div>`;
  }


  // ---------- Planilha Principal ----------
  const centsToReais = (c) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;

  function periodControlsP() {
    const anos = new Set(C.anosVendas(S.data)); anos.add(S.pAno);
    const optAnos = [...anos].sort((a, b) => a - b).map((a) => `<option value="${a}" ${a === S.pAno ? 'selected' : ''}>${a}</option>`).join('');
    const optMeses = `<option value="0" ${S.pMes === 0 ? 'selected' : ''}>Ano todo</option>` +
      C.MESES.map((m, i) => `<option value="${i + 1}" ${S.pMes === i + 1 ? 'selected' : ''}>${m}</option>`).join('');
    return `<div class="period" id="periodP">
      <button class="icon-btn" data-action="pPrev" title="Anterior">◀</button>
      <label>Mês <select id="pSelMes">${optMeses}</select></label>
      <label>Ano <select id="pSelAno">${optAnos}</select></label>
      <button class="icon-btn" data-action="pNext" title="Próximo">▶</button>
      <button class="btn light small" data-action="pHoje">Mês atual</button>
    </div>`;
  }
  function shiftPeriodP(d) {
    if (S.pMes === 0) { S.pAno += d; return; }
    let m = S.pMes + d; let a = S.pAno;
    if (m < 1) { m = 12; a--; } else if (m > 12) { m = 1; a++; }
    S.pMes = m; S.pAno = a;
  }
  function ajustarPeriodoPrincipal(dataISO) {
    const y = C.yearOf(dataISO); const m = C.monthOf(dataISO);
    if (S.pAno !== y || (S.pMes !== 0 && S.pMes !== m)) { S.pAno = y; if (S.pMes !== 0) S.pMes = m; return true; }
    return false;
  }
  function irParaUltimaVendaSeVazio() {
    const vs = S.data.vendas || [];
    if (!vs.length || vs.some((v) => C.inPeriod(v, S.pMes, S.pAno))) return;
    const ultimo = vs.map((v) => v.data).sort().pop();
    S.pAno = C.yearOf(ultimo); S.pMes = C.monthOf(ultimo);
  }
  function capturePrincipal() {
    const f = $('#formVenda'); if (!f) return;
    S.pForm.cliente = f.elements['cliente'].value;
    S.pForm.data = f.elements['data'].value;
    S.pForm.itens = S.pForm.itens.map((_, i) => ({ produto: f.elements['produto' + i].value, valor: f.elements['valor' + i].value }));
  }
  function totalDoForm(itens) {
    return itens.reduce((a, it) => { const c = C.parseMoney(it.valor); return a + (Number.isFinite(c) && c > 0 ? c : 0); }, 0);
  }
  /** Último preço usado em cada produto, para preencher o valor sozinho. */
  function precosConhecidos() {
    const m = new Map();
    for (const v of S.data.vendas) for (const it of v.itens) m.set(C.norm(it.produto), it.valor);
    return m;
  }

  const VENDAS_POR_PAGINA = 10;
  function paginacao(total, pag, paginas) {
    if (paginas <= 1) return '';
    const ini = (pag - 1) * VENDAS_POR_PAGINA + 1; const fim = Math.min(total, pag * VENDAS_POR_PAGINA);
    const nums = [];
    for (let p = 1; p <= paginas; p++) if (p === 1 || p === paginas || Math.abs(p - pag) <= 1) nums.push(p);
    let html = ''; let ant = 0;
    for (const p of nums) {
      if (p - ant > 1) html += '<span class="pg-gap">…</span>';
      html += `<button class="pg-n ${p === pag ? 'on' : ''}" data-action="pPag" data-pag="${p}" ${p === pag ? 'aria-current="page"' : ''}>${p}</button>`;
      ant = p;
    }
    return `<div class="pager"><span class="pg-info">${ini}–${fim} de ${total}</span><div class="pg-btns">`
      + `<button class="btn light small" data-action="pPag" data-pag="${pag - 1}" ${pag <= 1 ? 'disabled' : ''}>← Anterior</button>${html}`
      + `<button class="btn light small" data-action="pPag" data-pag="${pag + 1}" ${pag >= paginas ? 'disabled' : ''}>Próxima →</button></div></div>`;
  }

  // lista de vendas com filtro por nome do cliente e por data (de / até), dentro do período escolhido
  const filtrando = () => !!S.pBusca.trim();
  function vendasFiltradas() {
    const q = C.norm(S.pBusca);
    return C.vendasDoPeriodo(S.data, S.pMes, S.pAno)
      .filter((v) => !q || C.norm(v.cliente).includes(q));
  }
  function contagemVendasHTML() {
    const total = C.vendasDoPeriodo(S.data, S.pMes, S.pAno).length;
    return filtrando() ? `${vendasFiltradas().length} de ${total}` : String(total);
  }
  // vendas marcadas para o extrato (só valem as do período na tela)
  const vendasMarcadas = () => C.vendasDoPeriodo(S.data, S.pMes, S.pAno).filter((v) => S.pSel.has(v.id));
  function barraMarcadas(qtd, rotulo, total, acao) {
    if (!qtd) return '';
    return `<div class="sel-barra" role="status"><span><b>${qtd} ${rotulo}${qtd === 1 ? '' : 's'} marcad${rotulo.endsWith('o') ? 'o' : 'a'}${qtd === 1 ? '' : 's'}</b> para o extrato · ${total}</span><button class="link-btn" data-action="${acao}">Desmarcar tudo</button></div>`;
  }
  function listaVendasHTML() {
    const vs = vendasFiltradas();
    if (!vs.length) {
      return `<div class="card empty">${filtrando() ? 'Nenhuma venda encontrada com esses filtros.' : `Nenhuma venda em ${esc(C.periodoLabel(S.pMes, S.pAno))}.<br>Use o formulário acima para lançar, importe sua planilha ou troque o mês.`}</div>`;
    }
    const paginas = Math.max(1, Math.ceil(vs.length / VENDAS_POR_PAGINA));
    if (S.pPag > paginas) S.pPag = paginas; if (S.pPag < 1) S.pPag = 1;
    const pagina = vs.slice((S.pPag - 1) * VENDAS_POR_PAGINA, S.pPag * VENDAS_POR_PAGINA);
    const corpo = pagina.map((v) => `<tr data-id="${esc(v.id)}" class="${v.id === S.pFlashId ? 'flash' : ''} ${S.pSel.has(v.id) ? 'marcada' : ''}"><td class="sel"><input type="checkbox" class="pSelV" data-id="${esc(v.id)}" ${S.pSel.has(v.id) ? 'checked' : ''} aria-label="Incluir a venda de ${esc(v.cliente)} de ${C.fmtDate(v.data)} no extrato"></td><td>${C.fmtDate(v.data)}</td><td><b>${esc(v.cliente)}</b></td>
      <td><div class="pv-chips">${v.itens.map((it) => `<span class="pv-chip">${esc(it.produto)} <b>${C.fmtBRL(it.valor)}</b></span>`).join('')}</div></td>
      <td class="n"><b>${C.fmtBRL(C.totalVenda(v))}</b></td>
      <td class="acoes"><button class="link-btn" data-action="editVenda" data-id="${esc(v.id)}">Editar</button><button class="link-btn red" data-action="delVenda" data-id="${esc(v.id)}">Excluir</button></td></tr>`).join('');
    const soma = vs.reduce((acc, v) => acc + C.totalVenda(v), 0);
    const achou = filtrando() ? `<div class="pv-achou">${vs.length} venda${vs.length === 1 ? '' : 's'} encontrada${vs.length === 1 ? '' : 's'} · total <b>${C.fmtBRL(soma)}</b></div>` : '';
    const marc = vendasMarcadas();
    const todasMarcadas = vs.every((v) => S.pSel.has(v.id));
    const barra = barraMarcadas(marc.length, 'venda', `total ${C.fmtBRL(marc.reduce((a, v) => a + C.totalVenda(v), 0))}`, 'pSelLimpar');
    return `${achou}${barra}<div class="table-wrap"><table><thead><tr><th class="sel"><input type="checkbox" id="pSelTodas" ${todasMarcadas ? 'checked' : ''} title="Marcar todas as vendas da lista" aria-label="Marcar todas as vendas da lista"></th><th>Data</th><th>Cliente</th><th>Produtos</th><th class="n">Total</th><th></th></tr></thead><tbody>${corpo}</tbody></table></div>${paginacao(vs.length, S.pPag, paginas)}`;
  }
  function secaoVendasHTML() {
    return `<h2 class="sec" id="vendasTopo">Vendas de ${esc(C.periodoLabel(S.pMes, S.pAno))} (<span id="vendasCont">${contagemVendasHTML()}</span>)</h2>
      <div class="pv-filtros">
        <label class="pv-f pv-f-nome"><span>Cliente</span><input type="text" id="pBusca" placeholder="Buscar pelo nome do cliente" value="${esc(S.pBusca)}" autocomplete="off"></label>
        <button class="btn light small" data-action="pLimparFiltros">Limpar</button>
        <button class="btn small" data-action="pPdf" title="Gera o extrato com o total a pagar">Extrato em PDF</button>
      </div>
      <div class="hint pv-dica">Marque as vendas que devem entrar no extrato. Sem nada marcado, sai o extrato do cliente buscado ou, sem busca, um por cliente do período (uma página para cada).</div>
      <div id="vendasLista">${listaVendasHTML()}</div>`;
  }

  function viewPrincipal() {
    const vs = C.vendasDoPeriodo(S.data, S.pMes, S.pAno);
    const { linhas, total } = C.resumoVendas(S.data, S.pMes, S.pAno);
    const f = S.pForm;
    const editando = S.pEditId ? S.data.vendas.find((v) => v.id === S.pEditId) : null;
    const clientes = [...new Map(S.data.vendas.map((v) => [C.norm(v.cliente), v.cliente])).values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const produtos = [...new Map(S.data.vendas.flatMap((v) => v.itens).map((it) => [C.norm(it.produto), it.produto])).values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));

    const itens = f.itens.map((it, i) => `<div class="pv-item"><span class="pv-n">${i + 1}</span>
        <input type="text" name="produto${i}" class="pv-prod" list="dlProdutos" maxlength="40" placeholder="${i === 0 ? 'Produto  (ex.: 1 CAFE)' : 'Outro produto (opcional)'}" value="${esc(it.produto)}" aria-label="Produto ${i + 1}">
        <label class="pv-rs"><span>R$</span><input type="text" name="valor${i}" class="pv-val" inputmode="decimal" placeholder="0,00" value="${esc(it.valor)}" aria-label="Valor do produto ${i + 1}"></label></div>`).join('');

    const form = `<form class="card pv-card" id="formVenda" autocomplete="off">
      <div class="pv-head"><span class="pv-badge">${SVG('<path d="M6 6h15l-1.6 8.2a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.6L5.4 3H3"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>')}</span>
        <div><h2>${editando ? 'Editar venda' : 'Nova venda'}</h2><div class="pv-sub">${editando ? 'Corrija os dados e salve a alteração.' : 'Preencha o cliente e o que ele levou. A linha entra na planilha automaticamente.'}</div></div></div>
      <div class="pv-body">
        <div class="pv-top">
          <div class="field"><label class="l" for="pCliente">Cliente</label><input type="text" id="pCliente" name="cliente" list="dlClientes" maxlength="60" placeholder="Nome do cliente" value="${esc(f.cliente)}"></div>
          <div class="field"><label class="l" for="pData">Data</label><input type="date" id="pData" name="data" value="${esc(f.data)}"></div>
        </div>
        <div class="pv-lbl">Produtos <small>(até ${C.MAX_ITENS} por venda · o valor é o preço do item)</small></div>
        <div class="pv-itens">${itens}</div>
        <div class="pv-foot">
          <div class="pv-total"><span>Total da venda</span><b id="pTotal">${C.fmtBRL(totalDoForm(f.itens))}</b></div>
          <div class="pv-btns">${editando ? '<button class="btn light" type="button" data-action="pCancelar">Cancelar</button>' : '<button class="btn light" type="button" data-action="pLimpar">Limpar</button>'}<button class="btn" type="submit">${editando ? 'Salvar alteração' : 'Salvar venda'}</button></div>
        </div>
        ${S.pError ? `<div class="form-error">${esc(S.pError)}</div>` : '<div class="hint">Dica: ao escolher um produto já vendido, o valor aparece sozinho. Aperte Enter para salvar.</div>'}
      </div>
      <datalist id="dlClientes">${clientes.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <datalist id="dlProdutos">${produtos.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    </form>`;

    const kpis = `<div class="kpis k4">
      <div class="kpi"><div class="t">Total vendido</div><div class="v">${C.fmtBRL(total.total)}</div></div>
      <div class="kpi e"><div class="t">Vendas</div><div class="v">${total.vendas}</div></div>
      <div class="kpi"><div class="t">Clientes</div><div class="v">${total.clientes}</div></div>
      <div class="kpi"><div class="t">Venda média</div><div class="v">${C.fmtBRL(total.ticket)}</div></div></div>`;

    const LIM = 10; const verLinhas = S.pResumoTodos ? linhas : linhas.slice(0, LIM);
    const maisResumo = linhas.length > LIM ? `<div class="pager"><span class="pg-info">${S.pResumoTodos ? 'Mostrando todos os ' + linhas.length + ' clientes' : 'Mostrando os ' + LIM + ' maiores de ' + linhas.length + ' clientes'}</span><button class="btn light small" data-action="pResumoToggle">${S.pResumoTodos ? 'Ver menos' : 'Ver todos os clientes'}</button></div>` : '';
    const resumo = linhas.length ? `<h2 class="sec">Resumo por cliente</h2><div class="table-wrap"><table>
      <thead><tr><th>Cliente</th><th class="n">Vendas</th><th class="n">Total</th></tr></thead>
      <tbody>${verLinhas.map((l) => `<tr><td><b>${esc(l.cliente)}</b></td><td class="n">${l.vendas}</td><td class="n">${C.fmtBRL(l.total)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total Geral</td><td class="n">${total.vendas}</td><td class="n">${C.fmtBRL(total.total)}</td></tr></tfoot></table></div>${maisResumo}` : '';

    const lista = secaoVendasHTML();

    return `<div class="banner"><div><h1>Planilha Principal</h1><div class="sub">Vendas por cliente · ${esc(C.periodoLabel(S.pMes, S.pAno))}</div></div>
      <div class="banner-actions"><button class="btn light" data-action="importPrincipal">Importar planilha</button><button class="btn light" data-action="exportPrincipal">Exportar Excel</button></div></div>
      ${periodControlsP()}${kpis}${form}${resumo}${lista}`;
  }

  function viewEstab() {
    const e = C.findEstab(S.data, S.view.estabId);
    if (!e) { S.view = { name: 'resumo', estabId: null }; return viewResumo(); }
    const ls = C.lancsDoPeriodo(S.data, e.id, S.mes, S.ano);
    const t = C.totais(ls);
    const editando = S.editId ? S.data.lancamentos.find((l) => l.id === S.editId) : null;
    const f = S.form;
    const formas = C.FORMAS.slice();
    if (f.forma && !formas.includes(f.forma)) formas.push(f.forma);
    const optFormas = formas.map((x) => `<option ${x === f.forma ? 'selected' : ''}>${esc(x)}</option>`).join('');

    const linhas = ls.map((l) => `<tr data-id="${esc(l.id)}" class="${l.id === S.flashId ? 'flash' : ''} ${S.eSel.has(l.id) ? 'marcada' : ''}"><td class="sel"><input type="checkbox" class="eSelL" data-id="${esc(l.id)}" ${S.eSel.has(l.id) ? 'checked' : ''} aria-label="Incluir o lançamento de ${C.fmtDate(l.data)} no extrato"></td><td>${C.fmtDate(l.data)}</td>
      <td class="n entrada-v">${l.entrada ? C.fmtBRL(l.entrada) : ''}</td><td class="n saida-v">${l.saida ? C.fmtBRL(l.saida) : ''}</td><td>${esc(l.forma)}</td>
      <td class="acoes"><button class="link-btn" data-action="editLanc" data-id="${esc(l.id)}">Editar</button><button class="link-btn red" data-action="delLanc" data-id="${esc(l.id)}">Excluir</button></td></tr>`).join('');

    const trocar = S.data.estabelecimentos.map((x) => `<option value="${esc(x.id)}" ${x.id === e.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
    return `<div class="banner"><div><button class="back" data-action="nav" data-view="gerenciar">← Estabelecimentos</button><h1>Filtro Mensal ${esc(e.nome)}</h1><div class="sub">${esc(C.periodoLabel(S.mes, S.ano))}</div></div>
      <div class="banner-actions"><button class="btn light" data-action="estabPdf" title="Gera o extrato do período com entradas, saídas e saldo">Extrato em PDF</button><label class="swap">Trocar de estabelecimento <select id="selEstab">${trocar}</select></label></div></div>
      ${periodControls()}
      <div class="kpis">
        <div class="kpi e"><div class="t">Total Entrada</div><div class="v">${C.fmtBRL(t.entrada)}</div></div>
        <div class="kpi s"><div class="t">Total Saída</div><div class="v">${C.fmtBRL(t.saida)}</div></div>
        <div class="kpi"><div class="t">Saldo</div><div class="v ${t.saldo < 0 ? 'neg' : ''}">${C.fmtBRL(t.saldo)}</div></div>
      </div>
      <form class="card" id="formLanc" autocomplete="off">
        <h2>${editando ? 'Editar lançamento' : 'Novo lançamento'}</h2>
        <div class="form-grid">
          <div class="field"><label class="l" for="fData">Data</label><input type="date" id="fData" name="data" value="${esc(f.data)}"></div>
          <div class="field"><label class="l">Tipo</label><div class="seg">
            <input type="radio" name="tipo" id="tEnt" value="entrada" ${f.tipo === 'entrada' ? 'checked' : ''}><label class="ent" for="tEnt">Entrada</label>
            <input type="radio" name="tipo" id="tSai" value="saida" ${f.tipo === 'saida' ? 'checked' : ''}><label class="sai" for="tSai">Saída</label></div></div>
          <div class="field"><label class="l" for="fValor">Valor (R$)</label><input type="text" id="fValor" name="valor" inputmode="decimal" placeholder="0,00" value="${esc(f.valor)}"></div>
          <div class="field"><label class="l" for="fForma">Forma de pagamento</label><select id="fForma" name="forma">${optFormas}</select></div>
          <div class="field" style="display:flex;gap:.5rem"><button class="btn" type="submit">${editando ? 'Salvar alteração' : 'Salvar lançamento'}</button>${editando ? '<button class="btn light" type="button" data-action="cancelEdit">Cancelar</button>' : ''}</div>
        </div>
        ${S.formError ? `<div class="form-error">${esc(S.formError)}</div>` : '<div class="hint">Exemplo de valor: 1.200,50 &nbsp;·&nbsp; Aperte Enter para salvar.</div>'}
      </form>
      <h2 style="color:var(--azul);font-size:1.15rem;margin:1.2rem 0 .6rem">Lançamentos de ${esc(C.periodoLabel(S.mes, S.ano))} (${ls.length})</h2>
      ${ls.length ? `${barraLanc(ls)}<div class="table-wrap"><table><thead><tr><th class="sel"><input type="checkbox" id="eSelTodos" ${ls.every((l) => S.eSel.has(l.id)) ? 'checked' : ''} title="Marcar todos os lançamentos" aria-label="Marcar todos os lançamentos"></th><th>Data</th><th class="n">Entrada</th><th class="n">Saída</th><th>Forma de pagamento</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>`
        : `<div class="card empty">Nenhum lançamento em ${esc(C.periodoLabel(S.mes, S.ano))}.<br>Use o formulário acima para lançar, ou troque o mês.</div>`}`;
  }

  function barraLanc(ls) {
    const m = ls.filter((l) => S.eSel.has(l.id)); const t = C.totais(m);
    return barraMarcadas(m.length, 'lançamento', `entradas ${C.fmtBRL(t.entrada)} · saídas ${C.fmtBRL(t.saida)} · saldo ${C.fmtBRL(t.saldo)}`, 'eSelLimpar');
  }

  function estabRows(filtro) {
    const q = C.norm(filtro || '');
    const lista = S.data.estabelecimentos.filter((e) => !q || C.norm(e.nome).includes(q));
    if (!lista.length) return `<div class="empty">${S.data.estabelecimentos.length ? 'Nenhum estabelecimento com esse nome.' : 'Nenhum estabelecimento ainda.'}</div>`;
    return lista.map((e) => {
      const n = S.data.lancamentos.filter((l) => l.estabId === e.id).length;
      return `<div class="estab-row"><button class="estab-open" data-action="goEstab" data-id="${esc(e.id)}" title="Abrir ${esc(e.nome)}"><span class="nav-ic">${ICO_LOJA}</span><span class="nome">${esc(e.nome)}</span></button><div class="qtd">${n} lançamento${n === 1 ? '' : 's'}</div>
        <button class="btn light small" data-action="renameEstab" data-id="${esc(e.id)}">Renomear</button>
        <button class="btn light small" data-action="removeEstab" data-id="${esc(e.id)}" style="color:var(--vermelho)">Remover</button></div>`;
    }).join('');
  }

  function cartaoBackup() {
    const b = S.backup || { ligado: false };
    let auto;
    if (b.ligado) {
      const chip = b.aviso ? '<span class="chip aviso">Atenção</span>' : '<span class="chip ok">Ligado</span>';
      auto = `<h3>Backup automático ${chip}</h3>
        <p>Copia os dados sozinho para a pasta abaixo, depois de cada alteração. Se ela estiver no Google Drive ou no OneDrive, os dados ficam também fora deste computador.</p>
        <div class="bk-info"><b>Pasta:</b> ${esc(b.pasta)}<br><b>Último backup:</b> ${b.ultimo ? esc(fmtQuando(b.ultimo)) : 'ainda não foi feito'}</div>
        ${b.erro ? `<div class="form-error">${esc(b.erro)}</div>` : ''}
        <div class="bk-btns"><button class="btn small" data-action="backupAgora">Fazer backup agora</button><button class="btn light small" data-action="backupPasta">Trocar pasta</button><button class="link-btn red" data-action="backupParar">Desligar</button></div>`;
    } else {
      auto = `<h3>Backup automático <span class="chip">Desligado</span></h3>
        <p>Escolha uma pasta e o sistema copia os dados sozinho para lá. O melhor é uma pasta dentro do <b>Google Drive</b> ou do <b>OneDrive</b>, assim os dados ficam também fora deste computador.</p>
        <div class="bk-btns"><button class="btn small" data-action="backupPasta">Escolher a pasta do backup</button></div>`;
    }
    return `<div class="card" id="cardBackup"><h2>Backup e segurança</h2>
      <div class="bk-grid">
        <section class="bk bk-auto">${auto}</section>
        <section class="bk"><h3>Cópia manual</h3><p>Salve um arquivo de cópia quando quiser, por exemplo em um pen drive. Para voltar a uma cópia, use Restaurar.</p>
          <div class="bk-btns"><button class="btn light small" data-action="backupSave">Salvar cópia de segurança</button><button class="btn light small" data-action="backupRestore">Restaurar cópia</button></div></section>
        <section class="bk"><h3>Planilha Excel</h3><p>Exporta todos os lançamentos do ano de ${S.ano} em uma planilha. Serve também como cópia legível dos números.</p>
          <div class="bk-btns"><button class="btn light small" data-action="exportAno">Exportar o ano todo</button></div></section>
      </div>
      <div class="hint">Os dados ficam salvos neste computador. O programa também guarda uma cópia por dia na própria pasta dele (as últimas 30), mas essa cópia não protege se o computador estragar.</div></div>`;
  }

  function cartaoAcesso() {
    return `<div class="card" id="cardAcesso"><h2>Acesso ao sistema</h2>
      <p class="acesso-p">Usuário atual: <b>${esc(S.usuario || '')}</b>. A senha fica guardada só neste computador, de forma protegida.</p>
      <div class="bk-btns"><button class="btn light small" data-action="conta">Alterar usuário e senha</button></div></div>`;
  }

  /** Janela com a prévia do extrato (igual ao PDF) e os botões Baixar PDF e Fechar. */
  function previaExtrato(pv, baixar) {
    return new Promise((resolve) => {
      const root = $('#modalRoot');
      root.innerHTML = `<div class="overlay previa-ov"><div class="previa" role="dialog" aria-modal="true" aria-labelledby="pvTit">
        <div class="previa-barra"><div><h3 id="pvTit">Prévia do extrato</h3><p>${esc(pv.quem)} · confira antes de baixar</p></div>
          <div class="previa-btns"><button class="btn light" id="pvFechar">Fechar</button><button class="btn" id="pvBaixar">Baixar PDF</button></div></div>
        <div class="previa-area"><div class="previa-folha" id="pvFolha"></div></div></div></div>`;
      // o extrato é um documento inteiro: estilo e corpo vão para um bloco isolado do resto da tela
      const doc = new DOMParser().parseFromString(pv.html, 'text/html');
      const estilo = [...doc.querySelectorAll('style')].map((x) => x.textContent).join(' ').split('body {').join('.pv-corpo {')
        + ' .pv-corpo .extrato + .extrato { margin-top: 15mm; padding-top: 15mm; border-top: 2px dashed #d6cce6; }';
      $('#pvFolha').attachShadow({ mode: 'open' }).innerHTML = `<style>${estilo}</style><div class="pv-corpo">${doc.body.innerHTML}</div>`;
      const fechar = () => { root.innerHTML = ''; document.removeEventListener('keydown', onKey, true); resolve(); };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); fechar(); } };
      document.addEventListener('keydown', onKey, true);
      $('#pvFechar').onclick = fechar;
      $('#pvBaixar').onclick = async () => {
        const b = $('#pvBaixar'); b.disabled = true; b.textContent = 'Salvando…';
        const res = await baixar();
        if (res.canceled) { b.disabled = false; b.textContent = 'Baixar PDF'; return; }
        if (!res.ok) { b.disabled = false; b.textContent = 'Baixar PDF'; toast(res.error, { erro: true }); return; }
        fechar();
        toast('Extrato salvo.', { action: { label: 'Mostrar na pasta', fn: () => api.showInFolder(res.path) } });
      };
      $('#pvBaixar').focus();
    });
  }

  function modalConta() {
    return new Promise((resolve) => {
      const root = $('#modalRoot');
      root.innerHTML = `<div class="overlay"><form class="modal conta" id="formConta" role="dialog" aria-modal="true" aria-labelledby="cTit" autocomplete="off" novalidate>
        <div class="conta-head"><span class="conta-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.6 3.7-5.6 7.5-5.6s6.7 2 7.5 5.6"/></svg></span><div><h3 id="cTit">Alterar usuário e senha</h3><p>Deixe em branco o que não quiser mudar.</p></div></div>
        <div class="conta-corpo">
        <div class="cf"><label for="cAtual">Senha atual</label><div class="cf-box"><span class="cf-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg></span><input type="password" id="cAtual" autocomplete="current-password" placeholder="Digite a senha que usa hoje"><button type="button" class="cf-eye" data-alvo="cAtual" aria-label="Mostrar senha" title="Mostrar senha"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div>
          <div class="conta-sep"><span>Novo acesso</span></div>
        <div class="cf"><label for="cUser">Usuário</label><div class="cf-box"><span class="cf-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.6 3.7-5.6 7.5-5.6s6.7 2 7.5 5.6"/></svg></span><input type="text" id="cUser" maxlength="40" value="${esc(S.usuario || '')}" autocapitalize="none" spellcheck="false" autocomplete="off"></div><small>Sem espaços. Letras maiúsculas e acentos não fazem diferença.</small></div>
        <div class="cf"><label for="cNova">Senha nova</label><div class="cf-box"><span class="cf-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="3.6"/><path d="M10.7 12.5L19 4.2M16 7.2l2.3 2.3"/></svg></span><input type="password" id="cNova" autocomplete="new-password" maxlength="64" placeholder="Mínimo de 6 caracteres"><button type="button" class="cf-eye" data-alvo="cNova" aria-label="Mostrar senha" title="Mostrar senha"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div>
        <div class="cf"><label for="cNova2">Repita a senha nova</label><div class="cf-box"><span class="cf-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="3.6"/><path d="M10.7 12.5L19 4.2M16 7.2l2.3 2.3"/></svg></span><input type="password" id="cNova2" autocomplete="new-password" maxlength="64" placeholder="Digite a senha nova outra vez"><button type="button" class="cf-eye" data-alvo="cNova2" aria-label="Mostrar senha" title="Mostrar senha"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></div></div>
          <div class="form-error" id="cErro" role="alert"></div>
        </div>
        <div class="conta-rodape"><button type="button" class="btn light" id="cCancel">Cancelar</button><button type="submit" class="btn" id="cOk">Salvar alterações</button></div></form></div>`;
      root.querySelectorAll('.cf-eye').forEach((b) => b.addEventListener('click', () => {
        const i = document.getElementById(b.dataset.alvo); const ver = i.type === 'password';
        i.type = ver ? 'text' : 'password'; b.classList.toggle('on', ver);
        b.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha'); b.title = ver ? 'Ocultar senha' : 'Mostrar senha';
      }));
      const f = $('#formConta'); const erro = $('#cErro');
      const fechar = (v) => { root.innerHTML = ''; document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); fechar(null); } };
      document.addEventListener('keydown', onKey, true);
      $('#cCancel').onclick = () => fechar(null);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nova = $('#cNova').value;
        if (!$('#cAtual').value) { erro.textContent = 'Digite a senha atual.'; $('#cAtual').focus(); return; }
        if (nova !== $('#cNova2').value) { erro.textContent = 'As duas senhas novas não são iguais.'; $('#cNova2').focus(); return; }
        $('#cOk').disabled = true; erro.textContent = '';
        const r = await api.contaAlterar($('#cAtual').value, $('#cUser').value, nova);
        if (r.ok) { fechar(r); return; }
        $('#cOk').disabled = false; erro.textContent = r.error || 'Não foi possível salvar.';
        if (/atual/.test(erro.textContent)) { $('#cAtual').value = ''; $('#cAtual').focus(); }
      });
      $('#cAtual').focus();
    });
  }

  function viewGerenciar() {
    const total = S.data.estabelecimentos.length;
    const busca = total > 5 ? `<input type="text" id="fBusca" class="busca" placeholder="Buscar estabelecimento…" value="${esc(S.busca)}" aria-label="Buscar estabelecimento" autocomplete="off">` : '';
    return `<div class="banner"><div><h1>Estabelecimentos</h1><div class="sub">Abra um para lançar entradas e saídas, ou cadastre, renomeie e remova</div></div></div>
      <form class="card" id="formEstab" style="margin-top:1.2rem" autocomplete="off"><h2>Novo estabelecimento</h2>
        <div class="add-row"><input type="text" id="fEstab" name="nome" maxlength="40" placeholder="Nome do estabelecimento"><button class="btn" type="submit">Adicionar</button></div>
        ${S.estabError ? `<div class="form-error">${esc(S.estabError)}</div>` : ''}</form>
      <div class="card"><div class="card-head"><h2>Cadastrados (${total})</h2>${busca}</div><div id="estabLista">${estabRows(S.busca)}</div>
        <div class="hint">Ao renomear, todos os lançamentos e resumos acompanham o novo nome automaticamente.</div></div>
      ${cartaoBackup()}
      ${cartaoAcesso()}`;
  }

  function captureForm() {
    const f = $('#formLanc'); if (!f) return;
    S.form.data = f.elements['data'].value;
    S.form.tipo = f.elements['tipo'].value || S.form.tipo;
    S.form.forma = f.elements['forma'].value;
    S.form.valor = f.elements['valor'].value;
  }

  function render() {
    captureForm();
    if (!S.pSkip) capturePrincipal(); // depois de limpar/carregar o formulário, vale o estado, não o que está na tela
    S.pSkip = false;
    renderNav();
    const v = S.view.name;
    $('#main').innerHTML = v === 'estab' ? viewEstab() : v === 'gerenciar' ? viewGerenciar() : v === 'principal' ? viewPrincipal() : viewResumo();
    S.flashId = null; S.pFlashId = null;
    if (S.focus) { const el = $(S.focus); if (el) { el.focus(); if (el.select) el.select(); } S.focus = null; }
    if (v === 'estab' || v === 'principal') { const tr = $('tr.flash'); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
  }

  // ---------- ações ----------
  async function call(name, payload) {
    const res = await api.op(name, payload);
    if (res.ok) S.data = res.data;
    return res;
  }

  async function saveLanc() {
    captureForm();
    const f = S.form;
    const payload = { estabId: S.view.estabId, data: f.data, tipo: f.tipo, valor: f.valor, forma: f.forma };
    const res = S.editId ? await call('updateLanc', { ...payload, id: S.editId }) : await call('addLanc', payload);
    if (!res.ok) { S.formError = res.error; S.focus = '#fValor'; render(); return; }
    const editou = !!S.editId;
    S.formError = ''; S.editId = null; S.form.valor = '';
    S.flashId = res.result.id;
    const mudou = ajustarPeriodoPara(res.result.data);
    S.focus = '#fValor';
    render();
    toast(editou ? 'Alteração salva.' : (mudou ? `Lançamento salvo. Mostrando ${C.periodoLabel(S.mes, S.ano)}.` : 'Lançamento salvo.'));
  }

  async function saveVenda() {
    capturePrincipal();
    const f = S.pForm;
    const payload = { cliente: f.cliente, data: f.data, itens: f.itens };
    const res = S.pEditId ? await call('updateVenda', { ...payload, id: S.pEditId }) : await call('addVenda', payload);
    if (!res.ok) { S.pError = res.error; S.focus = '#pCliente'; render(); return; }
    const editou = !!S.pEditId;
    S.pError = ''; S.pEditId = null; S.pForm = novaVendaForm(res.result.data);
    S.pFlashId = res.result.id;
    const mudou = ajustarPeriodoPrincipal(res.result.data);
    S.pBusca = '';
    const pos = C.vendasDoPeriodo(S.data, S.pMes, S.pAno).findIndex((v) => v.id === res.result.id);
    S.pPag = pos >= 0 ? Math.floor(pos / VENDAS_POR_PAGINA) + 1 : 1;
    S.focus = '#pCliente'; S.pSkip = true;
    render();
    toast(editou ? 'Alteração salva.' : (mudou ? `Venda salva. Mostrando ${C.periodoLabel(S.pMes, S.pAno)}.` : 'Venda salva.'));
  }

  async function handleAction(action, el) {
    const id = el.dataset.id;
    switch (action) {
      case 'nav': S.view = { name: el.dataset.view, estabId: null }; S.editId = null; S.formError = ''; S.estabError = ''; S.pError = ''; render(); break;
      case 'goEstab': S.view = { name: 'estab', estabId: id }; S.eSel.clear(); S.editId = null; S.formError = ''; S.form.valor = ''; render(); break;
      case 'pPrev': shiftPeriodP(-1); S.pPag = 1; render(); break;
      case 'pNext': shiftPeriodP(1); S.pPag = 1; render(); break;
      case 'pResumoToggle': S.pResumoTodos = !S.pResumoTodos; render(); break;
      case 'pPdf': case 'estabPdf': {
        // primeiro mostra a prévia; baixar o PDF fica a critério de quem está usando
        const cliente = action === 'pPdf';
        const filtro = cliente
          ? { mes: S.pMes, ano: S.pAno, busca: S.pBusca.trim(), ids: vendasMarcadas().map((v) => v.id) }
          : { estabId: S.view.estabId, mes: S.mes, ano: S.ano, ids: C.lancsDoPeriodo(S.data, S.view.estabId, S.mes, S.ano).filter((l) => S.eSel.has(l.id)).map((l) => l.id) };
        const pv = await (cliente ? api.principalPrevia : api.estabPrevia)(filtro);
        if (!pv.ok) { toast(pv.error, { erro: true }); break; }
        await previaExtrato(pv, () => (cliente ? api.principalPdf : api.estabPdf)(filtro));
        break;
      }
      case 'pSelLimpar': S.pSel.clear(); { const l = $('#vendasLista'); if (l) l.innerHTML = listaVendasHTML(); } break;
      case 'eSelLimpar': S.eSel.clear(); render(); break;
      case 'pLimparFiltros': S.pBusca = ''; S.pPag = 1; render(); break;
      case 'pPag': S.pPag = Number(el.dataset.pag) || 1; render(); { const t = $('#vendasTopo'); if (t) t.scrollIntoView({ block: 'start' }); } break;
      case 'pHoje': { const n = new Date(); S.pMes = n.getMonth() + 1; S.pAno = n.getFullYear(); S.pPag = 1; render(); break; }
      case 'pLimpar': S.pForm = novaVendaForm(S.pForm.data); S.pError = ''; S.focus = '#pCliente'; S.pSkip = true; render(); break;
      case 'pCancelar': S.pEditId = null; S.pError = ''; S.pForm = novaVendaForm(); S.pSkip = true; render(); break;
      case 'editVenda': {
        const v = S.data.vendas.find((x) => x.id === id); if (!v) break;
        S.pEditId = id; S.pError = '';
        S.pForm = novaVendaForm(v.data); S.pForm.cliente = v.cliente;
        v.itens.forEach((it, i) => { if (S.pForm.itens[i]) S.pForm.itens[i] = { produto: it.produto, valor: centsToReais(it.valor) }; });
        S.focus = '#pCliente'; S.pSkip = true; render(); $('#main').scrollTop = 0; break;
      }
      case 'delVenda': {
        const v = S.data.vendas.find((x) => x.id === id); if (!v) break;
        const r = await modal({ title: 'Excluir venda?', message: `${C.fmtDate(v.data)} — ${v.cliente} — ${C.fmtBRL(C.totalVenda(v))}`, okText: 'Excluir', danger: true });
        if (!r.ok) break;
        const res = await call('deleteVenda', { id });
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        if (S.pEditId === id) { S.pEditId = null; S.pForm = novaVendaForm(); S.pSkip = true; }
        S.pSel.delete(id);
        render(); toast('Venda excluída.'); break;
      }
      case 'exportPrincipal': {
        const res = await api.exportPrincipal({ mes: S.pMes, ano: S.pAno });
        if (res.canceled) break;
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        toast('Planilha salva.', { action: { label: 'Mostrar na pasta', fn: () => api.showInFolder(res.path) } }); break;
      }
      case 'importPrincipal': {
        const res = await api.importPrincipal(); if (res.canceled) break;
        if (!res.ok) { await modal({ title: 'Importação', message: res.error, okText: 'OK', cancelText: '' }); break; }
        S.data = res.data; irParaUltimaVendaSeVazio(); render();
        const r = res.resumo;
        const extras = r.ignoradas.length ? `\n\nLinhas ignoradas (${r.ignoradas.length}):\n${r.ignoradas.slice(0, 6).join('\n')}${r.ignoradas.length > 6 ? '\n…' : ''}` : '';
        await modal({ title: 'Importação concluída', okText: 'OK', cancelText: '', message: `${r.novas} venda(s) importada(s)\n${r.jaExistiam} já estavam cadastradas e foram puladas${extras}` });
        break;
      }
      case 'prevMes': shiftPeriod(-1); render(); break;
      case 'nextMes': shiftPeriod(1); render(); break;
      case 'mesAtual': { const n = new Date(); S.mes = n.getMonth() + 1; S.ano = n.getFullYear(); render(); break; }
      case 'editLanc': {
        const l = S.data.lancamentos.find((x) => x.id === id); if (!l) break;
        S.editId = id; S.formError = '';
        S.form = { data: l.data, tipo: l.entrada > 0 ? 'entrada' : 'saida', forma: l.forma || 'Dinheiro', valor: centsToInput(l.entrada > 0 ? l.entrada : l.saida) };
        S.focus = '#fValor'; render(); window.scrollTo(0, 0); $('#main').scrollTop = 0; break;
      }
      case 'cancelEdit': S.editId = null; S.formError = ''; S.form.valor = ''; render(); break;
      case 'delLanc': {
        const l = S.data.lancamentos.find((x) => x.id === id); if (!l) break;
        const desc = `${C.fmtDate(l.data)} — ${l.entrada ? 'Entrada ' + C.fmtBRL(l.entrada) : 'Saída ' + C.fmtBRL(l.saida)}`;
        const r = await modal({ title: 'Excluir lançamento?', message: desc, okText: 'Excluir', danger: true });
        if (!r.ok) break;
        const res = await call('deleteLanc', { id });
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        if (S.editId === id) S.editId = null;
        S.eSel.delete(id);
        render(); toast('Lançamento excluído.'); break;
      }
      case 'renameEstab': {
        const e = C.findEstab(S.data, id); if (!e) break;
        const r = await modal({ title: 'Renomear estabelecimento', input: e.nome, okText: 'Salvar' });
        if (!r.ok) break;
        const res = await call('renameEstab', { id, nome: r.value });
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        render(); toast('Nome alterado.'); break;
      }
      case 'removeEstab': {
        const e = C.findEstab(S.data, id); if (!e) break;
        const n = S.data.lancamentos.filter((l) => l.estabId === id).length;
        const r = await modal({
          title: `Remover "${e.nome}"?`, danger: true, okText: 'Remover',
          message: n ? `Isso apaga também os ${n} lançamento(s) deste estabelecimento. Não dá para desfazer.\n\nSe tiver dúvida, faça antes uma cópia de segurança.` : 'Esse estabelecimento não tem lançamentos.',
        });
        if (!r.ok) break;
        const res = await call('removeEstab', { id });
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        if (S.view.estabId === id) S.view = { name: 'gerenciar', estabId: null };
        render(); toast('Estabelecimento removido.'); break;
      }
      case 'seedPadrao': {
        const res = await call('addEstabs', { nomes: PADRAO });
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        render(); toast('Estabelecimentos criados.'); break;
      }
      case 'exportExcel': case 'exportPdf': {
        const res = await (action === 'exportExcel' ? api.exportExcel : api.exportPdf)({ mes: S.mes, ano: S.ano });
        if (res.canceled) break;
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        toast('Arquivo salvo.', { action: { label: 'Mostrar na pasta', fn: () => api.showInFolder(res.path) } }); break;
      }
      case 'backupSave': {
        const res = await api.backupSave(); if (res.canceled) break;
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        toast('Cópia de segurança salva.', { action: { label: 'Mostrar na pasta', fn: () => api.showInFolder(res.path) } }); break;
      }
      case 'backupRestore': {
        const res = await api.backupRestore(); if (res.canceled) break;
        if (!res.ok) { toast(res.error, { erro: true }); break; }
        S.data = res.data; S.view = { name: 'resumo', estabId: null }; S.editId = null; S.pEditId = null; S.pForm = novaVendaForm(); S.pSkip = true;
        irParaUltimoLancamentoSeVazio(); irParaUltimaVendaSeVazio(); render(); toast('Cópia restaurada.'); break;
      }
      case 'importXlsx': {
        const res = await api.importXlsx(); if (res.canceled) break;
        if (!res.ok) { await modal({ title: 'Importação', message: res.error, okText: 'OK', cancelText: '' }); break; }
        S.data = res.data; irParaUltimoLancamentoSeVazio(); irParaUltimaVendaSeVazio(); render();
        const partes = []; const ign = [];
        if (res.resumo) {
          const r = res.resumo;
          partes.push(`Estabelecimentos: ${r.estabNovos} novo(s), ${r.lancNovos} lançamento(s) importado(s), ${r.jaExistiam} já cadastrado(s)`);
          ign.push(...r.ignoradas);
        }
        if (res.principal) {
          const r = res.principal;
          partes.push(`Planilha Principal: ${r.novas} venda(s) importada(s), ${r.jaExistiam} já cadastrada(s)`);
          ign.push(...r.ignoradas);
        }
        const extras = ign.length ? '\n\nLinhas ignoradas (' + ign.length + '):\n' + ign.slice(0, 6).join('\n') + (ign.length > 6 ? '\n…' : '') : '';
        await modal({ title: 'Importação concluída', okText: 'OK', cancelText: '', message: partes.join('\n') + extras });
        break;
      }
      case 'update': {
        if (S.upd && S.upd.estado === 'pronta') {
          const ok = await modal({ title: 'Atualizar o sistema', message: 'A versão ' + S.upd.versao + ' está pronta.' + ((S.upd.notas || []).length ? '\n\nO que há de novo:\n• ' + S.upd.notas.join('\n• ') + '\n\n' : ' ') + 'O programa vai fechar e abrir de novo sozinho. Seus dados não são alterados.', okText: 'Reiniciar e atualizar', cancelText: 'Agora não' });
          if (ok) await api.updateInstall();
        } else { pintarUpdate(await api.updateCheck()); }
        break;
      }
      case 'updInstall': { const r = await api.updateInstall(); if (!r.ok) toast(r.error || 'Não foi possível atualizar agora.', { erro: true }); break; }
      case 'updDepois': if (S.upd) S.updFechado = (S.upd.versao + '|' + S.upd.estado); renderCartaoUpdate(S.upd || {}); break;
      case 'conta': {
        const r = await modalConta();
        if (r && r.ok) { S.usuario = r.usuario; pintarUsuario(); render(); toast('Acesso alterado. Use o novo usuário e a nova senha na próxima vez.'); }
        break;
      }
      case 'tour': if (window.CFTour) window.CFTour.start(); break;
      case 'logout': if (window.CFTour) window.CFTour.fechar(); await api.logout(); S.data = null; mostrarLogin(); break;
      case 'irBackup': S.view = { name: 'gerenciar', estabId: null }; S.editId = null; await atualizarBackup(true); { const el = document.getElementById('cardBackup'); if (el) el.scrollIntoView({ block: 'start' }); } break;
      case 'dispensarBackup': try { localStorage.setItem('cf_aviso_backup', String(Date.now())); } catch (_) { /* ok */ } render(); break;
      case 'backupPasta': {
        const r = await api.backupEscolher();
        if (r.canceled) break;
        if (!r.ok) { toast(r.error || 'Não foi possível usar essa pasta.', { erro: true }); break; }
        S.backup = r; render(); toast('Backup automático ligado.'); break;
      }
      case 'backupAgora': {
        const r = await api.backupAgora();
        S.backup = r; render();
        if (r.ok) toast('Backup feito.'); else toast(r.error || 'Não foi possível fazer o backup.', { erro: true });
        break;
      }
      case 'backupParar': {
        const ok = await modal({ title: 'Desligar o backup automático?', message: 'Os arquivos já copiados continuam na pasta, mas o sistema deixa de copiar novos dados.', okText: 'Desligar', cancelText: 'Cancelar', danger: true });
        if (!ok) break;
        S.backup = await api.backupRemover(); render(); toast('Backup automático desligado.'); break;
      }
      case 'exportAno': {
        const r = await api.exportExcel({ mes: 0, ano: S.ano });
        if (!r.ok) { if (!r.canceled) toast(r.error, { erro: true }); break; }
        toast('Arquivo salvo.', { action: { label: 'Mostrar na pasta', fn: () => api.showInFolder(r.path) } }); break;
      }
      default: break;
    }
  }

  function pintarUsuario() { const el = document.getElementById('sbUsuario'); if (el) el.textContent = S.usuario || 'Usuário do sistema'; }

  // ---------- atualização automática ----------
  const ICO = {
    ok: SVG('<circle cx="12" cy="12" r="9.5"/><path d="M7.8 12.4l3 3 5.4-6"/>'),
    espera: SVG('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/>'),
    aviso: SVG('<circle cx="12" cy="12" r="9.5"/><path d="M12 7v7M8.8 11.5l3.2 3.2 3.2-3.2"/>'),
    pronta: SVG('<circle cx="12" cy="12" r="9.5"/><path d="M12 17V8M8.6 11.2L12 7.8l3.4 3.4"/>'),
    erro: SVG('<circle cx="12" cy="12" r="9.5"/><path d="M12 7.5v5.5M12 16.2v.1"/>'),
    dev: SVG('<circle cx="12" cy="12" r="9.5"/><path d="M8 12h8"/>'),
  };
  function textoUpdate(u) {
    switch (u.estado) {
      case 'dev': return ['dev', 'Modo de teste'];
      case 'verificando': return ['espera', 'Verificando…'];
      case 'baixando': return ['aviso', 'Baixando ' + (u.pct || 0) + '%'];
      case 'pronta': return ['pronta', 'Nova versão ' + (u.versao || '') + ' pronta'];
      case 'erro': return ['erro', 'Sem conexão'];
      default: return ['ok', 'Atualizado'];
    }
  }
  function renderCartaoUpdate(u) {
    const c = document.getElementById('updCard'); if (!c) return;
    const app = document.getElementById('app');
    const aberto = (u.estado === 'baixando' || u.estado === 'pronta') && app && !app.hidden && S.updFechado !== (u.versao + '|' + u.estado);
    if (!aberto) { c.hidden = true; return; }
    const pronta = u.estado === 'pronta';
    const antes = c.hidden;
    const notas = (u.notas && u.notas.length) ? '<div class="upd-notas"><b>O que há de novo</b><ul>' + u.notas.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul></div>' : '';
    c.innerHTML = '<div class="upd-t">Nova versão ' + esc(u.versao || '') + (pronta ? ' pronta' : ' encontrada') + '</div>' + notas +
      (pronta
        ? '<p>O programa fecha e abre de novo sozinho. Seus dados não são alterados.</p><div class="upd-b"><button class="btn small" data-action="updInstall">Atualizar agora</button><button class="btn light small" data-action="updDepois">Depois</button></div>'
        : '<p>Baixando em segundo plano. Você pode continuar usando o sistema.</p><div class="upd-bar"><i style="width:' + (u.pct || 0) + '%"></i></div><div class="upd-b"><button class="btn light small" data-action="updDepois">Ocultar</button></div>');
    c.hidden = false;
    if (antes && pronta) { const b = c.querySelector('[data-action=updInstall]'); if (b) b.focus({ preventScroll: true }); }
  }
  function pintarUpdate(u) {
    if (!u) return;
    S.upd = u;
    const ic = document.getElementById('sbIc'); const tx = document.getElementById('sbUpdTx'); const bt = document.getElementById('sbUpd'); const ver = document.getElementById('sbVersao');
    if (!ic || !tx) return;
    const [cls, texto] = textoUpdate(u);
    ic.className = 'ver-ic ' + cls; ic.innerHTML = ICO[cls];
    tx.textContent = texto;
    if (ver && (u.atual || (S.info && S.info.version))) ver.textContent = u.atual || S.info.version;
    bt.title = u.estado === 'pronta' ? 'Instalar a atualização' : 'Verificar atualizações';
    renderCartaoUpdate(u);
  }

  // ---------- barra lateral (abre e fecha só com clique no próprio menu) ----------
  function setSidebar(recolher, guardar) {
    const sb = document.getElementById('sidebar'); if (!sb) return;
    sb.classList.toggle('recolhido', recolher);
    sb.setAttribute('aria-expanded', String(!recolher));
    sb.title = recolher ? 'Clique em uma área vazia do menu para abrir' : 'Clique em uma área vazia do menu para recolher';
    if (guardar) { try { localStorage.setItem('cf_sb_recolhido', recolher ? '1' : '0'); } catch (_) { /* ok */ } }
  }

  // clique numa área vazia do menu (não em botões) abre ou fecha; Enter/Espaço com o menu em foco também
  (function () {
    const sb = document.getElementById('sidebar'); if (!sb) return;
    const alternar = () => setSidebar(!sb.classList.contains('recolhido'), true);
    sb.addEventListener('click', (e) => { if (!e.target.closest('button, a, input, select, textarea')) alternar(); });
    sb.addEventListener('keydown', (e) => { if (e.target === sb && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); alternar(); } });
  })();

  // ---------- eventos ----------
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('#toastBtn');
    if (btn && toastAction) { toastAction(); return; }
    const el = e.target.closest('[data-action]');
    if (!el) return;
    handleAction(el.dataset.action, el).catch((err) => toast('Algo deu errado: ' + err.message, { erro: true }));
  });
  document.addEventListener('change', (e) => {
    const cx = e.target;
    if (cx.classList && (cx.classList.contains('pSelV') || cx.id === 'pSelTodas')) {
      const ids = cx.id === 'pSelTodas' ? vendasFiltradas().map((v) => v.id) : [cx.dataset.id];
      ids.forEach((id) => (cx.checked ? S.pSel.add(id) : S.pSel.delete(id)));
      const l = $('#vendasLista'); if (l) l.innerHTML = listaVendasHTML();
      return;
    }
    if (cx.classList && (cx.classList.contains('eSelL') || cx.id === 'eSelTodos')) {
      const ids = cx.id === 'eSelTodos' ? C.lancsDoPeriodo(S.data, S.view.estabId, S.mes, S.ano).map((l) => l.id) : [cx.dataset.id];
      ids.forEach((id) => (cx.checked ? S.eSel.add(id) : S.eSel.delete(id)));
      const top = $('#main').scrollTop; render(); $('#main').scrollTop = top;
      return;
    }
    if (e.target.id === 'selMes') { S.mes = Number(e.target.value); render(); }
    else if (e.target.id === 'selAno') { S.ano = Number(e.target.value); render(); }
    else if (e.target.id === 'pSelMes') { S.pMes = Number(e.target.value); S.pPag = 1; render(); }
    else if (e.target.id === 'pSelAno') { S.pAno = Number(e.target.value); S.pPag = 1; render(); }
    else if (e.target.id === 'selEstab') { S.view = { name: 'estab', estabId: e.target.value }; S.eSel.clear(); S.editId = null; S.formError = ''; S.form.valor = ''; render(); }
  });
  document.addEventListener('input', (e) => {
    const alvo = e.target;
    if (alvo.id === 'pBusca') { // filtra a lista sem refazer a tela (não perde o foco)
      S.pBusca = alvo.value; S.pPag = 1;
      const l = $('#vendasLista'); if (l) l.innerHTML = listaVendasHTML();
      const c = $('#vendasCont'); if (c) c.textContent = contagemVendasHTML();
      return;
    }
    if (alvo.classList && alvo.classList.contains('pv-prod')) { // produto já vendido: preenche o valor sozinho
      const val = alvo.closest('.pv-item').querySelector('.pv-val');
      const preco = precosConhecidos().get(C.norm(alvo.value));
      if (preco && val && !val.value.trim()) val.value = centsToReais(preco);
    }
    if (alvo.classList && (alvo.classList.contains('pv-val') || alvo.classList.contains('pv-prod'))) {
      const t = $('#pTotal'); if (t) t.textContent = C.fmtBRL(totalDoForm([...document.querySelectorAll('.pv-val')].map((i) => ({ valor: i.value }))));
    }
    if (e.target.id === 'fBusca') { S.busca = e.target.value; const l = $('#estabLista'); if (l) l.innerHTML = estabRows(S.busca); }
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'formLanc') {
      saveLanc().catch((err) => toast('Algo deu errado: ' + err.message, { erro: true }));
    } else if (e.target.id === 'formVenda') {
      saveVenda().catch((err) => toast('Algo deu errado: ' + err.message, { erro: true }));
    } else if (e.target.id === 'formEstab') {
      const nome = e.target.elements['nome'].value;
      call('addEstab', { nome }).then((res) => {
        if (!res.ok) { S.estabError = res.error; S.focus = '#fEstab'; render(); return; }
        S.estabError = ''; S.focus = '#fEstab'; render(); toast(`"${res.result.nome}" criado.`);
      });
    }
  });

  if (api.onUpdate) api.onUpdate(pintarUpdate);

  // ---------- início ----------
  async function iniciar() {
    const st = await api.getState();
    if (!st || st.auth) { mostrarLogin(); return; }
    S.data = st.data; S.info = st;
    api.updateStatus().then(pintarUpdate).catch(() => {});
    try { const c = await api.contaGet(); S.usuario = c && c.usuario; pintarUsuario(); } catch (_) { /* ok */ }
    try { S.backup = await api.backupStatus(); } catch (_) { S.backup = null; }
    S.view = { name: 'resumo', estabId: null }; S.editId = null;
    irParaUltimoLancamentoSeVazio(); irParaUltimaVendaSeVazio();
    document.getElementById('login').hidden = true;
    document.getElementById('app').hidden = false;
    render();
    if (st.recovered) modal({ title: 'Aviso', message: st.recovered, okText: 'OK', cancelText: '' });
    if (window.CFTour) window.CFTour.maybeStart();
  }

  function mostrarLogin() {
    document.getElementById('app').hidden = true;
    document.getElementById('login').hidden = false;
    document.getElementById('modalRoot').innerHTML = '';
    const uc = document.getElementById('updCard'); if (uc) uc.hidden = true;
    document.getElementById('formLogin').reset();
    document.getElementById('lErro').textContent = '';
    document.getElementById('lAjuda').hidden = true;
    mostrarSenha(false);
    document.getElementById('lUser').focus();
    api.lembrado().then((l) => {
      if (!l) return;
      document.getElementById('lUser').value = l.usuario;
      document.getElementById('lPass').value = l.senha;
      document.getElementById('lLembrar').checked = true;
      document.getElementById('lBtn').focus();
    }).catch(() => { /* sem acesso guardado */ });
  }

  function mostrarSenha(ver) {
    document.getElementById('lPass').type = ver ? 'text' : 'password';
    const b = document.getElementById('lShow');
    b.classList.toggle('on', ver);
    b.setAttribute('aria-label', ver ? 'Ocultar senha' : 'Mostrar senha');
    b.title = ver ? 'Ocultar senha' : 'Mostrar senha';
  }
  document.getElementById('lShow').addEventListener('click', () => mostrarSenha(document.getElementById('lPass').type === 'password'));
  document.getElementById('lHelp').addEventListener('click', () => {
    const p = document.getElementById('lAjuda'); p.hidden = !p.hidden;
  });
  document.getElementById('formLogin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = document.getElementById('lBtn');
    const erro = document.getElementById('lErro');
    btn.disabled = true; erro.textContent = '';
    try {
      const res = await api.login(f.elements.usuario.value, f.elements.senha.value, document.getElementById('lLembrar').checked);
      if (res.ok) { await iniciar(); }
      else { erro.textContent = res.error; f.elements.senha.value = ''; f.elements.senha.focus(); }
    } catch (err) { erro.textContent = 'Algo deu errado: ' + err.message; }
    btn.disabled = false;
  });

  async function init() {
    try { setSidebar(localStorage.getItem('cf_sb_recolhido') === '1', false); } catch (_) { /* ok */ }
    const { logado } = await api.authStatus();
    if (logado) await iniciar(); else mostrarLogin();
  }
  window.__cf = { S, render, handleAction, setSidebar }; // usado nos testes de tela
  init();
})();
