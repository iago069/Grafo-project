  // ==== 02-posicoes-e-portas.js: posições absolutas dos equipamentos e lado das portas (parte de assets/js/editor/app.js; npm run montar) ====
  // ---- Posições absolutas ---------------------------------------------------
  // eq.posicao guarda o centro do equipamento nas coordenadas do grupo g.graph,
  // que não dependem do layout do Graphviz. O transform de cada nó
  // (eq.deslocamento) é recalculado a cada renderização a partir dela, então o
  // equipamento não "pula" quando as portas mudam de lado e o Graphviz refaz o layout.
  var centrosBase = {};

  function registrarCentrosBase(svg) {
    centrosBase = {};
    svg.querySelectorAll("g.node").forEach(function (node) {
      var id = idEquipamentoDoNode(node);
      if (!id) return;
      try {
        var b = node.getBBox();
        centrosBase[id] = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      } catch (e) {}
    });
  }

  function posicaoValida(p) { return !!p && Number.isFinite(p.x) && Number.isFinite(p.y); }

  // Retorna true se algum equipamento ainda não tinha posição absoluta
  // (equipamento novo ou projeto salvo antes desta versão).
  function sincronizarPosicoes() {
    var novos = false;
    estado.equipamentos.forEach(function (eq) {
      var base = centrosBase[eq.id];
      if (!base) return;
      if (posicaoValida(eq.posicao)) {
        eq.deslocamento = { x: eq.posicao.x - base.x, y: eq.posicao.y - base.y };
      } else {
        var d = eq.deslocamento || { x: 0, y: 0 };
        eq.posicao = { x: base.x + (Number(d.x) || 0), y: base.y + (Number(d.y) || 0) };
        novos = true;
      }
    });
    return novos;
  }

  function atualizarPosicaoAbsoluta(eq) {
    var base = centrosBase[eq.id];
    var d = eq.deslocamento || { x: 0, y: 0 };
    if (base) eq.posicao = { x: base.x + d.x, y: base.y + d.y };
  }

  // ---- Portas ---------------------------------------------------------------
  // A porta fica no lado do equipamento voltado para o equipamento do outro
  // lado do cabo. Sem posição conhecida, usa o padrão do layout.
  // Prefere o eixo do layout (esquerda/direita em "LR", cima/baixo em "TB"):
  // só usa o outro eixo quando os dois estão quase alinhados nele. Sem isso,
  // no LR os filhos empilhados numa coluna ganhavam porta em cima e os cabos
  // desciam pela coluna, por cima dos outros equipamentos.
  var DISTANCIA_MINIMA_NO_EIXO = 40;
  function ladoVoltadoPara(origem, destino, padrao, direcao) {
    if (!origem || !destino || !posicaoValida(origem.posicao) || !posicaoValida(destino.posicao)) return padrao;
    var dx = destino.posicao.x - origem.posicao.x;
    var dy = destino.posicao.y - origem.posicao.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return padrao;
    // Na grade não há eixo principal: vale o lado para onde o outro está mais longe.
    // Grade e grupos lado a lado: a porta vai para o lado de onde o vizinho está de fato.
    // Anel: também para onde o vizinho está. Por camada: como o Cima → Baixo.
    // Parte sem anel nenhum: o Anel a desenha em camadas, então as portas também.
    if (direcao === "ANEL" && !parteTemAnel(origem.id)) direcao = "CAMADA";
    var horizontal = direcao === "GRADE" || direcao === "LADO" || direcao === "ANEL" ? Math.abs(dx) >= Math.abs(dy) : direcao === "TB" || direcao === "CAMADA"
      ? Math.abs(dy) < DISTANCIA_MINIMA_NO_EIXO && Math.abs(dx) > Math.abs(dy)
      : Math.abs(dx) >= DISTANCIA_MINIMA_NO_EIXO || Math.abs(dx) >= Math.abs(dy);
    if (horizontal) return dx > 0 ? "direita" : "esquerda";
    return dy > 0 ? "baixo" : "cima";
  }

  // A parte ligada do equipamento fecha algum anel? (sobra algo quando se tiram,
  // repetidamente, os que têm um cabo só). Guardado enquanto os cabos não mudam.
  var cacheAnel = { chave: null, comAnel: {} };
  function parteTemAnel(id) {
    var chave = estado.conexoes.map(function (c) { return c.de + ">" + c.para; }).join("|");
    if (cacheAnel.chave !== chave) {
      var viz = {};
      estado.conexoes.forEach(function (c) {
        if (c.de === c.para) return;
        (viz[c.de] = viz[c.de] || {})[c.para] = true;
        (viz[c.para] = viz[c.para] || {})[c.de] = true;
      });
      var grau = {}, fila = [];
      Object.keys(viz).forEach(function (v) { grau[v] = Object.keys(viz[v]).length; if (grau[v] <= 1) fila.push(v); });
      var fora = {};
      while (fila.length) {
        var v = fila.pop();
        if (fora[v]) continue;
        fora[v] = true;
        Object.keys(viz[v]).forEach(function (u) { if (!fora[u] && --grau[u] <= 1) fila.push(u); });
      }
      // Quem sobrou espalha "tem anel" para toda a sua parte.
      var comAnel = {}, pilha = Object.keys(viz).filter(function (v) { return !fora[v]; });
      pilha.forEach(function (v) { comAnel[v] = true; });
      while (pilha.length) {
        Object.keys(viz[pilha.pop()]).forEach(function (u) { if (!comAnel[u]) { comAnel[u] = true; pilha.push(u); } });
      }
      cacheAnel = { chave: chave, comAnel: comAnel };
    }
    return !!cacheAnel.comAnel[id];
  }

  // Preenchido por gerarDot: por equipamento, as portas na ordem em que o
  // Graphviz desenha as caixas (cima, esquerda, direita, baixo).
  var portasRenderizadas = {};
  var VETOR_LADO = { esquerda: { x: -1, y: 0 }, direita: { x: 1, y: 0 }, cima: { x: 0, y: -1 }, baixo: { x: 0, y: 1 } };

  // Ponto onde cada ponta de cabo encosta na porta, com a direção de saída:
  // { "3:inicio": { x, y, dx, dy } }. As caixas das portas são os únicos
  // polígonos com borda dentro do nó.
  // soIds (opcional, { id: true }): só esses equipamentos (arrastando, só as
  // pontas dos cabos que se movem precisam ser medidas).
  function obterPontosDasPortas(svg, soIds) {
    var pontos = {};
    svg.querySelectorAll("g.node").forEach(function (node) {
      var id = idEquipamentoDoNode(node);
      if (soIds && !soIds[id]) return;
      var info = id && portasRenderizadas[id];
      if (!info) return;
      var caixas = Array.prototype.filter.call(node.querySelectorAll("polygon"), function (p) {
        var s = String(p.getAttribute("stroke") || "").toLowerCase();
        return s && s !== "none" && s !== "transparent";
      });
      var t = translateDoElemento(node);
      info.ordem.forEach(function (porta, i) {
        var b;
        try { b = caixas[i] && medir(caixas[i]); } catch (e) { b = null; }
        if (!b) return;
        var v = VETOR_LADO[porta.lado];
        pontos[porta.indice + ":" + porta.ponta] = {
          x: b.x + b.width / 2 + t.x + v.x * b.width / 2,
          y: b.y + b.height / 2 + t.y + v.y * b.height / 2,
          dx: v.x,
          dy: v.y
        };
      });
    });
    return pontos;
  }

