// "Gerar a partir de texto" com as listas do Datacom (porta / descrição / UP-DOWN)
// e a tabela do NetBox com portas ten-gigabit-ethernet, coladas como vêm.
const test = require("node:test");
const assert = require("node:assert/strict");
const { iniciarServidor, abrirNavegador, abrirPagina, esperarDiagrama } = require("./ajuda");

let site, navegador;
test.before(async () => { site = await iniciarServidor(); navegador = await abrirNavegador(); });
test.after(async () => { await navegador?.close(); await site?.fechar(); });

const BLOCOS = `ten-gigabit-ethernet-1/1/1
ENLACE_POP-SXH03_DISTR-51_XE2

UP

ten-gigabit-ethernet-1/1/2
OLT34_XE0/0

UP

ten-gigabit-ethernet-1/1/10
ROUTER_CORE_TPR_06_XE_0_0_36

UP

ten-gigabit-ethernet-1/1/16
Sem alias

DOWN

ten-gigabit-ethernet-1/1/22
ANTIGO-LINK-CBORGES

DOWN

ten-gigabit-ethernet-1/1/23
ENLACE_POP-LTCS01_DISTR-207_XE1

UP
`;

const NETBOX = [
  "ten-gigabit-ethernet-1/1/1\t—\t\tSFP+ (10GE)\t—\t—\t—\t—\tENLACE_POP-SXH03_DISTR-51_XE2\t\t#605\tPOP-SXH03_DISTR-51 (5428682)  ten-gigabit-ethernet-1/1/2\t—\t    ",
  "\t ten-gigabit-ethernet-1/1/2\t—\t\tSFP+ (10GE)\t—\t—\t—\t—\tOLT34_XE0/0\t\t#606\tPOP-TPA01_OLT-34 (PRKS00B4826F)  10giga-ethernet0/0\t—\t    ",
  "\t ten-gigabit-ethernet-1/1/8.1753\t—\t\tVirtual\t—\t—\t—\t—\t—\t\t—\t—\t—\t ",
  "\t ten-gigabit-ethernet-1/1/12\t—\t\tSFP+ (10GE)\t—\tLAG-1\t—\t—\tUPLINK_CORE_TPR_06_XE_0_0_34\t\t#614\tcore-tpr-06 (WS3718330131)  xe-0/0/34\t—\t    ",
  "\t ten-gigabit-ethernet-1/1/16\t—\t\tSFP+ (10GE)\t—\t—\t—\t—\t—\t\t—\t—\t—\t    ",
  "\t ten-gigabit-ethernet-1/1/20\t—\t\tSFP+ (10GE)\t—\t—\t—\t—\tENLACE_POP-NMT06_DISTR-66_XE1\t\t#102\tPOP-NMT06_DISTR-66 (5845876)  ten-gigabit-ethernet-1/1/1"
].join("\n");

async function ler(pagina, texto, nome) {
  await pagina.waitForFunction(() => window.GrafoLeitor);
  await pagina.click("#btnGerarTexto");
  await pagina.fill("[data-leitor-nome]", nome);
  await pagina.fill("[data-leitor-texto]", texto);
  await pagina.click("[data-leitor-ler]");
  await pagina.waitForSelector('[data-passo="revisar"]:not([hidden])', { timeout: 5000 });
}

for (const [nome, texto, portas] of [["lista em blocos", BLOCOS, 5], ["NetBox", NETBOX, 4]]) {
  test("lê " + nome + " do Datacom e mostra as portas como XE", async () => {
    const pagina = await abrirPagina(navegador, site);
    await esperarDiagrama(pagina);
    await ler(pagina, texto, "DISTR-TPR");
    assert.equal(await pagina.locator("[data-leitor-cabo]").count(), portas);
    const lista = await pagina.textContent("[data-leitor-lista]");
    assert.match(lista, /XE1\/1\/1/);
    assert.doesNotMatch(lista, /ten-gigabit/);
    assert.deepEqual(pagina.erros, []);
    await pagina.context().close();
  });
}

