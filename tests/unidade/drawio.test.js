// Importar draw.io (assets/js/recursos/drawio.js): .drawio (com e sem compressão),
// .drawio.svg e .drawio.png convertidos para o formato do Grafo.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const assets = path.join(__dirname, "..", "..", "assets");
const ctx = { console, DecompressionStream, Blob, Response, TextDecoder, atob, Uint8Array, DataView };
ctx.window = ctx;
vm.createContext(ctx);
const zod = fs.readdirSync(path.join(assets, "vendor")).find(f => /^zod-.*\.min\.js$/.test(f));
vm.runInContext(fs.readFileSync(path.join(assets, "vendor", zod), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(assets, "js", "comum", "esquema.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(assets, "js", "recursos", "drawio.js"), "utf8"), ctx);
const D = ctx.GrafoDrawio, E = ctx.GrafoEsquema;
const simples = v => JSON.parse(JSON.stringify(v));

// Um diagrama como os feitos à mão no draw.io.
const MODELO = `<mxGraphModel><root>
  <mxCell id="0"/><mxCell id="1" parent="0"/>
  <mxCell id="pop" value="POP Centro" style="swimlane;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="300" height="320" as="geometry"/></mxCell>
  <mxCell id="olt" value="OLT-CENTRO-01&lt;br&gt;10.10.0.5" style="shape=image;image=img/lib/clip_art/networking/olt.svg;" vertex="1" parent="pop"><mxGeometry x="40" y="60" width="60" height="60" as="geometry"/></mxCell>
  <mxCell id="sw" value="SW-DISTR-01&lt;div&gt;Modelo: S5720&lt;/div&gt;&lt;div&gt;IP: 10.10.0.2/24&lt;/div&gt;" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="pop"><mxGeometry x="40" y="220" width="120" height="60" as="geometry"/></mxCell>
  <mxCell id="rtr" value="core-rtr-01" style="shape=mxgraph.cisco.routers.router;" vertex="1" parent="1"><mxGeometry x="600" y="200" width="80" height="60" as="geometry"/></mxCell>
  <mxCell id="rtrp1" value="xe-0/0/1" style="rounded=0;whiteSpace=wrap;html=1;fontSize=8;" vertex="1" parent="rtr"><mxGeometry x="0" y="20" width="30" height="16" as="geometry"/></mxCell>
  <mxCell id="e1" value="" style="edgeStyle=orthogonalEdgeStyle;strokeColor=#FF0000;dashed=1;strokeWidth=2;" edge="1" parent="1" source="sw" target="rtrp1"><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="e1a" value="ge1/1/1" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="e1"><mxGeometry x="-0.9" relative="1" as="geometry"/></mxCell>
  <mxCell id="e1b" value="Fibra 10G VLAN 100" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="e1"><mxGeometry x="0.05" relative="1" as="geometry"/></mxCell>
  <mxCell id="e2" value="1G" style="endArrow=none;" edge="1" parent="pop" source="olt" target="sw"><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="t1" value="ge0/1" style="text;html=1;strokeColor=none;fillColor=none;" vertex="1" parent="1"><mxGeometry x="60" y="125" width="40" height="20" as="geometry"/></mxCell>
  <mxCell id="nota" value="Pendente: trocar SFP" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="400" y="500" width="160" height="30" as="geometry"/></mxCell>
  <mxCell id="zona" value="POP Norte" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#f5f5f5;dashed=1;" vertex="1" parent="1"><mxGeometry x="900" y="0" width="400" height="300" as="geometry"/></mxCell>
  <object label="Cache Netflix" ip="10.20.0.9" modelo="OCA" id="cache"><mxCell style="shape=image;image=server.png;" vertex="1" parent="1"><mxGeometry x="1000" y="100" width="60" height="60" as="geometry"/></mxCell></object>
  <mxCell id="e3" edge="1" parent="1" source="rtr" target="cache" style="strokeColor=#3333FF;"><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="e4" edge="1" parent="1" source="rtr" style=""><mxGeometry relative="1" as="geometry"><mxPoint x="3000" y="3000" as="targetPoint"/></mxGeometry></mxCell>
  <mxCell id="deco" value="" style="ellipse;fillColor=#eeeeee;" vertex="1" parent="1"><mxGeometry x="2000" y="2000" width="50" height="50" as="geometry"/></mxCell>
</root></mxGraphModel>`;

function conferir(r) {
  assert.equal(r.length, 1);
  const p = simples(r[0].projeto);
  const porNome = Object.fromEntries(p.equipamentos.map(e => [e.nome, e]));
  assert.deepEqual(Object.keys(porNome).sort(), ["Cache Netflix", "OLT-CENTRO-01", "SW-DISTR-01", "core-rtr-01"], "zona, porta, textos e decoração não viram equipamento");
  assert.equal(porNome["OLT-CENTRO-01"].tipo, "OLT");
  assert.equal(porNome["OLT-CENTRO-01"].ip, "10.10.0.5");
  assert.equal(porNome["OLT-CENTRO-01"].grupo, "POP Centro");
  assert.equal(porNome["SW-DISTR-01"].tipo, "Switch");
  assert.equal(porNome["SW-DISTR-01"].modelo, "S5720");
  assert.equal(porNome["SW-DISTR-01"].ip, "10.10.0.2");
  assert.equal(porNome["SW-DISTR-01"].mascara, "/24");
  assert.equal(porNome["core-rtr-01"].tipo, "Roteador", "pela forma do draw.io (mxgraph.cisco.routers)");
  assert.equal(porNome["core-rtr-01"].grupo, "");
  assert.equal(porNome["Cache Netflix"].tipo, "Servidor");
  assert.equal(porNome["Cache Netflix"].ip, "10.20.0.9");
  assert.equal(porNome["Cache Netflix"].modelo, "OCA");
  assert.equal(porNome["Cache Netflix"].grupo, "POP Norte", "retângulo com nome por trás vira o grupo");
  // Cabos
  const cabo = (a, b) => p.conexoes.find(c => c.de === porNome[a].id && c.para === porNome[b].id);
  const swRtr = cabo("SW-DISTR-01", "core-rtr-01");
  assert.equal(swRtr.saida, "ge1/1/1", "texto perto da origem");
  assert.equal(swRtr.chegada, "xe-0/0/1", "ligado na porta (quadradinho) do roteador");
  assert.equal(swRtr.potencia, "10G");
  assert.equal(swRtr.vlan, "100");
  assert.equal(swRtr.tipo, "Fibra");
  assert.equal(swRtr.cor, "#FF0000");
  assert.equal(swRtr.estilo, "dashed");
  assert.equal(swRtr.grossura, 3);
  const oltSw = cabo("OLT-CENTRO-01", "SW-DISTR-01");
  assert.equal(oltSw.potencia, "1G");
  assert.equal(oltSw.saida, "ge0/1", "texto solto com cara de porta perto da ponta");
  assert.ok(cabo("core-rtr-01", "Cache Netflix"));
  assert.equal(p.conexoes.length, 3);
  assert.ok(r[0].avisos.some(a => /1 linha sem equipamento/.test(a)));
  // Notas: só o texto de verdade (o "ge0/1" virou porta).
  assert.deepEqual(p.anotacoes.map(a => a.texto), ["Pendente: trocar SFP"]);
  // Afastados para o tamanho do Grafo e dentro da área de desenho.
  const d = Math.hypot(porNome["OLT-CENTRO-01"].posicao.x - porNome["SW-DISTR-01"].posicao.x, porNome["OLT-CENTRO-01"].posicao.y - porNome["SW-DISTR-01"].posicao.y);
  assert.ok(d >= 200, "distância " + d);
  p.equipamentos.forEach(e => assert.ok(Math.abs(e.posicao.x) <= 4000 && Math.abs(e.posicao.y) <= 4000));
  const v = E.validarProjeto(p, "estrito");
  assert.ok(v.ok, JSON.stringify(v.erros));
}

test("draw.io sem compressão: equipamentos, grupos, portas, cabos e notas", async () => {
  conferir(await D.converter(`<mxfile host="app.diagrams.net"><diagram id="a" name="Página-1">${MODELO}</diagram></mxfile>`));
});

test("draw.io compactado (o padrão do app): base64 + deflate + URI", async () => {
  const comprimido = zlib.deflateRawSync(Buffer.from(encodeURIComponent(MODELO))).toString("base64");
  conferir(await D.converter(`<?xml version="1.0"?>\n<mxfile><diagram name="Rede">${comprimido}</diagram></mxfile>`));
});

test("draw.io exportado como SVG e como PNG (com o diagrama dentro)", async () => {
  const mxfile = `<mxfile><diagram name="P">${MODELO}</diagram></mxfile>`;
  const esc = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  conferir(await D.converter(`<svg xmlns="http://www.w3.org/2000/svg" content="${esc(mxfile)}"><g/></svg>`));
  // PNG: assinatura + bloco zTXt "mxfile" (zlib) + IEND.
  const dados = Buffer.concat([Buffer.from("mxfile\0\0", "latin1"), zlib.deflateSync(Buffer.from(encodeURIComponent(mxfile)))]);
  const bloco = (tipo, corpo) => { const t = Buffer.alloc(4); t.writeUInt32BE(corpo.length); return Buffer.concat([t, Buffer.from(tipo, "latin1"), corpo, Buffer.alloc(4)]); };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco("IHDR", Buffer.alloc(13)), bloco("zTXt", dados), bloco("IEND", Buffer.alloc(0))]);
  conferir(await D.converter(new Uint8Array(png)));
});

test("várias páginas viram vários projetos; página vazia fica de fora", async () => {
  const outra = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="a" value="RB-01" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>
    <mxCell id="b" value="Internet" style="ellipse;shape=cloud;" vertex="1" parent="1"><mxGeometry x="200" y="0" width="120" height="80" as="geometry"/></mxCell>
    <mxCell id="c" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
  </root></mxGraphModel>`;
  const vazia = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel>`;
  const r = await D.converter(`<mxfile><diagram name="Core">${MODELO}</diagram><diagram name="Borda">${outra}</diagram><diagram name="Rascunho">${vazia}</diagram></mxfile>`);
  assert.deepEqual(simples(r.map(p => p.pagina)), ["Core", "Borda"]);
  const borda = simples(r[1].projeto);
  assert.deepEqual(borda.equipamentos.map(e => [e.nome, e.tipo]), [["RB-01", "Roteador"], ["Internet", "Operadora"]]);
  assert.equal(borda.conexoes.length, 1);
});

test("arquivo que não é do draw.io dá erro claro", async () => {
  await assert.rejects(D.converter("<html><body>oi</body></html>"), /não é um arquivo do draw.io/);
  await assert.rejects(D.converter(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0, 0, 0, 0])), /não tem um diagrama do draw.io/);
});

