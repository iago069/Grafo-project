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
// - ícone sem texto com uma caixa de texto encostada (nome / modelo / IP / máscara /
//   gateway) → equipamento com esses dados; caixinha com nome de porta encostada no
//   ícone, ligada por um cabo → porta daquele equipamento (cabo de porta a porta);
// - texto solto longe dos equipamentos → anotação (nota amarela); texto de porta perto
//   da ponta de um cabo vira a porta dele em vez de nota;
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
    if (!t || t.length > 30 || RE_IP.test(t) || /^\d+(?:[.,]\d+)?\s*[gmtk](?:bps|b)?$/i.test(t)) return false;
    // "sfp+1/1", "qsfp+27", "QSFP28-100GE-1/29", "SFP+10GE-1/1": o "+" e prefixos longos também.
    return RE_PORTA.test(t.replace(/\+/g, "")) || /^[a-z][\w+.-]{0,24}\d\s*[\/:]\s*\d+(?:\s*[\/:]\s*\d+){0,2}$/i.test(t);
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
    { tipo: "Retificador", icone: "RETIFICADOR.png", re: /retificador|\brps\d*\b|\bxps\b|\bfonte dc\b/ },
    { tipo: "Volt POP Protect", icone: "VOLT.png", re: /\bvolt\b|pop ?protect/ },
    { tipo: "Bateria", icone: "BATERIA.png", re: /bateria|battery/ },
    { tipo: "Ar condicionado", icone: "AR.png", re: /ar[- ]condicionado|\bhvac\b|climatiz/ },
    { tipo: "NVR", icone: "NVR.png", re: /\bnvr\b|\bdvr\b/ },
    { tipo: "Câmera", icone: "CAMERA.png", re: /c[aâ]mera|\bcam\s?\d*\b|\bcftv\b|\bipc\b/ },
    { tipo: "Controle de acesso", icone: "CONTROLE-ACESSO.png", re: /controle de acesso|\bcontrolid\b|biometria/ },
    { tipo: "Switch POE", icone: "SWITCH-POE.png", re: /switch ?poe|\bsw ?poe\b/ },
    { tipo: "POE", icone: "POE.png", re: /\bpoe\b|injetor/ },
    { tipo: "Conversor de fibra", icone: "CONVERSOR-FIBRA.png", re: /conversor de fibra/ },
    { tipo: "Splitter", icone: "DEMUX.png", re: /splitter/ },
    { tipo: "CTO", icone: "CX.png", re: /\bcto\b|\bcx\b|caixa de atendimento/ },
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
    rotulo = rotulo.toLowerCase().replace(/_/g, " ");
    var porTexto = TIPOS.find(function (t) { return t.re.test(rotulo); });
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
    function ehIcone(c) { return !!(c.estilo.image || (c.estilo.shape && /mxgraph\./.test(c.estilo.shape))); }
    // Moldura em volta de um ícone: o ícone de dentro ocupa boa parte dela (um chassi
    // com iconezinhos de porta dentro não conta).
    function contemIcone(c) {
      var b = caixa(c), area = c.geo.w * c.geo.h;
      return vertices.some(function (o) {
        if (o === c || !ehIcone(o) || o.geo.w * o.geo.h < 0.2 * area) return false;
        var p = centro(o);
        return p.x > b.x1 && p.x < b.x2 && p.y > b.y1 && p.y < b.y2;
      });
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
      // Caixinha com nome de porta (mesmo com borda e cabo ligado nela) não é equipamento.
      else if (pareceporta(nomeTxt) && !e.image && !(e.shape && /mxgraph\./.test(e.shape)) && Math.min(c.geo.w, c.geo.h) <= 32 && Math.max(c.geo.w, c.geo.h) <= 100) r = "texto";
      else if (!nomeTxt && !ligados[c.id] && !e.image && !(e.shape && /mxgraph\./.test(e.shape))) r = "nada";
      else if (!ligados[c.id] && !e.image && !(e.shape && /mxgraph\./.test(e.shape)) && (linhas(c.valor).length > 3 || nomeTxt.length > 60)) r = "texto";
      // Moldura sem texto em volta de um ícone (o cabo às vezes liga nela): é o ícone.
      else if (!nomeTxt && !e.image && !(e.shape && /mxgraph\./.test(e.shape)) && contemIcone(c)) r = "nada";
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
    // Jeito comum de desenhar no draw.io: o ícone sem texto e, encostadas nele, uma
    // caixa de texto com nome / modelo / IP / máscara / gateway e caixinhas com o nome
    // das portas (o cabo liga porta a porta). Cada texto vai para o equipamento mais
    // perto (pela borda), desde que esteja encostado nele.
    var eqCels = vertices.filter(function (c) { return tipoCel[c.id] === "equipamento"; });
    function folga(a, b) {
      var A = caixa(a), B = caixa(b);
      return Math.hypot(Math.max(0, A.x1 - B.x2, B.x1 - A.x2), Math.max(0, A.y1 - B.y2, B.y1 - A.y2));
    }
    function donoDe(c, fator) {
      var melhor = null, dMin = Infinity;
      eqCels.forEach(function (e) {
        if (e === c) return;
        var d = folga(c, e), limite = Math.max(40, fator * Math.max(e.geo.w, e.geo.h));
        if (d <= limite && d < dMin) { dMin = d; melhor = e; }
      });
      return melhor;
    }
    // Título do desenho (fonte enorme ou texto comprido) continua nota. Nome em fonte
    // grande encostado no ícone ("VOLT", "OLT HUAWEI...") é nome: a distância decide.
    function ehTitulo(c) {
      var fonte = Math.max(numero(c.estilo.fontSize, 12), numero((/font-size:\s*(\d+)/i.exec(c.valor || "") || [])[1], 0));
      return fonte >= 28 || texto(c.valor).length > 150;
    }
    // Cada ícone recebe no máximo uma caixa com nome (as só de IP/máscara/gateway podem
    // ser várias): com dois ícones colados, o nome vai para o mais perto ainda livre.
    // Rótulo de enlace solto perto da linha ("100G", "20KM", "VLAN 1706 / enlace
    // 172.20.7.92/30 / area 0.0.0.46", ".94"): é do cabo, não nome de equipamento.
    var RE_MEDIDA = /^\d+(?:[.,]\d+)?\s*(?:[gmt](?:bps|b|bit\/s)?|km)$/i;
    function ehMedida(c) {
      var t = texto(c.valor);
      return RE_MEDIDA.test(t) || /^vlans?\b/i.test(t) || /^\.\d{1,3}$/.test(t) || /^(enlace|[aá]rea)\b/i.test(t);
    }
    var fichasDe = {}, textoUsado = {}, temNome = {}, pares = [];
    function soDados(c) {
      return linhas(c.valor).every(function (l) {
        return RE_IP.test(l) || /^(ip|host|gw|gateway|mask|netmask|m[aá]scara)\s*[:=]/i.test(l) || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(l);
      });
    }
    vertices.forEach(function (c) {
      if (tipoCel[c.id] !== "texto" || pareceporta(texto(c.valor)) || ehTitulo(c) || ehMedida(c) || c.estilo.grafoNota) return;
      eqCels.forEach(function (e) {
        var d = folga(c, e);
        // Equipamento que já tem nome no próprio texto só ganha caixa de dados (IP).
        if (d <= Math.max(40, 0.6 * Math.max(e.geo.w, e.geo.h)) && !(texto(e.valor) && !soDados(c))) pares.push({ texto: c, eq: e, d: d });
      });
    });
    function juntar(p) {
      (fichasDe[p.eq.id] = fichasDe[p.eq.id] || []).push(p.texto);
      textoUsado[p.texto.id] = true;
    }
    pares.sort(function (a, b) { return a.d - b.d; });
    pares.forEach(function (p) {
      if (textoUsado[p.texto.id]) return;
      var nomeia = !soDados(p.texto);
      if (nomeia && temNome[p.eq.id]) return;
      if (nomeia) temNome[p.eq.id] = true;
      juntar(p);
    });
    // Sem ícone livre por perto: complementa o mais perto (modelo, descrição...).
    pares.forEach(function (p) { if (!textoUsado[p.texto.id]) juntar(p); });

    var RE_MASCARA = /^(?:255|254|252|248|240|224|192|128|0)(?:\.(?:255|254|252|248|240|224|192|128|0)){3}$/;
    vertices.filter(function (c) { return tipoCel[c.id] === "equipamento"; }).forEach(function (c) {
      var ls = linhas(c.valor), ex = c.extras, ip = "", mascara = "", gateway = "", modelo = "", nome = "", resto = [];
      // Caixas encostadas: de cima para baixo (o nome costuma vir em cima).
      (fichasDe[c.id] || []).sort(function (a, b) { return abs(a).y - abs(b).y || abs(a).x - abs(b).x; })
        .forEach(function (f) { ls = ls.concat(linhas(f.valor)); });
      ls.forEach(function (l) {
        var kv = /^(ip|host|endere[cç]o|modelo|model|tipo|type|grupo|group|gw|gateway|mask|netmask|m[aá]scara|vlan|serial|s\/n|mac|local)\s*[:=]\s*(.+)$/i.exec(l);
        if (kv) {
          var k = kv[1].toLowerCase(), v = kv[2].trim();
          if (k === "ip" || k === "host" || /^endere/.test(k)) { var mi = RE_IP.exec(v); if (mi) { ip = ip || mi[1]; mascara = mascara || (mi[2] || ""); } return; }
          if (k === "gw" || k === "gateway") { var mg = RE_IP.exec(v); if (mg) gateway = gateway || mg[1]; return; }
          if (k === "mask" || k === "netmask" || /^m[aá]scara$/.test(k)) { if (RE_MASCARA.test(v) || /^\/?\d{1,2}$/.test(v)) mascara = v; return; }
          if (k === "modelo" || k === "model") { modelo = modelo || v; return; }
          if (k === "tipo" || k === "type") { ex = Object.assign({ tipo: v }, ex); return; }
          if (k === "grupo" || k === "group") { ex = Object.assign({ grupo: v }, ex); return; }
          resto.push(l); return;
        }
        if (RE_MASCARA.test(l)) { mascara = l; return; }
        var m = RE_IP.exec(l);
        if (m && !ip && l.replace(m[0], "").replace(/[^a-z0-9]/gi, "").length <= 3) { ip = m[1]; mascara = mascara || m[2] || ""; return; }
        if (!nome) nome = l; else resto.push(l);
      });
      if (ex.ip && !ip) { var mi2 = RE_IP.exec(ex.ip); if (mi2) { ip = mi2[1]; mascara = mi2[2] || ""; } }
      if (ex.gateway && !gateway) { var mg2 = RE_IP.exec(ex.gateway); if (mg2) gateway = mg2[1]; }
      if (ex.mascara && !mascara) mascara = String(ex.mascara);
      // Exportado pelo Grafo: o nome inteiro vai no atributo (o rótulo pode quebrar no "|").
      if (ex.nome && ex.grafo) { resto = resto.filter(function (l) { return String(ex.nome).indexOf(l) < 0; }); nome = String(ex.nome); }
      nome = (nome || ex.nome || ex.name || ip || "").slice(0, 60);
      modelo = (modelo || ex.modelo || ex.model || resto.join(" · ")).slice(0, 60);
      var t = tipoDe(nome + " " + modelo, c.estilo, ex);
      nome = nome || t.tipo;
      var eq = { id: idDe(nome), nome: nome, tipo: t.tipo, modelo: modelo, grupo: String(ex.grupo || grupoDe(c)).slice(0, 40),
        status: "ativo", ip: ip, icone: t.icone, imagem: "", corFonte: "#16323D", deslocamento: { x: 0, y: 0 } };
      if (mascara) eq.mascara = mascara;
      if (gateway) eq.gateway = gateway;
      if (ex.municipio) eq.municipio = String(ex.municipio).slice(0, 80);
      eq._centro = centro(c);
      eqPorCel[c.id] = eq;
      equipamentos.push(eq);
    });

    // Ponta de um cabo → { eq, porta }. Ligado numa porta (filha), o equipamento é o pai.
    var portaUsada = {};
    function equipamentoDaCelula(id) {
      for (var c = porId[id]; c; c = porId[c.pai]) {
        if (eqPorCel[c.id]) return { eq: eqPorCel[c.id], porta: c.id !== id ? texto(porId[id].valor) : "" };
      }
      // Caixinha de porta (ou forma qualquer) solta, encostada num equipamento.
      var cel = porId[id];
      if (cel && cel.vertice && cel.geo && (tipoCel[cel.id] === "texto" || tipoCel[cel.id] === "nada")) {
        var dono = donoDe(cel, 1);
        if (dono && eqPorCel[dono.id]) {
          portaUsada[cel.id] = true;
          var t = texto(cel.valor);
          return { eq: eqPorCel[dono.id], porta: pareceporta(t) ? t : "" };
        }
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
        // Porta em caixinha (borda no rótulo) vale perto de qualquer ponta; sem caixinha, só bem na ponta.
        var x = r.geo ? r.geo.x : 0, limiar = r.estilo && r.estilo.labelBorderColor && r.estilo.labelBorderColor !== "none" ? 0.05 : 0.45;
        if (x <= -limiar && !saida && pareceporta(t)) saida = t;
        else if (x >= limiar && !chegada && pareceporta(t)) chegada = t;
        else meio.push(t);
      });
      // Texto solto com cara de porta perto de uma das pontas.
      var po = o.eq._centro, pd = d.eq._centro;
      var pS = a.geo && a.geo.sourcePoint && !a.origem ? pontoAbs(a, a.geo.sourcePoint) : null;
      var pT = a.geo && a.geo.targetPoint && !a.destino ? pontoAbs(a, a.geo.targetPoint) : null;
      function portaPerto(alvo, outro) {
        var melhor = null, dMin = Infinity;
        textosDePorta.forEach(function (tp) {
          if (tp.usado || portaUsada[tp.cel.id]) return;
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
      var redeVlan = "", mrv = /\brede\s*:?\s*(\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?)/i.exec(descricao);
      if (mrv) { redeVlan = mrv[1]; descricao = descricao.replace(mrv[0], ""); }
      var distanciaKm = null, mk = /\b(\d+(?:[.,]\d+)?)\s*km\b/i.exec(descricao);
      if (mk && parseFloat(mk[1].replace(",", ".")) <= 200) { distanciaKm = parseFloat(mk[1].replace(",", ".")); descricao = descricao.replace(mk[0], ""); }
      descricao = descricao.replace(/\s*·\s*(·\s*)*/g, " · ").replace(/^[\s·\-–|,]+|[\s·\-–|,]+$/g, "").trim();
      var e = a.estilo;
      var largura = numero(e.strokeWidth, 1);
      var c = { de: o.eq.id, para: d.eq.id, saida: saida.slice(0, 30), chegada: chegada.slice(0, 30), tipo: descricao.slice(0, 40),
        potencia: potencia, grossura: Math.max(2, Math.min(10, Math.round(largura * 1.5))),
        estilo: e.dashed === "1" ? (/^\s*1\s+\d/.test(e.dashPattern || "") ? "dotted" : "dashed") : "solid" };
      var cor = corHex(e.strokeColor);
      if (cor && cor !== "#000000") c.cor = cor;
      if (vlan) c.vlan = vlan;
      if (redeVlan) c.redeVlan = redeVlan;
      if (distanciaKm != null) c.distanciaKm = distanciaKm;
      // Trajeto da linha (pontas e curvas) para achar os rótulos soltos perto dela.
      var curvas = (a.geo && a.geo.pontos || []).map(function (p) { return pontoAbs(a, p); });
      var ini = pS || po, fim = pT || pd;
      c._trilhas = [[ini].concat(curvas, [fim])];
      // Linha ortogonal sem dobras guardadas: o draw.io desenha em "L" (ou "Z").
      if (!curvas.length) {
        var mx = (ini.x + fim.x) / 2, my = (ini.y + fim.y) / 2;
        c._trilhas.push([ini, { x: fim.x, y: ini.y }, fim], [ini, { x: ini.x, y: fim.y }, fim],
          [ini, { x: mx, y: ini.y }, { x: mx, y: fim.y }, fim], [ini, { x: ini.x, y: my }, { x: fim.x, y: my }, fim]);
      }
      conexoes.push(c);
    });
    if (semPonta) avisos.push(semPonta + (semPonta === 1 ? " linha sem equipamento numa das pontas ficou de fora" : " linhas sem equipamento numa das pontas ficaram de fora"));

    // Rótulo de enlace solto perto de um cabo vai para os campos dele: capacidade,
    // distância (km), VLAN e rede da VLAN; o resto (área OSPF...) completa o tipo.
    // O final do IP de cada ponta (".94") só enfeita o desenho: sai sem virar nota.
    function distSegmento(p, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
      var t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
      return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    }
    vertices.forEach(function (c) {
      if (tipoCel[c.id] !== "texto" || !ehMedida(c)) return;
      var p = centro(c), melhor = null, dMin = Math.max(80, Math.hypot(c.geo.w, c.geo.h) / 2 + 20);
      conexoes.forEach(function (cx) {
        cx._trilhas.forEach(function (trilha) {
          for (var i = 1; i < trilha.length; i++) {
            var d = distSegmento(p, trilha[i - 1], trilha[i]);
            if (d < dMin) { dMin = d; melhor = cx; }
          }
        });
      });
      if (!melhor) return;
      var bruto = texto(c.valor), t = bruto.replace(/\s+/g, "").toUpperCase();
      if (/^\.\d{1,3}$/.test(bruto)) { textoUsado[c.id] = true; return; }
      if (RE_MEDIDA.test(bruto)) {
        if (/KM$/.test(t)) {
          var km = parseFloat(t.replace(",", "."));
          if (melhor.distanciaKm == null && km >= 0 && km <= 200) melhor.distanciaKm = km;
        } else if (!melhor.potencia) melhor.potencia = t.replace(/(BPS|B|BIT\/S)$/, "").replace(",", ".");
        textoUsado[c.id] = true;
        return;
      }
      var resto = [], ls = linhas(c.valor);
      if (ls.length > 1 && /^vlans?$/i.test(ls[0])) ls = [ls[0] + " " + ls[1]].concat(ls.slice(2)); // "VLAN" / "212,980"
      ls.forEach(function (l) {
        var mv = /^vlans?\s*[:#-]?\s*([\d][\d,\s\/-]*)$/i.exec(l);
        // Mesmo rótulo repetido ao longo do cabo: já está nele.
        if (mv && (!melhor.vlan || melhor.vlan === mv[1].replace(/\s+/g, ""))) { melhor.vlan = mv[1].replace(/\s+/g, "").slice(0, 30); return; }
        // IP grudado no texto ("enlace TPR_STJ172.20.7.92/30"): sem exigir separação.
        var mr = /(\d{1,3}(?:\.\d{1,3}){3})(\/\d{1,2})?/.exec(l);
        if (mr && !melhor.redeVlan) { melhor.redeVlan = mr[1] + (mr[2] || ""); l = l.replace(mr[0], "").trim(); }
        if (l) resto.push(l);
      });
      if (resto.length && !melhor.tipo) melhor.tipo = resto.join(" · ").slice(0, 40);
      textoUsado[c.id] = true;
    });
    conexoes.forEach(function (cx) { delete cx._trilhas; });

    // Notas: textos soltos que não viraram nome, dado nem porta de equipamento. Nome
    // de porta encostado num equipamento sem cabo é só a etiqueta da porta: fica fora.
    var notas = vertices.filter(function (c) { return classificar(c) === "texto" && !textoUsado[c.id] && !portaUsada[c.id]; })
      .filter(function (c) { return !textosDePorta.some(function (tp) { return tp.cel === c && tp.usado; }); })
      .filter(function (c) { return !(pareceporta(texto(c.valor)) && donoDe(c, 1)); })
      .map(function (c) { return { cel: c, texto: linhas(c.valor).join("\n").slice(0, 500) }; });

    // Porta grudada no nome ("POP-X_DISTR-2_MGMT", "RB-BORDA_ether1"): o equipamento fica
    // só com o nome e a porta vai para a ponta do cabo. Se já existe o equipamento com o
    // nome sem a porta, é o mesmo: os cabos passam para ele, saindo daquela porta.
    var E = window.GrafoEsquema;
    if (E && E.separarPortaDoNome) {
      var porNome = {};
      equipamentos.forEach(function (eq) { porNome[String(eq.nome).toLowerCase()] = eq; });
      var juntados = {};
      equipamentos.forEach(function (eq) {
        var s = E.separarPortaDoNome(eq.nome);
        if (!s.porta) return;
        var dono = porNome[s.nome.toLowerCase()];
        var alvo = dono && dono !== eq ? dono : eq;
        var meus = conexoes.filter(function (c) { return c.de === eq.id || c.para === eq.id; });
        // Mais de um cabo sem porta naquela ponta: a porta do nome vale para todos? Não dá
        // para saber — só preenche quando é um cabo (o caso da gerência).
        var semPorta = meus.filter(function (c) { return c.de === eq.id ? !c.saida : !c.chegada; });
        meus.forEach(function (c) {
          if (semPorta.length === 1 && semPorta[0] === c) { if (c.de === eq.id) c.saida = s.porta; else c.chegada = s.porta; }
          if (c.de === eq.id) c.de = alvo.id;
          if (c.para === eq.id) c.para = alvo.id;
        });
        if (alvo !== eq) {
          juntados[eq.id] = true;
          ["ip", "mascara", "gateway", "modelo", "grupo"].forEach(function (k) { if (!alvo[k] && eq[k]) alvo[k] = eq[k]; });
        } else {
          eq.nome = s.nome;
          porNome[s.nome.toLowerCase()] = eq;
        }
      });
      if (Object.keys(juntados).length) {
        equipamentos = equipamentos.filter(function (eq) { return !juntados[eq.id]; });
        conexoes = conexoes.filter(function (c) { return c.de !== c.para; });
      }
    }

    // Escala: o draw.io desenha ícones pequenos; o Grafo, cartões maiores. Afasta os
    // equipamentos (ou aproxima, se o desenho for espaçado demais) até a distância típica
    // entre vizinhos dar uns 230 px: o diagrama abre num zoom em que os nomes dão para ler.
    var escala = 1;
    if (equipamentos.length > 1) {
      var dists = equipamentos.map(function (a) {
        return equipamentos.reduce(function (m, b) { return a === b ? m : Math.min(m, Math.hypot(a._centro.x - b._centro.x, a._centro.y - b._centro.y)); }, Infinity);
      }).sort(function (x, y) { return x - y; });
      // Pelos mais próximos (um quarto dos vizinhos): são eles que encostariam.
      var perto = dists[Math.floor(dists.length / 4)];
      if (perto > 0 && isFinite(perto)) escala = Math.max(0.45, Math.min(6, 230 / perto));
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
    // Não parece diagrama de rede: desenho de rack / painel frontal / legenda — muitas
    // peças e quase nenhum cabo entre elas, ou um monte de textos soltos e nenhum cabo.
    // (Nos diagramas de rede reais há sempre bem mais cabos que isso.)
    var nEq = equipamentos.length, nCabos = conexoes.length, nNotas = anotacoes.length, naoRede = "";
    if (nEq >= 8 && nCabos < nEq * 0.15) naoRede = nEq + " peças e " + (nCabos ? "só " + nCabos + (nCabos === 1 ? " cabo" : " cabos") : "nenhum cabo") + " entre elas";
    else if (nNotas >= 20 && nCabos <= 2 && nNotas > 3 * nEq) naoRede = nNotas + " textos soltos e " + (nCabos ? "só " + nCabos + " cabos" : "nenhum cabo");
    return {
      naoRede: naoRede,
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
