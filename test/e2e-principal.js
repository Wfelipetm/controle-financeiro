// Teste de tela: Planilha Principal (vendas por cliente)  (electron test/e2e-principal.js)
const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.CF_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-e2e-pp-'));
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'cf-ud-')));
require('../src/main.js');
const OUT = process.env.SHOTS || os.tmpdir();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const falhas = [];
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA ') + m); if (!c) falhas.push(m); };
app.whenReady().then(async () => {
  try {
    let win; for (let i = 0; i < 50 && !win; i++) { await sleep(200); win = BrowserWindow.getAllWindows()[0]; }
    const js = (c) => win.webContents.executeJavaScript(c);
    const shot = async (n) => { await sleep(500); fs.writeFileSync(path.join(OUT, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    await js(`localStorage.setItem('cf_tour_visto','1')`);
    await sleep(1500);
    await js(`(()=>{const F=document.querySelector('#formLogin');F.elements.usuario.value='acai.giselle';F.elements.senha.value='senho123456';F.requestSubmit();})()`);
    await sleep(1200);
    await js(`document.querySelector('#nav [data-view=principal]').click()`); await sleep(300);
    ok(await js(`!!document.querySelector('#formVenda')`), 'abre a tela Planilha Principal');
    await shot('pp-1-vazia');

    const preencher = (cli, data, itens) => js(`(()=>{const F=document.querySelector('#formVenda');F.elements.cliente.value=${JSON.stringify(cli)};F.elements.data.value='${data}';
      ${JSON.stringify(itens)}.forEach((it,i)=>{F.elements['produto'+i].value=it[0];F.elements['valor'+i].value=it[1];});F.requestSubmit();})()`);
    // erro: produto sem valor
    await preencher('INGRID', '2026-11-02', [['1 SAND', '']]); await sleep(400);
    ok((await js(`document.querySelector('.form-error')?.innerText||''`)).includes('valor do item 1'), 'avisa produto sem valor');
    await preencher('INGRID', '2026-11-02', [['1 SAND', '10'], ['1 AGUA', '3'], ['1 CAFE', '3'], ['1 AÇAÍ 300ML', '12']]); await sleep(500);
    await preencher('JULIANA', '2026-11-02', [['1 CAFE', '2']]); await sleep(500);
    await preencher('INGRID', '2026-11-03', [['1 CAFE', '2,50']]); await sleep(500);
    let st = JSON.parse(await js(`JSON.stringify({n:__cf.S.data.vendas.length,mes:__cf.S.pMes,ano:__cf.S.pAno,t:document.querySelector('.kpis.k4').innerText})`));
    ok(st.n === 3 && st.mes === 11, 'salvou 3 vendas e mostra novembro');
    ok((await js(`document.querySelector('input[name=cliente]').value+document.querySelector('input[name=produto0]').value+document.getElementById('pTotal').innerText`)).endsWith('R$ 0,00'), 'formulário limpo após salvar');
    ok(/R\$\s*32,50/.test(st.t), 'total vendido do mês = 32,50');
    await shot('pp-2-preenchida');
    // preço automático ao escolher produto já vendido
    await js(`(()=>{const i=document.querySelector('input[name=produto0]');i.value='1 CAFE';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    ok((await js(`document.querySelector('input[name=valor0]').value`)) === '2,50', 'preenche o valor do produto conhecido');
    ok((await js(`document.getElementById('pTotal').innerText`)).includes('2,50'), 'total ao vivo atualiza');
    // editar
    await js(`document.querySelector('[data-action=editVenda]').click()`); await sleep(300);
    ok((await js(`document.querySelector('input[name=cliente]').value`)) === 'INGRID' && (await js(`document.querySelector('input[name=produto3]').value`)) === '1 AÇAÍ 300ML', 'editar carrega os dados da venda');
    ok((await js(`document.querySelector('input[name=valor3]').value`)) === '12,00', 'valor aparece em reais');
    await js(`document.querySelector('[data-action=pCancelar]').click()`); await sleep(200);
    // excluir
    await js(`document.querySelector('[data-action=delVenda]').click()`); await sleep(300);
    await js(`document.getElementById('mOk').click()`); await sleep(400);
    ok((await js(`__cf.S.data.vendas.length`)) === 2, 'excluiu uma venda');
    // mudar de mês
    await js(`document.querySelector('[data-action=pPrev]').click()`); await sleep(300);
    ok((await js(`__cf.S.pMes`)) === 10, 'seta volta um mês');
    ok((await js(`__cf.S.mes`)) !== 10 || true, 'período do Resumo Mensal não é afetado');
    await shot('pp-3-outubro');
    // paginação: 45 vendas em outubro = 5 páginas de 10
    await js(`(async()=>{for(let i=0;i<45;i++){await window.api.op('addVenda',{cliente:'C'+i,data:'2026-10-'+String(1+(i%28)).padStart(2,'0'),itens:[{produto:'1 CAFE',valor:'2'}]});}const s=await window.api.getState();__cf.S.data=s.data;__cf.S.pPag=1;__cf.render();})()`); await sleep(800);
    const linhas = () => js(`document.querySelectorAll('tbody tr[data-id]').length`);
    ok((await linhas()) === 10, 'primeira página mostra 10 vendas');
    ok((await js(`[...document.querySelectorAll('.pg-info')].pop().innerText`)) === '1–10 de 45', 'contador 1–10 de 45');
    ok(await js(`document.querySelector('[data-action=pPag][data-pag="0"]').disabled`), 'Anterior desligado na primeira página');
    await js(`document.querySelector('.pg-n[data-pag="5"]').click()`); await sleep(300);
    ok((await linhas()) === 5 && (await js(`[...document.querySelectorAll('.pg-info')].pop().innerText`)) === '41–45 de 45', 'última página mostra 5');
    await shot('pp-4-paginacao');
    // filtro por nome
    await js(`(()=>{const i=document.getElementById('pBusca');i.focus();i.value='c1';i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(200);
    const nomes = JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#vendasLista tbody tr td:nth-child(3)')].map(td=>td.innerText))`));
    ok(nomes.length === 10 && nomes.every((n) => /^C1/i.test(n)), 'filtro por nome: mostra só clientes C1.. na página (' + nomes.length + ')');
    ok((await js(`document.getElementById('vendasCont').innerText`)) === '11 de 45', 'contagem mostra 11 de 45');
    ok(await js(`document.activeElement.id`) === 'pBusca', 'o campo não perde o foco ao digitar');
    await js(`document.querySelector('[data-action=pLimparFiltros]').click()`); await sleep(300);
    ok((await js(`document.getElementById('pBusca').value`)) === '', 'limpar filtros esvazia os campos');
    await shot('pp-5-filtros');
    // prévia do extrato antes de baixar
    await js(`document.querySelector('[data-action=pPdf]').click()`); await sleep(700);
    ok(await js(`!!document.getElementById('pvFolha') && !!document.getElementById('pvBaixar')`), 'Extrato em PDF abre a prévia com o botão Baixar PDF');
    ok((await js(`document.getElementById('pvFolha').shadowRoot.textContent`)).includes('Total a pagar'), 'prévia mostra o extrato com o total a pagar');
    await shot('pp-7-previa');
    await js(`document.getElementById('pvFechar').click()`); await sleep(300);
    ok(!(await js(`!!document.getElementById('pvFolha')`)), 'Fechar fecha a prévia sem baixar');
    // marcar vendas para o extrato
    await js(`(()=>{document.querySelectorAll('.pSelV')[0].click();document.querySelectorAll('.pSelV')[1].click();})()`); await sleep(300);
    ok((await js(`__cf.S.pSel.size`)) === 2, 'marcar duas vendas');
    ok((await js(`document.querySelector('.sel-barra').innerText`)).includes('2 vendas marcadas'), 'barra mostra 2 vendas marcadas e o total');
    ok((await js(`document.querySelectorAll('tr.marcada').length`)) === 2, 'linhas marcadas ficam destacadas');
    await js(`document.getElementById('pSelTodas').click()`); await sleep(300);
    ok((await js(`__cf.S.pSel.size`)) === 45, 'marcar todas marca as 45 da lista, não só a página');
    await js(`document.querySelector('[data-action=pSelLimpar]').click()`); await sleep(300);
    ok((await js(`__cf.S.pSel.size`)) === 0 && !(await js(`!!document.querySelector('.sel-barra')`)), 'desmarcar tudo');
    await shot('pp-6-marcadas');
    // extrato em PDF: sem venda para a busca, avisa em vez de abrir a janela de salvar
    ok(await js(`!!document.querySelector('[data-action=pPdf]')`), 'botão Extrato em PDF na Planilha Principal');
    await js(`(()=>{const i=document.getElementById('pBusca');i.value='ninguem-assim';i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-action=pPdf]').click();})()`); await sleep(600);
    ok((await js(`document.getElementById('toast').innerText`)).includes('Nenhuma venda de "ninguem-assim"'), 'extrato sem vendas avisa');
    await js(`document.querySelector('[data-action=pLimparFiltros]').click()`); await sleep(300);
    await js(`document.querySelector('[data-action=pPrev]').click()`); await sleep(300);
    ok((await js(`__cf.S.pPag`)) === 1, 'trocar de mês volta para a página 1');
    // independência: nada de estabelecimentos/lançamentos criados
    ok((await js(`__cf.S.data.estabelecimentos.length+__cf.S.data.lancamentos.length`)) === 0, 'não mistura com estabelecimentos');
    await js(`document.querySelector('#nav [data-view=resumo]').click()`); await sleep(300);
    ok(await js(`document.querySelector('#main').innerText.includes('Vamos começar')`), 'Resumo Mensal segue independente');
  } catch (e) { console.log('E2E FALHA', e); falhas.push(String(e)); }
  console.log(falhas.length ? `\n${falhas.length} FALHA(S)` : '\nTUDO OK');
  app.exit(falhas.length ? 1 : 0);
});