test("ícone sem texto + caixa de texto encostada + caixinhas de porta: nome, IP, máscara, gateway e cabo porta a porta", async () => {
  const porta = (id, v, x, y) => `<mxCell id="${id}" value="${v}" style="text;html=1;strokeColor=#51CB51;fillColor=default;rounded=1;" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="60" height="30" as="geometry"/></mxCell>`;
  const modelo = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="t" value="&lt;font style=&quot;font-size: 24px;&quot;&gt;DIAGRAMA DE MONITORAMENTO POP CENTRO&lt;/font&gt;" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="300" y="0" width="600" height="30" as="geometry"/></mxCell>
    <mxCell id="sw" value="&lt;div&gt;&lt;br&gt;&lt;/div&gt;" style="shape=mxgraph.cisco19.rect;prIcon=l2_switch;" vertex="1" parent="1"><mxGeometry x="100" y="200" width="120" height="120" as="geometry"/></mxCell>
    <mxCell id="swn" value="POP-CTR01_DISTR-14&lt;div&gt;DM4370 4GT+4GX+4XS&lt;/div&gt;&lt;div&gt;10.200.0.14/32&lt;/div&gt;" style="text;html=1;strokeColor=none;fillColor=none;" vertex="1" parent="1"><mxGeometry x="70" y="160" width="180" height="40" as="geometry"/></mxCell>
    <mxCell id="rb" value="" style="image;html=1;image=img/lib/azure2/networking/Virtual_Router.svg;" vertex="1" parent="1"><mxGeometry x="600" y="200" width="120" height="120" as="geometry"/></mxCell>
    <mxCell id="rbn" value="POP-CTR01_RBM01&lt;div&gt;Host: 172.25.0.202/30&lt;/div&gt;&lt;div&gt;Gateway: 172.25.0.201&lt;/div&gt;&lt;div&gt;255.255.255.252&lt;/div&gt;" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="580" y="140" width="160" height="60" as="geometry"/></mxCell>
    ${porta("p1", "XGE1/3", 215, 245)}${porta("p2", "ETH1", 545, 245)}${porta("p3", "ETH9", 715, 290)}
    <mxCell id="e1" edge="1" parent="1" source="p1" target="p2" style="strokeColor=#1E6FD9;strokeWidth=4;"><mxGeometry relative="1" as="geometry"/></mxCell>
    <mxCell id="km" value="20KM" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="360" y="235" width="50" height="20" as="geometry"/></mxCell>
    <mxCell id="vl" value="VLAN 1706&lt;br&gt;enlace CTR_NORTE172.20.7.92/30" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="430" y="262" width="100" height="40" as="geometry"/></mxCell>
    <mxCell id="fr" value="" style="rounded=0;html=1;" vertex="1" parent="1"><mxGeometry x="900" y="200" width="150" height="150" as="geometry"/></mxCell>
    <mxCell id="ic" value="" style="shape=mxgraph.cisco_safe.technology_icons.icon;" vertex="1" parent="1"><mxGeometry x="930" y="230" width="95" height="90" as="geometry"/></mxCell>
    <mxCell id="cn" value="CAM1 INTERNA" style="text;html=1;fontSize=20;" vertex="1" parent="1"><mxGeometry x="900" y="165" width="150" height="30" as="geometry"/></mxCell>
    <mxCell id="e2" edge="1" parent="1" source="p3" target="fr" style=""><mxGeometry relative="1" as="geometry"/></mxCell>
  </root></mxGraphModel>`;
  const [r] = await D.converter(`<mxfile><diagram name="P">${modelo}</diagram></mxfile>`);
  const p = simples(r.projeto);
  const eq = Object.fromEntries(p.equipamentos.map(e => [e.nome, e]));
  assert.deepEqual(Object.keys(eq).sort(), ["CAM1 INTERNA", "POP-CTR01_DISTR-14", "POP-CTR01_RBM01"], "moldura em volta do ícone não vira outro equipamento; nome em fonte grande colado no ícone é nome");
  assert.equal(eq["CAM1 INTERNA"].tipo, "Câmera");
  assert.equal(eq["POP-CTR01_DISTR-14"].tipo, "Switch");
  assert.equal(eq["POP-CTR01_DISTR-14"].modelo, "DM4370 4GT+4GX+4XS");
  assert.equal(eq["POP-CTR01_DISTR-14"].ip, "10.200.0.14");
  assert.equal(eq["POP-CTR01_RBM01"].tipo, "Roteador");
  assert.equal(eq["POP-CTR01_RBM01"].ip, "172.25.0.202");
  assert.equal(eq["POP-CTR01_RBM01"].mascara, "255.255.255.252");
  assert.equal(eq["POP-CTR01_RBM01"].gateway, "172.25.0.201");
  assert.equal(p.conexoes.length, 2);
  const c = p.conexoes.find(x => x.saida === "XGE1/3");
  assert.deepEqual([c.chegada, c.cor, c.distanciaKm, c.vlan, c.redeVlan, c.tipo], ["ETH1", "#1E6FD9", 20, "1706", "172.20.7.92/30", "enlace CTR_NORTE"]);
  const cam = p.conexoes.find(x => x.saida === "ETH9");
  assert.equal(p.equipamentos.find(e => e.id === cam.para).nome, "CAM1 INTERNA", "cabo ligado na moldura chega na câmera");
  assert.deepEqual(p.anotacoes.map(a => a.texto), ["DIAGRAMA DE MONITORAMENTO POP CENTRO"], "só o título vira nota (porta sem cabo e nomes não)");
  const v = E.validarProjeto(p, "estrito");
  assert.ok(v.ok, JSON.stringify(v.erros));
});

test("página de rack / painel frontal (muitas peças, nenhum cabo) é marcada; diagrama de rede não", async () => {
  const peca = (i) => `<mxCell id="u${i}" value="U${i} PATCH PANEL" style="rounded=0;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="${i * 30}" width="300" height="25" as="geometry"/></mxCell>`;
  const rack = `<mxfile><diagram name="RACK FRENTE"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${Array.from({ length: 12 }, (_, i) => peca(i)).join("")}</root></mxGraphModel></diagram></mxfile>`;
  const [r] = await D.converter(rack);
  assert.match(r.naoRede, /12 peças e nenhum cabo/);
  const sw = (i) => `<mxCell id="s${i}" value="SW-${i}" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="${i * 200}" y="0" width="80" height="40" as="geometry"/></mxCell>`;
  const cabo = (i) => `<mxCell id="c${i}" edge="1" parent="1" source="s${i}" target="s${i + 1}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
  const rede = `<mxfile><diagram name="Rede"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${Array.from({ length: 9 }, (_, i) => sw(i)).join("")}${Array.from({ length: 8 }, (_, i) => cabo(i)).join("")}</root></mxGraphModel></diagram></mxfile>`;
  const [n] = await D.converter(rede);
  assert.equal(n.naoRede, "");
  assert.equal(n.projeto.conexoes.length, 8);
});

test("porta grudada no nome (\"…_MGMT\"): vira porta do cabo; se o equipamento sem a porta existe, é o mesmo", async () => {
  const caixa = (id, nome, x) => `<mxCell id="${id}" value="${nome}" style="rounded=1;html=1;" vertex="1" parent="1"><mxGeometry x="${x}" y="0" width="120" height="50" as="geometry"/></mxCell>`;
  const cabo = (id, a, b) => `<mxCell id="${id}" edge="1" parent="1" source="${a}" target="${b}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
  const xml = `<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    ${caixa("sw", "POP-SCR03_DISTR-2", 0)}${caixa("swm", "POP-SCR03_DISTR-2_MGMT", 0).replace('y="0"', 'y="200"')}
    ${caixa("rb", "RB-GERENCIA-01", 400)}${caixa("olt", "OLT-34_MGMT", 800)}${caixa("core", "CORE-01", 400).replace('y="0"', 'y="300"')}
    ${cabo("c1", "rb", "swm")}${cabo("c2", "olt", "rb")}${cabo("c3", "sw", "core")}
  </root></mxGraphModel></diagram></mxfile>`;
  const [p] = await D.converter(xml);
  const nomes = simples(p.projeto.equipamentos.map(e => e.nome)).sort();
  assert.deepEqual(nomes, ["CORE-01", "OLT-34", "POP-SCR03_DISTR-2", "RB-GERENCIA-01"], "o _MGMT some do nome e não sobra equipamento repetido");
  const id = n => p.projeto.equipamentos.find(e => e.nome === n).id;
  const c1 = p.projeto.conexoes.find(c => c.de === id("RB-GERENCIA-01") && c.para === id("POP-SCR03_DISTR-2"));
  assert.equal(c1.chegada, "MGMT");
  const c2 = p.projeto.conexoes.find(c => c.de === id("OLT-34"));
  assert.equal(c2.saida, "MGMT");
  assert.equal(p.projeto.conexoes.length, 3);
});
