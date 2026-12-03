// Layout "Centro (estrela)": num projeto grande, o equipamento mais ligado fica no meio.
const test = require("node:test");
const assert = require("node:assert/strict");
const { iniciarServidor, abrirNavegador, abrirPagina, esperarDiagrama } = require("./ajuda");

let site, navegador;
test.before(async () => { site = await iniciarServidor(); navegador = await abrirNavegador(); });
test.after(async () => { await navegador?.close(); await site?.fechar(); });

const posicoes = pagina => pagina.evaluate(() => {
  const chave = Object.keys(localStorage).find(k => k.indexOf("grafo-projetos") === 0);
  const atual = localStorage.getItem(Object.keys(localStorage).find(k => k.indexOf("grafo-projeto-atual") === 0));
  const r = {};
  JSON.parse(localStorage.getItem(chave))[atual].equipamentos.forEach(eq => { r[eq.id] = eq.posicao; });
  return r;
});

// Núcleo com 12 vizinhos; dois deles ainda têm um equipamento atrás.
function projetoGrande() {
  const equipamentos = [{ id: "core", nome: "CORE", tipo: "Switch" }];
  const conexoes = [];
  for (let i = 1; i <= 12; i++) {
    equipamentos.push({ id: "v" + i, nome: "VIZINHO-" + i, tipo: "Switch" });
    conexoes.push({ de: "core", para: "v" + i, saida: "xe" + i, chegada: "xe1" });
  }
  equipamentos.push({ id: "x1", nome: "ATRAS-1", tipo: "ONU" }, { id: "x2", nome: "ATRAS-2", tipo: "ONU" });
  conexoes.push({ de: "v1", para: "x1", saida: "ge2", chegada: "pon" }, { de: "v2", para: "x2", saida: "ge2", chegada: "pon" });
  return { "POP Grande": { equipamentos, conexoes } };
}

test("Automático: projeto grande fica em estrela; Esquerda → Direita volta ao layout em camadas", async () => {
  const pagina = await abrirPagina(navegador, site, { projetos: projetoGrande() });
  await esperarDiagrama(pagina);
  assert.equal(await pagina.$eval("#direcao", s => s.value), "AUTO");
  await pagina.waitForFunction(() => document.querySelectorAll("#canvas svg g.node").length === 15);
  const p = await posicoes(pagina);
  const c = p.core;
  const vizinhos = Array.from({ length: 12 }, (_, i) => p["v" + (i + 1)]);
  const esquerda = vizinhos.filter(v => v.x < c.x - 50).length;
  const direita = vizinhos.filter(v => v.x > c.x + 50).length;
  const embaixo = vizinhos.filter(v => Math.abs(v.x - c.x) <= 50 || v.y > c.y + 150 && Math.abs(v.x - c.x) < Math.abs(v.y - c.y) / 2).length;
  assert.ok(esquerda >= 3 && direita >= 3, `vizinhos dos dois lados (esq ${esquerda}, dir ${direita})`);
  assert.equal(embaixo, 0, "ninguém embaixo do centro: só as duas colunas");
  // O que vem atrás de um vizinho fica mais longe do centro, do mesmo lado.
  assert.ok(Math.abs(p.x1.x - c.x) > Math.abs(p.v1.x - c.x) || Math.abs(p.x1.y - c.y) > Math.abs(p.v1.y - c.y));
  // Colunas laterais: o vizinho mais alto ainda recebe o cabo pela lateral do núcleo.
  const lateral = await pagina.evaluate(() => {
    const no = [...document.querySelectorAll("#canvas svg g.node")].find(g => g.textContent.includes("CORE"));
    const caixas = [...no.querySelectorAll("polygon")].filter(x => (x.getAttribute("stroke") || "none") !== "none" && x.getAttribute("stroke") !== "transparent");
    const ret = caixas.map(x => x.getBBox());
    const minX = Math.min(...ret.map(b => b.x)), maxX = Math.max(...ret.map(b => b.x + b.width));
    return ret.filter(b => b.x === minX || b.x + b.width === maxX).length;
  });
  assert.ok(lateral >= 6, "portas laterais no núcleo: " + lateral);
  assert.deepEqual(pagina.erros, []);

  // Escolher Esquerda → Direita reorganiza em camadas: todos os vizinhos de um lado só.
  await pagina.evaluate(() => { const s = document.getElementById("direcao"); s.value = "LR"; s.dispatchEvent(new Event("change")); });
  await pagina.waitForTimeout(500);
  const q = await posicoes(pagina);
  assert.ok(Array.from({ length: 12 }, (_, i) => q["v" + (i + 1)]).every(v => v.x > q.core.x), "camadas: vizinhos à direita do núcleo");
});

