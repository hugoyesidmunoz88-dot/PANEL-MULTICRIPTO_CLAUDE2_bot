/*
 * GRAFICO INTERACTIVO DEL PANEL (solo informativo).
 * Velas de 1h / 4h / 12h por moneda, zoom y desplazamiento, soportes y resistencias cercanos,
 * y las senales del bot (entrada, stop y objetivos) dibujadas encima.
 * Usa TradingView Lightweight Charts (incluida en esta carpeta, no se descarga de ningun otro sitio).
 * Si falta la libreria o los datos, no hace nada y el panel de siempre sigue funcionando.
 */
(function () {
  "use strict";

  var LW = window.LightweightCharts;
  var EJ = /ejemplo/.test(location.hash);
  var TFS = ["1h", "4h", "12h"];
  var BARRAS = { "1h": 150, "4h": 120, "12h": 100 };           // velas visibles al abrir cada temporalidad
  var sel = { sym: null, tf: "4h", zonas: { "1h": false, "4h": true, "12h": false } };
  var mercado = null, panelDatos = null, grafico = null, serie = null, lineas = [], clave = "";

  function $(id) { return document.getElementById(id); }
  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function css(n) { return (getComputedStyle(document.documentElement).getPropertyValue(n) || "").trim() || "#888888"; }
  function nombre(sym) { return sym.replace("USDT", ""); }

  // decimales segun lo grande del precio (BTC 1 decimal, monedas de pocos dolares 4)
  function dec(p) { return p >= 1000 ? 1 : p >= 100 ? 2 : p >= 10 ? 3 : p >= 1 ? 4 : 6; }
  function fmt(n, ref) {
    var d = dec(ref == null ? n : ref);
    return Number(n).toLocaleString("es", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(n) { return (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(1).replace(".", ",") + " %"; }

  // ---------- carga de datos ----------
  function cargarMercado(cb) {
    var s = document.createElement("script");
    s.src = (EJ ? "mercado_ejemplo.js" : "mercado_panel.js") + "?t=" + Date.now();   // ?t= evita copias viejas
    s.onload = function () {
      if (window.MERCADO_PANEL && window.MERCADO_PANEL.datos) { mercado = window.MERCADO_PANEL; cb(true); } else { cb(false); }
      s.remove();
    };
    s.onerror = function () { cb(false); s.remove(); };
    document.head.appendChild(s);
  }

  // ---------- grafico ----------
  function opcionesTema() {
    return {
      layout: { background: { type: "solid", color: css("--papel") }, textColor: css("--tinta") },
      grid: { vertLines: { color: css("--linea") }, horzLines: { color: css("--linea") } },
      rightPriceScale: { borderColor: css("--linea") },
      timeScale: { borderColor: css("--linea") }
    };
  }
  function opcionesVela() {
    var g = css("--gana"), p = css("--pierde");
    return { upColor: g, downColor: p, wickUpColor: g, wickDownColor: p, borderVisible: false };
  }

  function crearGrafico() {
    var el = $("gv-grafico");
    var o = opcionesTema();
    o.width = el.clientWidth || 600;
    o.height = el.clientHeight || 420;
    o.timeScale.timeVisible = true;
    o.timeScale.secondsVisible = false;
    o.handleScroll = { vertTouchDrag: false };                      // el dedo en vertical sigue moviendo la pagina
    grafico = LW.createChart(el, o);
    serie = grafico.addCandlestickSeries(opcionesVela());
    grafico.subscribeCrosshairMove(function (p) {
      var d = p && p.time && p.seriesData ? p.seriesData.get(serie) : null;
      if (!d) { $("gv-ohlc").textContent = "Pasa el cursor (o el dedo) por una vela para ver sus precios."; return; }
      var r = d.close;
      $("gv-ohlc").textContent = "Abre " + fmt(d.open, r) + "  ·  Máx " + fmt(d.high, r) + "  ·  Mín " + fmt(d.low, r) + "  ·  Cierra " + fmt(d.close, r);
    });
    var ajustar = function () { if (grafico) { grafico.applyOptions({ width: el.clientWidth }); } };
    if (window.ResizeObserver) { new ResizeObserver(ajustar).observe(el); } else { window.addEventListener("resize", ajustar); }
  }

  function limpiarLineas() {
    lineas.forEach(function (l) { try { serie.removePriceLine(l); } catch (e) { /* ya no estaba */ } });
    lineas = [];
  }
  function linea(precio, color, ancho, estilo, titulo, etiqueta) {
    lineas.push(serie.createPriceLine({ price: precio, color: color, lineWidth: ancho, lineStyle: estilo,
                                        axisLabelVisible: !!etiqueta, title: titulo || "" }));
  }

  // busca la vela que contiene ese instante (devuelve su hora de apertura en segundos) o null
  function velaDe(velas, ms) {
    var lo = 0, hi = velas.length - 1;
    if (!velas.length || ms < velas[0][0]) { return null; }
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (velas[m][0] <= ms) { lo = m; } else { hi = m - 1; } }
    return velas[lo][0] / 1000;
  }

  function marcadores(sym, velas) {
    var g = panelDatos && panelDatos.graficos && panelDatos.graficos[sym];
    var ops = (g && g.operaciones) || [], out = [], verde = css("--gana"), rojo = css("--pierde");
    ops.forEach(function (o) {
      var largo = o.lado === "LARGO", t = velaDe(velas, o.t_abre);
      if (t != null) {
        out.push({ time: t, position: largo ? "belowBar" : "aboveBar", color: largo ? verde : rojo,
                   shape: largo ? "arrowUp" : "arrowDown", text: largo ? "Entrada largo" : "Entrada corto" });
      }
      (o.eventos || []).forEach(function (ev) {
        var te = velaDe(velas, ev.t);
        if (te != null) { out.push({ time: te, position: "inBar", color: verde, shape: "circle", text: "TP" + ev.n }); }
      });
      if (o.t_cierra) {
        var tc = velaDe(velas, o.t_cierra);
        if (tc != null) {
          out.push({ time: tc, position: "inBar", color: (o.R != null && o.R < 0) ? rojo : verde, shape: "square", text: "Salida" });
        }
      }
    });
    out.sort(function (a, b) { return a.time - b.time; });
    return out;
  }

  function pintarGrafico() {
    var m = mercado.datos[sel.sym];
    var d = m && m.tf[sel.tf];
    if (!d) { return; }
    var precio = m.precio;
    var p = dec(precio);
    serie.applyOptions({ priceFormat: { type: "price", precision: p, minMove: Math.pow(10, -p) } });
    serie.setData(d.velas.map(function (v) { return { time: v[0] / 1000, open: v[1], high: v[2], low: v[3], close: v[4] }; }));
    serie.setMarkers(marcadores(sel.sym, d.velas));

    limpiarLineas();
    var verde = css("--gana"), rojo = css("--pierde"), aviso = css("--aviso"), suave = css("--suave");
    // zonas de soporte / resistencia (dos lineas por zona: borde bajo y borde alto)
    TFS.forEach(function (tf) {
      if (!sel.zonas[tf] || !m.tf[tf]) { return; }
      m.tf[tf].zonas.forEach(function (z) {
        var color = z.tipo === "soporte" ? verde : z.tipo === "resistencia" ? rojo : aviso;
        var ancho = tf === "12h" ? 2 : 1, estilo = tf === "1h" ? 1 : 2;
        var letra = z.tipo === "soporte" ? "S" : z.tipo === "resistencia" ? "R" : "Z";
        linea(z.bajo, color, ancho, estilo, "", false);
        linea(z.alto, color, ancho, estilo, letra + " " + tf + " ·" + z.toques, false);
      });
    });
    // senales abiertas de esta moneda
    ((panelDatos && panelDatos.activas) || []).forEach(function (a) {
      if (a.moneda !== sel.sym) { return; }
      var corto = a.lado === "CORTO";
      linea(a.entrada, suave, 2, 0, "Entrada " + (corto ? "corto" : "largo"), true);
      linea(a.stop_actual != null ? a.stop_actual : a.stop, rojo, 2, 0, "Stop", true);
      var tps = (a.tps && a.tps.length) ? a.tps : [a.objetivo];
      tps.forEach(function (t, k) { linea(t, verde, 2, 2, "TP" + (k + 1) + ((a.tps_tocados || 0) > k ? " ✓" : ""), true); });
    });

    var k = sel.sym + "|" + sel.tf;
    if (k !== clave) {                                              // solo se reencuadra al cambiar de moneda o temporalidad
      clave = k;
      var n = d.velas.length;
      grafico.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - BARRAS[sel.tf]), to: n + 4 });
      grafico.priceScale("right").applyOptions({ autoScale: true });
    }
  }

  // ---------- controles y tabla ----------
  function botones(cont, items, activo, alPulsar, etiqueta) {
    cont.innerHTML = items.map(function (it) {
      var on = typeof activo === "function" ? activo(it) : it === activo;
      return '<button type="button" data-v="' + esc(it) + '" aria-pressed="' + on + '">' + esc(etiqueta ? etiqueta(it) : it) + "</button>";
    }).join("");
    Array.prototype.forEach.call(cont.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () { alPulsar(b.getAttribute("data-v")); });
    });
  }

  function pintarControles() {
    botones($("gv-tabs"), mercado.monedas, sel.sym, function (v) { sel.sym = v; render(); }, nombre);
    botones($("gv-tf"), TFS, sel.tf, function (v) {
      sel.tf = v;
      TFS.forEach(function (t) { sel.zonas[t] = (t === v); });      // al cambiar de temporalidad se muestran sus zonas
      render();
    });
    botones($("gv-zonas"), TFS, function (t) { return sel.zonas[t]; }, function (v) { sel.zonas[v] = !sel.zonas[v]; render(); },
            function (t) { return "Zonas " + t; });
  }

  function textoZonas(lista, precio, tipo) {
    var z = lista.filter(function (x) { return x.tipo === tipo; });
    if (!z.length) { return '<span class="suave">—</span>'; }
    if (tipo === "soporte") { z = z.slice().reverse(); }              // la mas cercana primero
    return z.map(function (x) {
      var dist = tipo === "soporte" ? (x.alto / precio - 1) * 100 : (x.bajo / precio - 1) * 100;
      return fmt(x.bajo, precio) + " – " + fmt(x.alto, precio) + ' <span class="suave">(' + x.toques + " toques, " + pct(dist) + ")</span>";
    }).join("<br>");
  }

  function pintarTabla() {
    var m = mercado.datos[sel.sym], f = [];
    TFS.forEach(function (tf) {
      var d = m.tf[tf];
      if (!d) { return; }
      var dentro = d.zonas.filter(function (x) { return x.tipo === "en_zona"; });
      f.push("<tr><th scope=\"row\">" + tf + "</th><td>" + textoZonas(d.zonas, m.precio, "soporte") + "</td><td>" +
             textoZonas(d.zonas, m.precio, "resistencia") + "</td><td>" +
             (dentro.length ? "El precio está dentro de una zona (" + fmt(dentro[0].bajo, m.precio) + " – " + fmt(dentro[0].alto, m.precio) + ")" : "—") + "</td></tr>");
    });
    $("gv-tabla").innerHTML = '<div class="gv-scroll"><table class="gv-tabla"><thead><tr><th>Temporalidad</th><th>Soportes cercanos</th><th>Resistencias cercanas</th><th>Precio</th></tr></thead><tbody>' +
      f.join("") + "</tbody></table></div>";
  }

  function pintarNota() {
    var t = mercado.actualizado_utc ? new Date(mercado.actualizado_utc) : null;
    var hora = t && !isNaN(t) ? t.toISOString().slice(11, 16) + " UTC del " + t.toISOString().slice(0, 10) : "—";
    $("gv-nota").textContent = "Precio de " + nombre(sel.sym) + ": " + fmt(mercado.datos[sel.sym].precio) + " · velas y zonas actualizadas a las " + hora + ". Las horas del gráfico son UTC.";
  }

  function render() {
    if (!mercado || !mercado.datos[sel.sym]) { return; }
    pintarControles();
    pintarGrafico();
    pintarTabla();
    pintarNota();
  }

  // ---------- entrada desde el panel ----------
  function mostrar(si) {
    $("grafico-vivo").style.display = si ? "" : "none";
    var viejo = $("grafico-viejo");
    if (viejo) { viejo.style.display = si ? "none" : ""; }          // el grafico antiguo queda como respaldo
  }

  // el grafico solo se crea y se dibuja cuando su pestaña esta a la vista (oculto no tiene ancho)
  function visible() {
    var el = $("gv-grafico"), pan = el && el.closest ? el.closest('[role="tabpanel"]') : null;
    return !pan || !pan.hidden;
  }

  function elegirMoneda(datos) {
    if (!sel.sym || !mercado.datos[sel.sym]) {
      var act = ((datos && datos.activas) || []).filter(function (a) { return mercado.datos[a.moneda]; })[0];
      sel.sym = act ? act.moneda : mercado.monedas[0];
    }
  }

  function actualizar(datos) {
    panelDatos = datos;
    if (!LW || !$("grafico-vivo")) { return; }
    cargarMercado(function (ok) {
      if (!ok && !mercado) { mostrar(false); return; }
      mostrar(true);
      elegirMoneda(datos);
      if (!visible()) { return; }                    // se dibujara al abrir la pestaña (alMostrar)
      if (!grafico) { crearGrafico(); }
      render();
    });
  }

  // se llama al abrir la pestaña del grafico
  function alMostrar() {
    if (!LW || !mercado) { return; }
    elegirMoneda(panelDatos);
    if (!grafico) { crearGrafico(); } else { grafico.applyOptions({ width: $("gv-grafico").clientWidth }); }
    clave = "";                                      // vuelve a encuadrar las velas
    render();
  }

  // cambio de tema claro/oscuro: se repintan los colores del grafico
  function tema() {
    if (!grafico) { return; }
    grafico.applyOptions(opcionesTema());
    serie.applyOptions(opcionesVela());
    if (mercado) { pintarGrafico(); }
  }

  window.PanelGrafico = { actualizar: actualizar, alMostrar: alMostrar, tema: tema };
})();
