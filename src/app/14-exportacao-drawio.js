  // ==== 14-exportacao-drawio.js: exportar o diagrama para o draw.io (.drawio) (parte de assets/js/editor/app.js; npm run montar) ====
  // O diagrama aberto num arquivo que abre no draw.io (diagrams.net) do jeito que se
  // desenha lá: ícone do equipamento com o nome, o modelo e o IP embaixo; cabos
  // ortogonais na cor do Grafo com as portas em caixinhas nas pontas e o tipo /
  // capacidade / VLAN no meio; grupos como área tracejada por trás; notas amarelas.
  // Os dados vão também como propriedades do equipamento (Editar dados, no draw.io),
  // e o "Importar projeto" do Grafo lê o arquivo de volta sem perder nada.
  var ESCALA_DRAWIO = 0.6, ICONE_DRAWIO = 64;

  function escaparXml(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");
  }
  function escaparHtmlDrawio(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  // O estilo do draw.io separa as chaves por ";": a imagem vai como data:tipo,base64.
  function imagemParaEstiloDrawio(dataUrl) {
    var m = /^data:([^;,]+)((?:;[^;,]+)*?)(;base64)?,(.*)$/i.exec(dataUrl || "");
    if (!m) return "";
    var corpo = m[4];
    if (!m[3]) {
      try { corpo = btoa(unescape(encodeURIComponent(decodeURIComponent(corpo)))); } catch (e) { return ""; }
    }
    return "data:" + m[1] + "," + corpo;
  }

  async function montarDiagramaDrawio(idDiagrama) {
    var eqs = estado.equipamentos.slice();
    var brutos = {}, semPosicao = 0;
    eqs.forEach(function (eq) {
      var p = posicaoValida(eq.posicao) ? eq.posicao : centrosBase[eq.id];
      if (!posicaoValida(p)) { p = { x: (semPosicao % 6) * 260, y: Math.floor(semPosicao / 6) * 220 }; semPosicao++; }
      brutos[eq.id] = p;
    });
    // Escala pelo espaçamento real: o vizinho mais perto fica a ~200 px, para o nome
    // de um equipamento não encostar no ícone do outro nem nos cabos.
    var vizinhos = eqs.map(function (a) {
      var menor = Infinity;
      eqs.forEach(function (b) { if (a !== b) menor = Math.min(menor, Math.hypot(brutos[a.id].x - brutos[b.id].x, brutos[a.id].y - brutos[b.id].y)); });
      return menor;
    }).filter(function (d) { return isFinite(d) && d > 1; }).sort(function (a, b) { return a - b; });
    var perto = vizinhos.length ? vizinhos[Math.floor(vizinhos.length * 0.25)] : 0;
    var escala = perto ? Math.max(ESCALA_DRAWIO, Math.min(1.6, 200 / perto)) : ESCALA_DRAWIO;
    var centros = {};
    eqs.forEach(function (eq) { centros[eq.id] = { x: brutos[eq.id].x * escala, y: brutos[eq.id].y * escala }; });
    // Tudo a partir do canto da página do draw.io, com margem.
    var pontos = Object.keys(centros).map(function (k) { return centros[k]; });
    (estado.anotacoes || []).forEach(function (a) { pontos.push({ x: a.x * escala, y: a.y * escala }); });
    var x0 = Math.min.apply(null, pontos.map(function (p) { return p.x; })) - 120;
    var y0 = Math.min.apply(null, pontos.map(function (p) { return p.y; })) - 120;
    function px(v) { return Math.round(v - x0); }
    function py(v) { return Math.round(v - y0); }

    var cels = [], celsCabos = [], idDe = {};
    eqs.forEach(function (eq, i) { idDe[eq.id] = "eq-" + (i + 1); });

    // Por qual lado do ícone cada cabo sai e chega (o que dá de frente para o outro).
    function ladosDoCabo(c) {
      var a = centros[c.de], b = centros[c.para], dx = b.x - a.x, dy = b.y - a.y;
      var horizontal = Math.abs(dx) >= Math.abs(dy) * 0.6;
      var ladoA = horizontal ? (dx > 0 ? "R" : "L") : (dy > 0 ? "B" : "T");
      return { horizontal: horizontal, a: ladoA, b: { R: "L", L: "R", B: "T", T: "B" }[ladoA] };
    }
    function caboDesenhavel(c) { return idDe[c.de] && idDe[c.para] && c.de !== c.para; }
    // Equipamento com muitos cabos no mesmo lado ganha um ícone maior: os pontos de
    // chegada ficam a uns 14 px um do outro, em vez de espremidos.
    var porLado = {}, tamanho = {};
    estado.conexoes.forEach(function (c) {
      if (!caboDesenhavel(c)) return;
      var l = ladosDoCabo(c);
      porLado[c.de + "|" + l.a] = (porLado[c.de + "|" + l.a] || 0) + 1;
      porLado[c.para + "|" + l.b] = (porLado[c.para + "|" + l.b] || 0) + 1;
    });
    eqs.forEach(function (eq) {
      var n = Math.max.apply(null, ["L", "R", "T", "B"].map(function (l) { return porLado[eq.id + "|" + l] || 0; }));
      tamanho[eq.id] = Math.min(160, Math.max(ICONE_DRAWIO, Math.ceil(17.5 * (n - 1))));
    });

    // Grupos primeiro (ficam por trás): área tracejada com o nome em cima.
    var grupos = {};
    eqs.forEach(function (eq) { if (eq.grupo) (grupos[eq.grupo] = grupos[eq.grupo] || []).push({ x: centros[eq.id].x, y: centros[eq.id].y, t: tamanho[eq.id] / 2 }); });
    Object.keys(grupos).forEach(function (nome, i) {
      var ps = grupos[nome];
      var gx1 = Math.min.apply(null, ps.map(function (p) { return p.x - p.t; })) - 43, gx2 = Math.max.apply(null, ps.map(function (p) { return p.x + p.t; })) + 43;
      var gy1 = Math.min.apply(null, ps.map(function (p) { return p.y - p.t; })) - 43, gy2 = Math.max.apply(null, ps.map(function (p) { return p.y + p.t; })) + 83;
      cels.push('<mxCell id="grupo-' + (i + 1) + '" value="' + escaparXml(escaparHtmlDrawio(nome)) + '" style="rounded=1;arcSize=4;dashed=1;fillColor=#F4F8FB;strokeColor=#8FA6B8;fontColor=#34495A;fontStyle=1;verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;html=1;" vertex="1" parent="1">' +
        '<mxGeometry x="' + px(gx1) + '" y="' + py(gy1) + '" width="' + Math.round(gx2 - gx1) + '" height="' + Math.round(gy2 - gy1) + '" as="geometry"/></mxCell>');
    });
    var fimDosGrupos = cels.length;

    // Equipamentos: ícone com o texto embaixo (nome em negrito, modelo, IP, gateway).
    var imagens = await Promise.all(eqs.map(function (eq) {
      return imagemParaExportacao(eq.imagem || eq.icone || "").catch(function () { return ""; });
    }));
    eqs.forEach(function (eq, i) {
      var ip = String(eq.ip || "").trim(), mascara = String(eq.mascara || "").trim(), prefixo = /^\/\d{1,2}$/.test(mascara);
      // Nome longo ("POP-X | Cidade") quebra no "|" em vez de invadir o vizinho.
      var linhasTxt = ["<b>" + String(eq.nome || eq.id).split(/\s*\|\s*/).map(escaparHtmlDrawio).join("<br>") + "</b>"];
      if (eq.modelo) linhasTxt.push(escaparHtmlDrawio(eq.modelo));
      if (ip) linhasTxt.push(escaparHtmlDrawio(ip + (prefixo && ip.indexOf("/") < 0 ? mascara : "")));
      if (mascara && !prefixo) linhasTxt.push(escaparHtmlDrawio(mascara));
      if (eq.gateway) linhasTxt.push("GW: " + escaparHtmlDrawio(eq.gateway));
      var imagem = imagemParaEstiloDrawio(imagens[i]);
      var c = centros[eq.id], lado = tamanho[eq.id];
      var estilo = imagem
        ? "shape=image;html=1;image=" + imagem + ";imageAspect=1;aspect=fixed;verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=default;fontSize=11;fontColor=#16323D;whiteSpace=wrap;labelWidth=170;"
        : "rounded=1;whiteSpace=wrap;labelWidth=170;html=1;fillColor=#E8F1F8;strokeColor=#1F5F8B;verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=default;fontSize=11;fontColor=#16323D;";
      if (eq.status && eq.status !== "ativo") estilo += "opacity=45;";
      var dados = { grafo: "1", nome: eq.nome || eq.id, tipo: eq.tipo, modelo: eq.modelo, ip: ip, mascara: mascara, gateway: eq.gateway, grupo: eq.grupo, municipio: eq.municipio, status: eq.status };
      var attrs = Object.keys(dados).filter(function (k) { return dados[k]; }).map(function (k) { return " " + k + '="' + escaparXml(dados[k]) + '"'; }).join("");
      cels.push('<UserObject id="' + idDe[eq.id] + '" label="' + escaparXml(linhasTxt.join("<br>")) + '"' + attrs + '>' +
        '<mxCell style="' + escaparXml(estilo) + '" vertex="1" parent="1">' +
        '<mxGeometry x="' + px(c.x - lado / 2) + '" y="' + py(c.y - lado / 2) + '" width="' + lado + '" height="' + lado + '" as="geometry"/></mxCell></UserObject>');
    });

    // Cabos: portas nas pontas (caixinha verde), descrição no meio.
    var porId = {};
    estado.equipamentos.forEach(function (eq) { porId[eq.id] = eq; });
    var estiloPorta = "edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[];fontSize=10;labelBackgroundColor=default;labelBorderColor=#51CB51;fontColor=#16323D;";

    // Traçado: cada cabo sai e chega por um lado do ícone (o que dá de frente para o
    // outro equipamento), num ponto só dele — vários cabos no mesmo lado se espalham,
    // na ordem da posição do outro equipamento, para não se cruzarem. A dobra de cada
    // cabo é escolhida para não correr por cima de outro cabo.
    var lados = {}, rotas = [];
    estado.conexoes.forEach(function (c, i) {
      if (!caboDesenhavel(c)) return;
      var l = ladosDoCabo(c);
      var r = { i: i, horizontal: l.horizontal, pontas: [{ eq: c.de, lado: l.a, outro: centros[c.para] }, { eq: c.para, lado: l.b, outro: centros[c.de] }] };
      r.pontas.forEach(function (p) { var k = p.eq + "|" + p.lado; (lados[k] = lados[k] || []).push({ r: r, p: p }); });
      rotas[i] = r;
    });
    Object.keys(lados).forEach(function (k) {
      var lista = lados[k], vertical = /\|[LR]$/.test(k);
      lista.sort(function (u, v) { return (vertical ? u.p.outro.y - v.p.outro.y : u.p.outro.x - v.p.outro.x) || u.r.i - v.r.i; });
      lista.forEach(function (item, n) {
        var margem = lista.length >= 4 ? 0.1 : 0.2;
        var f = lista.length === 1 ? 0.5 : margem + (1 - 2 * margem) * n / (lista.length - 1);
        var c = centros[item.p.eq], l = item.p.lado, t = tamanho[item.p.eq];
        item.p.f = Math.round(f * 1000) / 1000;
        item.p.rx = l === "L" ? 0 : l === "R" ? 1 : item.p.f;
        item.p.ry = l === "T" ? 0 : l === "B" ? 1 : item.p.f;
        item.p.x = c.x - t / 2 + item.p.rx * t;
        item.p.y = c.y - t / 2 + item.p.ry * t;
      });
    });
    // Ponta sozinha no lado: alinha com a outra ponta quando dá, e o cabo sai reto.
    rotas.forEach(function (r) {
      if (!r) return;
      [0, 1].forEach(function (k) {
        var p = r.pontas[k], q = r.pontas[1 - k], c = centros[p.eq], t = tamanho[p.eq];
        if (lados[p.eq + "|" + p.lado].length !== 1) return;
        if (r.horizontal && Math.abs(q.y - c.y) <= t * 0.4) { p.y = q.y; p.ry = Math.round((q.y - c.y + t / 2) / t * 1000) / 1000; }
        if (!r.horizontal && Math.abs(q.x - c.x) <= t * 0.4) { p.x = q.x; p.rx = Math.round((q.x - c.x + t / 2) / t * 1000) / 1000; }
      });
    });
    // Onde dobrar: no lado do equipamento com mais cabos (o "centro"), quem percorre mais
    // na perpendicular dobra mais perto dele — assim os cabos ficam em degraus, sem cruzar.
    var rotasOk = rotas.filter(Boolean);
    rotasOk.forEach(function (r) {
      var nA = lados[r.pontas[0].eq + "|" + r.pontas[0].lado].length, nB = lados[r.pontas[1].eq + "|" + r.pontas[1].lado].length;
      r.centro = nA > nB ? 0 : 1;
      r.desvio = r.horizontal ? Math.abs(r.pontas[0].y - r.pontas[1].y) : Math.abs(r.pontas[0].x - r.pontas[1].x);
    });
    Object.keys(lados).forEach(function (k) {
      var doCentro = lados[k].filter(function (item) { return item.r.pontas[item.r.centro] === item.p; });
      doCentro.sort(function (u, v) { return v.r.desvio - u.r.desvio; });
      doCentro.forEach(function (item, n) { item.r.degrau = n; item.r.degraus = doCentro.length; });
    });
    var segmentos = [];
    function livre(eixo, v, de, ate) {
      var lo = Math.min(de, ate) - 6, hi = Math.max(de, ate) + 6;
      return !segmentos.some(function (s) { return s.eixo === eixo && Math.abs(s.v - v) < 10 && s.lo < hi && s.hi > lo; });
    }
    rotas.filter(Boolean).sort(function (u, v) {
      var du = Math.abs(u.pontas[0].x - u.pontas[1].x) + Math.abs(u.pontas[0].y - u.pontas[1].y);
      var dv = Math.abs(v.pontas[0].x - v.pontas[1].x) + Math.abs(v.pontas[0].y - v.pontas[1].y);
      return du - dv;
    }).forEach(function (r) {
      var A = r.pontas[0], B = r.pontas[1], h = r.horizontal;
      var pa = h ? A.y : A.x, pb = h ? B.y : B.x, qa = h ? A.x : A.y, qb = h ? B.x : B.y;
      r.caminho = [{ x: A.x, y: A.y }, { x: B.x, y: B.y }];
      if (Math.abs(pa - pb) < 3) return;
      var lo = Math.min(qa, qb) + 18, hi = Math.max(qa, qb) - 18;
      if (hi - lo < 8) return;
      var meio = (lo + hi) / 2;
      if (r.degraus > 1) {
        var qc = r.centro ? qb : qa, sentido = (r.centro ? qa : qb) > qc ? 1 : -1;
        meio = qc + sentido * (56 + r.degrau * 16);
        meio = Math.max(lo, Math.min(hi, meio));
      }
      var dobra = meio;
      for (var k = 0; k < 40; k++) {
        var cand = meio + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 14;
        if (cand < lo || cand > hi) continue;
        if (livre(h ? "v" : "h", cand, pa, pb)) { dobra = cand; break; }
      }
      dobra = Math.round(dobra);
      segmentos.push({ eixo: h ? "v" : "h", v: dobra, lo: Math.min(pa, pb), hi: Math.max(pa, pb) });
      r.pontos = h ? [{ x: dobra, y: A.y }, { x: dobra, y: B.y }] : [{ x: A.x, y: dobra }, { x: B.x, y: dobra }];
      r.caminho = [r.caminho[0]].concat(r.pontos, [r.caminho[1]]);
    });

    estado.conexoes.forEach(function (c, i) {
      if (!idDe[c.de] || !idDe[c.para]) return;
      var r = rotas[i];
      var cor = c.cor || COR_CABO_PADRAO_APP;
      try { cor = corDoCaboNoDesenho(c, porId, i) || cor; } catch (e) {}
      var largura = Math.max(1, Math.round((Number(c.grossura) || 3) / 1.5));
      var estilo = "edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;html=1;endArrow=none;startArrow=none;strokeColor=" + cor + ";strokeWidth=" + largura + ";fontSize=10;labelBackgroundColor=default;";
      if (c.estilo === "dashed") estilo += "dashed=1;";
      if (c.estilo === "dotted") estilo += "dashed=1;dashPattern=1 3;";
      var geometria = '<mxGeometry relative="1" as="geometry"/>', posPorta = [-0.7, 0.7];
      if (r) {
        var A = r.pontas[0], B = r.pontas[1];
        estilo += "exitX=" + A.rx + ";exitY=" + A.ry + ";exitDx=0;exitDy=0;exitPerimeter=0;entryX=" + B.rx + ";entryY=" + B.ry + ";entryDx=0;entryDy=0;entryPerimeter=0;";
        if (r.pontos) geometria = '<mxGeometry relative="1" as="geometry"><Array as="points">' +
          r.pontos.map(function (p) { return '<mxPoint x="' + px(p.x) + '" y="' + py(p.y) + '"/>'; }).join("") + '</Array></mxGeometry>';
        // Porta a ~45 px do equipamento (posição relativa ao comprimento do cabo).
        var comprimento = 0;
        for (var s = 1; s < r.caminho.length; s++) comprimento += Math.abs(r.caminho[s].x - r.caminho[s - 1].x) + Math.abs(r.caminho[s].y - r.caminho[s - 1].y);
        var rel = comprimento > 0 ? Math.min(0.7, Math.max(0.1, 1 - 2 * 45 / comprimento)) : 0.7;
        rel = Math.round(rel * 100) / 100;
        posPorta = [-rel, rel];
      }
      var meio = [c.tipo, c.potencia, c.vlan ? "VLAN " + c.vlan : "", c.redeVlan ? "rede " + c.redeVlan : "", c.distanciaKm != null && c.distanciaKm !== "" ? String(c.distanciaKm).replace(".", ",") + " km" : ""]
        .filter(Boolean).join(" · ");
      var id = "cabo-" + (i + 1);
      celsCabos.push('<mxCell id="' + id + '" value="' + escaparXml(escaparHtmlDrawio(meio)) + '" style="' + escaparXml(estilo) + '" edge="1" parent="1" source="' + idDe[c.de] + '" target="' + idDe[c.para] + '">' +
        geometria + '</mxCell>');
      [[c.saida, posPorta[0], "a"], [c.chegada, posPorta[1], "b"]].forEach(function (p) {
        if (!p[0]) return;
        celsCabos.push('<mxCell id="' + id + p[2] + '" value="' + escaparXml(escaparHtmlDrawio(p[0])) + '" style="' + estiloPorta + '" vertex="1" connectable="0" parent="' + id + '">' +
          '<mxGeometry x="' + p[1] + '" relative="1" as="geometry"><mxPoint as="offset"/></mxGeometry></mxCell>');
      });
    });

    // Notas amarelas (grafoNota=1: o Grafo lê de volta como nota, não como nome).
    (estado.anotacoes || []).forEach(function (a, i) {
      var linhasNota = String(a.texto || "").split("\n");
      var largura = Math.min(320, Math.max(120, Math.max.apply(null, linhasNota.map(function (l) { return l.length; })) * 7 + 24));
      var altura = linhasNota.length * 16 + 16;
      var cor = /^#[0-9a-f]{6}$/i.test(a.cor || "") ? a.cor : "#FFF3B0";
      cels.push('<mxCell id="nota-' + (i + 1) + '" value="' + escaparXml(linhasNota.map(escaparHtmlDrawio).join("<br>")) + '" style="text;html=1;whiteSpace=wrap;align=left;verticalAlign=top;rounded=1;arcSize=8;spacing=7;fontSize=12;fillColor=' + cor + ';strokeColor=#E0C062;grafoNota=1;" vertex="1" parent="1">' +
        '<mxGeometry x="' + px(a.x * escala) + '" y="' + py(a.y * escala) + '" width="' + largura + '" height="' + altura + '" as="geometry"/></mxCell>');
    });

    // Cabos por baixo dos equipamentos: o nome (com fundo) fica por cima da linha que passa.
    Array.prototype.splice.apply(cels, [fimDosGrupos, 0].concat(celsCabos));

    return '  <diagram name="' + escaparXml(projetoAtual) + '" id="' + escaparXml(idDiagrama || "grafo") + '">\n' +
      '    <mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" math="0" shadow="0">\n' +
      '      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n        ' + cels.join("\n        ") +
      '\n      </root>\n    </mxGraphModel>\n  </diagram>\n';
  }
  function arquivoDrawio(diagramas) { return '<mxfile host="Grafo" type="device">\n' + diagramas.join("") + '</mxfile>\n'; }
  async function montarArquivoDrawio() { return arquivoDrawio([await montarDiagramaDrawio("grafo")]); }

  // Todos os projetos num arquivo só, uma aba (página) do draw.io por projeto. Cada
  // projeto é aberto por um instante para sair com o mesmo desenho da tela (posições,
  // cores automáticas); no fim volta ao projeto que estava aberto, com o desfazer dele.
  async function exportarDrawioTodos() {
    var nomes = Object.keys(projetos).filter(function (n) {
      var p = projetos[n];
      return p && ((p.equipamentos || []).length || (p.anotacoes || []).length);
    });
    if (!nomes.length) { avisar("Nenhum projeto com equipamentos para exportar."); return; }
    var original = projetoAtual;
    var guardado = { desfazer: historicoDesfazer, refazer: historicoRefazer, ultimo: ultimoEstadoHistorico };
    avisar("Exportando " + nomes.length + " projetos para o draw.io…");
    var diagramas = [];
    try {
      for (var i = 0; i < nomes.length; i++) {
        if (projetoAtual !== nomes[i]) abrirProjeto(nomes[i]);
        diagramas.push(await montarDiagramaDrawio("grafo-" + (i + 1)));
      }
    } catch (erro) {
      mostrarErro("Não foi possível exportar para o draw.io: " + ((erro && erro.message) || erro));
      diagramas = null;
    }
    if (projetoAtual !== original && projetos[original]) {
      abrirProjeto(original);
      historicoDesfazer = guardado.desfazer; historicoRefazer = guardado.refazer; ultimoEstadoHistorico = guardado.ultimo;
      if (typeof atualizarBotoesHistorico === "function") atualizarBotoesHistorico();
    }
    if (!diagramas) return;
    var data = new Date(), dia = data.getFullYear() + "-" + String(data.getMonth() + 1).padStart(2, "0") + "-" + String(data.getDate()).padStart(2, "0");
    var nome = "Grafo - " + nomes.length + " projetos - " + dia + ".drawio";
    baixarBlob(new Blob([arquivoDrawio(diagramas)], { type: "application/vnd.jgraph.mxfile" }), nome);
    avisar(nomes.length + " projetos exportados para o draw.io (uma página por projeto): " + nome + ".");
  }

  async function exportarDrawio() {
    if (!estado.equipamentos.length) { avisar("Cadastre ou importe equipamentos para exportar o diagrama para o draw.io."); return; }
    try {
      var xml = await montarArquivoDrawio();
      var nome = nomeArquivoExportacao("drawio");
      baixarBlob(new Blob([xml], { type: "application/vnd.jgraph.mxfile" }), nome);
      avisar("Diagrama exportado para o draw.io: " + nome + ". Abra no draw.io (app.diagrams.net) ou importe de volta no Grafo.");
    } catch (erro) {
      mostrarErro("Não foi possível exportar para o draw.io: " + ((erro && erro.message) || erro));
    }
  }
  document.getElementById("btnExportarDrawio").addEventListener("click", exportarDrawio);
  document.getElementById("btnExportarDrawioTodos").addEventListener("click", exportarDrawioTodos);
