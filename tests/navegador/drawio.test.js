// Importar um diagrama do draw.io (.drawio): vira um projeto desenhado no padrão do Grafo.
const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("zlib");
const { iniciarServidor, abrirNavegador, abrirPagina, esperarDiagrama } = require("./ajuda");

let site, navegador;
test.before(async () => { site = await iniciarServidor(); navegador = await abrirNavegador(); });
test.after(async () => { await navegador?.close(); await site?.fechar(); });

// Topologia de provedor como as desenhadas no draw.io: nuvem, borda, core e POPs.
const MODELO = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
  <mxCell id="net" value="Internet" style="ellipse;shape=cloud;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="320" y="0" width="120" height="80" as="geometry"/></mxCell>
  <mxCell id="borda" value="BORDA-MX204&lt;br&gt;10.0.0.1" style="shape=mxgraph.cisco.routers.router;html=1;" vertex="1" parent="1"><mxGeometry x="340" y="140" width="80" height="50" as="geometry"/></mxCell>
  <mxCell id="core" value="CORE-SW-01&lt;br&gt;10.0.0.2" style="rounded=1;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="320" y="260" width="120" height="50" as="geometry"/></mxCell>
  <mxCell id="popa" value="POP Norte" style="swimlane;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="380" width="300" height="160" as="geometry"/></mxCell>
  <mxCell id="olt1" value="OLT-NORTE" style="rounded=1;html=1;" vertex="1" parent="popa"><mxGeometry x="90" y="60" width="120" height="50" as="geometry"/></mxCell>
  <mxCell id="popb" value="POP Sul" style="swimlane;html=1;" vertex="1" parent="1"><mxGeometry x="460" y="380" width="300" height="160" as="geometry"/></mxCell>
  <mxCell id="olt2" value="OLT-SUL" style="rounded=1;html=1;" vertex="1" parent="popb"><mxGeometry x="90" y="60" width="120" height="50" as="geometry"/></mxCell>
  <mxCell id="c1" value="Trânsito 100G" edge="1" parent="1" source="net" target="borda" style="strokeColor=#E07A1F;strokeWidth=3;"><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="c2" value="" edge="1" parent="1" source="borda" target="core" style=""><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="c2a" value="et-0/0/1" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="c2"><mxGeometry x="-0.8" relative="1" as="geometry"/></mxCell>
  <mxCell id="c2b" value="XE1/1/1" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="c2"><mxGeometry x="0.8" relative="1" as="geometry"/></mxCell>
  <mxCell id="c3" value="10G" edge="1" parent="1" source="core" target="olt1" style=""><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="c4" value="10G" edge="1" parent="1" source="core" target="olt2" style="dashed=1;"><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="n1" value="Link do POP Sul em obra" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="560" y="580" width="180" height="30" as="geometry"/></mxCell>