test("Automático: projeto pequeno continua em camadas (Esquerda → Direita)", async () => {
  const pagina = await abrirPagina(navegador, site);
  await esperarDiagrama(pagina);
  const p = await posicoes(pagina);
  // projetoExemplo: árvore e0 → e1, e2 → ...; filhos sempre à direita do pai.
  assert.ok(p.e1.x > p.e0.x && p.e2.x > p.e0.x);
});

// Centro com muitas pontas soltas (ex.: switch de distribuição com 22 equipamentos):
// cada lado em duas colunas em zigue-zague (metade da altura), sem nada encostando.
test("Estrela com muitas pontas: colunas em zigue-zague, metade da altura e sem sobreposição", async () => {
  const equipamentos = [{ id: "distr", nome: "POP-PFU01_DISTR-8", tipo: "Switch" }];
  const conexoes = [];
  for (let i = 1; i <= 22; i++) {
    equipamentos.push({ id: "p" + i, nome: "POP-PFU01_OLT-" + (100 + i), tipo: i % 3 ? "OLT" : "Roteador" });
    conexoes.push({ de: "distr", para: "p" + i, tipo: "Fibra", potencia: "10G", saida: "XE1/1/" + i, chegada: "XE0/0" });
  }
  conexoes.push({ de: "distr", para: "p1", tipo: "Fibra", potencia: "10G", saida: "XE1/1/30", chegada: "XE0/1" });
  const pagina = await abrirPagina(navegador, site, { projetos: { "POP Distribuição": { equipamentos, conexoes } } });
  await esperarDiagrama(pagina);
  await pagina.waitForFunction(() => document.querySelectorAll("#canvas svg g.node").length === 23);
  // Espera o desenho parar (separar sobreposições e rotear os cabos vêm depois).
  await pagina.waitForFunction(() => new Promise(ok => { const f = () => document.querySelector("#canvas svg").innerHTML.length; const a = f(); setTimeout(() => ok(f() === a), 1200); }), null, { timeout: 30000, polling: 100 });
  const p = await posicoes(pagina);
  const c = p.distr;
  for (const lado of [-1, 1]) {
    const xs = new Set(Object.keys(p).filter(id => id !== "distr" && Math.sign(p[id].x - c.x) === lado).map(id => Math.round(p[id].x / 40)));
    assert.ok(xs.size >= 2, "mais de uma coluna de cada lado: " + xs.size);
  }
  // Uma coluna só de 11 equipamentos teria ~1900 de altura.
  const ys = Object.keys(p).filter(id => id !== "distr").map(id => p[id].y);
  assert.ok(Math.max(...ys) - Math.min(...ys) < 1200, "altura das colunas: " + Math.round(Math.max(...ys) - Math.min(...ys)));
  // Em coordenadas da tela (cada equipamento é deslocado por transform).
  const caixas = await pagina.evaluate(() => [...document.querySelectorAll("#canvas svg g.node")].map(g => { const b = g.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }));
  const encostam = caixas.some((a, i) => caixas.some((b, j) => j > i && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]));
  assert.equal(encostam, false, "nenhum equipamento em cima de outro");
  // Nenhum cabo passa por cima de um equipamento que não é dele.
  const atravessam = await pagina.evaluate(() => {
    const nos = [...document.querySelectorAll("#canvas svg g.node")].map(g => { const r = g.getBoundingClientRect(); return { id: g.id, b: { x: r.left, y: r.top, width: r.width, height: r.height } }; });
    let n = 0;
    document.querySelectorAll("#canvas svg g.edge path").forEach(path => {
      const d = (path.getAttribute("d") || "").match(/-?\d+(\.\d+)?/g);
      if (!d) return;
      const len = path.getTotalLength();
      const toques = new Set();
      for (let t = 0.04; t < 0.96; t += 0.01) {
        const pt = path.getPointAtLength(len * t).matrixTransform(path.getScreenCTM());
        nos.forEach(no => { const b = no.b; if (pt.x > b.x + 2 && pt.x < b.x + b.width - 2 && pt.y > b.y + 2 && pt.y < b.y + b.height - 2) toques.add(no.id); });
      }
      if (toques.size > 0) n++;
    });
    return n;
  });
  assert.equal(atravessam, 0, "cabos por cima de equipamentos");
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

test("Organizar num diagrama grande: equipamentos sem cabo numa fileira embaixo, em ordem de nome (não presos no meio)", async () => {
  // Núcleo com 40 equipamentos em volta (diagrama alto) e 6 soltos.
  const equipamentos = [{ id: "core", nome: "CORE", tipo: "Switch" }];
  const conexoes = [];
  for (let i = 1; i <= 40; i++) {
    equipamentos.push({ id: "p" + i, nome: "POP-" + String(i).padStart(2, "0"), tipo: "Switch" });
    conexoes.push({ de: "core", para: "p" + i, saida: "xe-0/0/" + i, chegada: "XE1/1/1" });
  }
  ["SOLTO-F", "SOLTO-B", "SOLTO-E", "SOLTO-A", "SOLTO-D", "SOLTO-C"].forEach(n => equipamentos.push({ id: n.toLowerCase(), nome: n, tipo: "Switch" }));
  const pagina = await abrirPagina(navegador, site, { projetos: { "Grande": { equipamentos, conexoes } }, viewport: { width: 1400, height: 900 } });
  await esperarDiagrama(pagina);
  await pagina.evaluate(() => document.getElementById("btnOrganizarDiagrama").click());
  await pagina.waitForTimeout(800);
  const p = await posicoes(pagina);
  const soltos = ["solto-a", "solto-b", "solto-c", "solto-d", "solto-e", "solto-f"];
  const embaixoDoResto = Math.max(...Object.keys(p).filter(id => !id.startsWith("solto")).map(id => p[id].y));
  soltos.forEach(id => assert.ok(p[id].y > embaixoDoResto, id + " fica embaixo de tudo: " + p[id].y + " > " + embaixoDoResto));
  const ys = soltos.map(id => Math.round(p[id].y));
  assert.equal(new Set(ys).size, 1, "todos na mesma linha: " + ys);
  const xs = soltos.map(id => p[id].x);
  assert.deepEqual(xs.slice().sort((a, b) => a - b), xs, "em ordem de nome, da esquerda para a direita");
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

async function organizarNoModo(pagina, modo) {
  await pagina.evaluate(m => {
    const s = document.getElementById("direcao"); s.value = m; s.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("btnOrganizarDiagrama").click();
  }, modo);
  await pagina.waitForTimeout(800);
}

test("Organizar por camada: operadora/borda em cima, core, distribuição, OLT embaixo; nobreak pendurado embaixo do seu POP", async () => {
  const equipamentos = [
    { id: "op", nome: "TRANSITO-OPERADORA", tipo: "Operadora" },
    { id: "core", nome: "CORE-MX204", tipo: "Roteador" },
    { id: "sw1", nome: "DISTR-NORTE", tipo: "Switch" },
    { id: "sw2", nome: "DISTR-SUL", tipo: "Switch" },
    { id: "sw3", nome: "DISTR-SUL-02", tipo: "Switch" },
    { id: "olt1", nome: "OLT-NORTE", tipo: "OLT" },
    { id: "olt2", nome: "OLT-SUL", tipo: "OLT" },
    { id: "nb", nome: "NOBREAK-SUL", tipo: "Nobreak" }
  ];
  // A lista vem fora de ordem de propósito: quem decide a altura é a função.
  const conexoes = [
    { de: "olt1", para: "sw1" }, { de: "sw2", para: "core" }, { de: "core", para: "op" }, { de: "sw1", para: "core" },
    { de: "sw3", para: "sw2" }, { de: "olt2", para: "sw3" }, { de: "nb", para: "sw3" }
  ];
  const pagina = await abrirPagina(navegador, site, { projetos: { "POPs": { equipamentos, conexoes } }, viewport: { width: 1400, height: 900 } });
  await esperarDiagrama(pagina);
  await organizarNoModo(pagina, "CAMADA");
  const p = await posicoes(pagina);
  const acima = (a, b) => assert.ok(p[a].y < p[b].y - 40, a + " acima de " + b + ": " + Math.round(p[a].y) + " / " + Math.round(p[b].y));
  acima("op", "core");
  acima("core", "sw1");
  acima("core", "sw2");
  acima("sw1", "olt1");
  acima("sw2", "sw3"); // cadeia de distribuição desce em degraus
  acima("sw3", "olt2");
  acima("sw3", "nb");
  assert.ok(Math.abs(p.sw1.y - p.sw2.y) < 5, "as duas distribuições ligadas no core na mesma linha");
  assert.deepEqual(pagina.erros, []);
  assert.doesNotMatch(await pagina.evaluate(() => document.getElementById("erro").innerText), /Não foi possível/);
  await pagina.context().close();
});

test("Organizar em anel: os 6 do anel num círculo, a OLT pendurada fica para fora; a escolha do modo é lembrada", async () => {
  const anel = ["A", "B", "C", "D", "E", "F"];
  const equipamentos = anel.map(n => ({ id: n.toLowerCase(), nome: "DISTR-" + n, tipo: "Switch" }))
    .concat([{ id: "olt", nome: "OLT-C", tipo: "OLT" }, { id: "onu", nome: "ONU-C", tipo: "ONU" }]);
  const conexoes = anel.map((n, i) => ({ de: n.toLowerCase(), para: anel[(i + 1) % anel.length].toLowerCase() }))
    .concat([{ de: "c", para: "olt" }, { de: "olt", para: "onu" }]);
  const pagina = await abrirPagina(navegador, site, { projetos: { "Anel": { equipamentos, conexoes } }, viewport: { width: 1400, height: 900 } });
  await esperarDiagrama(pagina);
  await organizarNoModo(pagina, "ANEL");
  const p = await posicoes(pagina);
  const ids = anel.map(n => n.toLowerCase());
  const cx = ids.reduce((s, id) => s + p[id].x, 0) / ids.length, cy = ids.reduce((s, id) => s + p[id].y, 0) / ids.length;
  const raio = id => Math.hypot(p[id].x - cx, p[id].y - cy);
  const raios = ids.map(raio);
  assert.ok(Math.max(...raios) - Math.min(...raios) < Math.max(...raios) * 0.2, "todos do anel à mesma distância do centro: " + raios.map(Math.round));
  assert.ok(raio("olt") > Math.max(...raios) + 50, "OLT para fora do anel");
  assert.ok(raio("onu") > raio("olt") + 50, "ONU mais para fora ainda");
  // Vizinhos no anel ficam lado a lado no círculo (ângulos seguidos).
  const ang = id => Math.atan2(p[id].y - cy, p[id].x - cx);
  const ordem = ids.slice().sort((a, b) => ang(a) - ang(b));
  const pos = id => ordem.indexOf(id);
  ids.forEach((id, i) => { const d = Math.abs(pos(id) - pos(ids[(i + 1) % 6])); assert.ok(d === 1 || d === 5, id + " ao lado de " + ids[(i + 1) % 6]); });
  assert.equal(await pagina.evaluate(() => localStorage.getItem("grafo-direcao")), "ANEL");
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

// POP sem anel (RB → distribuição → 7 vizinhos, 3 cabos para a mesma OLT): no Anel e
// no Por camada todos os vizinhos ficam numa linha só, embaixo, e as portas da
// distribuição saem por baixo (antes o Anel punha as portas de lado e os cabos davam volta).
test("Anel sem anel e Por camada: vizinhos numa linha só e portas embaixo da distribuição", async () => {
  const equipamentos = [
    { id: "rb", nome: "POP_RBM", tipo: "MikroTik", icone: "MIKROTIK.png" },
    { id: "ar", nome: "POP_HVAC01", tipo: "Ar condicionado", icone: "AR.png" },
    { id: "rps", nome: "POP_RPS", tipo: "Retificador", icone: "RETIFICADOR.png" },
    { id: "d", nome: "POP_DISTR-133", tipo: "Switch", icone: "SWITCH.png" }
  ];
  const conexoes = [{ de: "rb", para: "ar", saida: "GE0/3" }, { de: "rb", para: "rps", saida: "GE0/2" }, { de: "rb", para: "d", saida: "GE0/0", chegada: "XE1/1/2" }];
  for (let i = 1; i <= 5; i++) {
    equipamentos.push({ id: "s" + i, nome: "POP-X" + i + "_DISTR-" + i, tipo: "Switch", icone: "SWITCH.png" });
    conexoes.push({ de: "d", para: "s" + i, saida: (i < 3 ? "HE1/1/" : "XE1/1/") + i, chegada: "HE1/1" });
  }
  equipamentos.push({ id: "o1", nome: "POP_OLT-198", tipo: "OLT", icone: "OLT.png" }, { id: "o2", nome: "POP_OLT-199", tipo: "OLT", icone: "OLT.png" });
  conexoes.push({ de: "d", para: "o1", saida: "XE1/1/10", chegada: "XE3/0" }, { de: "d", para: "o1", saida: "XE1/1/11", chegada: "XE1/0" },
    { de: "d", para: "o1", saida: "XE1/1/47", chegada: "MGMT" }, { de: "d", para: "o2", saida: "XE1/1/4", chegada: "XE0/0" });
  const pagina = await abrirPagina(navegador, site, { projetos: { "POP": { equipamentos, conexoes } }, viewport: { width: 1400, height: 900 } });
  await esperarDiagrama(pagina);
  for (const modo of ["ANEL", "CAMADA"]) {
    await organizarNoModo(pagina, modo);
    const p = await posicoes(pagina);
    const linha = ["s1", "s2", "s3", "s4", "s5", "o1", "o2"].map(id => Math.round(p[id].y));
    assert.ok(Math.max(...linha) - Math.min(...linha) < 5, modo + ": os 7 na mesma linha: " + linha);
    assert.ok(linha[0] > p.d.y + 100 && p.d.y > p.rb.y + 100, modo + ": RB → distribuição → vizinhos, de cima para baixo");
    const lados = await pagina.evaluate(() => {
      const no = [...document.querySelectorAll("#canvas svg g.node")].find(g => g.textContent.includes("DISTR-133"));
      const caixas = [...no.querySelectorAll("polygon")].filter(x => (x.getAttribute("stroke") || "none") !== "none" && x.getAttribute("stroke") !== "transparent").map(x => x.getBBox());
      const meio = no.querySelector("image").getBBox();
      return { embaixo: caixas.filter(b => b.y > meio.y + meio.height).length, total: caixas.length };
    });
    assert.equal(lados.embaixo, lados.total - 1, modo + ": só a porta da RB fica em cima");
  }
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});
