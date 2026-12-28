import { StrictMode, useState, useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  "https://aauifejcgrmkobemhkbx.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFhdWlmZWpjZ3Jta29iZW1oa2J4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU2MDAyMzAsImV4cCI6MjA5MTE3NjIzMH0.Ehhj2YK11CkzefbuZQt2vGfcExj8Q5NUdBBmikO9Llg"
);

const C = { bg:"#0d0d0d", card:"#161616", border:"#252525", accent:"#f97316", text:"#f0f0f0", muted:"#8a8a8a",
  success:"#22c55e", danger:"#ef4444", warn:"#eab308", info:"#60a5fa", input:"#1f1f1f" };
const gid = () => Math.random().toString(36).slice(2, 11);
const fmt = n => `$${Number(n||0).toLocaleString("es-AR")}`;
const norm = t => (t||"").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim();
const fechaLocal = (d=new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const lunesDe = (d=new Date()) => { const x = new Date(d); x.setHours(12,0,0,0); const dow = (x.getDay()+6)%7; x.setDate(x.getDate()-dow); return fechaLocal(x); };
const fmtSemana = s => { const [y,m,d] = s.split("-"); return `${d}/${m}`; };
const DIAS = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const DIAS_CORTO = ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"];
const ORDEN_DIAS = [1,2,3,4,5,6,0];
const RUBROS = ["Carne","Verdura","Mercadería","Condimentos","Bebidas","Herramientas","Librería","Otros"];
const rubroDe = c => { const x = norm(c);
  if (/carne|pollo|fiambre|pescado|cerdo/.test(x)) return "Carne";
  if (/verdura|fruta/.test(x)) return "Verdura";
  if (/condiment|especia/.test(x)) return "Condimentos";
  if (/bebida|hielo|gaseosa|cerveza/.test(x)) return "Bebidas";
  if (/herramient|ferreter/.test(x)) return "Herramientas";
  if (/librer|papeler/.test(x)) return "Librería";
  if (/mercader|panader|insumo|almacen/.test(x)) return "Mercadería";
  return "Otros"; };

// ── Guardado local + bandeja de salida (todo funciona sin internet y se envía solo al volver la señal) ──
const lsGet = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def; } catch { return def; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const OUT = "compras_outbox", ITEMS = "compras_items", ARTS = "compras_arts", PROVS = "compras_provs", VIS = "compras_vis";
let flushing = false;
const flush = async () => {
  if (flushing) return; flushing = true;
  try {
    const box = lsGet(OUT, []); if (!box.length) return;
    const resto = []; let corte = false;
    for (const op of box) {
      if (corte) { resto.push(op); continue; }
      try {
        const r = op.op === "insert" ? await supabase.from(op.tabla).insert(op.datos)
          : op.op === "delete" ? await supabase.from(op.tabla).delete().eq("id", op.id)
          : await supabase.from(op.tabla).update(op.datos).eq("id", op.id);
        if (r.error) {
          if (r.error.code === "23505") continue;
          if (/fetch|network|load failed/i.test(r.error.message||"")) { corte = true; resto.push(op); }
          else { op.n = (op.n||0)+1; if (op.n < 30) resto.push(op); }
        }
      } catch { corte = true; resto.push(op); }
    }
    const enviados = new Set(box.map(o => o.q));
    lsSet(OUT, [...resto, ...lsGet(OUT, []).filter(o => !enviados.has(o.q))]);
  } finally { flushing = false; window.dispatchEvent(new Event("outbox")); }
};
const enviar = (tabla, op, id, datos) => {
  const q = gid();
  lsSet(OUT, [...lsGet(OUT, []), { q, tabla, op, id, datos }]);
  if (tabla === "lista_compras") {
    // guarda el cambio también en la copia local, así no "reaparece" cuando termina de enviarse
    const base = lsGet(ITEMS, []);
    lsSet(ITEMS, op === "insert" ? (base.some(r => r.id === datos.id) ? base : [datos, ...base])
      : op === "delete" ? base.filter(r => r.id !== id)
      : base.map(r => r.id === id ? { ...r, ...datos } : r));
  }
  window.dispatchEvent(new Event("outbox"));
  flush();
};
const aplicarOutbox = filas => {
  let out = [...filas];
  for (const o of lsGet(OUT, []).filter(x => x.tabla === "lista_compras")) {
    if (o.op === "insert") { if (!out.some(r => r.id === o.datos.id)) out.unshift(o.datos); }
    else if (o.op === "delete") out = out.filter(r => r.id !== o.id);
    else out = out.map(r => r.id === o.id ? { ...r, ...o.datos } : r);
  }
  return out;
};

const S = {
  page: { minHeight:"100dvh", background:C.bg, color:C.text, fontFamily:"system-ui,sans-serif", fontSize:15,
    paddingTop:"env(safe-area-inset-top,0px)", paddingBottom:"calc(env(safe-area-inset-bottom,0px) + 24px)" },
  input: { width:"100%", padding:"13px 14px", borderRadius:10, border:`1px solid ${C.border}`, background:C.input,
    color:C.text, fontSize:16, outline:"none", boxSizing:"border-box" },
  btn: (bg=C.accent, extra={}) => ({ padding:"11px 14px", borderRadius:10, border:"none", background:bg, color:"#fff",
    fontWeight:800, fontSize:14, cursor:"pointer", ...extra }),
  chip: (on, col=C.accent) => ({ padding:"6px 11px", borderRadius:999, border:`1px solid ${on?col:C.border}`,
    background:on?col+"22":"transparent", color:on?col:C.muted, fontSize:12, fontWeight:700, cursor:"pointer" }),
};

function useOnline() {
  const [on, setOn] = useState(navigator.onLine); const [n, setN] = useState(lsGet(OUT, []).length);
  useEffect(() => {
    const u = () => { setOn(navigator.onLine); setN(lsGet(OUT, []).length); };
    ["online","offline","outbox"].forEach(e => window.addEventListener(e, u));
    const iv = setInterval(u, 4000);
    return () => { ["online","offline","outbox"].forEach(e => window.removeEventListener(e, u)); clearInterval(iv); };
  }, []);
  return { on, n };
}

function App() {
  const [items, setItems] = useState(() => aplicarOutbox(lsGet(ITEMS, [])));
  const [arts, setArts] = useState(() => lsGet(ARTS, []));
  const [provs, setProvs] = useState(() => lsGet(PROVS, []));
  const [vis, setVis] = useState(() => lsGet(VIS, []));
  const [tab, setTab] = useState("agregar");
  const [texto, setTexto] = useState(""); const [prov, setProv] = useState(""); const [consultar, setConsultar] = useState(false);
  const [rubro, setRubro] = useState(""); const [vista, setVista] = useState("rubro"); const [vistaProv, setVistaProv] = useState("");
  const [art, setArt] = useState(null);
  const [edit, setEdit] = useState(null); const [pagando, setPagando] = useState(null); const [precioIn, setPrecioIn] = useState("");
  const [cotizando, setCotizando] = useState(null);
  const [busq, setBusq] = useState(""); const [sel, setSel] = useState(null); const [selRubro, setSelRubro] = useState("Otros");
  const [selProv, setSelProv] = useState(""); const [selCant, setSelCant] = useState(""); const [selUni, setSelUni] = useState("unidades"); const [filtroRubro, setFiltroRubro] = useState("");
  const [filtroPend, setFiltroPend] = useState(""); const [aviso, setAviso] = useState(""); const [busqProv, setBusqProv] = useState(""); const [provAct, setProvAct] = useState(""); const [cantComp, setCantComp] = useState(""); const [nuevoLugar, setNuevoLugar] = useState(""); const [filtroProvPend, setFiltroProvPend] = useState(""); const [desde, setDesde] = useState(""); const [hasta, setHasta] = useState("");
  const [busca, setBusca] = useState(""); const [abiertas, setAbiertas] = useState({});
  const inputRef = useRef();
  const red = useOnline();
  const semanaActual = lunesDe();

  const cargar = async () => {
    try {
      const r = await supabase.from("lista_compras").select("*").order("creado", { ascending:false });
      if (r.data) { lsSet(ITEMS, r.data); setItems(aplicarOutbox(r.data)); }
    } catch {}
  };
  useEffect(() => {
    flush().then(cargar);
    (async () => {
      try {
        const a = await supabase.from("articulos_compras").select("id,nombre,categoria,ultimo_precio").order("nombre");
        if (a.data) { setArts(a.data); lsSet(ARTS, a.data); }
        const p = await supabase.from("proveedores").select("nombre").order("nombre");
        if (p.data) { const vistos = new Set(); const u = []; for (const x of p.data) { const k = norm(x.nombre); if (k && !vistos.has(k)) { vistos.add(k); u.push(x.nombre.trim()); } } setProvs(u); lsSet(PROVS, u); }
        const v = await supabase.from("proveedores_visitas").select("id,proveedor_nombre,dias_visita,hora_visita,activo");
        if (v.data) { setVis(v.data); lsSet(VIS, v.data); }
      } catch {}
    })();
    const rec = () => { flush().then(cargar); };
    const iv = setInterval(() => { if (navigator.onLine) rec(); }, 30000);
    const lo = () => setItems(prev => aplicarOutbox(lsGet(ITEMS, prev)));
    window.addEventListener("online", rec); window.addEventListener("outbox", lo);
    return () => { clearInterval(iv); window.removeEventListener("online", rec); window.removeEventListener("outbox", lo); };
  }, []); // eslint-disable-line

  const guardarLocal = nuevos => { setItems(nuevos); };
  const agregar = () => {
    const t = texto.trim(); if (!t) return;
    const reg = { id: gid(), texto: art ? art.nombre : t, cantidad: null, proveedor: prov || null, articulo_id: art ? art.id : null,
      consultar_precio: consultar, estado: "pendiente", precio: null, nota: null, semana: semanaActual, categoria: rubro || (art ? rubroDe(art.categoria) : "Otros"),
      creado: new Date().toISOString(), comprado_at: null };
    enviar("lista_compras", "insert", reg.id, reg);
    setTexto(""); setArt(null); setConsultar(false);
    inputRef.current?.focus();
  };
  const elegir = a => { setSel(a); setSelRubro(a.categoria ? rubroDe(a.categoria) : (filtroRubro || "Otros")); setSelProv(provAct); setSelCant(""); setSelUni("unidades"); };
  const agregarSel = () => {
    if (!sel) return;
    let artId = sel.id || null;
    if (!artId) { // artículo nuevo: queda guardado en el catálogo para la próxima
      artId = "lc_" + gid();
      const na = { id: artId, nombre: sel.nombre, categoria: selRubro || "Otros", ultimo_precio: 0 };
      setArts(prev => { const o = [...prev, na].sort((a, b) => a.nombre.localeCompare(b.nombre)); lsSet(ARTS, o); return o; });
      enviar("articulos_compras", "insert", artId, na);
    }
    const reg = { id: gid(), texto: sel.nombre, cantidad: selCant.trim() ? `${selCant.trim()} ${selUni}` : null, proveedor: selProv || null, articulo_id: artId,
      consultar_precio:false, estado:"pendiente", precio:null, nota:null, semana: semanaActual, categoria: selRubro || "Otros",
      creado: new Date().toISOString(), comprado_at: null };
    enviar("lista_compras", "insert", reg.id, reg);
    setAviso("✔ Agregado: " + sel.nombre); setTimeout(() => setAviso(""), 2500);
    setSel(null); setBusq("");
  };
  const [borrandoArt, setBorrandoArt] = useState(null);
  const quitarArt = id => { setArts(prev => { const o = prev.filter(a => a.id !== id); lsSet(ARTS, o); return o; }); enviar("articulos_compras", "delete", id, null); };
  const catalogo = useMemo(() => {
    const q = norm(busq);
    return arts.filter(a => (!q || norm(a.nombre).includes(q)) && (!filtroRubro || rubroDe(a.categoria) === filtroRubro)).slice(0, 60);
  }, [busq, arts, filtroRubro]);
  const cambiar = (id, datos) => { enviar("lista_compras", "update", id, datos); };
  const [borrando, setBorrando] = useState(null);
  const quitar = id => { enviar("lista_compras", "delete", id, null); };

  const parseCant = c => { const m = String(c||"").trim().match(/^([\d.,]+)\s*(.*)$/); if (!m) return null; const n = Number(m[1].replace(",",".")); return n > 0 ? { n, u: m[2] } : null; };
  const confirmarCompra = (it, precio) => {
    const p = precio === "" || precio == null ? null : Number(String(precio).replace(/\./g,"").replace(",","."));
    const total = parseCant(it.cantidad); const comprada = Number(String(cantComp).replace(",","."));
    const ahora = new Date().toISOString();
    if (total && comprada > 0 && comprada < total.n) {
      // compró menos de lo pedido: lo comprado va al historial y el resto sigue pendiente
      const fmtN = n => String(Math.round(n * 1000) / 1000).replace(".", ",");
      enviar("lista_compras", "insert", null, { ...it, id: gid(), cantidad: `${fmtN(comprada)} ${total.u}`.trim(), estado:"comprado", precio: p && p > 0 ? p : null, comprado_at: ahora, creado: ahora });
      cambiar(it.id, { cantidad: `${fmtN(total.n - comprada)} ${total.u}`.trim() });
    } else {
      cambiar(it.id, { estado:"comprado", precio: p && p > 0 ? p : null, comprado_at: ahora });
    }
    if (it.articulo_id && p && p > 0) enviar("articulos_compras", "update", it.articulo_id, { ultimo_precio: p });
    setPagando(null); setPrecioIn(""); setCantComp("");
  };

  const sugerencias = useMemo(() => {
    const q = norm(texto); if (q.length < 2) return [];
    return arts.filter(a => norm(a.nombre).includes(q)).slice(0, 5);
  }, [texto, arts]);

  const provsAll = useMemo(() => { const m = new Map(); for (const n of [...provs, ...items.map(i => i.proveedor)]) { const k = norm(n); if (k && !m.has(k)) m.set(k, n.trim()); } return [...m.values()].sort((a,b) => a.localeCompare(b)); }, [provs, items]);
  const pend = items.filter(i => i.estado === "pendiente");
  const viejas = pend.filter(i => i.semana < semanaActual);
  const comprados = items.filter(i => i.estado === "comprado");
  const compradosSemana = comprados.filter(i => (i.comprado_at||"").slice(0,10) >= semanaActual);
  const hoyDia = DIAS[new Date().getDay()];
  const visDe = p => vis.find(v => norm(v.proveedor_nombre) === norm(p));
  const diasDe = p => { const v = visDe(p); const d = (v?.dias_visita || []); return ORDEN_DIAS.filter(n => d.some(x => norm(x).startsWith(DIAS[n].slice(0,3)))).map(n => DIAS_CORTO[n]).join(", "); };
  const toggleDia = (p, n) => {
    const v = visDe(p); const act = (v?.dias_visita || []).filter(x => x); const tiene = act.some(x => norm(x).startsWith(DIAS[n].slice(0,3)));
    const nuevos = tiene ? act.filter(x => !norm(x).startsWith(DIAS[n].slice(0,3))) : [...act, DIAS_CORTO[n]];
    if (v) { setVis(prev => { const o = prev.map(x => x.id === v.id ? { ...x, dias_visita: nuevos } : x); lsSet(VIS, o); return o; }); enviar("proveedores_visitas", "update", v.id, { dias_visita: nuevos }); }
    else { const nv = { id: gid(), proveedor_nombre: p, dias_visita: nuevos, hora_visita: "", activo: true }; setVis(prev => { const o = [...prev, nv]; lsSet(VIS, o); return o; }); enviar("proveedores_visitas", "insert", nv.id, nv); }
  };
  const pasanHoy = vis.filter(v => v.activo !== false && (v.dias_visita||[]).some(d => norm(d).startsWith(hoyDia.slice(0,3)) || String(d) === String(new Date().getDay())));

  const grupos = useMemo(() => {
    const g = {};
    for (const i of pend.filter(x => vista === "rubro" ? (!filtroPend || (x.categoria || "Otros") === filtroPend) : (!filtroProvPend || (x.proveedor || "") === (filtroProvPend === "__sin" ? "" : filtroProvPend)))) { const k = vista === "rubro" ? (i.categoria || "Otros") : (i.proveedor || ""); (g[k] = g[k] || []).push(i); }
    const orden = vista === "rubro" ? (a, b) => RUBROS.indexOf(a[0]) - RUBROS.indexOf(b[0])
      : (a, b) => a[0] === "" ? -1 : b[0] === "" ? 1 : a[0].localeCompare(b[0]);
    return Object.entries(g).sort(orden);
  }, [items, vista, filtroPend, filtroProvPend]); // eslint-disable-line

  const enviarWpp = (p, lista) => {
    const msg = `*Pedido${p ? " para " + p : ""}*\n` + lista.map(i => `• ${i.cantidad ? i.cantidad + " " : ""}${i.texto}`).join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const porSemana = useMemo(() => {
    const q = norm(busca); const g = {};
    for (const i of comprados) { const f = (i.comprado_at || i.creado || "").slice(0,10); if ((desde && f < desde) || (hasta && f > hasta)) continue; if (q && !norm(i.texto).includes(q) && !norm(i.proveedor).includes(q)) continue; (g[i.semana] = g[i.semana] || []).push(i); }
    return Object.entries(g).sort((a,b) => b[0].localeCompare(a[0]));
  }, [items, busca, desde, hasta]); // eslint-disable-line

  const reanotar = lista => {
    for (const i of lista) {
      const reg = { id: gid(), texto: i.texto, cantidad: i.cantidad, proveedor: i.proveedor, articulo_id: i.articulo_id, categoria: i.categoria || "Otros", consultar_precio:false,
        estado:"pendiente", precio:null, nota:null, semana: semanaActual, creado:new Date().toISOString(), comprado_at:null };
      enviar("lista_compras", "insert", reg.id, reg);
    }
  };

  const BtnBorrar = ({ id }) => borrando === id
    ? <button onClick={(e) => { e.stopPropagation(); quitar(id); setBorrando(null); }} style={{ ...S.chip(true, C.danger), flexShrink:0 }}>¿Borrar?</button>
    : <button aria-label="Borrar" onClick={(e) => { e.stopPropagation(); setBorrando(id); setTimeout(() => setBorrando(b => b === id ? null : b), 3000); }} style={{ background:"transparent", border:"none", fontSize:18, cursor:"pointer", padding:"4px 6px", flexShrink:0, opacity:0.7 }}>🗑</button>;

  const Fila = ({ it }) => (
    <div style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:"10px 12px", marginBottom:8 }}>
      <div style={{ display:"flex", alignItems:"center", gap:12 }}>
        <button aria-label="Comprado" onClick={() => { setPagando(it.id); setPrecioIn(""); const t = parseCant(it.cantidad); setCantComp(t ? String(t.n).replace(".", ",") : ""); }}
          style={{ width:30, height:30, borderRadius:999, border:`2px solid ${C.accent}`, background:"transparent", flexShrink:0, cursor:"pointer" }} />
        <div style={{ flex:1, minWidth:0 }} onClick={() => setEdit({ ...it })}>
          <div style={{ fontWeight:700, fontSize:16, wordBreak:"break-word" }}>{it.cantidad ? <span style={{ color:C.accent }}>{it.cantidad} </span> : null}{it.texto}</div>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginTop:3 }}>
            {it.semana < semanaActual && <span style={{ fontSize:11, color:C.danger, fontWeight:700 }}>⏰ de la semana del {fmtSemana(it.semana)}</span>}
            {it.nota && <span style={{ fontSize:11, color:C.muted }}>📝 {it.nota}</span>}
          </div>
        </div>
        <BtnBorrar id={it.id} />
      </div>
      {pagando === it.id && (() => {
        const t = parseCant(it.cantidad);
        return (
        <div style={{ marginTop:10 }}>
          {t && <>
            <div style={{ fontSize:12, color:C.muted, marginBottom:4 }}>¿Cuánto compraste? (pediste {it.cantidad})</div>
            <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:8 }}>
              <button style={S.btn("#2a2a2a", { padding:"10px 16px", fontSize:20 })} onClick={() => setCantComp(String(Math.max(0, (Number(String(cantComp).replace(",",".")) || 0) - 1)).replace(".", ","))}>−</button>
              <input style={{ ...S.input, padding:"10px 12px", textAlign:"center" }} inputMode="decimal" value={cantComp} onChange={e => setCantComp(e.target.value)} />
              <button style={S.btn("#2a2a2a", { padding:"10px 16px", fontSize:20 })} onClick={() => setCantComp(String((Number(String(cantComp).replace(",",".")) || 0) + 1).replace(".", ","))}>＋</button>
              <span style={{ color:C.muted, fontSize:13, minWidth:50 }}>{t.u}</span>
            </div>
          </>}
          <div style={{ display:"flex", gap:8 }}>
            <input autoFocus={!t} style={{ ...S.input, padding:"10px 12px" }} inputMode="decimal" placeholder="Precio pagado (opcional)" value={precioIn}
              onChange={e => setPrecioIn(e.target.value)} onKeyDown={e => e.key === "Enter" && confirmarCompra(it, precioIn)} />
            <button style={S.btn(C.success)} onClick={() => confirmarCompra(it, precioIn)}>Comprado</button>
            <button style={S.btn("#2a2a2a")} onClick={() => setPagando(null)}>✕</button>
          </div>
          {t && Number(String(cantComp).replace(",",".")) > 0 && Number(String(cantComp).replace(",",".")) < t.n && <div style={{ fontSize:12, color:C.warn, marginTop:6 }}>Queda pendiente: {String(Math.round((t.n - Number(String(cantComp).replace(",","."))) * 1000) / 1000).replace(".", ",")} {t.u}</div>}
        </div>);
      })()}

      {cotizando === it.id && (
        <div style={{ display:"flex", gap:8, marginTop:10 }}>
          <input autoFocus style={{ ...S.input, padding:"10px 12px" }} inputMode="decimal" placeholder="Precio que te pasaron" value={precioIn}
            onChange={e => setPrecioIn(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { const p = Number(String(precioIn).replace(/\./g,"").replace(",",".")); cambiar(it.id, { precio: p > 0 ? p : null }); setCotizando(null); setPrecioIn(""); } }} />
          <button style={S.btn(C.warn, { color:"#000" })} onClick={() => { const p = Number(String(precioIn).replace(/\./g,"").replace(",",".")); cambiar(it.id, { precio: p > 0 ? p : null }); setCotizando(null); setPrecioIn(""); }}>Guardar</button>
          <button style={S.btn("#2a2a2a")} onClick={() => setCotizando(null)}>✕</button>
        </div>
      )}
    </div>
  );

  return (
    <div style={S.page}>
      <div style={{ background:"#111", borderBottom:`2px solid ${C.accent}`, padding:"14px 16px", paddingTop:"calc(env(safe-area-inset-top,0px) + 14px)", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <div>
          <div style={{ fontSize:18, fontWeight:900, color:C.accent }}>🛒 Mis compras</div>
          <div style={{ fontSize:11, color:C.muted }}>Semana del lunes {fmtSemana(semanaActual)}</div>
        </div>
        <button onClick={() => setTab("proveedores")} style={{ background:"transparent", border:`1px solid ${C.border}`, color:C.muted, borderRadius:8, padding:"6px 9px", fontSize:12, cursor:"pointer" }}>🚚 Proveedores</button>
        {(!red.on || red.n > 0) && <div style={{ fontSize:11, color: red.on ? C.warn : C.danger, textAlign:"right" }}>{red.on ? `↑ Enviando ${red.n}...` : `📵 Sin internet${red.n ? ` · ${red.n} sin enviar` : ""}`}</div>}
      </div>

      <div style={{ padding:"14px 14px 0" }}>
        <div style={{ display:"flex", gap:8, marginBottom:14 }}>
          {[["agregar", "＋ Agregar"], ["pendientes", `Por comprar (${pend.length})`], ["comprados", "Historial"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{ ...S.chip(tab === k), flex:1, padding:"10px 4px", fontSize:14 }}>{l}</button>
          ))}
        </div>

        {aviso && <div style={{ background:"#14301f", border:`1px solid ${C.success}`, color:C.success, borderRadius:10, padding:"10px 12px", marginBottom:12, fontSize:14, fontWeight:700 }}>{aviso}</div>}

        {tab === "agregar" && <>
          {sel ? (
            <div style={{ background:C.card, border:`2px solid ${C.accent}`, borderRadius:12, padding:14, marginBottom:14 }}>
              <div style={{ position:"sticky", top:0, background:C.card, zIndex:5, paddingBottom:10, marginBottom:6, borderBottom:`1px solid ${C.border}` }}>
                <div style={{ fontSize:18, fontWeight:800, marginBottom:10, wordBreak:"break-word" }}>{sel.nombre}</div>
                <div style={{ display:"flex", gap:8 }}>
                  <button style={{ ...S.btn("#2a2a2a"), flex:1 }} onClick={() => setSel(null)}>Cancelar</button>
                  <button style={{ ...S.btn(C.success), flex:2, fontSize:16 }} onClick={agregarSel}>＋ Agregar</button>
                </div>
              </div>
              <div style={{ fontSize:12, color:C.muted, marginBottom:4 }}>Cantidad</div>
              <input autoFocus style={{ ...S.input, marginBottom:8 }} inputMode="decimal" enterKeyHint="done" placeholder="Cuánto (ej: 2 o 1,5)" value={selCant}
                onChange={e => setSelCant(e.target.value)} onKeyDown={e => e.key === "Enter" && agregarSel()} />
              <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:12 }}>
                {["unidades","kg","gramos","litros","cajón","bolsa","paquete","docena"].map(u => <button key={u} style={S.chip(selUni === u, C.info)} onClick={() => setSelUni(u)}>{u}</button>)}
              </div>
              <div style={{ fontSize:12, color:C.muted, marginBottom:4 }}>Sector</div>
              <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:10 }}>
                {RUBROS.map(r => <button key={r} style={S.chip(selRubro === r)} onClick={() => setSelRubro(r)}>{r}</button>)}
              </div>
              <div style={{ fontSize:12, color:C.muted, marginBottom:4 }}>Proveedor</div>
              <select value={selProv} onChange={e => setSelProv(e.target.value)} style={S.input}>
                <option value="">Sin proveedor</option>
                {provsAll.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          ) : <>
            <div style={{ background:C.card, border:`1px solid ${provAct ? C.info : C.border}`, borderRadius:12, padding:12, marginBottom:12 }}>
              <div style={{ fontSize:12, color:C.muted, marginBottom:6 }}>Estoy armando la compra de (proveedor o lugar)</div>
              <select value={provAct} onChange={e => setProvAct(e.target.value)} style={{ ...S.input, marginBottom:8 }}>
                <option value="">Sin elegir (lo elijo en cada artículo)</option>
                {provsAll.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <div style={{ display:"flex", gap:8 }}>
                <input style={{ ...S.input, padding:"9px 12px", fontSize:14 }} placeholder="Otro lugar nuevo (ej: Mercado)" value={nuevoLugar} onChange={e => setNuevoLugar(e.target.value)} />
                <button style={S.btn(C.info, { padding:"0 14px" })} onClick={() => { if (nuevoLugar.trim()) { setProvAct(nuevoLugar.trim()); setNuevoLugar(""); } }}>Usar</button>
              </div>
              {provAct && <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginTop:10, gap:8 }}>
                <span style={{ fontSize:13, color:C.info, fontWeight:700 }}>🧾 {provAct}: {pend.filter(i => norm(i.proveedor) === norm(provAct)).length} artículos</span>
                <button style={S.chip(true, C.success)} onClick={() => { setVista("proveedor"); setFiltroProvPend(provAct); setTab("pendientes"); }}>Ver la lista →</button>
              </div>}
            </div>
            <input ref={inputRef} autoFocus style={S.input} placeholder="🔍 Buscar artículo" value={busq} onChange={e => setBusq(e.target.value)} autoComplete="off" />
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", margin:"10px 0" }}>
              <button style={S.chip(!filtroRubro)} onClick={() => setFiltroRubro("")}>Todos</button>
              {RUBROS.slice(0,7).map(r => <button key={r} style={S.chip(filtroRubro === r)} onClick={() => setFiltroRubro(filtroRubro === r ? "" : r)}>{r}</button>)}
            </div>
            {busq.trim().length > 0 && !arts.some(a => norm(a.nombre) === norm(busq)) &&
              <div onClick={() => elegir({ nombre: busq.trim() })} style={{ padding:"12px", marginBottom:8, background:"#1f1409", border:`1px dashed ${C.accent}`, borderRadius:10, color:C.accent, fontWeight:700, fontSize:14 }}>＋ Agregar "{busq.trim()}" como artículo nuevo</div>}
            {catalogo.map(a => {
              const ya = pend.some(i => i.articulo_id === a.id);
              return (
                <div key={a.id} onClick={() => elegir(a)} style={{ padding:"12px", marginBottom:6, background:C.card, border:`1px solid ${C.border}`, borderRadius:10, display:"flex", justifyContent:"space-between", gap:8, fontSize:15 }}>
                  <span style={{ minWidth:0, wordBreak:"break-word" }}>{a.nombre}</span>
                  <span style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0 }}>
                    <span style={{ color: ya ? C.success : C.muted, fontSize:12 }}>{ya ? "✔ ya anotado" : rubroDe(a.categoria)}</span>
                    {String(a.id).startsWith("lc_") && (borrandoArt === a.id
                      ? <button onClick={e => { e.stopPropagation(); quitarArt(a.id); setBorrandoArt(null); }} style={S.chip(true, C.danger)}>¿Borrar?</button>
                      : <button aria-label="Borrar artículo" onClick={e => { e.stopPropagation(); setBorrandoArt(a.id); setTimeout(() => setBorrandoArt(b => b === a.id ? null : b), 3000); }} style={{ background:"transparent", border:"none", fontSize:17, cursor:"pointer", padding:"2px 4px", opacity:0.7 }}>🗑</button>)}
                  </span>
                </div>);
            })}
            {catalogo.length === 0 && !busq.trim() && <div style={{ textAlign:"center", color:C.muted, padding:"24px 10px" }}>No hay artículos en este sector.</div>}
          </>}
        </>}

        {tab === "pendientes" && <>
          {pasanHoy.length > 0 && <div style={{ background:"#1e3a5f", borderRadius:10, padding:"10px 12px", marginBottom:12, fontSize:13 }}>🚚 Hoy pasa: <b>{pasanHoy.map(v => v.proveedor_nombre).join(", ")}</b></div>}
          <div style={{ display:"flex", gap:8, marginBottom:10, alignItems:"center" }}>
            <span style={{ fontSize:12, color:C.muted }}>Ver por:</span>
            <button style={S.chip(vista === "rubro")} onClick={() => setVista("rubro")}>Sector</button>
            <button style={S.chip(vista === "proveedor")} onClick={() => setVista("proveedor")}>Proveedor / lugar</button>
          </div>
          {vista === "rubro"
            ? <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:12 }}>
                <button style={S.chip(!filtroPend)} onClick={() => setFiltroPend("")}>Todos</button>
                {RUBROS.map(r => <button key={r} style={S.chip(filtroPend === r)} onClick={() => setFiltroPend(filtroPend === r ? "" : r)}>{r}</button>)}
              </div>
            : <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:12 }}>
                <button style={S.chip(!filtroProvPend)} onClick={() => setFiltroProvPend("")}>Todos</button>
                {[...new Set(pend.map(i => i.proveedor || "__sin"))].sort().map(n => <button key={n} style={S.chip(filtroProvPend === n)} onClick={() => setFiltroProvPend(filtroProvPend === n ? "" : n)}>{n === "__sin" ? "Sin proveedor" : n}</button>)}
              </div>}
          {(() => {
            const hoy = fechaLocal();
            const hechos = comprados.filter(i => (i.comprado_at || "").slice(0,10) === hoy && (vista !== "proveedor" || !filtroProvPend || (i.proveedor || "") === (filtroProvPend === "__sin" ? "" : filtroProvPend)));
            if (!hechos.length) return null;
            const tot = hechos.reduce((t, i) => t + Number(i.precio || 0), 0);
            const sinPrecio = hechos.filter(i => !i.precio).length;
            return <div style={{ background:"#14301f", border:`1px solid ${C.success}`, borderRadius:10, padding:"10px 12px", marginBottom:12, fontSize:14 }}>
              ✔ Comprado hoy{vista === "proveedor" && filtroProvPend && filtroProvPend !== "__sin" ? " en " + filtroProvPend : ""}: <b>{hechos.length}</b> · Total <b>{fmt(tot)}</b>{sinPrecio ? <span style={{ color:C.muted, fontSize:12 }}> ({sinPrecio} sin precio)</span> : null}
            </div>;
          })()}
          {grupos.length === 0
            ? <div style={{ textAlign:"center", color:C.muted, padding:"30px 10px" }}>✅ No falta nada{filtroPend ? " en " + filtroPend : ""}.</div>
            : grupos.map(([p, lista]) => (
              <div key={p || "_"} style={{ marginBottom:16 }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", margin:"0 2px 8px" }}>
                  <div style={{ fontSize:12, fontWeight:800, color:C.accent, textTransform:"uppercase", letterSpacing:"1px" }}>{p || (vista === "rubro" ? "Sin sector" : "Sin proveedor")} · {lista.length}</div>
                  <button style={S.chip(true, C.success)} onClick={() => enviarWpp(vista === "proveedor" ? p : "", lista)}>📲 Enviar</button>
                </div>
                {lista.map(it => <Fila key={it.id} it={it} />)}
              </div>))}
        </>}

        {tab === "proveedores" && <>
          <input autoFocus style={{ ...S.input, marginBottom:10 }} placeholder="🔍 Buscar proveedor" value={busqProv} onChange={e => setBusqProv(e.target.value)} />
          <div style={{ fontSize:13, color:C.muted, marginBottom:12 }}>Marcá los días que pasa cada proveedor. Ese día te aparece "Hoy pasa: ..." en Por comprar.</div>
          {provs.filter(p => !busqProv.trim() || norm(p).includes(norm(busqProv))).map(p => (
            <div key={p} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:"10px 12px", marginBottom:8 }}>
              <div style={{ fontWeight:700, marginBottom:8, wordBreak:"break-word" }}>{p}</div>
              <div style={{ display:"flex", gap:5, flexWrap:"wrap" }}>
                {ORDEN_DIAS.map(n => <button key={n} onClick={() => toggleDia(p, n)} style={S.chip(diasDe(p).split(", ").includes(DIAS_CORTO[n]), C.info)}>{DIAS_CORTO[n]}</button>)}
              </div>
            </div>
          ))}
        </>}

        {tab === "comprados" && <>
          <input style={{ ...S.input, marginBottom:10 }} placeholder="🔍 Buscar en lo que ya compraste" value={busca} onChange={e => setBusca(e.target.value)} />
          <div style={{ display:"flex", gap:8, marginBottom:8 }}>
            <label style={{ flex:1, fontSize:11, color:C.muted }}>Desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ ...S.input, padding:"8px 10px", fontSize:14, marginTop:2 }} /></label>
            <label style={{ flex:1, fontSize:11, color:C.muted }}>Hasta<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ ...S.input, padding:"8px 10px", fontSize:14, marginTop:2 }} /></label>
          </div>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:12 }}>
            <button style={S.chip(!desde && !hasta)} onClick={() => { setDesde(""); setHasta(""); }}>Todo</button>
            <button style={S.chip(desde === fechaLocal() && hasta === fechaLocal())} onClick={() => { setDesde(fechaLocal()); setHasta(fechaLocal()); }}>Hoy</button>
            <button style={S.chip(desde === semanaActual && !hasta)} onClick={() => { setDesde(semanaActual); setHasta(""); }}>Esta semana</button>
            <button style={S.chip(desde === fechaLocal().slice(0,8) + "01" && !hasta)} onClick={() => { setDesde(fechaLocal().slice(0,8) + "01"); setHasta(""); }}>Este mes</button>
          </div>
          {porSemana.length === 0 && <div style={{ textAlign:"center", color:C.muted, padding:"30px 10px" }}>Acá va a quedar todo lo que compres, semana por semana.</div>}
          {porSemana.map(([sem, lista]) => (
            <div key={sem} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:12, marginBottom:10 }}>
              <div onClick={() => setAbiertas(a => ({ ...a, [sem]: !a[sem] }))} style={{ padding:"12px 14px", display:"flex", justifyContent:"space-between", cursor:"pointer" }}>
                <b>Semana del {fmtSemana(sem)}</b><span style={{ color:C.muted, fontSize:13 }}>{lista.length} · {fmt(lista.reduce((s,i)=>s+Number(i.precio||0),0))} {abiertas[sem] ? "▲" : "▼"}</span>
              </div>
              {(abiertas[sem] || busca) && <div style={{ padding:"0 14px 12px" }}>
                {lista.map(i => (
                  <div key={i.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderTop:`1px solid ${C.border}`, fontSize:14, gap:8 }}>
                    <span style={{ minWidth:0, wordBreak:"break-word" }}>{i.texto}<span style={{ color:C.muted }}>{i.precio ? " · " + fmt(i.precio) : ""}</span></span>
                    <button style={S.chip(true)} onClick={() => reanotar([i])}>＋ Anotar</button>
                    <BtnBorrar id={i.id} />
                  </div>
                ))}
                <button style={{ ...S.btn(C.accent, { width:"100%", marginTop:10 }) }} onClick={() => { reanotar(lista); setTab("pendientes"); }}>Anotar toda esta semana otra vez</button>
              </div>}
            </div>
          ))}
        </>}
      </div>

      {edit && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:50, display:"flex", alignItems:"flex-end" }} onClick={() => setEdit(null)}>
          <div style={{ background:"#111", border:`2px solid ${C.accent}`, borderRadius:"16px 16px 0 0", width:"100%", padding:16, paddingBottom:"calc(env(safe-area-inset-bottom,0px) + 16px)", boxSizing:"border-box" }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight:800, color:C.accent, marginBottom:10 }}>Editar</div>
            <input style={{ ...S.input, marginBottom:8 }} value={edit.texto} onChange={e => setEdit({ ...edit, texto:e.target.value })} />
            <input style={{ ...S.input, marginBottom:8 }} placeholder="Cantidad (ej: 2 cajas, 5 kg)" value={edit.cantidad||""} onChange={e => setEdit({ ...edit, cantidad:e.target.value })} />
            <select value={edit.proveedor||""} onChange={e => setEdit({ ...edit, proveedor:e.target.value })} style={{ ...S.input, marginBottom:8 }}>
              <option value="">Sin proveedor</option>{provsAll.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
              {RUBROS.map(r => <button key={r} style={S.chip((edit.categoria || "Otros") === r)} onClick={() => setEdit({ ...edit, categoria:r })}>{r}</button>)}
            </div>
            <input style={{ ...S.input, marginBottom:8 }} placeholder="Nota (opcional)" value={edit.nota||""} onChange={e => setEdit({ ...edit, nota:e.target.value })} />
<div style={{ height:8 }} />
            <div style={{ display:"flex", gap:8 }}>
              <button style={{ ...S.btn(C.danger), flex:1 }} onClick={() => { quitar(edit.id); setEdit(null); }}>🗑 Borrar</button>
              <button style={{ ...S.btn(C.success), flex:2 }} onClick={() => { cambiar(edit.id, { texto:edit.texto.trim()||edit.texto, cantidad:edit.cantidad||null, proveedor:edit.proveedor||null, nota:edit.nota||null, categoria:edit.categoria||"Otros", consultar_precio:!!edit.consultar_precio }); setEdit(null); }}>Guardar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw-compras.js", { scope: "./compras.html" }).then(() => navigator.serviceWorker.ready).then(reg => {
      const urls = performance.getEntriesByType("resource").map(r => r.name).filter(u => u.startsWith(location.origin));
      urls.push(location.href);
      (reg.active || navigator.serviceWorker.controller)?.postMessage({ tipo:"guardar", urls });
    }).catch(() => {});
  });
}
createRoot(document.getElementById("root")).render(<StrictMode><App /></StrictMode>);