</root></mxGraphModel>`;
const DRAWIO = `<mxfile host="app.diagrams.net"><diagram name="Rede">${zlib.deflateRawSync(Buffer.from(encodeURIComponent(MODELO))).toString("base64")}</diagram></mxfile>`;

async function salvo(pagina) { return pagina.evaluate(() => window.GrafoApp.dadosProjeto(window.GrafoApp.projetoAtual())); }

test("importar .drawio pelo menu: cria o projeto no padrão do Grafo (tipos, grupos, portas, cabos e nota)", async () => {
  const pagina = await abrirPagina(navegador, site, { viewport: { width: 1400, height: 900 } });
  await esperarDiagrama(pagina);
  await pagina.waitForFunction(() => window.GrafoDrawio);
  assert.match(await pagina.getAttribute("#arquivoProjeto", "accept"), /\.drawio/);
  await pagina.setInputFiles("#arquivoProjeto", { name: "Topologia ISP.drawio", mimeType: "application/xml", buffer: Buffer.from(DRAWIO) });
  await pagina.waitForFunction(() => window.GrafoApp.projetoAtual() === "Topologia ISP", null, { timeout: 20000 });
  await pagina.waitForFunction(() => document.querySelectorAll("#canvas > svg g.node").length === 5, null, { timeout: 30000 });
  const p = await salvo(pagina);
  const tipo = Object.fromEntries(p.equipamentos.map(e => [e.nome, e.tipo]));
  assert.deepEqual(tipo, { "Internet": "Operadora", "BORDA-MX204": "Roteador", "CORE-SW-01": "Switch", "OLT-NORTE": "OLT", "OLT-SUL": "OLT" });
  assert.equal(p.equipamentos.find(e => e.nome === "OLT-SUL").grupo, "POP Sul");
  assert.equal(p.equipamentos.find(e => e.nome === "BORDA-MX204").ip, "10.0.0.1");
  assert.equal(p.conexoes.length, 4);
  const bordaCore = p.conexoes.find(c => c.saida === "et-0/0/1");
  assert.equal(bordaCore.chegada, "XE1/1/1");
  assert.equal(p.conexoes.find(c => c.tipo === "Trânsito").potencia, "100G");
  assert.equal(p.anotacoes[0].texto, "Link do POP Sul em obra");
  const texto = await pagina.textContent("#canvas");
  assert.match(texto, /POP Norte/);
  assert.match(texto, /XE1\/1\/1/);
  assert.match(await pagina.textContent("#toasts"), /Diagrama do draw\.io importado como "Topologia ISP" \(5 equipamentos, 4 cabos e 1 notas\)/);
  if (process.env.FOTO_DRAWIO) { await pagina.waitForTimeout(3000); await pagina.screenshot({ path: process.env.FOTO_DRAWIO }); }
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

test("soltar o .drawio em cima do diagrama também importa; arquivo errado avisa", async () => {
  const pagina = await abrirPagina(navegador, site);
  await esperarDiagrama(pagina);
  await pagina.waitForFunction(() => window.GrafoDrawio);
  await pagina.evaluate(texto => {
    const dt = new DataTransfer();
    dt.items.add(new File([texto], "Solto.drawio", { type: "application/xml" }));
    document.getElementById("canvas").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, DRAWIO);
  await pagina.waitForFunction(() => window.GrafoApp.projetoAtual() === "Solto", null, { timeout: 20000 });
  await pagina.setInputFiles("#arquivoProjeto", { name: "nada.drawio", mimeType: "application/xml", buffer: Buffer.from("<html><body>oi</body></html>") });
  await pagina.waitForFunction(() => /não é um arquivo do draw\.io/.test(document.getElementById("erro").textContent));
  assert.equal(await pagina.evaluate(() => window.GrafoApp.projetoAtual()), "Solto", "nada mudou");
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

test("Exportar → draw.io (.drawio): arquivo abre no draw.io com ícones, nomes, IPs, portas e notas; importar de volta traz tudo", async () => {
  const projetos = { "Rede Centro": {
    equipamentos: [
      { id: "olt", nome: "OLT-CENTRO", tipo: "OLT", ip: "10.0.0.2", mascara: "/30", gateway: "10.0.0.1", modelo: "Parks 40016", grupo: "POP Centro", icone: "./assets/images/equipamentos/OLT.png" },
      { id: "sw", nome: "SW-DISTR", tipo: "Switch", ip: "10.0.0.5", grupo: "POP Centro", icone: "./assets/images/equipamentos/SWITCH.png" },
      { id: "rb", nome: "RB-BORDA | Centro", tipo: "Roteador", icone: "./assets/images/equipamentos/MIKROTIK.png" }
    ],
    conexoes: [
      { de: "rb", para: "sw", saida: "sfp-sfpplus1", chegada: "XE1/1/1", tipo: "Fibra", potencia: "10G", vlan: "100", redeVlan: "172.20.7.92/30", distanciaKm: 12.5, cor: "#D32F2F", estilo: "dashed", grossura: 6 },
      { de: "sw", para: "olt", saida: "GE1/1", chegada: "XGE0/0", tipo: "", potencia: "1G" }
    ],
    anotacoes: [{ id: "n1", texto: "Link em obra", x: 0, y: 300, cor: "#FFF3B0" }]
  } };
  const pagina = await abrirPagina(navegador, site, { projetos });
  await esperarDiagrama(pagina);
  await pagina.click("#btnExportarMenu");
  const [download] = await Promise.all([pagina.waitForEvent("download"), pagina.click("#btnExportarDrawio")]);
  assert.match(download.suggestedFilename(), /\.drawio$/);
  const xml = require("fs").readFileSync(await download.path(), "utf8");
  assert.match(xml, /^<mxfile/);
  assert.match(xml, /image=data:image\/png,iVBOR/, "ícone embutido no formato do draw.io");
  assert.match(xml, /labelBorderColor=#51CB51/, "porta em caixinha");
  assert.match(xml, /strokeColor=#D32F2F/);
  assert.match(xml, /&lt;b&gt;RB-BORDA&lt;br&gt;Centro&lt;\/b&gt;/, "nome longo quebra no |");
  const saidas = [...xml.matchAll(/exitX=([\d.]+);exitY=([\d.]+);[^"]*entryX=([\d.]+);entryY=([\d.]+)/g)];
  assert.equal(saidas.length, 2, "cada cabo sai e chega por um ponto definido do ícone");
  assert.match(await pagina.textContent("#toasts"), /exportado para o draw\.io/);

  const [volta] = await pagina.evaluate(x => window.GrafoDrawio.converter(x), xml);
  const eq = Object.fromEntries(volta.projeto.equipamentos.map(e => [e.nome, e]));
  assert.deepEqual(Object.keys(eq).sort(), ["OLT-CENTRO", "RB-BORDA | Centro", "SW-DISTR"]);
  assert.deepEqual([eq["OLT-CENTRO"].tipo, eq["OLT-CENTRO"].ip, eq["OLT-CENTRO"].mascara, eq["OLT-CENTRO"].gateway, eq["OLT-CENTRO"].modelo, eq["OLT-CENTRO"].grupo],
    ["OLT", "10.0.0.2", "/30", "10.0.0.1", "Parks 40016", "POP Centro"]);
  assert.equal(eq["RB-BORDA | Centro"].tipo, "Roteador");
  assert.equal(eq["RB-BORDA | Centro"].modelo || "", "", "a segunda linha do nome não vira modelo");
  const c = volta.projeto.conexoes.find(c => c.saida === "sfp-sfpplus1");
  assert.deepEqual([c.chegada, c.tipo, c.potencia, c.vlan, c.redeVlan, c.distanciaKm, c.cor, c.estilo], ["XE1/1/1", "Fibra", "10G", "100", "172.20.7.92/30", 12.5, "#D32F2F", "dashed"]);
  assert.equal(volta.projeto.conexoes.length, 2);
  assert.deepEqual(volta.projeto.anotacoes.map(a => a.texto), ["Link em obra"]);
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});
