// Grava um vídeo curto mostrando o Extrato em PDF (clientes e estabelecimentos), com dados fictícios e legendas.
// Uso: electron test/gravar-extrato.js   (saída: demo/Extrato em PDF - Demonstracao.mp4)
// Usa uma pasta de dados temporária: não mexe nos dados reais.
const { app, BrowserWindow, dialog, session } = require('electron');
const fs = require('fs'); const os = require('os'); const path = require('path');

const DADOS = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-demo-'));
process.env.CF_DATA_DIR = DADOS;
const EXPORTS = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-demo-export-'));
// a janela nativa de "salvar como" não aparece no vídeo: devolvemos um caminho temporário
dialog.showSaveDialog = async (_w, opts) => ({ canceled: false, filePath: path.join(EXPORTS, path.basename((opts && opts.defaultPath) || 'arquivo')) });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'cf-ud-')));
require('../src/main.js');
const { extratoClientesHTML, extratoEstabHTML } = require('../src/extrato.js');

const SAIDA = path.join(__dirname, '..', 'demo', 'Extrato em PDF - Demonstracao.mp4');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  let win;
  try {
    for (let i = 0; i < 50 && !win; i++) { await sleep(200); win = BrowserWindow.getAllWindows()[0]; }
    win.setSize(1280, 720); win.center();
    session.defaultSession.setDisplayMediaRequestHandler((_req, cb) => cb({ video: win.webContents.mainFrame }), { useSystemPicker: false });
    const js = (c) => win.webContents.executeJavaScript(c, true);
    await sleep(1500);

    // ---- ferramentas dentro da página: cursor, legenda, digitação, rolagem, extrato na tela ----
    await js(`(() => {
      try { localStorage.setItem('cf_tour_visto', '1'); localStorage.setItem('cf_aviso_backup', String(Date.now())); } catch (_) {}
      const cur = document.createElement('div');
      cur.style.cssText = 'position:fixed;z-index:9999;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;background:rgba(192,132,252,.6);border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.45);left:640px;top:420px;transition:left .8s cubic-bezier(.4,0,.2,1),top .8s cubic-bezier(.4,0,.2,1),transform .15s;pointer-events:none';
      const cap = document.createElement('div');
      cap.style.cssText = 'position:fixed;z-index:9998;left:50%;bottom:30px;transform:translateX(-50%);max-width:82%;background:rgba(30,8,62,.92);color:#fff;padding:.85rem 1.6rem;border-radius:14px;font:600 1.3rem "Segoe UI",Arial,sans-serif;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.4);opacity:0;transition:opacity .35s;pointer-events:none;border:1px solid rgba(192,132,252,.6)';
      document.body.append(cur, cap);
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const D = {
        wait,
        say: async (t) => { if (!t) { cap.style.opacity = 0; return; } cap.textContent = t; cap.style.opacity = 1; },
        el: (s) => (typeof s === 'string' ? document.querySelector(s) : s),
        byText: (sel, txt) => [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().startsWith(txt)),
        show: async (s, onde = 'center') => { const e = D.el(s); if (!e) throw new Error('não achei: ' + s); e.scrollIntoView({ behavior: 'smooth', block: onde }); await wait(1400); },
        move: async (s) => { const e = D.el(s); if (!e) throw new Error('não achei: ' + s); const r = e.getBoundingClientRect(); cur.style.left = (r.left + Math.min(r.width / 2, 90)) + 'px'; cur.style.top = (r.top + r.height / 2) + 'px'; await wait(900); },
        click: async (s) => { const e = D.el(s); await D.move(e); cur.style.transform = 'scale(.7)'; await wait(160); e.click(); cur.style.transform = 'scale(1)'; await wait(350); },
        type: async (s, txt, ms = 85) => { const e = D.el(s); await D.move(e); e.focus({ preventScroll: true }); e.value = ''; for (const ch of txt) { e.value += ch; e.dispatchEvent(new Event('input', { bubbles: true })); await wait(ms); } await wait(250); },
        extrato: (html) => {
          const el = document.createElement('div'); el.id = 'demoExtrato';
          el.style.cssText = 'position:fixed;inset:36px 0 0 0;z-index:9000;background:rgba(30,10,60,.6);display:flex;justify-content:center;padding:18px;opacity:0;transition:opacity .4s';
          const folha = document.createElement('div');
          folha.style.cssText = 'width:min(50rem,100%);background:#fff;border-radius:10px;overflow:auto;box-shadow:0 18px 50px rgba(0,0,0,.45);color:#222';
          el.appendChild(folha); document.body.appendChild(el);
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const estilo = [...doc.querySelectorAll('style')].map((x) => x.textContent).join(' ').split('body {').join('.corpo {');
          folha.attachShadow({ mode: 'open' }).innerHTML = '<style>' + estilo + '</style><div class="corpo">' + doc.body.innerHTML + '</div>';
          requestAnimationFrame(() => { el.style.opacity = 1; });
        },
        fecharExtrato: async () => { const el = document.getElementById('demoExtrato'); if (el) { el.style.opacity = 0; await wait(400); el.remove(); } },
      };
      window.D = D;
    })()`);

    // ---- gravação ----
    await js(`(async () => {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
      const tipo = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1') ? 'video/mp4;codecs=avc1' : 'video/webm;codecs=vp9';
      window.__chunks = []; window.__tipo = tipo;
      const rec = new MediaRecorder(stream, { mimeType: tipo, videoBitsPerSecond: 6000000 });
      rec.ondataavailable = (e) => { if (e.data.size) window.__chunks.push(e.data); };
      rec.start(1000); window.__rec = rec; window.__stream = stream;
    })()`);
    await sleep(800);
    const D = (c) => js(c);
    // mostra na tela o mesmo extrato que foi salvo em PDF
    const mostrarExtrato = async (html) => { await js(`D.extrato(${JSON.stringify(html)})`); };

    // 1) abertura e login
    await D(`D.say('Novidade: extrato em PDF para enviar a quem vai pagar')`); await sleep(3000);
    await D(`D.type('#lUser', 'acai.giselle')`);
    await D(`D.type('#lPass', 'senho123456', 90)`);
    await D(`D.click('#lBtn')`); await sleep(1600);

    // dados de exemplo (nomes fictícios): estabelecimentos, lançamentos e vendas do mês
    await D(`(async () => {
      await window.api.op('addEstabs', { nomes: ['Projeto', 'Invictus', 'Delivery', 'Loja'] });
      let st = await window.api.getState(); const es = st.data.estabelecimentos; const hoje = new Date();
      const iso = (d) => { const x = new Date(hoje.getFullYear(), hoje.getMonth(), d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
      const dia = (n) => Math.max(1, Math.min(n, hoje.getDate()));
      const mov = [[1,2,'entrada','1.250,00','Pix'],[1,5,'saida','320,00','Dinheiro'],[1,9,'entrada','780,50','Cartão Débito'],[1,14,'entrada','460,00','Pix'],
        [0,3,'entrada','2.100,00','Pix'],[2,6,'entrada','960,00','Dinheiro'],[3,8,'entrada','1.430,00','Cartão Crédito']];
      for (const [i, d, tipo, valor, forma] of mov) await window.api.op('addLanc', { estabId: es[i].id, data: iso(dia(d)), tipo, valor, forma });
      const vendas = [
        ['ANA PAULA', 2, [['1 CAFE', '2,50'], ['1 SAND', '10,00']]], ['BRUNO', 2, [['1 AÇAÍ 300ML', '12,00']]],
        ['ANA PAULA', 4, [['1 AGUA', '3,00']]], ['CARLA', 5, [['1 SUCO LATA', '7,00'], ['1 BARRINHA', '6,00']]],
        ['ANA PAULA', 8, [['1 AÇAÍ 500ML', '17,00'], ['1 PAÇOCA', '1,00']]], ['DIEGO', 9, [['1 CAFE', '2,50']]],
        ['ANA PAULA', 12, [['1 SAND', '10,00'], ['1 AGUA C/ GÁS', '4,00']]], ['BRUNO', 13, [['1 SAND', '10,00']]],
        ['EDUARDA', 15, [['1 AÇAÍ 300ML', '12,00'], ['1 CAFE', '2,50']]], ['ANA PAULA', 16, [['1 CAFE', '2,50']]],
      ];
      for (const [cliente, d, itens] of vendas) await window.api.op('addVenda', { cliente, data: iso(dia(d)), itens: itens.map(([produto, valor]) => ({ produto, valor })) });
      __cf.S.data = (await window.api.getState()).data; __cf.render();
    })()`);
    await sleep(900);

    // 2) lançar uma venda na Planilha Principal
    await D(`D.say('Na Planilha Principal, lance a venda do cliente')`);
    await D(`D.click(D.byText('#nav .nav-btn .nav-tx', 'Planilha Principal').closest('button'))`); await sleep(1500);
    await D(`D.type('#pCliente', 'ANA PAULA')`);
    await D(`D.say('Produto já vendido? O valor aparece sozinho')`);
    await D(`D.type('input[name=produto0]', '1 CAFE', 110)`); await sleep(1200);
    await D(`D.click('#formVenda button[type=submit]')`); await sleep(2000);

    // 3) buscar o cliente e marcar o que entra no extrato
    await D(`D.say('Busque o cliente pelo nome')`);
    await D(`D.show('#vendasTopo', 'start')`);
    await D(`D.type('#pBusca', 'ana', 160)`); await sleep(900);
    await D(`D.show('#vendasTopo', 'start')`);
    await D(`D.say('Marque só as compras que devem entrar no extrato')`);
    await D(`D.click(document.querySelectorAll('.pSelV')[0])`); await sleep(500);
    await D(`D.click(document.querySelectorAll('.pSelV')[1])`); await sleep(500);
    await D(`D.click(document.querySelectorAll('.pSelV')[3])`); await sleep(1400);
    await D(`D.say('A barra mostra quantas foram marcadas e o total')`); await sleep(2600);

    // 4) gerar o extrato do cliente
    await D(`D.say('Clique em Extrato em PDF')`);
    const idsVendas = await js(`(() => { const v = __cf.S.data.vendas; const m = __cf.S.pSel; return v.filter((x) => m.has(x.id)).map((x) => x.id); })()`);
    const periodoP = await js(`({ mes: __cf.S.pMes, ano: __cf.S.pAno })`);
    await D(`D.click('[data-action=pPdf]')`); await sleep(1500);
    const dados = JSON.parse(await js(`JSON.stringify(__cf.S.data)`));
    await mostrarExtrato(extratoClientesHTML(dados, periodoP.mes, periodoP.ano, '', undefined, idsVendas));
    await D(`D.say('Pronto: o PDF com o total a pagar, para enviar ao cliente')`); await sleep(4800);
    await D(`D.fecharExtrato()`);

    // 5) extrato de um estabelecimento
    await D(`D.say('Também funciona com os estabelecimentos')`);
    await D(`D.click(D.byText('#nav .nav-btn .nav-tx', 'Estabelecimentos').closest('button'))`); await sleep(1400);
    await D(`D.click(D.byText('#estabLista .estab-open .nome', 'Invictus').closest('button'))`); await sleep(1500);
    await D(`D.show('#main table', 'center')`);
    await D(`D.say('Marque os lançamentos que devem entrar')`);
    await D(`D.click(document.querySelectorAll('.eSelL')[0])`); await sleep(600);
    await D(`D.click(document.querySelectorAll('.eSelL')[2])`); await sleep(600);
    await D(`D.click(document.querySelectorAll('.eSelL')[3])`); await sleep(1400);
    await D(`D.show('#main .banner', 'start')`);
    const estab = await js(`({ id: __cf.S.view.estabId, mes: __cf.S.mes, ano: __cf.S.ano, ids: [...__cf.S.eSel] })`);
    await D(`D.click('[data-action=estabPdf]')`); await sleep(1500);
    const dados2 = JSON.parse(await js(`JSON.stringify(__cf.S.data)`));
    await mostrarExtrato(extratoEstabHTML(dados2, estab.id, estab.mes, estab.ano, undefined, estab.ids));
    await D(`D.say('Entradas, saídas e o saldo do período, prontos para enviar')`); await sleep(4800);
    await D(`D.fecharExtrato()`);
    await D(`D.say('Sem nada marcado, o extrato sai com tudo do mês')`); await sleep(3200);
    await D(`D.say('')`); await sleep(600);

    // ---- encerra e salva ----
    const b64 = await js(`new Promise((res) => {
      window.__rec.onstop = async () => {
        window.__stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(window.__chunks, { type: window.__tipo });
        const buf = new Uint8Array(await blob.arrayBuffer()); let s = '';
        for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        res(btoa(s));
      };
      window.__rec.stop();
    })`);
    const tipo = await js('window.__tipo');
    const destino = tipo.startsWith('video/mp4') ? SAIDA : SAIDA.replace(/\.mp4$/, '.webm');
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, Buffer.from(b64, 'base64'));
    const pdfs = fs.readdirSync(EXPORTS);
    console.log('PDFS:', pdfs.join(' | '));
    console.log('VIDEO:', destino, (fs.statSync(destino).size / 1048576).toFixed(1) + ' MB');
    app.exit(0);
  } catch (e) {
    console.log('ERRO', e && e.message ? e.message : e);
    app.exit(1);
  }
});