test("lê a lista com seta (XE1/1/1  UP  → vizinho  porta), com LAG e portas DOWN", async () => {
  const texto = [
    "XE1/1/1   UP    → POP-SXH03_DISTR-51   XE1/1/2",
    "XE1/1/2   UP    → POP-TPA01_OLT-34     XE0/0",
    "XE1/1/12  UP    → core-tpr-06          xe-0/0/34   (LAG-1)",
    "XE1/1/13  UP    → core-tpr-06          xe-0/0/35   (LAG-1)",
    "XE1/1/16  DOWN  sem alias",
    "XE1/1/22  DOWN  ANTIGO-LINK-CBORGES"
  ].join("\n");
  const pagina = await abrirPagina(navegador, site);
  await esperarDiagrama(pagina);
  await ler(pagina, texto, "DISTR-TPR");
  assert.equal(await pagina.locator("[data-leitor-cabo]").count(), 5, "a porta DOWN com descrição também vira cabo");
  const lista = await pagina.textContent("[data-leitor-lista]");
  assert.match(lista, /core-tpr-06[\s\S]*xe-0\/0\/34/);
  assert.match(lista, /ANTIGO-LINK-CBORGES[\s\S]*XE1\/1\/22[\s\S]*DOWN/);
  assert.match(lista, /Sem descrição[\s\S]*XE1\/1\/16 \(DOWN\)/);
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

test("colar uma lista de portas no diagrama abre o Gerar a partir de texto já com o texto", async () => {
  const pagina = await abrirPagina(navegador, site);
  await esperarDiagrama(pagina);
  await pagina.waitForFunction(() => window.GrafoLeitor && window.GrafoLeitor.abrirComTexto);
  await pagina.evaluate(texto => {
    const dt = new DataTransfer();
    dt.setData("text/plain", texto);
    document.getElementById("canvas").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, BLOCOS);
  await pagina.waitForSelector(".leitor-fundo:not([hidden])");
  assert.match(await pagina.inputValue("[data-leitor-texto]"), /ten-gigabit-ethernet-1\/1\/1/);
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});

test("nota no diagrama: o × apaga num clique, Delete também", async () => {
  const projetos = { "Com notas": { equipamentos: [{ id: "a", nome: "SW-1", tipo: "Switch" }], conexoes: [],
    anotacoes: [{ id: "n1", texto: "GE1/1/11: offline, sem descrição e sem vizinho", x: 10, y: 10, cor: "#FFF3B0" },
      { id: "n2", texto: "GE1/1/12: offline, sem descrição e sem vizinho", x: 10, y: 80, cor: "#FFF3B0" }] } };
  const pagina = await abrirPagina(navegador, site, { projetos });
  await esperarDiagrama(pagina);
  await pagina.waitForSelector('#canvas g.anotacao[data-anotacao="n1"] .anotacao-apagar', { state: "attached" });
  await pagina.hover('#canvas g.anotacao[data-anotacao="n1"] rect');
  await pagina.click('#canvas g.anotacao[data-anotacao="n1"] .anotacao-apagar');
  await pagina.waitForFunction(() => !document.querySelector('#canvas g.anotacao[data-anotacao="n1"]'));
  assert.equal(await pagina.locator("#canvas g.anotacao").count(), 1);
  await pagina.locator('#canvas g.anotacao[data-anotacao="n2"]').focus();
  await pagina.keyboard.press("Delete");
  await pagina.waitForFunction(() => !document.querySelector("#canvas g.anotacao"));
  assert.equal(await pagina.evaluate(() => (window.GrafoApp.dadosProjeto(window.GrafoApp.projetoAtual()).anotacoes || []).length), 0);
  assert.equal(await pagina.locator("#canvas g.node").count(), 1, "o equipamento continua");
  assert.deepEqual(pagina.erros, []);
  await pagina.context().close();
});
