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

  async function montarArquivoDrawio() {
    var eqs = estado.equipamentos.slice();
    var centros = {}, semPosicao = 0;
    eqs.forEach(function (eq) {
      var p = posicaoValida(eq.posicao) ? eq.posicao : centrosBase[eq.id];
      if (!posicaoValida(p)) { p = { x: (semPosicao % 6) * 260, y: Math.floor(semPosicao / 6) * 220 }; semPosicao++; }
      centros[eq.id] = { x: p.x * ESCALA_DRAWIO, y: p.y * ESCALA_DRAWIO };
    });
    // Tudo a partir do canto da página do draw.io, com margem.
    var pontos = Object.keys(centros).map(function (k) { return centros[k]; });
    (estado.anotacoes || []).forEach(function (a) { pontos.push({ x: a.x * ESCALA_DRAWIO, y: a.y * ESCALA_DRAWIO }); });
    var x0 = Math.min.apply(null, pontos.map(function (p) { return p.x; })) - 120;
    var y0 = Math.min.apply(null, pontos.map(function (p) { return p.y; })) - 120;
    function px(v) { return Math.round(v - x0); }
    function py(v) { return Math.round(v - y0); }

    var cels = [], idDe = {};
    eqs.forEach(function (eq, i) { idDe[eq.id] = "eq-" + (i + 1); });

    // Grupos primeiro (ficam por trás): área tracejada com o nome em cima.
    var grupos = {};
    eqs.forEach(function (eq) { if (eq.grupo) (grupos[eq.grupo] = grupos[eq.grupo] || []).push(centros[eq.id]); });
    Object.keys(grupos).forEach(function (nome, i) {
      var ps = grupos[nome], xs = ps.map(function (p) { return p.x; }), ys = ps.map(function (p) { return p.y; });
      var gx1 = Math.min.apply(null, xs) - 75, gx2 = Math.max.apply(null, xs) + 75;
      var gy1 = Math.min.apply(null, ys) - 75, gy2 = Math.max.apply(null, ys) + 115;
      cels.push('<mxCell id="grupo-' + (i + 1) + '" value="' + escaparXml(escaparHtmlDrawio(nome)) + '" style="rounded=1;arcSize=4;dashed=1;fillColor=#F4F8FB;strokeColor=#8FA6B8;fontColor=#34495A;fontStyle=1;verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;html=1;" vertex="1" parent="1">' +
        '<mxGeometry x="' + px(gx1) + '" y="' + py(gy1) + '" width="' + Math.round(gx2 - gx1) + '" height="' + Math.round(gy2 - gy1) + '" as="geometry"/></mxCell>');
    });

    // Equipamentos: ícone com o texto embaixo (nome em negrito, modelo, IP, gateway).
    var imagens = await Promise.all(eqs.map(function (eq) {
      return imagemParaExportacao(eq.imagem || eq.icone || "").catch(function () { return ""; });
    }));
    eqs.forEach(function (eq, i) {
      var ip = String(eq.ip || "").trim(), mascara = String(eq.mascara || "").trim(), prefixo = /^\/\d{1,2}$/.test(mascara);
      var linhasTxt = ["<b>" + escaparHtmlDrawio(eq.nome || eq.id) + "</b>"];
      if (eq.modelo) linhasTxt.push(escaparHtmlDrawio(eq.modelo));
      if (ip) linhasTxt.push(escaparHtmlDrawio(ip + (prefixo && ip.indexOf("/") < 0 ? mascara : "")));
      if (mascara && !prefixo) linhasTxt.push(escaparHtmlDrawio(mascara));
      if (eq.gateway) linhasTxt.push("GW: " + escaparHtmlDrawio(eq.gateway));
      var imagem = imagemParaEstiloDrawio(imagens[i]);
      var c = centros[eq.id], lado = ICONE_DRAWIO;
      var estilo = imagem
        ? "shape=image;html=1;image=" + imagem + ";imageAspect=1;aspect=fixed;verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=default;fontSize=11;fontColor=#16323D;"
        : "rounded=1;whiteSpace=wrap;html=1;fillColor=#E8F1F8;strokeColor=#1F5F8B;verticalLabelPosition=bottom;verticalAlign=top;labelBackgroundColor=default;fontSize=11;fontColor=#16323D;";
      if (eq.status && eq.status !== "ativo") estilo += "opacity=45;";
      var dados = { tipo: eq.tipo, modelo: eq.modelo, ip: ip, mascara: mascara, gateway: eq.gateway, grupo: eq.grupo, municipio: eq.municipio, status: eq.status };
      var attrs = Object.keys(dados).filter(function (k) { return dados[k]; }).map(function (k) { return " " + k + '="' + escaparXml(dados[k]) + '"'; }).join("");
      cels.push('<UserObject id="' + idDe[eq.id] + '" label="' + escaparXml(linhasTxt.join("<br>")) + '"' + attrs + '>' +
        '<mxCell style="' + escaparXml(estilo) + '" vertex="1" parent="1">' +
        '<mxGeometry x="' + px(c.x - lado / 2) + '" y="' + py(c.y - lado / 2) + '" width="' + lado + '" height="' + lado + '" as="geometry"/></mxCell></UserObject>');
    });

    // Cabos: portas nas pontas (caixinha verde), descrição no meio.
    var porId = {};
    estado.equipamentos.forEach(function (eq) { porId[eq.id] = eq; });
    var estiloPorta = "edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[];fontSize=10;labelBackgroundColor=default;labelBorderColor=#51CB51;fontColor=#16323D;";
    estado.conexoes.forEach(function (c, i) {
      if (!idDe[c.de] || !idDe[c.para]) return;
      var cor = c.cor || COR_CABO_PADRAO_APP;
      try { cor = corDoCaboNoDesenho(c, porId, i) || cor; } catch (e) {}
      var largura = Math.max(1, Math.round((Number(c.grossura) || 3) / 1.5));
      var estilo = "edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;html=1;endArrow=none;startArrow=none;strokeColor=" + cor + ";strokeWidth=" + largura + ";fontSize=10;labelBackgroundColor=default;";
      if (c.estilo === "dashed") estilo += "dashed=1;";
      if (c.estilo === "dotted") estilo += "dashed=1;dashPattern=1 3;";
      var meio = [c.tipo, c.potencia, c.vlan ? "VLAN " + c.vlan : "", c.redeVlan ? "rede " + c.redeVlan : "", c.distanciaKm != null && c.distanciaKm !== "" ? String(c.distanciaKm).replace(".", ",") + " km" : ""]
        .filter(Boolean).join(" · ");
      var id = "cabo-" + (i + 1);
      cels.push('<mxCell id="' + id + '" value="' + escaparXml(escaparHtmlDrawio(meio)) + '" style="' + escaparXml(estilo) + '" edge="1" parent="1" source="' + idDe[c.de] + '" target="' + idDe[c.para] + '">' +
        '<mxGeometry relative="1" as="geometry"/></mxCell>');
      [[c.saida, -0.7, "a"], [c.chegada, 0.7, "b"]].forEach(function (p) {
        if (!p[0]) return;
        cels.push('<mxCell id="' + id + p[2] + '" value="' + escaparXml(escaparHtmlDrawio(p[0])) + '" style="' + estiloPorta + '" vertex="1" connectable="0" parent="' + id + '">' +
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
        '<mxGeometry x="' + px(a.x * ESCALA_DRAWIO) + '" y="' + py(a.y * ESCALA_DRAWIO) + '" width="' + largura + '" height="' + altura + '" as="geometry"/></mxCell>');
    });

    return '<mxfile host="Grafo" type="device">\n  <diagram name="' + escaparXml(projetoAtual) + '" id="grafo">\n' +
      '    <mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" math="0" shadow="0">\n' +
      '      <root>\n        <mxCell id="0"/>\n        <mxCell id="1" parent="0"/>\n        ' + cels.join("\n        ") +
      '\n      </root>\n    </mxGraphModel>\n  </diagram>\n</mxfile>\n';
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
