// Importar diagramas do draw.io (.drawio, .xml, .drawio.svg e .drawio.png) e
// convertê-los para o formato do Grafo: cada página vira um projeto, desenhado no
// padrão do Grafo (ícones por tipo, cabos ortogonais com portas e rótulos, grupos).
//
// O que vira o quê:
// - forma ligada por cabos (ou com ícone/imagem) → equipamento; o texto dela dá o
//   nome, o IP ("10.0.0.1" ou "IP: ...") e o modelo; o tipo (OLT, Switch, Roteador,
//   Servidor, Rádio...) vem do texto e do estilo/ícone usado no draw.io;
// - contêiner, grupo ou "swimlane" com nome → grupo dos equipamentos de dentro;
// - quadradinho pequeno dentro de um equipamento → porta (o cabo que chega nele usa
//   o texto dele como nome da porta);
// - linha (edge) → cabo; texto perto de uma ponta → porta daquela ponta; texto no
//   meio → tipo do enlace, com capacidade ("10G") e VLAN reconhecidas; cor, tracejado
//   e espessura vêm junto;
// - texto solto → anotação (nota amarela); texto de porta perto da ponta de um cabo
//   vira a porta dele em vez de nota;
// - o resto (formas decorativas sem texto) é ignorado.
// A posição de cada equipamento é a do draw.io, ampliada para caber o desenho do Grafo.
(function () {
  "use strict";

  var IMG = "./assets/images/equipamentos/";
  var LIMITE_EQUIP = 100, LIMITE_NOTAS = 50;

  // ---- XML (leitor mínimo: funciona no navegador e nos testes em Node) ----------
  function entidades(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e[0] === "#") { var n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return isFinite(n) ? String.fromCodePoint(n) : m; }
      return { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " " }[e.toLowerCase()] || m;
    });
  }
  function lerXml(xml) {
    var raiz = { nome: "#doc", attrs: {}, filhos: [], texto: "" }, pilha = [raiz];
    var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s\/>!?]+)((?:\s+[^\s=\/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/g;
    var m;
    while ((m = re.exec(xml))) {
      var topo = pilha[pilha.length - 1];
      if (m[1] != null) topo.texto += m[1];
      else if (m[2]) { while (pilha.length > 1 && pilha.pop().nome !== m[2]) { /* fecha até achar */ } }
      else if (m[3]) {
        var no = { nome: m[3], attrs: {}, filhos: [], texto: "" }, ra = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, a;
        while ((a = ra.exec(m[4] || ""))) no.attrs[a[1]] = entidades(a[2] != null ? a[2] : a[3]);
        topo.filhos.push(no);
        if (!m[5]) pilha.push(no);
      } else if (m[6] != null) topo.texto += entidades(m[6]);
    }
    return raiz;
  }
  function filhos(no, nome) { return no.filhos.filter(function (f) { return !nome || f.nome === nome; }); }
  function achar(no, nome) {
    if (no.nome === nome) return no;
    for (var i = 0; i < no.filhos.length; i++) { var r = achar(no.filhos[i], nome); if (r) return r; }
    return null;
  }

  // ---- Arquivo → XML de cada página --------------------------------------------
  function base64(str) {
    var bin = typeof atob === "function" ? atob(str) : Buffer.from(str, "base64").toString("binary");
    var b = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  }
  function descompactar(bytes, formato) {
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("este navegador não descompacta o arquivo do draw.io; atualize o navegador ou salve no draw.io sem compressão"));
    var fluxo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(formato));
    return new Response(fluxo).arrayBuffer().then(function (ab) { return new TextDecoder().decode(ab); });
  }
  // Conteúdo de <diagram>: XML direto ou compactado (base64 + deflate + URI).
  function xmlDaPagina(diagrama) {
    var modelo = achar(diagrama, "mxGraphModel");
    if (modelo) return Promise.resolve(modelo);
    var t = (diagrama.texto || "").trim();
    if (!t) return Promise.resolve(null);
    if (t[0] === "<") return Promise.resolve(achar(lerXml(t), "mxGraphModel"));
    return descompactar(base64(t), "deflate-raw").then(function (s) {
      var xml = s;
      try { xml = decodeURIComponent(s); } catch (e) { /* já veio sem URI */ }
      return achar(lerXml(xml), "mxGraphModel");
    });
  }
  // PNG exportado pelo draw.io: o diagrama vai num bloco de texto "mxfile".
  function mxfileDoPng(bytes) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), p = 8;
    function latin(a, b) { var s = ""; for (var i = a; i < b; i++) s += String.fromCharCode(bytes[i]); return s; }
    while (p + 8 <= bytes.length) {
      var tam = dv.getUint32(p), tipo = latin(p + 4, p + 8), ini = p + 8, fim = ini + tam;
      if (tipo === "tEXt" || tipo === "zTXt") {
        var zero = bytes.indexOf(0, ini);
        if (zero > 0 && zero < fim && latin(ini, zero) === "mxfile") {
          if (tipo === "tEXt") { var t = latin(zero + 1, fim); try { t = decodeURIComponent(t); } catch (e) {} return Promise.resolve(t); }
          return descompactar(bytes.slice(zero + 2, fim), "deflate").then(function (t) { try { return decodeURIComponent(t); } catch (e) { return t; } });
        }
      }
      if (tipo === "IEND") break;
      p = fim + 4;
    }
    return Promise.reject(new Error("esta imagem PNG não tem um diagrama do draw.io dentro (exporte com \"Incluir uma cópia do meu diagrama\")"));
  }
  // Devolve as páginas: [{ nome, modelo (nó mxGraphModel) }].
  function paginas(conteudo) {
    var inicio = typeof conteudo === "string" ? Promise.resolve(conteudo) :
      conteudo[0] === 0x89 && conteudo[1] === 0x50 ? mxfileDoPng(conteudo) : Promise.resolve(new TextDecoder().decode(conteudo));
    return inicio.then(function (texto) {
      var doc = lerXml(String(texto).replace(/^﻿/, ""));
      var svg = achar(doc, "svg");
      if (svg && svg.attrs.content) doc = lerXml(svg.attrs.content);
      var mxfile = achar(doc, "mxfile");
      if (!mxfile) {
        var unico = achar(doc, "mxGraphModel");
        if (!unico) throw new Error("não é um arquivo do draw.io");
        return [{ nome: "", modelo: unico }];
      }
      var diagramas = filhos(mxfile, "diagram");
      return Promise.all(diagramas.map(function (d, i) {
        return xmlDaPagina(d).then(function (modelo) { return { nome: d.attrs.name || "Página " + (i + 1), modelo: modelo }; });
      })).then(function (lista) { return lista.filter(function (p) { return p.modelo; }); });
    });
  }

  // ---- Células do draw.io --------------------------------------------------------
  function lerEstilo(s) {
    var e = { _base: "" };
    String(s || "").split(";").forEach(function (par, i) {
      if (!par) return;
      var k = par.indexOf("=");
      if (k < 0) { if (i === 0) e._base = par.trim(); e[par.trim()] = "1"; return; }
      e[par.slice(0, k).trim()] = par.slice(k + 1).trim();
    });
    return e;
  }
  function numero(v, padrao) { var n = parseFloat(v); return isFinite(n) ? n : padrao; }
  function lerCelulas(modelo) {
    var raiz = achar(modelo, "root");
    var lista = [];
    (raiz ? raiz.filhos : []).forEach(function (no) {
      var cel = no, extras = {};
      // <object>/<UserObject label="..." ip="..."> envolvem a mxCell e guardam propriedades.
      if (no.nome !== "mxCell") {
        cel = filhos(no, "mxCell")[0];
        if (!cel) return;
        Object.keys(no.attrs).forEach(function (k) { if (k !== "id" && k !== "label" && k !== "placeholders") extras[k] = no.attrs[k]; });
      }
      var g = filhos(cel, "mxGeometry")[0], geo = null;
      if (g) {
        geo = { x: numero(g.attrs.x, 0), y: numero(g.attrs.y, 0), w: numero(g.attrs.width, 0), h: numero(g.attrs.height, 0), relativo: g.attrs.relative === "1", pontos: [] };
        filhos(g).forEach(function (f) {
          if (f.nome === "mxPoint" && f.attrs.as) geo[f.attrs.as] = { x: numero(f.attrs.x, 0), y: numero(f.attrs.y, 0) };
          if (f.nome === "Array" && f.attrs.as === "points") geo.pontos = filhos(f, "mxPoint").map(function (p) { return { x: numero(p.attrs.x, 0), y: numero(p.attrs.y, 0) }; });
        });
      }
      lista.push({
        id: no.attrs.id || cel.attrs.id, pai: cel.attrs.parent || "", valor: no.nome !== "mxCell" ? (no.attrs.label || "") : (cel.attrs.value || ""),
        estilo: lerEstilo(cel.attrs.style), vertice: cel.attrs.vertex === "1", aresta: cel.attrs.edge === "1",
        origem: cel.attrs.source || "", destino: cel.attrs.target || "", geo: geo, extras: extras
      });
    });
    return lista;
  }

  // Texto da célula (o draw.io guarda HTML): linhas limpas.
  function linhas(valor) {
    var t = String(valor || "")
      .replace(/<br\s*\/?>/gi, "\n").replace(/<\/?(div|p|li|tr|h\d)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "");
    return entidades(t).split(/\n/).map(function (l) { return l.replace(/[ \t ]+/g, " ").trim(); }).filter(Boolean);
  }
  function texto(valor) { return linhas(valor).join(" "); }

  var RE_IP = /\b(\d{1,3}(?:\.\d{1,3}){3})(\/\d{1,2})?\b/;
  var RE_PORTA = /^(?:(?:porta|port|p)\s*)?(?:[a-z]{1,4}[-_ ]?)?(?:[a-z]{0,18}[-_ ]?)?\d+(?:\s*[\/:.]\s*\d+){0,3}(?::\d+)?$/i;
  function pareceporta(t) {
    t = String(t || "").trim();
    return !!t && t.length <= 30 && RE_PORTA.test(t) && !RE_IP.test(t) && !/^\d+(?:[.,]\d+)?\s*[gmtk](?:bps|b)?$/i.test(t);
  }
  var RE_CAPACIDADE = /\b(\d+(?:[.,]\d+)?)\s*(G|M|T)(?:bps|b|bit\/s)?\b/i;

  // Tipo do equipamento pelo texto e pelo estilo (forma/ícone do draw.io).
  var TIPOS = [
    { tipo: "OLT", icone: "OLT.png", re: /\bolt\b/ },
    { tipo: "ONU", icone: "ONU.svg", re: /\b(onu|ont|cpe gpon)\b/ },
    { tipo: "DWDM", icone: "DWDM.png", re: /dwdm|padtec|\bmux\b|demux|transponder/ },
    { tipo: "Rádio", icone: "ALIGERA.png", re: /r[aá]dio|radio|airfiber|airmax|litebeam|powerbeam|ptp\b|antena|antenna|wireless|siklu|cambium/ },
    { tipo: "Firewall", icone: "", re: /firewall|fortigate|pfsense|palo ?alto/ },
    { tipo: "Servidor", icone: "SERVIDOR.svg", re: /servidor|server|cache|\bcdn\b|netflix|google ?ggc|akamai|\bdns\b|radius|\bvm\b|hypervisor|proxmox|vmware|storage|\bnas\b/ },
    { tipo: "Nobreak", icone: "NOBREAK.png", re: /nobreak|\bups\b/ },
    { tipo: "Câmera", icone: "CAMERA.png", re: /c[aâ]mera|\bcftv\b|\bnvr\b/ },
    { tipo: "Access Point", icone: "UNIFI.png", re: /access ?point|\bap\b|unifi|wi-?fi/ },
    { tipo: "Conversor de mídia", icone: "CONVERSOR-MIDIA.png", re: /conversor|media ?converter/ },
    { tipo: "DIO", icone: "DIO.png", re: /\bdio\b/ },
    { tipo: "Operadora", icone: "NUVEM-VPLS.png", re: /nuvem|cloud|internet|operadora|tr[aâ]nsito|transit|\bix\b|\bptt\b|upstream|\bvpls\b/ },
    { tipo: "Roteador", icone: "MIKROTIK.png", re: /roteador|router|\brtr\b|mikrotik|\bccr\d*|\brb[-\s]?\d|\bmx\s?\d+|\basr\b|\bbng\b|\bbras\b|concentrador|\bpe\b|\bborda\b/ },
    { tipo: "Switch", icone: "SWITCH.png", re: /switch|\bsw\b|sw-|\bdistr|\bcore\b|\bacesso\b|\bl[23]\b|huawei s\d|\bce\d/ }
  ];
  function tipoDe(rotulo, estilo, extras) {
    if (extras.tipo) {
      var dado = String(extras.tipo).trim();
      var achado = TIPOS.find(function (t) { return t.re.test(dado.toLowerCase()); });
      return { tipo: dado.slice(0, 40), icone: achado && achado.icone ? IMG + achado.icone : "" };
    }
    var forma = [estilo.shape, estilo.image, estilo.prIcon, estilo.resIcon, estilo._base].filter(Boolean).join(" ").toLowerCase();
    var porTexto = TIPOS.find(function (t) { return t.re.test(rotulo.toLowerCase()); });
    var porForma = TIPOS.find(function (t) { return t.re.test(forma); });
    var t = porTexto || porForma || TIPOS[TIPOS.length - 1];
    return { tipo: t.tipo, icone: t.icone ? IMG + t.icone : "" };
  }

  function corHex(v) {
    v = String(v || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(v)) return v.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(v)) return ("#" + v[1] + v[1] + v[2] + v[2] + v[3] + v[3]).toUpperCase();
    return "";
  }

  // ---- Conversão de uma página -------------------------------------------------
  function converterPagina(modelo) {
    var cels = lerCelulas(modelo), porId = {}, filhosDe = {};
    cels.forEach(function (c) { porId[c.id] = c; (filhosDe[c.pai] = filhosDe[c.pai] || []).push(c); });
    var avisos = [];

    // Posição absoluta (o draw.io guarda a de dentro de um grupo relativa a ele).
    var absCache = {};
    function abs(c) {
      if (!c || !c.vertice || !c.geo) return { x: 0, y: 0 };
      if (absCache[c.id]) return absCache[c.id];
      var p = porId[c.pai], base = p && p.vertice ? abs(p) : { x: 0, y: 0 };
      return (absCache[c.id] = { x: base.x + c.geo.x, y: base.y + c.geo.y });
    }
    function caixa(c) { var a = abs(c); return { x1: a.x, y1: a.y, x2: a.x + c.geo.w, y2: a.y + c.geo.h }; }
    function centro(c) { var a = abs(c); return { x: a.x + c.geo.w / 2, y: a.y + c.geo.h / 2 }; }

    var arestas = cels.filter(function (c) { return c.aresta; });
    var ligados = {};
    arestas.forEach(function (a) { if (a.origem) ligados[a.origem] = true; if (a.destino) ligados[a.destino] = true; });
    var vertices = cels.filter(function (c) { return c.vertice && c.geo && !(porId[c.pai] && porId[c.pai].aresta) && c.estilo._base !== "edgeLabel"; });

    function ehTexto(c) {
      var e = c.estilo;
      if (e._base === "text" || e.text === "1") return true;
      var semFundo = !e.fillColor || e.fillColor === "none", semBorda = e.strokeColor === "none";
      return semFundo && semBorda && !e.image && !e.shape && !ligados[c.id];
    }
    function ehPortaFilha(c) {
      var p = porId[c.pai];
      if (!p || !p.vertice || !p.geo) return false;
      var pequeno = Math.min(c.geo.w, c.geo.h) <= 34 && Math.max(c.geo.w, c.geo.h) <= 90;
      return pequeno && (c.geo.w * c.geo.h <= 0.3 * p.geo.w * p.geo.h) && (!texto(c.valor) || pareceporta(texto(c.valor)) || ligados[c.id]);
    }
    var tipoCel = {};
    function classificar(c) {
      if (tipoCel[c.id]) return tipoCel[c.id];
      var e = c.estilo, nomeTxt = texto(c.valor);
      var filhosV = (filhosDe[c.id] || []).filter(function (f) { return f.vertice && f.geo; });
      var r;
      if (ehPortaFilha(c) && classificar(porId[c.pai]) === "equipamento") r = "porta";
      else if (e._base === "swimlane" || e.swimlane === "1" || e.container === "1" || e._base === "group" || e.group === "1" ||
        filhosV.some(function (f) { return !ehPortaFilha(f) && !ehTexto(f); })) r = "grupo";
      else if (ehTexto(c)) r = nomeTxt ? "texto" : "nada";
      else if (!nomeTxt && !ligados[c.id] && !e.image && !(e.shape && /mxgraph\./.test(e.shape))) r = "nada";
      else if (!ligados[c.id] && !e.image && !(e.shape && /mxgraph\./.test(e.shape)) && (linhas(c.valor).length > 3 || nomeTxt.length > 60)) r = "texto";
      else r = "equipamento";
      return (tipoCel[c.id] = r);
    }
    vertices.forEach(classificar);

    // Retângulo com nome desenhado por trás dos equipamentos (sem agrupar no draw.io),
    // sem cabo nem ícone: é a área de um POP/rack, não um equipamento. Vira o grupo de
    // quem está dentro dele (o menor que contém, se houver um dentro do outro).
    function simples(c) { return !ligados[c.id] && !c.estilo.image && !(c.estilo.shape && /mxgraph\./.test(c.estilo.shape)); }
    var areas = [];
    vertices.forEach(function (c) {
      if (tipoCel[c.id] !== "equipamento" || !simples(c) || !texto(c.valor)) return;
      var b = caixa(c);
      var dentro = vertices.filter(function (o) {
        if (o === c || tipoCel[o.id] !== "equipamento") return false;
        var p = centro(o), bo = caixa(o);
        return p.x > b.x1 && p.x < b.x2 && p.y > b.y1 && p.y < b.y2 && (bo.x2 - bo.x1) * (bo.y2 - bo.y1) < 0.6 * (b.x2 - b.x1) * (b.y2 - b.y1);
      });
      if (dentro.length) areas.push({ cel: c, caixa: b, area: (b.x2 - b.x1) * (b.y2 - b.y1) });
    });
    areas.forEach(function (a) { tipoCel[a.cel.id] = "area"; });
    areas.sort(function (a, b) { return a.area - b.area; });

    // Grupo: o contêiner com nome mais perto (os sem nome só agrupam visualmente);
    // sem contêiner, a área desenhada por trás.
    function grupoDe(c) {
      for (var p = porId[c.pai]; p; p = porId[p.pai]) {
        if (p.vertice && classificar(p) === "grupo" && texto(p.valor)) return texto(p.valor).slice(0, 40);
      }
      var m = centro(c);
      var area = areas.find(function (a) { return a.cel !== c && m.x > a.caixa.x1 && m.x < a.caixa.x2 && m.y > a.caixa.y1 && m.y < a.caixa.y2; });
      return area ? texto(area.cel.valor).slice(0, 40) : "";
    }

    // Equipamentos.
    var equipamentos = [], eqPorCel = {}, usados = {};
    function idDe(nome) {
      var base = String(nome).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "eq";
      var id = base, n = 2;
      while (usados[id]) id = base + "-" + (n++);
      usados[id] = true;
      return id;
    }
    vertices.filter(function (c) { return tipoCel[c.id] === "equipamento"; }).forEach(function (c) {
      var ls = linhas(c.valor), ex = c.extras, ip = "", mascara = "", modelo = "", nome = "", resto = [];
      ls.forEach(function (l) {
        var kv = /^(ip|modelo|model|tipo|type|grupo|group|vlan|serial|s\/n|mac|local)\s*[:=]\s*(.+)$/i.exec(l);
        if (kv) {
          var k = kv[1].toLowerCase();
          if (k === "ip") { var mi = RE_IP.exec(kv[2]); if (mi) { ip = ip || mi[1]; mascara = mascara || (mi[2] || ""); } return; }
          if (k === "modelo" || k === "model") { modelo = modelo || kv[2]; return; }
          if (k === "tipo" || k === "type") { ex = Object.assign({ tipo: kv[2] }, ex); return; }
          if (k === "grupo" || k === "group") { ex = Object.assign({ grupo: kv[2] }, ex); return; }
          resto.push(l); return;
        }
        var m = RE_IP.exec(l);
        if (m && !ip && l.replace(m[0], "").replace(/[^a-z0-9]/gi, "").length <= 3) { ip = m[1]; mascara = m[2] || ""; return; }
        if (!nome) nome = l; else resto.push(l);
      });
      if (ex.ip && !ip) { var mi2 = RE_IP.exec(ex.ip); if (mi2) { ip = mi2[1]; mascara = mi2[2] || ""; } }
      nome = (nome || ex.nome || ex.name || ip || "Equipamento").slice(0, 60);
      modelo = (modelo || ex.modelo || ex.model || resto.join(" · ")).slice(0, 60);
      var t = tipoDe(nome + " " + modelo, c.estilo, ex);
      var eq = { id: idDe(nome), nome: nome, tipo: t.tipo, modelo: modelo, grupo: String(ex.grupo || grupoDe(c)).slice(0, 40),
        status: "ativo", ip: ip, icone: t.icone, imagem: "", corFonte: "#16323D", deslocamento: { x: 0, y: 0 } };
      if (mascara) eq.mascara = mascara;
      if (ex.municipio) eq.municipio = String(ex.municipio).slice(0, 80);
      eq._centro = centro(c);
      eqPorCel[c.id] = eq;
      equipamentos.push(eq);
    });

    // Ponta de um cabo → { eq, porta }. Ligado numa porta (filha), o equipamento é o pai.
    function equipamentoDaCelula(id) {
      for (var c = porId[id]; c; c = porId[c.pai]) {
        if (eqPorCel[c.id]) return { eq: eqPorCel[c.id], porta: c.id !== id ? texto(porId[id].valor) : "" };
      }
      return null;
    }
    function equipamentoPerto(p) {
      var melhor = null, dist = 40;
      vertices.forEach(function (c) {
        if (!eqPorCel[c.id]) return;
        var b = caixa(c), dx = Math.max(b.x1 - p.x, 0, p.x - b.x2), dy = Math.max(b.y1 - p.y, 0, p.y - b.y2), d = Math.hypot(dx, dy);
        if (d < dist) { dist = d; melhor = { eq: eqPorCel[c.id], porta: "" }; }
      });
      return melhor;
    }
    function pontoAbs(a, p) { var pai = porId[a.pai], base = pai && pai.vertice ? abs(pai) : { x: 0, y: 0 }; return { x: base.x + p.x, y: base.y + p.y }; }

    // Textos soltos que são nome de porta perto da ponta de um cabo viram a porta dele.
    var textosDePorta = vertices.filter(function (c) { return classificar(c) === "texto" && pareceporta(texto(c.valor)); })
      .map(function (c) { return { cel: c, texto: texto(c.valor), centro: centro(c), usado: false }; });

    var conexoes = [], semPonta = 0;
    arestas.forEach(function (a) {
      var o = a.origem ? equipamentoDaCelula(a.origem) : null, d = a.destino ? equipamentoDaCelula(a.destino) : null;
      if (!o && a.geo && a.geo.sourcePoint) o = equipamentoPerto(pontoAbs(a, a.geo.sourcePoint));
      if (!d && a.geo && a.geo.targetPoint) d = equipamentoPerto(pontoAbs(a, a.geo.targetPoint));
      if (!o || !d) { semPonta++; return; }
      if (o.eq === d.eq) return;
      var saida = o.porta, chegada = d.porta, meio = [];
      // Rótulos: o da própria linha (meio) e os filhos (x de -1 a 1 ao longo dela).
      if (texto(a.valor)) meio.push(texto(a.valor));
      (filhosDe[a.id] || []).forEach(function (r) {
        var t = texto(r.valor);
        if (!t) return;
        var x = r.geo ? r.geo.x : 0;
        if (x <= -0.45 && !saida && pareceporta(t)) saida = t;
        else if (x >= 0.45 && !chegada && pareceporta(t)) chegada = t;
        else meio.push(t);
      });
      // Texto solto com cara de porta perto de uma das pontas.
      var po = o.eq._centro, pd = d.eq._centro;
      var pS = a.geo && a.geo.sourcePoint && !a.origem ? pontoAbs(a, a.geo.sourcePoint) : null;
      var pT = a.geo && a.geo.targetPoint && !a.destino ? pontoAbs(a, a.geo.targetPoint) : null;
      function portaPerto(alvo, outro) {
        var melhor = null, dMin = Infinity;
        textosDePorta.forEach(function (tp) {
          if (tp.usado) return;
          var dA = Math.hypot(tp.centro.x - alvo.x, tp.centro.y - alvo.y), dB = Math.hypot(tp.centro.x - outro.x, tp.centro.y - outro.y);
          var raio = Math.max(120, Math.hypot(outro.x - alvo.x, outro.y - alvo.y) * 0.35);
          if (dA < raio && dA < dB && dA < dMin) { dMin = dA; melhor = tp; }
        });
        // Tem que estar perto da linha: entre as duas pontas, não do outro lado do equipamento.
        if (melhor) melhor.usado = true;
        return melhor ? melhor.texto : "";
      }
      if (!saida) saida = portaPerto(pS || po, pT || pd);
      if (!chegada) chegada = portaPerto(pT || pd, pS || po);

      var descricao = meio.join(" · "), potencia = "", vlan = "";
      var mc = RE_CAPACIDADE.exec(descricao);
      if (mc) { potencia = mc[1].replace(",", ".") + mc[2].toUpperCase(); descricao = descricao.replace(mc[0], ""); }
      var mv = /\bvlan\s*[:#-]?\s*(\d{1,4})\b/i.exec(descricao);
      if (mv) { vlan = mv[1]; descricao = descricao.replace(mv[0], ""); }
      descricao = descricao.replace(/\s*·\s*(·\s*)*/g, " · ").replace(/^[\s·\-–|,]+|[\s·\-–|,]+$/g, "").trim();
      var e = a.estilo;
      var largura = numero(e.strokeWidth, 1);
      var c = { de: o.eq.id, para: d.eq.id, saida: saida.slice(0, 30), chegada: chegada.slice(0, 30), tipo: descricao.slice(0, 40),
        potencia: potencia, grossura: Math.max(2, Math.min(10, Math.round(largura * 1.5))),
        estilo: e.dashed === "1" ? (/^\s*1\s+\d/.test(e.dashPattern || "") ? "dotted" : "dashed") : "solid" };
      var cor = corHex(e.strokeColor);
      if (cor && cor !== "#000000") c.cor = cor;
      if (vlan) c.vlan = vlan;
      conexoes.push(c);
    });
    if (semPonta) avisos.push(semPonta + (semPonta === 1 ? " linha sem equipamento numa das pontas ficou de fora" : " linhas sem equipamento numa das pontas ficaram de fora"));

    // Notas: textos soltos que não viraram porta.
    var notas = vertices.filter(function (c) { return classificar(c) === "texto"; })
      .filter(function (c) { return !textosDePorta.some(function (tp) { return tp.cel === c && tp.usado; }); })
      .map(function (c) { return { cel: c, texto: linhas(c.valor).join("\n").slice(0, 500) }; });

    // Escala: o draw.io desenha ícones pequenos; o Grafo, cartões maiores. Afasta os
    // equipamentos até a distância típica entre vizinhos dar uns 250 px.
    var escala = 1;
    if (equipamentos.length > 1) {
      var dists = equipamentos.map(function (a) {
        return equipamentos.reduce(function (m, b) { return a === b ? m : Math.min(m, Math.hypot(a._centro.x - b._centro.x, a._centro.y - b._centro.y)); }, Infinity);
      }).sort(function (x, y) { return x - y; });
      // Pelos mais próximos (um quarto dos vizinhos): são eles que encostariam.
      var perto = dists[Math.floor(dists.length / 4)];
      if (perto > 0 && isFinite(perto)) escala = Math.max(1, Math.min(6, 250 / perto));
    }
    // Centraliza no zero e garante que tudo caiba na área de desenho do Grafo (±4000).
    var xs = equipamentos.map(function (e) { return e._centro.x; }), ys = equipamentos.map(function (e) { return e._centro.y; });
    var cx = xs.length ? (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2 : 0, cy = ys.length ? (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2 : 0;
    var meiaLargura = xs.length ? Math.max(1, (Math.max.apply(null, xs) - Math.min.apply(null, xs)) / 2, (Math.max.apply(null, ys) - Math.min.apply(null, ys)) / 2) : 1;
    escala = Math.min(escala, 3800 / meiaLargura);
    function pos(p) { return { x: Math.round(Math.max(-4000, Math.min(4000, (p.x - cx) * escala))), y: Math.round(Math.max(-4000, Math.min(4000, (p.y - cy) * escala))) }; }

    if (equipamentos.length > LIMITE_EQUIP) {
      avisos.push("a página tem " + equipamentos.length + " equipamentos; o Grafo aceita " + LIMITE_EQUIP + " por diagrama, então entraram os " + LIMITE_EQUIP + " primeiros");
      var fora = {};
      equipamentos.slice(LIMITE_EQUIP).forEach(function (eq) { fora[eq.id] = true; });
      equipamentos = equipamentos.slice(0, LIMITE_EQUIP);
      conexoes = conexoes.filter(function (c) { return !fora[c.de] && !fora[c.para]; });
    }
    if (notas.length > LIMITE_NOTAS) { avisos.push("só as " + LIMITE_NOTAS + " primeiras notas entraram (a página tem " + notas.length + ")"); notas = notas.slice(0, LIMITE_NOTAS); }

    equipamentos.forEach(function (eq) { eq.posicao = pos(eq._centro); delete eq._centro; });
    var anotacoes = notas.map(function (n, i) {
      var p = pos(abs(n.cel));
      return { id: "drawio-" + (i + 1), texto: n.texto, x: p.x, y: p.y, cor: "#FFF3B0" };
    });
    return {
      projeto: { equipamentos: equipamentos, conexoes: conexoes, anotacoes: anotacoes },
      resumo: { equipamentos: equipamentos.length, cabos: conexoes.length, notas: anotacoes.length, grupos: Object.keys(equipamentos.reduce(function (g, e) { if (e.grupo) g[e.grupo] = 1; return g; }, {})).length },
      avisos: avisos
    };
  }

  // Lê o arquivo (texto ou bytes) e devolve uma Promise com as páginas convertidas:
  // [{ pagina, projeto, resumo, avisos }] (páginas sem nada são deixadas de fora).
  function converter(conteudo) {
    return paginas(conteudo).then(function (lista) {
      return lista.map(function (p) { var r = converterPagina(p.modelo); r.pagina = p.nome; return r; })
        .filter(function (r) { return r.projeto.equipamentos.length || r.projeto.anotacoes.length; });
    });
  }
  function ehArquivoDrawio(nome) { return /\.(drawio|xml|svg|png)$/i.test(String(nome || "")); }

  window.GrafoDrawio = { converter: converter, ehArquivoDrawio: ehArquivoDrawio, _lerXml: lerXml };
})();
