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
const RUBROS = ["Carne","Verdura","Mercadería","Condimentos","Bebidas","Otros"];
const rubroDe = c => { const x = norm(c);
  if (/carne|pollo|fiambre|pescado|cerdo/.test(x)) return "Carne";
  if (/verdura|fruta/.test(x)) return "Verdura";
  if (/condiment|especia/.test(x)) return "Condimentos";
  if (/bebida|hielo|gaseosa|cerveza/.test(x)) return "Bebidas";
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
  lsSet(OUT, [...lsGet(OUT, []), { q: gid(), tabla, op, id, datos }]);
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
  page: { minHeight:"100vh", background:C.bg, color:C.text, fontFamily:"system-ui,sans-serif", fontSize:15,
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
  const [tab, setTab] = useState("pendientes");
  const [texto, setTexto] = useState(""); const [prov, setProv] = useState(""); const [consultar, setConsultar] = useState(false);
  const [rubro, setRubro] = useState(""); const [vista, setVista] = useState("rubro"); const [vistaProv, setVistaProv] = useState("");
  const [art, setArt] = useState(null);
  const [edit, setEdit] = useState(null); const [pagando, setPagando] = useState(null); const [precioIn, setPrecioIn] = useState("");
  const [cotizando, setCotizando] = useState(null);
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
  const cambiar = (id, datos) => { enviar("lista_compras", "update", id, datos); };
  const [borrando, setBorrando] = useState(null);
  const quitar = id => { enviar("lista_compras", "delete", id, null); };

  const confirmarCompra = (it, precio) => {
    const p = precio === "" || precio == null ? null : Number(String(precio).replace(/\./g,"").replace(",","."));
    cambiar(it.id, { estado:"comprado", precio: p && p > 0 ? p : null, comprado_at: new Date().toISOString() });
    if (it.articulo_id && p && p > 0) enviar("articulos_compras", "update", it.articulo_id, { ultimo_precio: p });
    setPagando(null); setPrecioIn("");
  };

  const sugerencias = useMemo(() => {
    const q = norm(texto); if (q.length < 2) return [];
    return arts.filter(a => norm(a.nombre).includes(q)).slice(0, 5);
  }, [texto, arts]);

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
    for (const i of pend) { const k = vista === "rubro" ? (i.categoria || "Otros") : (i.proveedor || ""); (g[k] = g[k] || []).push(i); }
    const orden = vista === "rubro" ? (a, b) => RUBROS.indexOf(a[0]) - RUBROS.indexOf(b[0])
      : (a, b) => a[0] === "" ? -1 : b[0] === "" ? 1 : a[0].localeCompare(b[0]);
    return Object.entries(g).sort(orden);
  }, [items, vista]); // eslint-disable-line

  const enviarWpp = (p, lista) => {
    const msg = `*Pedido${p ? " para " + p : ""}*\n` + lista.map(i => `• ${i.cantidad ? i.cantidad + " " : ""}${i.texto}`).join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const porSemana = useMemo(() => {
    const q = norm(busca); const g = {};
    for (const i of comprados) { if (q && !norm(i.texto).includes(q) && !norm(i.proveedor).includes(q)) continue; (g[i.semana] = g[i.semana] || []).push(i); }
    return Object.entries(g).sort((a,b) => b[0].localeCompare(a[0]));
  }, [items, busca]); // eslint-disable-line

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
        <button aria-label="Comprado" onClick={() => { setPagando(it.id); setPrecioIn(it.precio ? String(it.precio) : ""); }}
          style={{ width:30, height:30, borderRadius:999, border:`2px solid ${C.accent}`, background:"transparent", flexShrink:0, cursor:"pointer" }} />
        <div style={{ flex:1, minWidth:0 }} onClick={() => setEdit({ ...it })}>
          <div style={{ fontWeight:700, fontSize:16, wordBreak:"break-word" }}>{it.cantidad ? <span style={{ color:C.accent }}>{it.cantidad} </span> : null}{it.texto}</div>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginTop:3 }}>
            {it.semana < semanaActual && <span style={{ fontSize:11, color:C.danger, fontWeight:700 }}>⏰ de la semana del {fmtSemana(it.semana)}</span>}
            {it.consultar_precio && <span style={{ fontSize:11, color:C.warn, fontWeight:700 }}>💲 consultar precio{it.precio ? ` · cotizado ${fmt(it.precio)}` : ""}</span>}
            {!it.consultar_precio && it.precio && <span style={{ fontSize:11, color:C.muted }}>cotizado {fmt(it.precio)}</span>}
            {it.nota && <span style={{ fontSize:11, color:C.muted }}>📝 {it.nota}</span>}
          </div>
        </div>
        {it.consultar_precio && <button onClick={() => { setCotizando(it.id); setPrecioIn(it.precio ? String(it.precio) : ""); }} style={S.chip(!!it.precio, C.warn)}>{it.precio ? "✔ cotizado" : "Cargar precio"}</button>}
        <BtnBorrar id={it.id} />
      </div>
      {pagando === it.id && (
        <div style={{ display:"flex", gap:8, marginTop:10 }}>
          <input autoFocus style={{ ...S.input, padding:"10px 12px" }} inputMode="decimal" placeholder="Precio pagado (opcional)" value={precioIn}
            onChange={e => setPrecioIn(e.target.value)} onKeyDown={e => e.key === "Enter" && confirmarCompra(it, precioIn)} />
          <button style={S.btn(C.success)} onClick={() => confirmarCompra(it, precioIn)}>Comprado</button>
          <button style={S.btn("#2a2a2a")} onClick={() => setPagando(null)}>✕</button>
        </div>
      )}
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
        {(!red.on || red.n > 0) && <div style={{ fontSize:11, color: red.on ? C.warn : C.danger, textAlign:"right" }}>{red.on ? `↑ Enviando ${red.n}...` : `📵 Sin internet${red.n ? ` · ${red.n} sin enviar` : ""}`}</div>}
      </div>

      <div style={{ padding:"14px 14px 0" }}>
        {pasanHoy.length > 0 && <div style={{ background:"#1e3a5f", borderRadius:10, padding:"10px 12px", marginBottom:12, fontSize:13 }}>🚚 Hoy pasa: <b>{pasanHoy.map(v => v.proveedor_nombre + (v.hora_visita ? ` (${v.hora_visita})` : "")).join(", ")}</b></div>}
        {pend.length > 0 && <div style={{ background: viejas.length ? "#3b1212" : "#1c1c1c", border:`1px solid ${viejas.length ? C.danger : C.border}`, borderRadius:10, padding:"10px 12px", marginBottom:12, fontSize:13 }}>
          Te faltan comprar <b>{pend.length}</b> {pend.length === 1 ? "cosa" : "cosas"}{viejas.length ? <> · <b style={{ color:C.danger }}>{viejas.length} quedaron de semanas anteriores</b></> : null}
        </div>}

        <div style={{ position:"relative" }}>
          <div style={{ display:"flex", gap:8 }}>
            <input ref={inputRef} autoFocus style={S.input} placeholder="¿Qué falta? Escribí y Enter" value={texto}
              onChange={e => { setTexto(e.target.value); setArt(null); }} onKeyDown={e => e.key === "Enter" && agregar()} autoComplete="off" />
            <button style={S.btn(C.accent, { fontSize:20, padding:"0 18px" })} onClick={agregar} aria-label="Agregar">＋</button>
          </div>
          {sugerencias.length > 0 && !art && (
            <div style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:10, marginTop:6 }}>
              {sugerencias.map(a => (
                <div key={a.id} onClick={() => { setArt(a); setTexto(a.nombre); setRubro(rubroDe(a.categoria)); }} style={{ padding:"10px 12px", borderBottom:`1px solid ${C.border}`, display:"flex", justifyContent:"space-between", fontSize:14 }}>
                  <span>{a.nombre}</span><span style={{ color:C.muted }}>{a.ultimo_precio ? `último ${fmt(a.ultimo_precio)}` : ""}</span>
                </div>
              ))}
              <div style={{ padding:"8px 12px", fontSize:11, color:C.muted }}>Tocá uno para vincularlo, o seguí escribiendo y se anota tal cual.</div>
            </div>
          )}
          {art && <div style={{ fontSize:11, color:C.success, marginTop:6 }}>🔗 Vinculado a "{art.nombre}"{art.ultimo_precio ? ` · último precio ${fmt(art.ultimo_precio)}` : ""}</div>}
        </div>
        <div style={{ fontSize:12, color:C.muted, marginTop:12, marginBottom:4 }}>Sector <span style={{ opacity:0.7 }}>(queda marcado para los próximos que anotes)</span></div>
        <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
          {RUBROS.slice(0,5).map(r => <button key={r} style={S.chip(rubro === r)} onClick={() => setRubro(rubro === r ? "" : r)}>{r}</button>)}
        </div>
        <div style={{ fontSize:12, color:C.muted, marginTop:12, marginBottom:4 }}>Proveedor y precio</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"center" }}>
          <button style={S.chip(consultar, C.warn)} onClick={() => setConsultar(v => !v)}>💲 Consultar precio</button>
          <select value={prov} onChange={e => setProv(e.target.value)} style={{ ...S.input, width:"auto", padding:"7px 10px", fontSize:13, flex:1, minWidth:150 }}>
            <option value="">Proveedor (elegí uno)</option>
            {provs.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>

        <div style={{ display:"flex", gap:8, margin:"18px 0 12px" }}>
          {[["pendientes", `Por comprar (${pend.length})`], ["comprados", `Comprados (${compradosSemana.length})`], ["historial", "Historial"], ["proveedores", "Proveedores"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{ ...S.chip(tab === k), flex:1, padding:"9px 4px", fontSize:13 }}>{l}</button>
          ))}
        </div>

        {tab === "pendientes" && pend.length > 0 && (
          <div style={{ display:"flex", gap:8, marginBottom:12, alignItems:"center" }}>
            <span style={{ fontSize:12, color:C.muted }}>Ordenar por:</span>
            <button style={S.chip(vista === "rubro")} onClick={() => setVista("rubro")}>Rubro</button>
            <button style={S.chip(vista === "proveedor")} onClick={() => setVista("proveedor")}>Proveedor</button>
          </div>)}
        {tab === "pendientes" && (pend.length === 0
          ? <div style={{ textAlign:"center", color:C.muted, padding:"30px 10px" }}>✅ No falta nada. Anotá arriba lo que vayas necesitando.</div>
          : grupos.map(([p, lista]) => (
            <div key={p || "_"} style={{ marginBottom:16 }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", margin:"0 2px 8px" }}>
                <div style={{ fontSize:12, fontWeight:800, color:C.accent, textTransform:"uppercase", letterSpacing:"1px" }}>{p || "Sin proveedor"} · {lista.length}{vista === "proveedor" && p && diasDe(p) ? <span style={{ color:C.muted, fontWeight:600, textTransform:"none" }}> · pasa {diasDe(p)}</span> : null}</div>
                <button style={S.chip(true, C.success)} onClick={() => enviarWpp(vista === "proveedor" ? p : "", lista)}>📲 Enviar</button>
              </div>
              {lista.map(it => <Fila key={it.id} it={it} />)}
            </div>
          )))}

        {tab === "comprados" && (compradosSemana.length === 0
          ? <div style={{ textAlign:"center", color:C.muted, padding:"30px 10px" }}>Todavía no compraste nada esta semana.</div>
          : <>
              <div style={{ fontSize:13, color:C.muted, marginBottom:10 }}>Gastado esta semana: <b style={{ color:C.text }}>{fmt(compradosSemana.reduce((s,i)=>s+Number(i.precio||0),0))}</b></div>
              {compradosSemana.map(it => (
                <div key={it.id} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:"10px 12px", marginBottom:8, display:"flex", justifyContent:"space-between", alignItems:"center", gap:8 }}>
                  <div style={{ minWidth:0 }}>
                    <div style={{ textDecoration:"line-through", color:C.muted, wordBreak:"break-word" }}>{it.texto}</div>
                    <div style={{ fontSize:11, color:C.muted }}>{it.proveedor ? it.proveedor + " · " : ""}{it.precio ? fmt(it.precio) : "sin precio"}</div>
                  </div>
                  <button style={S.chip(false)} onClick={() => cambiar(it.id, { estado:"pendiente", comprado_at:null })}>↩ Deshacer</button>
                  <BtnBorrar id={it.id} />
                </div>
              ))}
            </>)}

        {tab === "proveedores" && <>
          <div style={{ fontSize:13, color:C.muted, marginBottom:12 }}>Marcá los días que pasa cada proveedor. Ese día, arriba de todo te aparece "Hoy pasa: ...".</div>
          {provs.map(p => (
            <div key={p} style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:"10px 12px", marginBottom:8 }}>
              <div style={{ fontWeight:700, marginBottom:8, wordBreak:"break-word" }}>{p}</div>
              <div style={{ display:"flex", gap:5, flexWrap:"wrap" }}>
                {ORDEN_DIAS.map(n => <button key={n} onClick={() => toggleDia(p, n)} style={S.chip(diasDe(p).split(", ").includes(DIAS_CORTO[n]), C.info)}>{DIAS_CORTO[n]}</button>)}
              </div>
            </div>
          ))}
        </>}

        {tab === "historial" && <>
          <input style={{ ...S.input, marginBottom:12 }} placeholder="🔍 Buscar en lo que ya compraste" value={busca} onChange={e => setBusca(e.target.value)} />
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
              <option value="">Sin proveedor</option>{provs.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:8 }}>
              {RUBROS.map(r => <button key={r} style={S.chip((edit.categoria || "Otros") === r)} onClick={() => setEdit({ ...edit, categoria:r })}>{r}</button>)}
            </div>
            <input style={{ ...S.input, marginBottom:8 }} placeholder="Nota (opcional)" value={edit.nota||""} onChange={e => setEdit({ ...edit, nota:e.target.value })} />
            <button style={{ ...S.chip(edit.consultar_precio, C.warn), marginBottom:12 }} onClick={() => setEdit({ ...edit, consultar_precio:!edit.consultar_precio })}>💲 Consultar precio</button>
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
