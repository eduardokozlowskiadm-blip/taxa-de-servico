// @ts-nocheck
import { useState, useEffect, useCallback, useMemo } from "react";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase, ref, onValue, set, get, push } from "firebase/database";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
} from "firebase/auth";

const FIREBASE_CONFIG = {
  apiKey:
    process.env.REACT_APP_FIREBASE_API_KEY ||
    "AIzaSyA1zrcUD3Di4_SX-s4fJfTu2W8n_hOgRHI",
  authDomain:
    process.env.REACT_APP_FIREBASE_AUTH_DOMAIN ||
    "taxa-de-servi.firebaseapp.com",
  databaseURL:
    process.env.REACT_APP_FIREBASE_DATABASE_URL ||
    "https://taxa-de-servi-default-rtdb.firebaseio.com",
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID || "taxa-de-servi",
  storageBucket:
    process.env.REACT_APP_FIREBASE_STORAGE_BUCKET ||
    "taxa-de-servi.firebasestorage.app",
  messagingSenderId:
    process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID || "18870474591",
  appId:
    process.env.REACT_APP_FIREBASE_APP_ID ||
    "1:18870474591:web:8d3adba2c8670a0ac248ea",
};

let db = null,
  auth = null;
try {
  const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
  db = getDatabase(app);
  auth = getAuth(app);
} catch (e) {
  console.error("Firebase init error:", e);
}

// ═══════════════════════════════════════════════════════
//  CONSTANTS & HELPERS
// ═══════════════════════════════════════════════════════
const fmt = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);
const fmtPct = (v) => `${Number(v || 0).toFixed(1)}%`;
const uid = () => Math.random().toString(36).slice(2, 9);
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (key) => {
  const [y, m] = key.split("-");
  const s = new Date(+y, +m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const now = () => new Date().toLocaleString("pt-BR");
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

const ROLES_DEFAULT = [
  { id: "role_lider_salao", name: "Líder de Salão", sector: "Salão", points: 12 },
  { id: "role_garcom", name: "Garçom", sector: "Salão", points: 10 },
  { id: "role_garconete", name: "Garçonete", sector: "Salão", points: 10 },
  { id: "role_barman", name: "Barman", sector: "Salão", points: 8 },
  { id: "role_cumim", name: "Cumim", sector: "Salão", points: 8 },
  { id: "role_caixa", name: "Operadora de Caixa", sector: "Salão", points: 5 },
  { id: "role_acesso", name: "Controlador de Acesso", sector: "Salão", points: 3 },
  { id: "role_lider_cozinha", name: "Líder de Cozinha", sector: "Cozinha", points: 8 },
  { id: "role_cozinheiro", name: "Cozinheiro(a)", sector: "Cozinha", points: 6 },
  { id: "role_churrasqueiro1", name: "1º Churrasqueiro", sector: "Cozinha", points: 8 },
  { id: "role_churrasqueiro2", name: "2º Churrasqueiro", sector: "Cozinha", points: 7 },
  { id: "role_aux_cozinha", name: "Auxiliar de Cozinha", sector: "Cozinha", points: 4 },
  { id: "role_aux_limpeza", name: "Auxiliar de Limpeza", sector: "Limpeza", points: 3 },
];

const CONFIG_DEFAULT = {
  totalTaxa: 10000,
  casaPct: 40,
  totalPontos: 150,
  divisorMode: "fixed",
  saldoDestino: "fundo",
  observacoes: "",
  descontos: [],
};

// Tipos de ocorrência.
//  - delta        : pontos somados/subtraídos (colaboradores por pontos)
//  - special      : atestado — desconto proporcional por dia
//  - fromCasa     : bônus — pago pela Casa, não sai do fundo
//  - custom       : desconto personalizado em R$ (valor livre) → retorna à Casa
const ADJ_TYPES = [
  { key: "advertencia", label: "Advertência", delta: -1, color: "#B54708" },
  { key: "suspensao1", label: "Suspensão leve", delta: -2, color: "#C4320A" },
  { key: "suspensao2", label: "Suspensão grave", delta: -3, color: "#B42318" },
  { key: "atestado", label: "Atestado médico", delta: 0, color: "#175CD3", special: true },
  { key: "desconto", label: "Desconto em R$", delta: 0, color: "#6941C6", custom: true },
  { key: "bonus", label: "Bônus / Destaque", delta: 1, color: "#0E7C5B", fromCasa: true },
];

const PAY_MODES = [
  { value: "pontos", label: "Por pontos" },
  { value: "fixo", label: "Valor fixo mensal" },
];

// ═══════════════════════════════════════════════════════
//  THEME
// ═══════════════════════════════════════════════════════
const THEMES = {
  light: {
    bg: "#F4F6F9", surface: "#FFFFFF", card: "#FFFFFF", border: "#E3E8EF", borderStrong: "#CBD5E1",
    text: "#0F172A", muted: "#64748B", faint: "#94A3B8",
    primary: "#0A2540", primaryHover: "#12365B", primarySoft: "#0A25400F", onPrimary: "#FFFFFF",
    accent: "#0A2540",
    green: "#0E7C5B", red: "#B42318", blue: "#175CD3", orange: "#B54708", purple: "#6941C6",
    nav: "#0A2540", navText: "#C7D2E1", navActive: "#FFFFFF", navActiveBg: "#FFFFFF14", navBorder: "#FFFFFF1A",
    input: "#FFFFFF", track: "#E9EEF5",
  },
  dark: {
    bg: "#0C1220", surface: "#121A2B", card: "#121A2B", border: "#1F2A3D", borderStrong: "#2C3A52",
    text: "#EEF2F7", muted: "#8A97AD", faint: "#5C6A82",
    primary: "#3B82F6", primaryHover: "#2563EB", primarySoft: "#3B82F61A", onPrimary: "#FFFFFF",
    accent: "#8FB3FF",
    green: "#2DBE8A", red: "#F0655A", blue: "#5B9BFF", orange: "#F0A050", purple: "#A78BFA",
    nav: "#0A1020", navText: "#8A97AD", navActive: "#FFFFFF", navActiveBg: "#FFFFFF12", navBorder: "#FFFFFF14",
    input: "#0C1220", track: "#1F2A3D",
  },
};

const FONT_BODY = "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
const FONT_DISPLAY = "'Manrope', 'IBM Plex Sans', system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace";

// ═══════════════════════════════════════════════════════
//  GLOBAL STYLES
// ═══════════════════════════════════════════════════════
const GlobalStyles = ({ theme: t }) => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Manrope:wght@500;600;700;800&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { -webkit-text-size-adjust: 100%; }
    body { background: ${t.bg}; color: ${t.text}; font-family: ${FONT_BODY}; -webkit-font-smoothing: antialiased; font-size: 14px; line-height: 1.5; }
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: ${t.borderStrong}; border-radius: 4px; }
    input, select, textarea, button { font-family: ${FONT_BODY}; }
    input[type=month]::-webkit-calendar-picker-indicator { filter: ${t === THEMES.dark ? "invert(1)" : "none"}; opacity: 0.6; }
    input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: 2px solid ${t.primary}; outline-offset: 1px; }
    .num { font-variant-numeric: tabular-nums; }
    .fade-in { animation: fadeIn 0.25s ease; }
    .slide-up { animation: slideUp 0.28s cubic-bezier(0.16,1,0.3,1); }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes slideUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes toast-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
    .toast-enter { animation: toast-in 0.25s ease; }
    .btn-press:active { transform: translateY(1px); }
    .row-hover:hover { background: ${t.primarySoft}; }
    .nav-item:hover { background: ${t.navActiveBg}; color: ${t.navActive}; }
    table { border-collapse: collapse; width: 100%; }
    th { font-weight: 600; }
    .app-shell { display: grid; grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; }
    .app-nav-wrap, .app-nav { min-width: 0; }
    .app-nav { position: sticky; top: 0; height: 100vh; overflow-y: auto; }
    .app-nav-list { display: flex; flex-direction: column; gap: 2px; }
    .app-nav-bottom { margin-top: auto; }
    .topbar-actions { display: flex; align-items: center; gap: 8px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    .stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .band-grid { display: grid; grid-template-columns: repeat(4, 1fr); }
    .band-cell + .band-cell { border-left: 1px solid #FFFFFF1F; }
    @media (max-width: 900px) {
      .app-shell { grid-template-columns: minmax(0, 1fr); }
      .app-nav { position: relative; height: auto; }
      .app-nav-list { flex-direction: row; overflow-x: auto; gap: 4px; padding-bottom: 4px; }
      .app-nav-bottom { display: none; }
      .grid-2 { grid-template-columns: 1fr; }
      .band-grid { grid-template-columns: repeat(2, 1fr); }
      .band-cell + .band-cell { border-left: none; }
      .band-cell:nth-child(2n) { border-left: 1px solid #FFFFFF1F; }
      .band-cell:nth-child(n+3) { border-top: 1px solid #FFFFFF1F; }
      .stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .hide-mobile { display: none !important; }
      .stack-mobile { flex-direction: column !important; align-items: stretch !important; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
    }
  `}</style>
);

// ═══════════════════════════════════════════════════════
//  ICONS (SVG inline, sem emojis)
// ═══════════════════════════════════════════════════════
const ICONS = {
  dashboard: "M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z",
  config: "M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  calc: "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6h8M8 11h2M12 11h2M16 11h2M8 15h2M12 15h2M16 15h2M8 19h2M12 19h6",
  scale: "M12 3v18M4 7h16M6 7l-3 7a3 3 0 0 0 6 0L6 7zM18 7l-3 7a3 3 0 0 0 6 0l-3-7M8 21h8",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2",
  plus: "M12 5v14M5 12h14",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  download: "M12 3v12M7 10l5 5 5-5M4 21h16",
  close: "M18 6L6 18M6 6l12 12",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  log: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  check: "M20 6L9 17l-5-5",
  alert: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  info: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01",
  pix: "M7.4 4.5l-3 3a3 3 0 0 0 0 4.2l3 3M16.6 4.5l3 3a3 3 0 0 1 0 4.2l-3 3M12 2l-2.5 2.5M12 22l2.5-2.5M12 2l2.5 2.5M12 22l-2.5-2.5",
  calendar: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  copy: "M8 8h12v12H8zM4 16V4h12",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  home: "M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v5l3 2",
  chevron: "M6 9l6 6 6-6",
};

function Icon({ name, size = 16, color = "currentColor", stroke = 1.75, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }} aria-hidden="true">
      <path d={ICONS[name] || ""} />
    </svg>
  );
}

// ═══════════════════════════════════════════════════════
//  TOAST SYSTEM
// ═══════════════════════════════════════════════════════
let _toastFn = null;
const toast = (msg, type = "success") => _toastFn && _toastFn(msg, type);

function ToastContainer({ theme: t }) {
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    _toastFn = (msg, type) => {
      const id = uid();
      setToasts((p) => [...p, { id, msg, type }]);
      setTimeout(() => setToasts((p) => p.filter((x) => x.id !== id)), 3500);
    };
  }, []);
  const colors = { success: t.green, error: t.red, info: t.blue, warning: t.orange };
  const icons = { success: "check", error: "close", info: "info", warning: "alert" };
  return (
    <div style={{ position: "fixed", top: 16, right: 16, zIndex: 9999, display: "flex", flexDirection: "column", gap: 8 }}>
      {toasts.map((x) => (
        <div key={x.id} className="toast-enter" style={{ background: t.surface, border: `1px solid ${t.border}`, borderLeft: `3px solid ${colors[x.type]}`, borderRadius: 8, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, minWidth: 260, maxWidth: 380, boxShadow: "0 8px 24px #0F172A1A" }}>
          <Icon name={icons[x.type]} size={16} color={colors[x.type]} />
          <span style={{ fontSize: 13, color: t.text, fontWeight: 500 }}>{x.msg}</span>
        </div>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  UI PRIMITIVES
// ═══════════════════════════════════════════════════════
function Chip({ color, children, small, t }) {
  return (
    <span style={{ background: color + "14", color, border: `1px solid ${color}33`, borderRadius: 4, padding: small ? "1px 6px" : "2px 8px", fontSize: small ? 10.5 : 11.5, fontWeight: 600, whiteSpace: "nowrap", letterSpacing: 0.2, lineHeight: 1.5, display: "inline-flex", alignItems: "center", gap: 4 }}>
      {children}
    </span>
  );
}

function Stat({ title, value, sub, color, t, tone }) {
  return (
    <div style={{ background: t.card, border: `1px solid ${t.border}`, borderRadius: 10, padding: "16px 18px", minWidth: 0 }}>
      <div style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 8, lineHeight: 1.35 }}>{title}</div>
      <div className="num" style={{ fontSize: 22, fontWeight: 700, color: color || t.text, fontFamily: FONT_DISPLAY, lineHeight: 1.1, letterSpacing: -0.4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: tone || t.muted, marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

function Field({ label, children, t, hint }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 140 }}>
      {label && <label style={{ fontSize: 12, color: t.muted, fontWeight: 600 }}>{label}</label>}
      {children}
      {hint && <div style={{ fontSize: 11.5, color: t.faint }}>{hint}</div>}
    </div>
  );
}

function Input({ label, type = "text", value, onChange, min, max, step, suffix, prefix, placeholder, t, monospace, hint }) {
  const inputStyle = {
    background: t.input, border: `1px solid ${t.border}`, borderRadius: prefix ? "0 6px 6px 0" : suffix ? "6px 0 0 6px" : 6,
    color: t.text, padding: "9px 12px", fontSize: 14, width: "100%", outline: "none",
    fontFamily: monospace ? FONT_MONO : "inherit", transition: "border-color 0.15s, box-shadow 0.15s", minWidth: 0,
  };
  const addon = { background: t.bg, border: `1px solid ${t.border}`, padding: "9px 12px", color: t.muted, fontSize: 13, whiteSpace: "nowrap", display: "flex", alignItems: "center" };
  return (
    <Field label={label} t={t} hint={hint}>
      <div style={{ display: "flex" }}>
        {prefix && <span style={{ ...addon, borderRight: "none", borderRadius: "6px 0 0 6px" }}>{prefix}</span>}
        <input
          type={type} value={value} placeholder={placeholder}
          onChange={(e) => onChange(type === "number" ? num(e.target.value) : e.target.value)}
          min={min} max={max} step={step} style={inputStyle}
          onFocus={(e) => { e.target.style.borderColor = t.primary; e.target.style.boxShadow = `0 0 0 3px ${t.primary}1F`; }}
          onBlur={(e) => { e.target.style.borderColor = t.border; e.target.style.boxShadow = "none"; }}
        />
        {suffix && <span style={{ ...addon, borderLeft: "none", borderRadius: "0 6px 6px 0" }}>{suffix}</span>}
      </div>
    </Field>
  );
}

function Select({ label, value, onChange, options, t, hint }) {
  return (
    <Field label={label} t={t} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{ background: t.input, border: `1px solid ${t.border}`, borderRadius: 6, color: t.text, padding: "9px 12px", fontSize: 14, width: "100%", outline: "none", cursor: "pointer" }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}

function Segmented({ label, value, onChange, options, t }) {
  return (
    <Field label={label} t={t}>
      <div style={{ display: "flex", background: t.bg, border: `1px solid ${t.border}`, borderRadius: 6, padding: 3, gap: 3 }}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button key={o.value} type="button" onClick={() => onChange(o.value)} style={{ flex: 1, background: active ? t.surface : "transparent", color: active ? t.text : t.muted, border: active ? `1px solid ${t.border}` : "1px solid transparent", borderRadius: 4, padding: "7px 10px", fontSize: 13, fontWeight: active ? 600 : 500, cursor: "pointer", boxShadow: active ? "0 1px 2px #0F172A14" : "none", transition: "all 0.15s" }}>
              {o.label}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

function Btn({ onClick, children, variant = "primary", size = "md", disabled, fullWidth, t, icon, title }) {
  const pad = size === "sm" ? "6px 12px" : size === "lg" ? "12px 22px" : "9px 16px";
  const fs = size === "sm" ? 12.5 : size === "lg" ? 14 : 13.5;
  const variants = {
    primary: { background: t.primary, color: t.onPrimary, border: `1px solid ${t.primary}` },
    secondary: { background: t.surface, color: t.text, border: `1px solid ${t.borderStrong}` },
    ghost: { background: "transparent", color: t.muted, border: `1px solid ${t.border}` },
    danger: { background: "transparent", color: t.red, border: `1px solid ${t.red}55` },
    success: { background: t.green, color: "#fff", border: `1px solid ${t.green}` },
    link: { background: "transparent", color: t.primary, border: "1px solid transparent", padding: "4px 6px" },
  };
  return (
    <button onClick={onClick} disabled={disabled} className="btn-press" title={title}
      style={{ ...variants[variant], borderRadius: 6, padding: pad, fontSize: fs, fontWeight: 600, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, width: fullWidth ? "100%" : undefined, transition: "background 0.15s, opacity 0.15s", lineHeight: 1.2, ...(variants[variant].padding ? { padding: variants[variant].padding } : {}) }}>
      {icon && <Icon name={icon} size={size === "sm" ? 13 : 15} />}
      {children}
    </button>
  );
}

function IconBtn({ onClick, icon, t, title, color, size = 32 }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="btn-press" style={{ width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "transparent", border: `1px solid ${t.border}`, borderRadius: 6, color: color || t.muted, cursor: "pointer" }}>
      <Icon name={icon} size={15} />
    </button>
  );
}

function Modal({ open, onClose, title, subtitle, children, t, width = 500 }) {
  if (!open) return null;
  return (
    <div className="fade-in" style={{ position: "fixed", inset: 0, background: "#0A254066", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="slide-up" style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 12, width: "100%", maxWidth: width, boxShadow: "0 24px 64px #0F172A33", maxHeight: "92vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "20px 24px 0" }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: t.text, fontFamily: FONT_DISPLAY, letterSpacing: -0.2 }}>{title}</div>
            {subtitle && <div style={{ fontSize: 13, color: t.muted, marginTop: 3 }}>{subtitle}</div>}
          </div>
          <IconBtn onClick={onClose} icon="close" t={t} title="Fechar" size={30} />
        </div>
        <div style={{ padding: 24 }}>{children}</div>
      </div>
    </div>
  );
}

function Card({ title, subtitle, action, children, t, style, padding = 22, tone }) {
  return (
    <section style={{ background: t.card, border: `1px solid ${tone ? tone + "44" : t.border}`, borderRadius: 10, padding, ...style }}>
      {(title || action) && (
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <div>
            {title && <div style={{ fontSize: 14.5, fontWeight: 700, color: t.text, fontFamily: FONT_DISPLAY, letterSpacing: -0.1 }}>{title}</div>}
            {subtitle && <div style={{ fontSize: 12.5, color: t.muted, marginTop: 3, maxWidth: 640 }}>{subtitle}</div>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function Notice({ tone, title, children, t }) {
  const color = { info: t.blue, warning: t.orange, danger: t.red, success: t.green, neutral: t.muted }[tone || "info"];
  const icon = { info: "info", warning: "alert", danger: "alert", success: "check", neutral: "info" }[tone || "info"];
  return (
    <div style={{ background: color + "0E", border: `1px solid ${color}33`, borderRadius: 8, padding: "12px 16px", display: "flex", gap: 12, alignItems: "flex-start" }}>
      <Icon name={icon} size={16} color={color} style={{ marginTop: 2 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        {title && <div style={{ fontWeight: 600, color, fontSize: 13, marginBottom: children ? 3 : 0 }}>{title}</div>}
        {children && <div style={{ fontSize: 13, color: t.muted, lineHeight: 1.55 }}>{children}</div>}
      </div>
    </div>
  );
}

function MiniBar({ value, max, color, t }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div style={{ height: 5, background: t.track, borderRadius: 3, overflow: "hidden", width: "100%" }}>
      <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 3, transition: "width 0.5s cubic-bezier(0.16,1,0.3,1)" }} />
    </div>
  );
}

function Th({ children, t, align = "left" }) {
  return <th style={{ textAlign: align, padding: "9px 10px", fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", whiteSpace: "nowrap", borderBottom: `1px solid ${t.border}` }}>{children}</th>;
}
function Td({ children, t, align = "left", strong, color, mono, style }) {
  return <td className={mono ? "num" : undefined} style={{ textAlign: align, padding: "11px 10px", fontSize: 13.5, color: color || t.text, fontWeight: strong ? 600 : 400, borderBottom: `1px solid ${t.border}`, verticalAlign: "middle", ...style }}>{children}</td>;
}
const Dash = ({ t }) => <span style={{ color: t.faint }}>—</span>;

function LedgerRow({ label, value, sub, color, t, strong, indent }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, padding: "9px 0", borderBottom: `1px solid ${t.border}`, paddingLeft: indent ? 16 : 0 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, color: strong ? t.text : t.muted, fontWeight: strong ? 600 : 400 }}>{label}</div>
        {sub && <div style={{ fontSize: 11.5, color: t.faint, marginTop: 1 }}>{sub}</div>}
      </div>
      <div className="num" style={{ fontSize: strong ? 15 : 13.5, fontWeight: strong ? 700 : 600, color: color || t.text, fontFamily: FONT_DISPLAY, whiteSpace: "nowrap" }}>{value}</div>
    </div>
  );
}

function PayModeChip({ emp, t }) {
  if (emp.payMode === "fixo") return <Chip color={t.purple} small>Fixo mensal</Chip>;
  return null;
}

// ═══════════════════════════════════════════════════════
//  CALC ENGINE v7
//
//  Modos de pagamento do colaborador:
//    - "pontos" (padrão): recebe pontos da função × valor por ponto
//    - "fixo": recebe um valor fixo mensal (R$), pago pelo fundo,
//              sem consumir pontos. Advertências/suspensões (pontos)
//              não se aplicam; atestado, bônus e desconto em R$ sim.
//
//  Desconto em R$ (ocorrência "desconto"): valor livre deduzido do
//  colaborador, limitado ao que ele receberia. O valor retorna à Casa.
//
//  Modo do divisor:
//    - fixed: valor/ponto = fundo ÷ pontos configurados (fixos saem do saldo)
//    - proportional: valor/ponto = (fundo − fixos) ÷ pontos dos colaboradores por pontos
// ═══════════════════════════════════════════════════════
function calcEngine(config, roles, employees) {
  const descontos = config.descontos || [];
  const totalDescontos = descontos.reduce((s, d) => {
    if (d.tipo === "pct") return s + (config.totalTaxa * (d.valor || 0)) / 100;
    return s + (d.valor || 0);
  }, 0);
  const totalTaxaLiq = Math.max(0, config.totalTaxa - totalDescontos);

  const distPct = 100 - config.casaPct;
  const pool = (totalTaxaLiq * distPct) / 100;
  const casaBase = totalTaxaLiq - pool;
  const totalPontosConfig = config.totalPontos || 150;
  const divisorMode = config.divisorMode || "fixed";
  const saldoDestino = config.saldoDestino || "fundo";

  const isFixo = (emp) => emp.payMode === "fixo";
  const totalFixos = employees.reduce((s, emp) => s + (isFixo(emp) ? num(emp.valorFixo) : 0), 0);
  const qtdFixos = employees.filter(isFixo).length;

  const somaPontosBase = employees.reduce((s, emp) => {
    if (isFixo(emp)) return s;
    const role = roles.find((r) => r.id === emp.roleId);
    return s + (role ? role.points : 0);
  }, 0);

  const divisor = divisorMode === "proportional" ? Math.max(somaPontosBase, 1) : totalPontosConfig;
  const poolPontos = divisorMode === "proportional" ? Math.max(0, pool - totalFixos) : pool;
  const vpp = poolPontos / divisor;

  const empData = employees.map((emp) => {
    const role = roles.find((r) => r.id === emp.roleId);
    const fixo = isFixo(emp);
    const valorFixo = fixo ? num(emp.valorFixo) : 0;
    const ptsBase = fixo ? 0 : (role ? role.points : 0);
    let ptsLiq = ptsBase;
    let atdDias = 0;
    let retAtestadoBruto = 0;
    let ptsBonusCasa = 0;
    let descPersonalizadoBruto = 0;
    let qtdDescontos = 0;

    // base diária para atestado: pontos × vpp ÷ 30, ou valorFixo ÷ 30
    const baseMensal = fixo ? valorFixo : ptsBase * vpp;

    (emp.adjustments || []).forEach((adj) => {
      const atype = ADJ_TYPES.find((a) => a.key === adj.type);
      if (!atype) return;
      if (atype.special) {
        const dias = num(adj.atestadoDays);
        atdDias += dias;
        retAtestadoBruto += (baseMensal / 30) * dias;
      } else if (atype.custom) {
        descPersonalizadoBruto += Math.max(0, num(adj.valor));
        qtdDescontos += 1;
      } else if (atype.fromCasa) {
        ptsBonusCasa += atype.delta;
      } else if (!fixo) {
        ptsLiq += atype.delta;
      }
    });
    ptsLiq = Math.max(ptsLiq, 0);

    const valorBruto = fixo ? valorFixo : ptsLiq * vpp;
    const retAtestadoCap = Math.min(retAtestadoBruto, valorBruto);
    const aposAtestado = valorBruto - retAtestadoCap;
    const descPersonalizado = Math.min(descPersonalizadoBruto, aposAtestado);
    const valorFundo = aposAtestado - descPersonalizado;

    const valorBonus = Math.max(0, ptsBonusCasa * vpp);
    const valor = valorFundo + valorBonus;
    const ptsDescPuni = Math.max(0, ptsBase - ptsLiq);

    return {
      ...emp,
      fixo,
      valorFixo,
      ptsBase,
      ptsLiq,
      atdDias,
      descAtestado: retAtestadoCap,
      descPersonalizado,
      descPersonalizadoBruto,
      qtdDescontos,
      valorBruto,
      valorFundo,
      valorBonus,
      valor,
      ptsDescPuni,
      ptsBonusCasa,
      role,
    };
  });

  const totalPago = empData.reduce((s, e) => s + e.valor, 0);
  const totalPagoFundo = empData.reduce((s, e) => s + e.valorFundo, 0);
  const totalBonusCasa = empData.reduce((s, e) => s + e.valorBonus, 0);
  const totalPtsLiq = empData.reduce((s, e) => s + e.ptsLiq, 0);
  const retDescPontos = empData.reduce((s, e) => s + e.ptsDescPuni * vpp, 0);
  const retAtestados = empData.reduce((s, e) => s + e.descAtestado, 0);
  const retDescontosPers = empData.reduce((s, e) => s + e.descPersonalizado, 0);
  const totalRetorno = retDescPontos + retAtestados + retDescontosPers;
  const totalPagoFixos = empData.filter((e) => e.fixo).reduce((s, e) => s + e.valorBruto, 0);

  const saldoFundo = pool - totalPagoFundo - totalRetorno;
  const sobreDistribuicao = saldoFundo < -0.01;

  const casaFinal =
    casaBase +
    totalRetorno +
    (saldoDestino === "casa" && saldoFundo > 0 ? saldoFundo : 0) -
    totalBonusCasa;

  const verificacaoDelta = Math.abs(totalPagoFundo + totalRetorno + saldoFundo - pool);
  const integro = verificacaoDelta < 0.01;

  const ptsSemDono = Math.max(0, divisor - somaPontosBase);
  const valSemDono = Math.max(0, saldoFundo);

  return {
    empData,
    totalPtsLiq,
    totalPtsUsados: totalPtsLiq,
    somaPontosBase,
    divisor,
    ptsSemDono,
    pool,
    poolPontos,
    casaBase,
    casaFinal,
    vpp,
    totalPago,
    totalPagoFundo,
    totalPagoFixos,
    totalFixos,
    qtdFixos,
    totalBonusCasa,
    totalDescontos,
    totalTaxaLiq,
    retDescPontos,
    retAtestados,
    retDescontosPers,
    totalRetornoCasa: totalRetorno,
    valDescPontosCasa: retDescPontos,
    valDescAtestadoCasa: retAtestados,
    saldoFundo,
    valSemDono,
    distPct,
    divisorMode,
    saldoDestino,
    integro,
    verificacaoDelta,
    sobreDistribuicao,
    valorPorPonto: vpp,
    totalPontos: totalPontosConfig,
  };
}

// ═══════════════════════════════════════════════════════
//  RELATÓRIO (HTML para impressão / PDF)
// ═══════════════════════════════════════════════════════
function generatePDF({ config, empData, monthLbl, calc }) {
  const { pool, casaFinal, vpp: valorPorPonto, totalPtsLiq: totalPtsUsados, totalRetornoCasa, valDescPontosCasa, valDescAtestadoCasa, retDescontosPers, totalBonusCasa, totalDescontos, totalTaxaLiq, totalFixos, qtdFixos } = calc;
  const distPct = 100 - config.casaPct;
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const rows = [...empData].sort((a, b) => b.valor - a.valor).map((emp, i) => {
    const base = emp.fixo ? "—" : (emp.role?.points || 0);
    const adjs = (emp.adjustments || []).map((a) => {
      const at = ADJ_TYPES.find((x) => x.key === a.type);
      if (!at) return "";
      if (at.special) return `Atestado ${a.atestadoDays}d`;
      if (at.custom) return `Desconto ${fmt(a.valor)}`;
      return at.label;
    }).filter(Boolean).join(", ");
    return `<tr style="background:${i % 2 === 0 ? "#fff" : "#F8FAFC"}">
      <td style="padding:9px 12px;font-weight:600">${esc(emp.name)}</td>
      <td style="padding:9px 12px;color:#64748B;font-size:11.5px">${esc(emp.role?.name || "—")} · ${esc(emp.role?.sector || "—")}</td>
      <td style="padding:9px 12px;text-align:center">${emp.fixo ? `<span style="color:#6941C6;font-weight:600">Fixo</span>` : "Pontos"}</td>
      <td style="padding:9px 12px;text-align:center">${base}</td>
      <td style="padding:9px 12px;text-align:center;font-weight:700">${emp.fixo ? "—" : emp.ptsLiq}</td>
      <td style="padding:9px 12px;font-size:11px;color:#64748B">${esc(adjs) || "—"}</td>
      <td style="padding:9px 12px;text-align:right;color:#B42318">${emp.descAtestado + emp.descPersonalizado > 0 ? "-" + fmt(emp.descAtestado + emp.descPersonalizado) : "—"}</td>
      <td style="padding:9px 12px;text-align:right;color:#0E7C5B">${emp.valorBonus > 0 ? "+" + fmt(emp.valorBonus) : "—"}</td>
      <td style="padding:9px 12px;text-align:right;font-weight:700">${fmt(emp.valor)}</td>
      <td style="padding:9px 12px;font-family:monospace;font-size:11px;color:#0A2540">${esc(emp.pix) || "—"}</td>
    </tr>`;
  }).join("");

  const totalDistribuido = empData.reduce((s, e) => s + e.valor, 0);
  const descontosRows = (config.descontos || []).map((d) => {
    const valor = d.tipo === "pct" ? (config.totalTaxa * d.valor) / 100 : d.valor;
    return `<tr><td style="padding:6px 12px">${esc(d.nome)}</td><td style="padding:6px 12px;color:#64748B">${d.tipo === "pct" ? `${d.valor}%` : "Fixo"}</td><td style="padding:6px 12px;text-align:right;color:#B42318;font-weight:600">-${fmt(valor)}</td></tr>`;
  }).join("");

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/>
<title>Relatório de Taxa de Serviço — ${esc(monthLbl)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',system-ui,Arial,sans-serif;background:#fff;color:#0F172A;padding:36px;font-size:12.5px}
.header{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:16px;border-bottom:2px solid #0A2540;margin-bottom:24px}
.logo{font-size:20px;font-weight:800;letter-spacing:-0.3px;color:#0A2540}
.logo small{display:block;font-size:11px;font-weight:500;color:#64748B;letter-spacing:0.6px;text-transform:uppercase;margin-top:2px}
.meta{text-align:right;font-size:11.5px;color:#64748B;line-height:1.6}
.meta strong{display:block;font-size:14px;color:#0F172A}
.band{background:#0A2540;color:#fff;border-radius:10px;padding:18px 20px;display:grid;grid-template-columns:repeat(4,1fr);gap:0;margin-bottom:24px}
.band div+div{border-left:1px solid #FFFFFF22;padding-left:18px}
.band .l{font-size:10px;letter-spacing:0.8px;text-transform:uppercase;opacity:0.7;margin-bottom:6px}
.band .v{font-size:19px;font-weight:700;letter-spacing:-0.3px}
.band .s{font-size:10.5px;opacity:0.7;margin-top:4px}
.section{font-size:12px;font-weight:700;margin:22px 0 10px;color:#0A2540;letter-spacing:0.5px;text-transform:uppercase}
table{width:100%;border-collapse:collapse;font-size:12px}
thead th{padding:9px 12px;text-align:left;font-weight:600;font-size:10.5px;letter-spacing:0.5px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #CBD5E1}
tbody td{border-bottom:1px solid #EEF2F7}
tfoot td{padding:10px 12px;border-top:2px solid #0A2540;font-weight:700}
.ledger{border:1px solid #E3E8EF;border-radius:10px;padding:6px 16px;margin-top:16px}
.ledger .r{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #EEF2F7}
.ledger .r:last-child{border-bottom:none}
.ledger .r.strong{font-weight:700}
.obs{background:#F8FAFC;border:1px solid #E3E8EF;border-radius:8px;padding:12px 14px;margin-top:16px;font-size:12px;color:#334155}
.footer{text-align:center;font-size:10px;color:#94A3B8;margin-top:28px;padding-top:12px;border-top:1px solid #E3E8EF}
@media print{body{padding:16px}.band{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="header">
  <div class="logo">Taxa de Serviço<small>Relatório de distribuição</small></div>
  <div class="meta"><strong>${esc(monthLbl)}</strong>Emitido em ${new Date().toLocaleDateString("pt-BR")} · ${empData.length} colaborador(es)</div>
</div>
<div class="band">
  <div><div class="l">Total da taxa</div><div class="v">${fmt(config.totalTaxa)}</div><div class="s">${totalDescontos > 0 ? `líquido ${fmt(totalTaxaLiq)} após custos` : "valor arrecadado"}</div></div>
  <div><div class="l">Fundo colaboradores</div><div class="v">${fmt(pool)}</div><div class="s">${fmtPct(distPct)} do total líquido</div></div>
  <div><div class="l">Valor por ponto</div><div class="v">${fmt(valorPorPonto)}</div><div class="s">${totalPtsUsados}/${calc.divisor} pts${qtdFixos > 0 ? ` · ${qtdFixos} fixo(s)` : ""}</div></div>
  <div><div class="l">Casa recebe</div><div class="v">${fmt(casaFinal)}</div><div class="s">base + retornos − bônus</div></div>
</div>
${totalDescontos > 0 ? `
<div class="section">Custos deduzidos do total</div>
<table>
  <thead><tr><th>Descrição</th><th>Tipo</th><th style="text-align:right">Valor</th></tr></thead>
  <tbody>${descontosRows}</tbody>
  <tfoot><tr><td colspan="2">Total de custos</td><td style="text-align:right;color:#B42318">-${fmt(totalDescontos)}</td></tr></tfoot>
</table>` : ""}
<div class="section">Distribuição individual</div>
<table>
  <thead><tr><th>Colaborador</th><th>Função · Setor</th><th style="text-align:center">Modo</th><th style="text-align:center">Pts base</th><th style="text-align:center">Pts líq.</th><th>Ocorrências</th><th style="text-align:right">Descontos</th><th style="text-align:right">Bônus</th><th style="text-align:right">A receber</th><th>Chave Pix</th></tr></thead>
  <tbody>${rows}</tbody>
  <tfoot><tr><td colspan="4">Totais</td><td style="text-align:center">${totalPtsUsados} pts</td><td></td><td style="text-align:right;color:#B42318">-${fmt(valDescAtestadoCasa + retDescontosPers)}</td><td style="text-align:right;color:#0E7C5B">${totalBonusCasa > 0 ? "+" + fmt(totalBonusCasa) : "—"}</td><td style="text-align:right">${fmt(totalDistribuido)}</td><td></td></tr></tfoot>
</table>
<div class="ledger">
  <div class="r"><span>Fundo dos colaboradores (${fmtPct(distPct)} de ${fmt(totalTaxaLiq)})</span><span>${fmt(pool)}</span></div>
  ${qtdFixos > 0 ? `<div class="r"><span>Valores fixos mensais (${qtdFixos})</span><span>${fmt(totalFixos)}</span></div>` : ""}
  <div class="r"><span>Retorno à Casa — ocorrências (pontos)</span><span>+${fmt(valDescPontosCasa)}</span></div>
  <div class="r"><span>Retorno à Casa — atestados</span><span>+${fmt(valDescAtestadoCasa)}</span></div>
  <div class="r"><span>Retorno à Casa — descontos em R$</span><span>+${fmt(retDescontosPers)}</span></div>
  ${totalBonusCasa > 0 ? `<div class="r"><span>Bônus pagos pela Casa (não saem do fundo)</span><span>-${fmt(totalBonusCasa)}</span></div>` : ""}
  <div class="r"><span>Saldo do fundo</span><span>${fmt(calc.saldoFundo)}</span></div>
  <div class="r strong"><span>Casa recebe (base ${fmt(calc.casaBase)} + retornos ${fmt(totalRetornoCasa)} − bônus ${fmt(totalBonusCasa)})</span><span>${fmt(casaFinal)}</span></div>
</div>
${config.observacoes ? `<div class="obs"><strong>Observações do gestor:</strong> ${esc(config.observacoes)}</div>` : ""}
<div class="footer">Documento gerado automaticamente · Taxa de Serviço · ${new Date().toLocaleString("pt-BR")}</div>
</body></html>`;

  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.target = "_blank"; a.rel = "noopener";
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ═══════════════════════════════════════════════════════
//  ACCESS CONTROL SCREENS
// ═══════════════════════════════════════════════════════
function AccessScreen({ title, message, t, contactTitle }) {
  return (
    <div style={{ minHeight: "100vh", background: t.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div className="slide-up" style={{ maxWidth: 440, width: "100%", background: t.surface, border: `1px solid ${t.border}`, borderRadius: 12, padding: 32, textAlign: "center" }}>
        <div style={{ width: 44, height: 44, borderRadius: 10, background: t.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}><Icon name="lock" size={20} color={t.primary} /></div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700, color: t.text, marginBottom: 8 }}>{title}</div>
        <div style={{ fontSize: 13.5, color: t.muted, lineHeight: 1.7, marginBottom: 22 }}>{message}</div>
        <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: 16, marginBottom: 18, textAlign: "left" }}>
          <div style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 }}>{contactTitle}</div>
          <div style={{ fontSize: 14, fontWeight: 600, color: t.text }}>WhatsApp: (11) 99999-9999</div>
          <div style={{ fontSize: 13, color: t.muted, marginTop: 2 }}>taxa.servico@email.com</div>
        </div>
        <Btn onClick={() => signOut(auth)} variant="ghost" t={t} icon="logout">Sair da conta</Btn>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  LOGIN SCREEN
// ═══════════════════════════════════════════════════════
function LoginScreen() {
  const t = THEMES.light;
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("login");

  const handle = async () => {
    if (!email || !pass) { setError("Preencha e-mail e senha."); return; }
    setLoading(true); setError("");
    try {
      mode === "login"
        ? await signInWithEmailAndPassword(auth, email, pass)
        : await createUserWithEmailAndPassword(auth, email, pass);
    } catch (e) {
      const msgs = {
        "auth/user-not-found": "Usuário não encontrado.", "auth/wrong-password": "Senha incorreta.",
        "auth/invalid-email": "E-mail inválido.", "auth/email-already-in-use": "E-mail já cadastrado.",
        "auth/weak-password": "A senha precisa ter no mínimo 6 caracteres.", "auth/invalid-credential": "E-mail ou senha inválidos.",
      };
      setError(msgs[e.code] || e.message);
    }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", background: t.bg }} className="login-shell">
      <GlobalStyles theme={t} />
      <style>{`@media (max-width: 900px){ .login-shell{ grid-template-columns: 1fr !important; } .login-side{ display:none !important; } }`}</style>
      <div className="login-side" style={{ background: t.nav, color: "#fff", padding: 48, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 8, background: "#FFFFFF14", border: "1px solid #FFFFFF22", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 15 }}>TS</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16 }}>Taxa de Serviço</div>
        </div>
        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.8, maxWidth: 420 }}>Distribuição da taxa de serviço com transparência e controle.</div>
          <div style={{ fontSize: 14, color: "#C7D2E1", marginTop: 16, maxWidth: 420, lineHeight: 1.7 }}>Cadastre a equipe, registre ocorrências, feche o mês e gere o relatório com chave Pix de cada colaborador.</div>
        </div>
        <div style={{ fontSize: 12, color: "#8FA3BF" }}>Ambiente seguro · dados sincronizados em nuvem</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div className="slide-up" style={{ width: "100%", maxWidth: 400 }}>
          <div style={{ marginBottom: 28 }}>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 700, color: t.text, letterSpacing: -0.4 }}>{mode === "login" ? "Acessar conta" : "Criar conta"}</div>
            <div style={{ fontSize: 13.5, color: t.muted, marginTop: 6 }}>{mode === "login" ? "Informe suas credenciais para continuar." : "Preencha os dados para começar a usar."}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input label="E-mail" type="email" value={email} onChange={setEmail} placeholder="seu@email.com" t={t} />
            <Input label="Senha" type="password" value={pass} onChange={setPass} placeholder="••••••••" t={t} />
          </div>
          {error && <div style={{ marginTop: 14 }}><Notice tone="danger" t={t}>{error}</Notice></div>}
          <div style={{ marginTop: 22 }}>
            <Btn onClick={handle} disabled={loading} variant="primary" size="lg" fullWidth t={t}>{loading ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta"}</Btn>
          </div>
          <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: t.muted }}>
            {mode === "login" ? (
              <>Não tem conta? <span style={{ color: t.primary, cursor: "pointer", fontWeight: 600 }} onClick={() => { setMode("register"); setError(""); }}>Criar agora</span></>
            ) : (
              <>Já tem conta? <span style={{ color: t.primary, cursor: "pointer", fontWeight: 600 }} onClick={() => { setMode("login"); setError(""); }}>Entrar</span></>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  MAIN APP
// ═══════════════════════════════════════════════════════
const EMPTY_EMP_FORM = { name: "", roleId: "", pix: "", payMode: "pontos", valorFixo: 0 };
const EMPTY_ADJ_FORM = { type: "advertencia", note: "", atestadoDays: 1, valor: 0 };

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [license, setLicense] = useState(null);
  const [themeKey, setThemeKey] = useState("light");
  const t = THEMES[themeKey];

  const [currentMonth, setCurrentMonth] = useState(monthKey());
  const [availableMonths, setAvailableMonths] = useState([monthKey()]);
  const [tab, setTab] = useState("dashboard");

  const [config, setConfigState] = useState(CONFIG_DEFAULT);
  const [roles, setRolesState] = useState(ROLES_DEFAULT);
  const [employees, setEmployeesState] = useState([]);
  const [auditLog, setAuditLogState] = useState([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [userProfile, setUserProfile] = useState({ role: "admin", name: "" });

  // Modals
  const [showNewMonth, setShowNewMonth] = useState(false);
  const [newMonthVal, setNewMonthVal] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [showAudit, setShowAudit] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [adjTarget, setAdjTarget] = useState(null);
  const [adjForm, setAdjForm] = useState(EMPTY_ADJ_FORM);
  const [newEmpForm, setNewEmpForm] = useState(EMPTY_EMP_FORM);
  const [newRoleForm, setNewRoleForm] = useState({ name: "", sector: "", points: 10 });
  const [showNewEmp, setShowNewEmp] = useState(false);
  const [showDesconto, setShowDesconto] = useState(false);
  const [newDesconto, setNewDesconto] = useState({ nome: "", valor: 0, tipo: "fixo" });
  const [empSearch, setEmpSearch] = useState("");

  // ── Auth + License check ──
  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && db) {
        const snap = await get(ref(db, `users/${u.uid}/license`));
        setLicense(snap.exists() ? snap.val() : { active: true });
      } else {
        setLicense(null);
      }
      setAuthLoading(false);
    });
  }, []);

  const dbPath = useCallback((sub) => `users/${user?.uid}/${sub}`, [user]);
  const mPath = useCallback((sub) => `users/${user?.uid}/months/${currentMonth}/${sub}`, [user, currentMonth]);

  const logAudit = useCallback((action) => {
    if (!db || !user) return;
    push(ref(db, `users/${user.uid}/audit`), { action, user: user.email, time: now() });
  }, [user]);

  useEffect(() => {
    if (!db || !user) return;
    const u1 = onValue(ref(db, dbPath("roles")), (s) => {
      if (s.exists()) setRolesState(Object.values(s.val()));
      else { setRolesState(ROLES_DEFAULT); set(ref(db, dbPath("roles")), Object.fromEntries(ROLES_DEFAULT.map((r) => [r.id, r]))); }
    });
    const u2 = onValue(ref(db, dbPath("months")), (s) => {
      if (s.exists()) {
        const keys = Object.keys(s.val()).sort().reverse();
        setAvailableMonths([...new Set([...keys])].sort().reverse());
      } else { setAvailableMonths([monthKey()]); }
    });
    const u3 = onValue(ref(db, dbPath("userProfile")), (s) => {
      if (s.exists()) setUserProfile(s.val());
      else set(ref(db, dbPath("userProfile")), { role: "admin", name: user.email.split("@")[0] });
    });
    const u4 = onValue(ref(db, dbPath("audit")), (s) => {
      if (s.exists()) {
        const entries = Object.entries(s.val()).map(([id, val]) => ({ id, ...val })).slice(-50).reverse();
        setAuditLogState(entries);
      }
    });
    return () => { u1(); u2(); u3(); u4(); };
  }, [user, dbPath]);

  useEffect(() => {
    if (!db || !user) return;
    setDbLoading(true);
    setConfigState(CONFIG_DEFAULT);
    setEmployeesState([]);
    const u1 = onValue(ref(db, mPath("config")), (s) => {
      setConfigState(s.exists() ? { ...CONFIG_DEFAULT, ...s.val() } : CONFIG_DEFAULT);
    });
    const u2 = onValue(ref(db, mPath("employees")), (s) => {
      setEmployeesState(s.exists() ? Object.values(s.val()) : []);
      setDbLoading(false);
    });
    return () => { u1(); u2(); };
  }, [user, currentMonth, mPath]);

  const saveConfig = useCallback((c) => { if (db) set(ref(db, mPath("config")), c); }, [mPath]);
  const saveRoles = useCallback((r) => {
    if (!db) return;
    const o = {};
    r.forEach((x) => (o[x.id] = x));
    set(ref(db, dbPath("roles")), o);
  }, [dbPath]);
  const saveEmps = useCallback((e) => {
    if (!db) return;
    if (e.length === 0) { set(ref(db, mPath("employees")), null); return; }
    const o = {};
    e.forEach((x) => (o[x.id] = x));
    set(ref(db, mPath("employees")), o);
  }, [mPath]);

  const setConfig = (c) => { setConfigState(c); saveConfig(c); };
  const setRoles = (r) => { setRolesState(r); saveRoles(r); };
  const setEmployees = (e) => { setEmployeesState(e); saveEmps(e); };

  // Sanitiza colaborador (Firebase não aceita undefined)
  const cleanEmp = (e) => ({
    id: e.id,
    name: (e.name || "").trim(),
    roleId: e.roleId || "",
    pix: (e.pix || "").trim(),
    payMode: e.payMode === "fixo" ? "fixo" : "pontos",
    valorFixo: e.payMode === "fixo" ? Math.max(0, num(e.valorFixo)) : 0,
    adjustments: (e.adjustments || []).map((a) => ({
      id: a.id, type: a.type, note: a.note || "",
      atestadoDays: num(a.atestadoDays), valor: num(a.valor),
    })),
  });

  // ── Criar novo mês copiando funcionários do último mês ──
  const createNewMonth = async (autoCopy) => {
    const key = newMonthVal;
    setAvailableMonths((prev) => [...new Set([key, ...prev])].sort().reverse());

    if (autoCopy) {
      const lastMonth = availableMonths[0];
      let sourceEmployees = employees;
      if (lastMonth && lastMonth !== currentMonth) {
        try {
          const snap = await get(ref(db, `users/${user.uid}/months/${lastMonth}/employees`));
          if (snap.exists()) sourceEmployees = Object.values(snap.val());
        } catch (e) {
          sourceEmployees = employees;
        }
      }
      if (sourceEmployees.length > 0) {
        const fresh = sourceEmployees.map((e) => cleanEmp({ ...e, id: uid(), adjustments: [] }));
        const o = {};
        fresh.forEach((x) => (o[x.id] = x));
        await set(ref(db, `users/${user.uid}/months/${key}/employees`), o);
        toast(`${fresh.length} colaboradores copiados de ${monthLabel(lastMonth || currentMonth)}`, "info");
      }
    }

    setCurrentMonth(key);
    setShowNewMonth(false);
    setTab("dashboard");
    logAudit(`Novo mês criado: ${monthLabel(key)}`);
  };

  // ── Employee CRUD ──
  const addEmployee = () => {
    const roleId = newEmpForm.roleId || roles[0]?.id || "";
    if (!newEmpForm.name.trim() || !roleId) { toast("Preencha nome e função", "error"); return; }
    if (newEmpForm.payMode === "fixo" && num(newEmpForm.valorFixo) <= 0) { toast("Informe o valor fixo mensal", "error"); return; }
    const emp = cleanEmp({ ...newEmpForm, roleId, id: uid(), adjustments: [] });
    setEmployees([...employees, emp]);
    logAudit(`Colaborador adicionado: ${emp.name}${emp.payMode === "fixo" ? ` (fixo ${fmt(emp.valorFixo)})` : ""}`);
    toast(`${emp.name} adicionado`, "success");
    setNewEmpForm({ ...EMPTY_EMP_FORM, roleId: roles[0]?.id || "" });
    setShowNewEmp(false);
  };
  const removeEmployee = (id) => {
    const e = employees.find((x) => x.id === id);
    if (!window.confirm(`Remover ${e?.name} deste mês?`)) return;
    setEmployees(employees.filter((x) => x.id !== id));
    logAudit(`Colaborador removido: ${e?.name}`);
    toast(`${e?.name} removido`, "info");
  };
  const updateEmployee = (id, patch) => setEmployees(employees.map((e) => (e.id !== id ? e : cleanEmp({ ...e, ...patch }))));
  const saveEditingEmp = () => {
    if (!editingEmp) return;
    if (!editingEmp.name.trim()) { toast("Informe o nome", "error"); return; }
    if (editingEmp.payMode === "fixo" && num(editingEmp.valorFixo) <= 0) { toast("Informe o valor fixo mensal", "error"); return; }
    updateEmployee(editingEmp.id, { name: editingEmp.name, roleId: editingEmp.roleId, pix: editingEmp.pix, payMode: editingEmp.payMode, valorFixo: editingEmp.valorFixo });
    logAudit(`Colaborador editado: ${editingEmp.name}`);
    toast("Colaborador atualizado", "success");
    setEditingEmp(null);
  };

  const addAdj = () => {
    if (!adjTarget) return;
    const adjType = ADJ_TYPES.find((a) => a.key === adjForm.type);
    if (!adjType) return;
    if (adjType.custom && num(adjForm.valor) <= 0) { toast("Informe o valor do desconto", "error"); return; }
    if (adjType.special && num(adjForm.atestadoDays) <= 0) { toast("Informe os dias de atestado", "error"); return; }
    const adj = { id: uid(), type: adjForm.type, note: adjForm.note || "", atestadoDays: num(adjForm.atestadoDays), valor: num(adjForm.valor) };
    const target = employees.find((e) => e.id === adjTarget);
    updateEmployee(adjTarget, { adjustments: [...(target?.adjustments || []), adj] });
    logAudit(`Ocorrência: ${adjType.label}${adjType.custom ? ` ${fmt(adj.valor)}` : ""} em ${target?.name}`);
    toast(`${adjType.label} registrada`, "success");
    setAdjTarget(null);
  };
  const removeAdj = (empId, adjId) => updateEmployee(empId, { adjustments: (employees.find((e) => e.id === empId)?.adjustments || []).filter((a) => a.id !== adjId) });

  const addRole = () => {
    if (!newRoleForm.name || !newRoleForm.sector) { toast("Preencha nome e setor", "error"); return; }
    setRoles([...roles, { id: uid(), ...newRoleForm, points: Math.max(1, num(newRoleForm.points)) }]);
    setNewRoleForm({ name: "", sector: "", points: 10 });
    toast("Função adicionada", "success");
  };

  const addDesconto = () => {
    if (!newDesconto.nome || newDesconto.valor <= 0) { toast("Preencha nome e valor do custo", "error"); return; }
    const descontos = [...(config.descontos || []), { id: uid(), ...newDesconto }];
    setConfig({ ...config, descontos });
    setNewDesconto({ nome: "", valor: 0, tipo: "fixo" });
    setShowDesconto(false);
    toast(`Custo "${newDesconto.nome}" adicionado`, "success");
    logAudit(`Custo adicionado: ${newDesconto.nome}`);
  };
  const removeDesconto = (id) => {
    const descontos = (config.descontos || []).filter((d) => d.id !== id);
    setConfig({ ...config, descontos });
    toast("Custo removido", "info");
  };

  const calc = useMemo(() => calcEngine(config, roles, employees), [config, roles, employees]);

  const { empData, totalPtsLiq: totalPtsUsados, pool, casaFinal, vpp: valorPorPonto, totalRetornoCasa, valDescPontosCasa, valDescAtestadoCasa, retDescontosPers, ptsSemDono, valSemDono, distPct, integro, sobreDistribuicao, totalBonusCasa, totalDescontos, totalTaxaLiq, qtdFixos, totalFixos } = calc;
  const totalDistribuido = calc.totalPago;

  const tabs = [
    { id: "dashboard", label: "Visão geral", icon: "dashboard" },
    { id: "employees", label: "Colaboradores", icon: "users" },
    { id: "calc", label: "Cálculo", icon: "calc" },
    { id: "saldo", label: "Saldo e retornos", icon: "scale" },
    { id: "config", label: "Configuração", icon: "config" },
    { id: "historico", label: "Histórico", icon: "history" },
  ];
  const tabTitle = tabs.find((x) => x.id === tab)?.label || "";

  const spinner = (msg) => (
    <div style={{ minHeight: "100vh", background: THEMES.light.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: THEMES.light.muted, fontFamily: FONT_BODY, fontSize: 14 }}>{msg}</div>
    </div>
  );
  if (authLoading) return spinner("Verificando sessão...");
  if (!user) return <LoginScreen />;
  if (license === null) return spinner("Verificando licença...");
  if (!license.active) return <><GlobalStyles theme={t} /><AccessScreen t={t} title="Acesso suspenso" message={license.reason || "Sua licença expirou ou está inativa. Entre em contato para renovar o acesso."} contactTitle="Suporte e renovação" /></>;
  if (license.expiresAt) {
    const exp = new Date(license.expiresAt);
    exp.setHours(23, 59, 59, 999);
    if (exp < new Date()) return <><GlobalStyles theme={t} /><AccessScreen t={t} title="Licença expirada" message={`Seu acesso expirou em ${exp.toLocaleDateString("pt-BR")}. Renove para continuar usando o sistema.`} contactTitle="Renovar agora" /></>;
  }

  const daysLeft = license?.expiresAt ? Math.ceil((new Date(license.expiresAt + "T23:59:59").getTime() - Date.now()) / 86400000) : null;
  const filteredEmps = empData.filter((e) => !empSearch || e.name.toLowerCase().includes(empSearch.toLowerCase()) || (e.role?.name || "").toLowerCase().includes(empSearch.toLowerCase()));
  const currentAdjType = ADJ_TYPES.find((a) => a.key === adjForm.type);
  const adjTargetEmp = adjTarget ? empData.find((e) => e.id === adjTarget) : null;
  const adjOptions = ADJ_TYPES.filter((a) => !(adjTargetEmp?.fixo && !a.special && !a.custom && !a.fromCasa));

  const openPdf = () => generatePDF({ config, empData, monthLbl: monthLabel(currentMonth), calc });

  return (
    <div style={{ minHeight: "100vh", background: t.bg, color: t.text }}>
      <GlobalStyles theme={t} />
      <ToastContainer theme={t} />

      <div className="app-shell">
        {/* ── NAVEGAÇÃO LATERAL ── */}
        <div className="app-nav-wrap" style={{ background: t.nav }}>
        <nav className="app-nav" style={{ background: t.nav, color: t.navText, display: "flex", flexDirection: "column", padding: "20px 14px", borderRight: `1px solid ${t.navBorder}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px", marginBottom: 22 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "#FFFFFF14", border: "1px solid #FFFFFF22", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 13, color: "#fff" }}>TS</div>
            <div>
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 14.5, color: "#fff", lineHeight: 1.1 }}>Taxa de Serviço</div>
              <div style={{ fontSize: 11, color: t.navText, marginTop: 2 }}>Gestão de distribuição</div>
            </div>
          </div>

          <div className="app-nav-list">
            {tabs.map((tab_) => {
              const active = tab === tab_.id;
              return (
                <button key={tab_.id} className="nav-item" onClick={() => setTab(tab_.id)} style={{ display: "flex", alignItems: "center", gap: 10, background: active ? t.navActiveBg : "transparent", color: active ? t.navActive : t.navText, border: "none", borderRadius: 7, padding: "9px 10px", cursor: "pointer", fontWeight: active ? 600 : 500, fontSize: 13.5, textAlign: "left", whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s", position: "relative" }}>
                  {active && <span style={{ position: "absolute", left: 0, top: 8, bottom: 8, width: 3, borderRadius: 3, background: "#fff" }} />}
                  <Icon name={tab_.icon} size={16} />
                  {tab_.label}
                </button>
              );
            })}
          </div>

          <div className="app-nav-bottom" style={{ paddingTop: 20 }}>
            <div style={{ borderTop: `1px solid ${t.navBorder}`, paddingTop: 16 }}>
              <div style={{ fontSize: 10.5, letterSpacing: 0.8, textTransform: "uppercase", color: t.navText, marginBottom: 8, padding: "0 4px" }}>Sessão</div>
              <div style={{ fontSize: 12.5, color: "#fff", padding: "0 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={user.email}>{user.email}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, padding: "0 4px" }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#2DBE8A" }} />
                <span style={{ fontSize: 11.5, color: t.navText }}>Sincronizado</span>
              </div>
              {daysLeft !== null && daysLeft <= 7 && <div style={{ marginTop: 10, fontSize: 11.5, color: "#F0A050", padding: "0 4px" }}>Licença expira em {daysLeft} dia(s)</div>}
            </div>
          </div>
        </nav>
        </div>

        {/* ── CONTEÚDO ── */}
        <div style={{ minWidth: 0 }}>
          <header style={{ background: t.surface, borderBottom: `1px solid ${t.border}`, position: "sticky", top: 0, zIndex: 100 }}>
            <div style={{ padding: "0 28px", display: "flex", alignItems: "center", gap: 14, minHeight: 60, flexWrap: "wrap" }}>
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16, color: t.text, letterSpacing: -0.2 }}>{tabTitle}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 6, padding: "4px 6px 4px 10px" }}>
                <Icon name="calendar" size={14} color={t.muted} />
                <select value={currentMonth} onChange={(e) => setCurrentMonth(e.target.value)} style={{ background: "transparent", border: "none", color: t.text, fontSize: 13, fontWeight: 600, cursor: "pointer", outline: "none", padding: "3px 4px" }}>
                  {availableMonths.map((m) => <option key={m} value={m} style={{ background: t.surface, color: t.text }}>{monthLabel(m)}</option>)}
                </select>
                <button onClick={() => setShowNewMonth(true)} title="Novo mês" style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 4, width: 26, height: 26, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: t.primary }}><Icon name="plus" size={13} /></button>
              </div>
              <div style={{ flex: 1 }} />
              <div className="topbar-actions">
                {sobreDistribuicao && <Chip color={t.red}>Saldo do fundo negativo</Chip>}
                <Chip color={t.muted}>{employees.length} colaborador(es)</Chip>
                <IconBtn onClick={() => setThemeKey((k) => (k === "dark" ? "light" : "dark"))} icon={themeKey === "dark" ? "sun" : "moon"} t={t} title="Alternar tema" />
                <IconBtn onClick={() => setShowAudit(true)} icon="log" t={t} title="Registro de atividades" />
                <Btn onClick={() => signOut(auth)} variant="ghost" size="sm" t={t} icon="logout">Sair</Btn>
              </div>
            </div>
          </header>

          <main style={{ maxWidth: 1240, margin: "0 auto", padding: "26px 28px 60px", opacity: dbLoading ? 0.5 : 1, transition: "opacity 0.2s" }} className="fade-in">

            {/* ══ VISÃO GERAL ══ */}
            {tab === "dashboard" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 700, color: t.text, letterSpacing: -0.6, lineHeight: 1.1 }}>{monthLabel(currentMonth)}</div>
                    <div style={{ fontSize: 13, color: t.muted, marginTop: 6 }}>Resumo do período e situação do fundo.</div>
                  </div>
                  <Btn onClick={openPdf} variant="secondary" t={t} icon="download">Relatório</Btn>
                </div>

                {/* Faixa de resumo — estilo extrato bancário */}
                <div className="band-grid" style={{ background: t.nav, color: "#fff", borderRadius: 12, overflow: "hidden" }}>
                  {[
                    { l: "Total da taxa", v: fmt(config.totalTaxa), s: totalDescontos > 0 ? `líquido ${fmt(totalTaxaLiq)} após custos` : "valor arrecadado no mês" },
                    { l: "Fundo dos colaboradores", v: fmt(pool), s: `${fmtPct(distPct)} do total líquido` },
                    { l: "Distribuído", v: fmt(totalDistribuido), s: `${totalPtsUsados}/${calc.divisor} pts${qtdFixos > 0 ? ` · ${qtdFixos} fixo(s)` : ""}` },
                    { l: "Casa recebe", v: fmt(casaFinal), s: "base + retornos − bônus" },
                  ].map((x) => (
                    <div key={x.l} className="band-cell" style={{ padding: "18px 22px" }}>
                      <div style={{ fontSize: 10.5, letterSpacing: 0.8, textTransform: "uppercase", color: "#C7D2E1", marginBottom: 8 }}>{x.l}</div>
                      <div className="num" style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1 }}>{x.v}</div>
                      <div style={{ fontSize: 11.5, color: "#C7D2E1", marginTop: 8 }}>{x.s}</div>
                    </div>
                  ))}
                </div>

                {sobreDistribuicao && (
                  <Notice tone="danger" title="O fundo não cobre os pagamentos" t={t}>
                    Os pagamentos e retornos superam o fundo em {fmt(Math.abs(calc.saldoFundo))}. Revise os valores fixos mensais, o total de pontos configurado ou as ocorrências.
                  </Notice>
                )}
                {totalDescontos > 0 && (
                  <Notice tone="warning" title={`Custos ativos: ${(config.descontos || []).map((d) => d.nome).join(", ")}`} t={t}>
                    {fmt(totalDescontos)} deduzidos do total antes do cálculo. Base do cálculo: {fmt(totalTaxaLiq)}.
                  </Notice>
                )}

                <div className="stat-grid">
                  <Stat t={t} title="Valor por ponto" value={fmt(valorPorPonto)} sub={`÷ ${calc.divisor} pts (${calc.divisorMode === "proportional" ? "proporcional" : "fixo"})`} />
                  <Stat t={t} title="Retorno à Casa" value={fmt(totalRetornoCasa)} sub="ocorrências, atestados e descontos" color={t.red} />
                  <Stat t={t} title="Bônus pagos pela Casa" value={fmt(totalBonusCasa)} sub="não saem do fundo" color={t.green} />
                  <Stat t={t} title="Saldo do fundo" value={fmt(calc.saldoFundo)} sub={sobreDistribuicao ? "saldo negativo" : calc.saldoDestino === "casa" ? "retorna à Casa" : `${ptsSemDono} pts sem destino`} color={sobreDistribuicao ? t.red : t.orange} />
                  {qtdFixos > 0 && <Stat t={t} title="Valores fixos" value={fmt(totalFixos)} sub={`${qtdFixos} colaborador(es) com valor fixo`} color={t.purple} />}
                </div>

                <div className="grid-2">
                  <Card t={t} title={`Distribuição de ${calc.divisor} pontos`} subtitle="Pontos consumidos pelos colaboradores por pontos.">
                    <div style={{ height: 10, borderRadius: 5, overflow: "hidden", display: "flex", marginBottom: 14, background: t.track }}>
                      <div style={{ width: `${Math.min((totalPtsUsados / calc.divisor) * 100, 100)}%`, background: sobreDistribuicao ? t.red : t.primary, transition: "width 0.6s cubic-bezier(0.16,1,0.3,1)" }} />
                    </div>
                    <LedgerRow t={t} label="Pontos distribuídos" value={`${totalPtsUsados} pts`} />
                    <LedgerRow t={t} label="Pontos sem destino" value={`${ptsSemDono} pts`} sub={fmt(valSemDono)} />
                    {qtdFixos > 0 && <LedgerRow t={t} label="Valores fixos (fora dos pontos)" value={fmt(totalFixos)} color={t.purple} />}
                    <LedgerRow t={t} label="Retorno por ocorrências" value={`+${fmt(valDescPontosCasa)}`} color={t.red} />
                    <LedgerRow t={t} label="Retorno por atestados" value={`+${fmt(valDescAtestadoCasa)}`} color={t.red} />
                    <LedgerRow t={t} label="Retorno por descontos em R$" value={`+${fmt(retDescontosPers)}`} color={t.red} />
                    <LedgerRow t={t} label="Total retornado à Casa" value={`+${fmt(totalRetornoCasa)}`} color={t.red} strong />
                  </Card>
                  <Card t={t} title="Maiores valores do mês" subtitle="Ordenado pelo valor a receber.">
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {(() => {
                        const top = [...empData].sort((a, b) => b.valor - a.valor).slice(0, 8);
                        const max = Math.max(...top.map((e) => e.valor), 1);
                        return top.map((e, i) => (
                          <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div className="num" style={{ width: 20, fontSize: 12, color: t.faint, fontWeight: 600, textAlign: "right" }}>{i + 1}</div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, gap: 8 }}>
                                <span style={{ fontSize: 13, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.name} <span style={{ color: t.muted, fontWeight: 400 }}>· {e.fixo ? "Fixo" : `${e.ptsLiq} pts`}</span></span>
                                <span className="num" style={{ fontSize: 13, fontWeight: 700, color: t.text, flexShrink: 0 }}>{fmt(e.valor)}</span>
                              </div>
                              <MiniBar value={e.valor} max={max} color={e.fixo ? t.purple : t.primary} t={t} />
                            </div>
                          </div>
                        ));
                      })()}
                      {empData.length === 0 && <div style={{ textAlign: "center", color: t.muted, fontSize: 13, padding: "20px 0" }}>Nenhum colaborador cadastrado neste mês.</div>}
                    </div>
                  </Card>
                </div>

                <Card t={t} title="Observações do período" subtitle="Aparecem no relatório.">
                  <textarea value={config.observacoes || ""} onChange={(e) => setConfig({ ...config, observacoes: e.target.value })} placeholder="Ex.: fechamento com dois feriados; conferido com o gerente." style={{ width: "100%", background: t.input, border: `1px solid ${t.border}`, borderRadius: 6, color: t.text, padding: "10px 12px", fontSize: 13.5, resize: "vertical", minHeight: 80, outline: "none" }} />
                </Card>
              </div>
            )}

            {/* ══ COLABORADORES ══ */}
            {tab === "employees" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: -0.4 }}>{employees.length} colaborador(es)</div>
                    <div style={{ fontSize: 13, color: t.muted, marginTop: 4 }}>{qtdFixos > 0 ? `${employees.length - qtdFixos} por pontos · ${qtdFixos} com valor fixo` : "Todos por pontos"}</div>
                  </div>
                  <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <input value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="Buscar por nome ou função" style={{ background: t.input, border: `1px solid ${t.border}`, borderRadius: 6, padding: "8px 12px", fontSize: 13, color: t.text, outline: "none", minWidth: 220 }} />
                    <Btn onClick={() => { setNewEmpForm({ ...EMPTY_EMP_FORM, roleId: roles[0]?.id || "" }); setShowNewEmp(true); }} variant="primary" t={t} icon="plus">Adicionar colaborador</Btn>
                  </div>
                </div>

                {employees.length === 0 && (
                  <Card t={t} style={{ textAlign: "center", padding: "56px 24px" }}>
                    <div style={{ width: 44, height: 44, borderRadius: 10, background: t.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}><Icon name="users" size={20} color={t.primary} /></div>
                    <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>Nenhum colaborador neste mês</div>
                    <div style={{ fontSize: 13, color: t.muted, marginBottom: 18 }}>Adicione a equipe para calcular a distribuição.</div>
                    <Btn onClick={() => setShowNewEmp(true)} variant="primary" t={t} icon="plus">Adicionar colaborador</Btn>
                  </Card>
                )}

                {filteredEmps.map((emp) => {
                  const base = emp.ptsBase;
                  const diff = emp.ptsLiq - base;
                  const totalDesc = emp.descAtestado + emp.descPersonalizado;
                  return (
                    <Card key={emp.id} t={t} padding={0}>
                      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 20px", flexWrap: "wrap" }}>
                        <div className="num" style={{ width: 46, height: 46, borderRadius: 10, background: emp.fixo ? t.purple + "14" : t.primarySoft, border: `1px solid ${emp.fixo ? t.purple + "33" : t.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: emp.fixo ? t.purple : t.primary, fontSize: emp.fixo ? 11 : 17, flexShrink: 0, fontFamily: FONT_DISPLAY }}>{emp.fixo ? "FIXO" : emp.ptsLiq}</div>
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3, flexWrap: "wrap" }}>
                            <div style={{ fontWeight: 600, fontSize: 15 }}>{emp.name}</div>
                            <PayModeChip emp={emp} t={t} />
                            {!emp.fixo && diff !== 0 && <Chip color={diff < 0 ? t.red : t.green} small>{diff > 0 ? "+" : ""}{diff} pts</Chip>}
                            {emp.atdDias > 0 && <Chip color={t.blue} small>{emp.atdDias}d atestado</Chip>}
                            {emp.qtdDescontos > 0 && <Chip color={t.purple} small>desconto −{fmt(emp.descPersonalizado)}</Chip>}
                            {emp.valorBonus > 0 && <Chip color={t.green} small>bônus +{fmt(emp.valorBonus)}</Chip>}
                          </div>
                          <div style={{ fontSize: 12.5, color: t.muted, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <span>{emp.role?.name || "Sem função"} · {emp.role?.sector || "—"}</span>
                            <span style={{ color: t.faint }}>·</span>
                            <span>{emp.fixo ? `Fixo ${fmt(emp.valorFixo)}/mês` : `Base ${base} pts`}</span>
                            <span style={{ color: t.faint }}>·</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: emp.pix ? FONT_MONO : "inherit", fontSize: emp.pix ? 12 : 12.5, color: emp.pix ? t.text : t.faint }}><Icon name="pix" size={12} color={emp.pix ? t.green : t.faint} />{emp.pix || "Pix não informado"}</span>
                          </div>
                        </div>
                        <div style={{ textAlign: "right", marginRight: 6 }}>
                          <div className="num" style={{ fontWeight: 700, fontSize: 20, color: t.text, fontFamily: FONT_DISPLAY, letterSpacing: -0.3 }}>{fmt(emp.valor)}</div>
                          {totalDesc > 0 && <div style={{ fontSize: 11.5, color: t.red }}>−{fmt(totalDesc)} retornam à Casa</div>}
                          {emp.valorBonus > 0 && <div style={{ fontSize: 11.5, color: t.green }}>inclui bônus pago pela Casa</div>}
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <IconBtn onClick={() => setEditingEmp({ id: emp.id, name: emp.name, roleId: emp.roleId, pix: emp.pix || "", payMode: emp.payMode || "pontos", valorFixo: emp.valorFixo || 0 })} icon="edit" t={t} title="Editar" />
                          <IconBtn onClick={() => removeEmployee(emp.id)} icon="trash" t={t} title="Remover" color={t.red} />
                        </div>
                      </div>
                      <div style={{ padding: "12px 20px 14px", borderTop: `1px solid ${t.border}`, background: t.bg + "80", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", marginRight: 4 }}>Ocorrências</span>
                        {(emp.adjustments || []).length === 0 && <span style={{ fontSize: 12.5, color: t.faint }}>Nenhuma registrada</span>}
                        {(emp.adjustments || []).map((adj) => {
                          const aType = ADJ_TYPES.find((a) => a.key === adj.type);
                          const c = aType?.color || t.muted;
                          return (
                            <span key={adj.id} style={{ background: c + "12", border: `1px solid ${c}33`, borderRadius: 5, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                              <span style={{ color: c, fontWeight: 600 }}>{aType?.label}</span>
                              {aType?.special && <span style={{ color: t.muted }}>{adj.atestadoDays}d · −{fmt((( emp.fixo ? emp.valorFixo : (emp.role?.points || 0) * valorPorPonto) / 30) * num(adj.atestadoDays))}</span>}
                              {aType?.custom && <span style={{ color: t.muted }}>−{fmt(adj.valor)}</span>}
                              {aType?.fromCasa && <span style={{ color: t.muted }}>+{aType.delta} pt (Casa)</span>}
                              {!aType?.special && !aType?.custom && !aType?.fromCasa && <span style={{ color: t.muted }}>{aType?.delta} pt</span>}
                              {adj.note && <span style={{ color: t.faint }}>· {adj.note}</span>}
                              <button onClick={() => removeAdj(emp.id, adj.id)} title="Remover ocorrência" style={{ background: "none", border: "none", color: t.muted, cursor: "pointer", display: "inline-flex", padding: 0 }}><Icon name="close" size={12} /></button>
                            </span>
                          );
                        })}
                        <div style={{ flex: 1 }} />
                        <Btn onClick={() => { setAdjTarget(emp.id); setAdjForm({ ...EMPTY_ADJ_FORM, type: emp.fixo ? "desconto" : "advertencia" }); }} variant="ghost" size="sm" t={t} icon="plus">Registrar ocorrência</Btn>
                      </div>
                    </Card>
                  );
                })}
                {employees.length > 0 && filteredEmps.length === 0 && <div style={{ textAlign: "center", color: t.muted, fontSize: 13, padding: 24 }}>Nenhum colaborador encontrado para "{empSearch}".</div>}
              </div>
            )}

            {/* ══ CÁLCULO ══ */}
            {tab === "calc" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: -0.4 }}>Cálculo — {monthLabel(currentMonth)}</div>
                    <div style={{ fontSize: 13, color: t.muted, marginTop: 4 }}>Memória de cálculo e distribuição individual.</div>
                  </div>
                  <Btn onClick={openPdf} variant="secondary" t={t} icon="download">Relatório</Btn>
                </div>

                <div className="stat-grid">
                  <Stat t={t} title="Total da taxa" value={fmt(config.totalTaxa)} sub={totalDescontos > 0 ? `líquido ${fmt(totalTaxaLiq)}` : monthLabel(currentMonth)} />
                  {totalDescontos > 0 && <Stat t={t} title="Custos" value={`−${fmt(totalDescontos)}`} color={t.orange} sub={`${(config.descontos || []).length} item(ns)`} />}
                  <Stat t={t} title="Casa (base)" value={fmt(calc.casaBase)} sub={fmtPct(config.casaPct)} />
                  <Stat t={t} title="Fundo dos colaboradores" value={fmt(pool)} sub={fmtPct(distPct)} />
                  <Stat t={t} title="Valor por ponto" value={fmt(valorPorPonto)} sub={`÷ ${calc.divisor} pts`} />
                  <Stat t={t} title="Retorno à Casa" value={fmt(totalRetornoCasa)} color={t.red} sub="ocorrências + atestados + descontos" />
                  <Stat t={t} title="Casa recebe (total)" value={fmt(casaFinal)} sub="base + retornos − bônus" />
                </div>

                <Card t={t} title="Distribuição individual" subtitle="Ordenado pelo valor a receber." action={<Chip color={totalPtsUsados > calc.divisor ? t.red : t.primary}>{totalPtsUsados} / {calc.divisor} pts</Chip>}>
                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead>
                        <tr>
                          <Th t={t}>Colaborador</Th><Th t={t}>Função · Setor</Th><Th t={t} align="center">Pts base</Th><Th t={t} align="center">Pts líq.</Th><Th t={t}>Ocorrências</Th><Th t={t} align="right">Descontos</Th><Th t={t} align="right">Bônus</Th><Th t={t} align="right">A receber</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...empData].sort((a, b) => b.valor - a.valor).map((emp) => {
                          const base = emp.ptsBase, diff = emp.ptsLiq - base;
                          const desc = emp.descAtestado + emp.descPersonalizado;
                          return (
                            <tr key={emp.id} className="row-hover">
                              <Td t={t} strong style={{ whiteSpace: "nowrap" }}>{emp.name}<div style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 400, color: emp.pix ? t.muted : t.faint, marginTop: 2 }}>{emp.pix ? `Pix ${emp.pix}` : "Pix não informado"}</div></Td>
                              <Td t={t} color={t.muted} style={{ fontSize: 12.5 }}>{emp.role?.name} · {emp.role?.sector}</Td>
                              <Td t={t} align="center" mono color={t.muted}>{emp.fixo ? <Chip color={t.purple} small>Fixo</Chip> : base}</Td>
                              <Td t={t} align="center" mono>{emp.fixo ? <span style={{ fontSize: 12, color: t.purple }}>{fmt(emp.valorFixo)}</span> : <span style={{ fontWeight: 700, color: diff < 0 ? t.red : diff > 0 ? t.green : t.text }}>{emp.ptsLiq}{diff !== 0 && <span style={{ fontSize: 11, marginLeft: 4, fontWeight: 500 }}>({diff > 0 ? "+" : ""}{diff})</span>}</span>}</Td>
                              <Td t={t}>
                                {(emp.adjustments?.length || 0) > 0 ? (
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {emp.adjustments.map((adj) => {
                                      const aType = ADJ_TYPES.find((a) => a.key === adj.type);
                                      return <Chip key={adj.id} color={aType?.color || t.muted} small>{aType?.custom ? `Desconto ${fmt(adj.valor)}` : aType?.special ? `Atestado ${adj.atestadoDays}d` : aType?.label}</Chip>;
                                    })}
                                  </div>
                                ) : <Dash t={t} />}
                              </Td>
                              <Td t={t} align="right" mono color={t.red}>{desc > 0 ? `−${fmt(desc)}` : <Dash t={t} />}</Td>
                              <Td t={t} align="right" mono color={t.green}>{emp.valorBonus > 0 ? `+${fmt(emp.valorBonus)}` : <Dash t={t} />}</Td>
                              <Td t={t} align="right" mono strong style={{ fontSize: 14.5, fontFamily: FONT_DISPLAY }}>{fmt(emp.valor)}</Td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={3} style={{ padding: "12px", fontWeight: 700, fontSize: 12.5, color: t.text, borderTop: `2px solid ${t.borderStrong}` }}>Totais</td>
                          <td className="num" style={{ padding: "12px", fontWeight: 700, textAlign: "center", borderTop: `2px solid ${t.borderStrong}`, whiteSpace: "nowrap" }}>{totalPtsUsados} pts</td>
                          <td style={{ borderTop: `2px solid ${t.borderStrong}` }} />
                          <td className="num" style={{ padding: "12px", fontWeight: 700, color: t.red, textAlign: "right", borderTop: `2px solid ${t.borderStrong}` }}>−{fmt(valDescAtestadoCasa + retDescontosPers)}</td>
                          <td className="num" style={{ padding: "12px", fontWeight: 700, color: t.green, textAlign: "right", borderTop: `2px solid ${t.borderStrong}` }}>{totalBonusCasa > 0 ? `+${fmt(totalBonusCasa)}` : "—"}</td>
                          <td className="num" style={{ padding: "12px", fontWeight: 700, textAlign: "right", fontSize: 15, fontFamily: FONT_DISPLAY, borderTop: `2px solid ${t.borderStrong}` }}>{fmt(totalDistribuido)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </Card>

                <Card t={t} title="Memória de cálculo">
                  <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: "14px 18px", fontFamily: FONT_MONO, fontSize: 12.5, color: t.muted, lineHeight: 2.1 }}>
                    {totalDescontos > 0 && <div>Custos = <span style={{ color: t.red }}>{fmt(totalDescontos)}</span> → Taxa líquida = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(totalTaxaLiq)}</span></div>}
                    <div>Fundo = {fmt(totalTaxaLiq)} × {fmtPct(distPct)} = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(pool)}</span></div>
                    {qtdFixos > 0 && calc.divisorMode === "proportional" && <div>Fundo para pontos = {fmt(pool)} − {fmt(totalFixos)} fixos = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(calc.poolPontos)}</span></div>}
                    <div>Valor por ponto = {fmt(calc.poolPontos)} ÷ {calc.divisor} pts = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(valorPorPonto)}</span></div>
                    {qtdFixos > 0 && calc.divisorMode !== "proportional" && <div>Valores fixos ({qtdFixos}) = <span style={{ color: t.purple, fontWeight: 600 }}>{fmt(totalFixos)}</span> pagos pelo fundo, fora dos pontos</div>}
                    <div>Retorno à Casa = {fmt(valDescPontosCasa)} ocorrências + {fmt(valDescAtestadoCasa)} atestados + {fmt(retDescontosPers)} descontos = <span style={{ color: t.red, fontWeight: 600 }}>{fmt(totalRetornoCasa)}</span></div>
                    <div>Bônus = pagos pela Casa ({fmt(totalBonusCasa)}) → não afetam o fundo</div>
                    <div>Saldo do fundo = {fmt(pool)} − {fmt(calc.totalPagoFundo)} pago − {fmt(totalRetornoCasa)} retornos = <span style={{ color: sobreDistribuicao ? t.red : t.orange, fontWeight: 600 }}>{fmt(calc.saldoFundo)}</span>{calc.saldoDestino === "casa" ? " → incluído na Casa" : " → aguarda decisão"}</div>
                    <div>Casa = {fmt(calc.casaBase)} + {fmt(totalRetornoCasa)} − {fmt(totalBonusCasa)} = <span style={{ color: t.text, fontWeight: 700 }}>{fmt(casaFinal)}</span></div>
                    <div style={{ color: integro ? t.green : t.red, fontWeight: 600 }}>{integro ? `Conferência: ${fmt(calc.totalPagoFundo)} + ${fmt(totalRetornoCasa)} + ${fmt(calc.saldoFundo)} = ${fmt(pool)} ✓` : `Divergência detectada: ${fmt(calc.verificacaoDelta)}`}</div>
                  </div>
                </Card>
              </div>
            )}

            {/* ══ SALDO E RETORNOS ══ */}
            {tab === "saldo" && (() => {
              const descontosEmp = empData.map((emp) => {
                let td = 0;
                const oc = (emp.adjustments || []).filter((adj) => {
                  const aType = ADJ_TYPES.find((a) => a.key === adj.type);
                  return aType && !aType.special && !aType.custom && !aType.fromCasa && aType.delta < 0 && !emp.fixo;
                }).map((adj) => { const aType = ADJ_TYPES.find((a) => a.key === adj.type); td += Math.abs(aType.delta); return { ...adj, aType }; });
                return { ...emp, td, oc, vd: td * valorPorPonto };
              }).filter((e) => e.td > 0);
              const totDesc = descontosEmp.reduce((s, e) => s + e.td, 0);
              const persEmp = empData.filter((e) => e.descPersonalizado > 0);
              const atdEmp = empData.filter((e) => e.atdDias > 0);
              const bonusEmp = empData.filter((e) => e.valorBonus > 0);

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  <Notice tone={calc.integro ? "success" : "danger"} title={calc.integro ? "Balanço do fundo fechado" : "Divergência detectada"} t={t}>
                    Pago {fmt(calc.totalPagoFundo)} + retorno {fmt(calc.totalRetornoCasa)} + saldo {fmt(calc.saldoFundo)} = {fmt(calc.totalPagoFundo + calc.totalRetornoCasa + calc.saldoFundo)} {calc.integro ? `(fundo ${fmt(pool)})` : `≠ fundo ${fmt(pool)}`}
                  </Notice>

                  <div className="stat-grid">
                    <Stat t={t} title="Pago aos colaboradores" value={fmt(calc.totalPago)} sub="inclui bônus da Casa" color={t.green} />
                    <Stat t={t} title="Retorno — ocorrências" value={fmt(calc.retDescPontos)} sub={`${totDesc} pts × ${fmt(valorPorPonto)}`} color={t.red} />
                    <Stat t={t} title="Retorno — atestados" value={fmt(calc.retAtestados)} sub="proporcional por dia" color={t.red} />
                    <Stat t={t} title="Retorno — descontos em R$" value={fmt(retDescontosPers)} sub={`${persEmp.length} colaborador(es)`} color={t.red} />
                    <Stat t={t} title="Saldo do fundo" value={fmt(calc.saldoFundo)} sub={calc.saldoDestino === "casa" ? "retorna à Casa" : "gestor decide"} color={sobreDistribuicao ? t.red : t.orange} />
                    <Stat t={t} title="Casa recebe (total)" value={fmt(casaFinal)} sub="base + retornos − bônus" />
                  </div>

                  {totalDescontos > 0 && (
                    <Card t={t} title="Custos deduzidos do total" subtitle={`Base do cálculo após custos: ${fmt(totalTaxaLiq)}`}>
                      {(config.descontos || []).map((d) => {
                        const valorCalc = d.tipo === "pct" ? (config.totalTaxa * d.valor) / 100 : d.valor;
                        return <LedgerRow key={d.id} t={t} label={d.nome} sub={d.tipo === "pct" ? `${d.valor}% de ${fmt(config.totalTaxa)}` : "Valor fixo"} value={`−${fmt(valorCalc)}`} color={t.red} />;
                      })}
                      <LedgerRow t={t} label="Total de custos" value={`−${fmt(totalDescontos)}`} color={t.red} strong />
                    </Card>
                  )}

                  <Card t={t} title={`Destinação dos ${calc.divisor} pontos`}>
                    <div style={{ height: 22, borderRadius: 6, overflow: "hidden", display: "flex", marginBottom: 14, background: t.track }}>
                      <div className="num" style={{ width: `${Math.min((totalPtsUsados / calc.divisor) * 100, 100)}%`, background: t.primary, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: "#fff", minWidth: totalPtsUsados > 0 ? 40 : 0 }}>{totalPtsUsados > 8 ? `${totalPtsUsados} pts` : ""}</div>
                      {ptsSemDono > 0 && <div className="num" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, color: t.muted }}>{ptsSemDono > 4 ? `${ptsSemDono} pts livres` : ""}</div>}
                    </div>
                    <div className="stat-grid">
                      {[
                        { label: "Pago pelo fundo", v: fmt(calc.totalPagoFundo), color: t.green, note: `exclui ${fmt(calc.totalBonusCasa)} de bônus (Casa)` },
                        { label: "Retorno à Casa", v: fmt(calc.totalRetornoCasa), color: t.red, note: "ocorrências, atestados e descontos" },
                        { label: "Saldo do fundo", v: fmt(calc.saldoFundo), color: sobreDistribuicao ? t.red : t.orange, note: calc.saldoDestino === "casa" ? "retorna à Casa" : "gestor decide" },
                        { label: "Total conferido", v: fmt(calc.totalPagoFundo + calc.totalRetornoCasa + calc.saldoFundo), color: integro ? t.green : t.red, note: `deve ser ${fmt(calc.pool)}` },
                      ].map((x) => (
                        <div key={x.label} style={{ padding: "10px 12px", background: t.bg, borderRadius: 8, border: `1px solid ${t.border}` }}>
                          <div style={{ fontSize: 11, color: t.muted, marginBottom: 3 }}>{x.label}</div>
                          <div className="num" style={{ fontWeight: 700, color: x.color, fontSize: 16, fontFamily: FONT_DISPLAY }}>{x.v}</div>
                          <div style={{ fontSize: 11, color: t.faint, marginTop: 2 }}>{x.note}</div>
                        </div>
                      ))}
                    </div>
                  </Card>

                  {bonusEmp.length > 0 && (
                    <Card t={t} title="Bônus pagos pela Casa" subtitle="Não saem do fundo dos colaboradores.">
                      <table>
                        <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Função</Th><Th t={t} align="center">Bônus</Th><Th t={t} align="right">Valor ao colaborador</Th><Th t={t} align="right">Custo à Casa</Th></tr></thead>
                        <tbody>
                          {bonusEmp.map((emp) => (
                            <tr key={emp.id} className="row-hover">
                              <Td t={t} strong>{emp.name}</Td><Td t={t} color={t.muted}>{emp.role?.name}</Td>
                              <Td t={t} align="center"><Chip color={t.green} small>+{emp.ptsBonusCasa} pt</Chip></Td>
                              <Td t={t} align="right" mono color={t.green} strong>+{fmt(emp.valorBonus)}</Td>
                              <Td t={t} align="right" mono color={t.red} strong>−{fmt(emp.valorBonus)}</Td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot><tr><td colSpan={4} style={{ padding: 12, fontWeight: 600, borderTop: `2px solid ${t.borderStrong}` }}>Total pago pela Casa</td><td className="num" style={{ padding: 12, fontWeight: 700, color: t.red, textAlign: "right", borderTop: `2px solid ${t.borderStrong}` }}>−{fmt(totalBonusCasa)}</td></tr></tfoot>
                      </table>
                    </Card>
                  )}

                  {atdEmp.length > 0 && (
                    <Card t={t} title="Atestados — desconto proporcional" subtitle="Valor por dia = base mensal ÷ 30. O desconto retorna à Casa.">
                      <table>
                        <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Base</Th><Th t={t} align="right">Valor por dia</Th><Th t={t} align="center">Dias</Th><Th t={t} align="right">Retorna à Casa</Th></tr></thead>
                        <tbody>
                          {atdEmp.map((emp) => {
                            const vd = (emp.fixo ? emp.valorFixo : (emp.role?.points || 0) * valorPorPonto) / 30;
                            return (
                              <tr key={emp.id} className="row-hover">
                                <Td t={t} strong>{emp.name}</Td>
                                <Td t={t} color={t.muted}>{emp.fixo ? `Fixo ${fmt(emp.valorFixo)}` : `${emp.role?.points || 0} pts`}</Td>
                                <Td t={t} align="right" mono>{fmt(vd)}</Td>
                                <Td t={t} align="center" mono>{emp.atdDias}</Td>
                                <Td t={t} align="right" mono color={t.red} strong>+{fmt(emp.descAtestado)}</Td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot><tr><td colSpan={4} style={{ padding: 12, fontWeight: 600, borderTop: `2px solid ${t.borderStrong}` }}>Total</td><td className="num" style={{ padding: 12, fontWeight: 700, color: t.red, textAlign: "right", borderTop: `2px solid ${t.borderStrong}` }}>+{fmt(calc.retAtestados)}</td></tr></tfoot>
                      </table>
                    </Card>
                  )}

                  {persEmp.length > 0 && (
                    <Card t={t} title="Descontos em R$ (personalizados)" subtitle="Valores lançados manualmente por colaborador. Retornam à Casa.">
                      <table>
                        <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Função</Th><Th t={t}>Lançamentos</Th><Th t={t} align="right">Retorna à Casa</Th></tr></thead>
                        <tbody>
                          {persEmp.map((emp) => (
                            <tr key={emp.id} className="row-hover">
                              <Td t={t} strong>{emp.name}</Td><Td t={t} color={t.muted}>{emp.role?.name}</Td>
                              <Td t={t}>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                  {(emp.adjustments || []).filter((a) => a.type === "desconto").map((a) => <Chip key={a.id} color={t.purple} small>{fmt(a.valor)}{a.note ? ` · ${a.note}` : ""}</Chip>)}
                                </div>
                                {emp.descPersonalizadoBruto > emp.descPersonalizado + 0.005 && <div style={{ fontSize: 11, color: t.orange, marginTop: 4 }}>Limitado ao valor a receber ({fmt(emp.descPersonalizadoBruto)} lançados)</div>}
                              </Td>
                              <Td t={t} align="right" mono color={t.red} strong>+{fmt(emp.descPersonalizado)}</Td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot><tr><td colSpan={3} style={{ padding: 12, fontWeight: 600, borderTop: `2px solid ${t.borderStrong}` }}>Total</td><td className="num" style={{ padding: 12, fontWeight: 700, color: t.red, textAlign: "right", borderTop: `2px solid ${t.borderStrong}` }}>+{fmt(retDescontosPers)}</td></tr></tfoot>
                      </table>
                    </Card>
                  )}

                  {descontosEmp.length > 0 && (
                    <Card t={t} title="Ocorrências em pontos" subtitle="Advertências e suspensões. O valor dos pontos retorna à Casa.">
                      <table>
                        <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Função</Th><Th t={t}>Ocorrências</Th><Th t={t} align="center">Pts descontados</Th><Th t={t} align="right">Retorna à Casa</Th></tr></thead>
                        <tbody>
                          {descontosEmp.map((emp) => (
                            <tr key={emp.id} className="row-hover">
                              <Td t={t} strong>{emp.name}</Td><Td t={t} color={t.muted}>{emp.role?.name}</Td>
                              <Td t={t}><div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{emp.oc.map((adj) => <Chip key={adj.id} color={adj.aType?.color || t.red} small>{adj.aType?.label} {adj.aType?.delta} pt</Chip>)}</div></Td>
                              <Td t={t} align="center" mono color={t.red} strong>−{emp.td} pts</Td>
                              <Td t={t} align="right" mono color={t.red} strong>+{fmt(emp.vd)}</Td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot><tr><td colSpan={3} style={{ padding: 12, fontWeight: 600, borderTop: `2px solid ${t.borderStrong}` }}>Total</td><td className="num" style={{ padding: 12, fontWeight: 700, color: t.red, textAlign: "center", borderTop: `2px solid ${t.borderStrong}` }}>−{totDesc} pts</td><td className="num" style={{ padding: 12, fontWeight: 700, color: t.red, textAlign: "right", borderTop: `2px solid ${t.borderStrong}` }}>+{fmt(calc.retDescPontos)}</td></tr></tfoot>
                      </table>
                    </Card>
                  )}
                </div>
              );
            })()}

            {/* ══ CONFIGURAÇÃO ══ */}
            {tab === "config" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <Card t={t} title="Parâmetros financeiros" subtitle="Valores do mês selecionado. Alterações são salvas automaticamente.">
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                    <Input label="Total da taxa de serviço" type="number" value={config.totalTaxa} onChange={(v) => setConfig({ ...config, totalTaxa: v })} min={0} step={100} prefix="R$" t={t} />
                    <Input label="Retenção da Casa" type="number" value={config.casaPct} onChange={(v) => setConfig({ ...config, casaPct: Math.min(100, Math.max(0, v)) })} min={0} max={100} step={1} suffix="%" t={t} />
                    <Input label="Total de pontos do período" type="number" value={config.totalPontos} onChange={(v) => setConfig({ ...config, totalPontos: Math.max(1, v) })} min={1} step={1} t={t} />
                  </div>
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 16 }}>
                    <Select label="Modo de valor por ponto" value={config.divisorMode || "fixed"} onChange={(v) => setConfig({ ...config, divisorMode: v })} t={t}
                      options={[{ value: "fixed", label: `Fixo — fundo ÷ ${config.totalPontos} pts configurados` }, { value: "proportional", label: "Proporcional — fundo (menos fixos) ÷ pts dos cadastrados" }]}
                      hint={calc.divisorMode === "proportional" ? "Valores fixos mensais são reservados antes de dividir os pontos." : "Valores fixos mensais saem do saldo do fundo."} />
                    <Select label="Destino do saldo do fundo" value={config.saldoDestino || "fundo"} onChange={(v) => setConfig({ ...config, saldoDestino: v })} t={t}
                      options={[{ value: "fundo", label: "Fica no fundo — gestor decide" }, { value: "casa", label: "Retorna à Casa automaticamente" }]} />
                  </div>

                  <div style={{ marginTop: 20, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: "6px 18px" }}>
                    <LedgerRow t={t} label="Casa (base)" sub={`${fmtPct(config.casaPct)} do total líquido`} value={fmt(calc.casaBase)} />
                    <LedgerRow t={t} label="Fundo dos colaboradores" sub={`${fmtPct(calc.distPct)} do total líquido`} value={fmt(calc.pool)} />
                    {qtdFixos > 0 && <LedgerRow t={t} label="Valores fixos mensais" sub={`${qtdFixos} colaborador(es)`} value={fmt(totalFixos)} color={t.purple} />}
                    <LedgerRow t={t} label="Valor por ponto" sub={`÷ ${calc.divisor} pts (${calc.divisorMode === "proportional" ? "proporcional" : "fixo"})`} value={fmt(calc.vpp)} />
                    <LedgerRow t={t} label="Retorno à Casa" sub="ocorrências, atestados e descontos" value={`+${fmt(calc.totalRetornoCasa)}`} color={t.red} />
                    <LedgerRow t={t} label="Bônus pagos pela Casa" sub="saem da Casa diretamente" value={`−${fmt(calc.totalBonusCasa)}`} color={t.green} />
                    <LedgerRow t={t} label="Casa recebe (total)" value={fmt(calc.casaFinal)} strong />
                  </div>
                </Card>

                <Card t={t} title="Custos deduzidos do total" subtitle="Valores abatidos da taxa antes do cálculo. A distribuição e a retenção da Casa incidem sobre o valor líquido."
                  action={<Btn onClick={() => setShowDesconto(true)} variant="secondary" size="sm" t={t} icon="plus">Adicionar custo</Btn>}>
                  {(config.descontos || []).length === 0 ? (
                    <div style={{ textAlign: "center", padding: "22px 0", color: t.muted, fontSize: 13, background: t.bg, borderRadius: 8, border: `1px dashed ${t.border}` }}>Nenhum custo configurado neste mês.</div>
                  ) : (
                    <div>
                      {(config.descontos || []).map((d) => {
                        const valorCalc = d.tipo === "pct" ? (config.totalTaxa * d.valor) / 100 : d.valor;
                        return (
                          <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{d.nome}</div>
                              <div style={{ fontSize: 12, color: t.muted }}>{d.tipo === "pct" ? `${d.valor}% de ${fmt(config.totalTaxa)}` : "Valor fixo"}</div>
                            </div>
                            <div className="num" style={{ fontWeight: 700, color: t.red, fontFamily: FONT_DISPLAY, fontSize: 15 }}>−{fmt(valorCalc)}</div>
                            <IconBtn onClick={() => removeDesconto(d.id)} icon="trash" t={t} title="Remover custo" color={t.red} size={28} />
                          </div>
                        );
                      })}
                      <LedgerRow t={t} label="Total de custos" value={`−${fmt(totalDescontos)}`} color={t.red} strong />
                      <LedgerRow t={t} label="Taxa líquida (base do cálculo)" value={fmt(totalTaxaLiq)} strong />
                    </div>
                  )}
                </Card>

                <Card t={t} title="Funções e pontuação" subtitle="A pontuação vale para todos os meses. Colaboradores com valor fixo mensal não consomem pontos."
                  action={<Btn onClick={addRole} variant="secondary" size="sm" t={t} icon="plus">Adicionar função</Btn>}>
                  <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
                    <Input label="Nome da função" value={newRoleForm.name} onChange={(v) => setNewRoleForm({ ...newRoleForm, name: v })} t={t} placeholder="Ex.: Garçom" />
                    <Input label="Setor" value={newRoleForm.sector} onChange={(v) => setNewRoleForm({ ...newRoleForm, sector: v })} t={t} placeholder="Ex.: Salão" />
                    <Input label="Pontos base" type="number" value={newRoleForm.points} onChange={(v) => setNewRoleForm({ ...newRoleForm, points: v })} min={1} t={t} />
                  </div>
                  {[...new Set(roles.map((r) => r.sector))].map((sector) => (
                    <div key={sector} style={{ marginBottom: 18 }}>
                      <div style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 8 }}>{sector}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 8 }}>
                        {roles.filter((r) => r.sector === sector).map((r) => (
                          <div key={r.id} style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: "9px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                            <div className="num" style={{ width: 34, height: 34, borderRadius: 7, background: t.surface, border: `1px solid ${t.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: t.primary, fontSize: 14, flexShrink: 0, fontFamily: FONT_DISPLAY }}>{r.points}</div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3 }}>{r.name}</div>
                              <div className="num" style={{ fontSize: 11.5, color: t.muted }}>{fmt(r.points * valorPorPonto)}/mês</div>
                            </div>
                            <input type="number" value={r.points} min={1} onChange={(e) => setRoles(roles.map((x) => x.id === r.id ? { ...x, points: parseInt(e.target.value) || 0 } : x))} aria-label={`Pontos de ${r.name}`}
                              style={{ width: 52, background: t.input, border: `1px solid ${t.border}`, borderRadius: 5, color: t.text, padding: "5px 6px", fontSize: 12.5, textAlign: "center" }} />
                            <button onClick={() => { if (window.confirm(`Remover a função ${r.name}?`)) setRoles(roles.filter((x) => x.id !== r.id)); }} title="Remover função" style={{ background: "none", border: "none", color: t.muted, cursor: "pointer", display: "inline-flex" }}><Icon name="close" size={14} /></button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </Card>

                <Card t={t} title="Tipos de ocorrência" subtitle="Regras aplicadas ao registrar uma ocorrência no colaborador.">
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
                    {ADJ_TYPES.map((a) => (
                      <div key={a.key} style={{ background: t.bg, border: `1px solid ${t.border}`, borderLeft: `3px solid ${a.color}`, borderRadius: 8, padding: "10px 14px" }}>
                        <div style={{ fontWeight: 600, fontSize: 13, color: t.text, marginBottom: 3 }}>{a.label}</div>
                        <div style={{ fontSize: 12, color: t.muted, lineHeight: 1.5 }}>
                          {a.special ? "Desconto proporcional por dia (base ÷ 30), retorna à Casa. Vale para pontos e fixo."
                            : a.custom ? "Valor livre em R$, limitado ao que o colaborador receberia. Retorna à Casa."
                            : a.fromCasa ? `+${a.delta} ponto pago pela Casa (não sai do fundo).`
                            : `${a.delta} ponto(s) — o valor retorna à Casa. Só para colaboradores por pontos.`}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            )}

            {/* ══ HISTÓRICO ══ */}
            {tab === "historico" && (
              <HistoricoTab user={user} roles={roles} availableMonths={availableMonths} generatePDF={generatePDF} config={config} t={t} />
            )}
          </main>
        </div>
      </div>

      {/* ══ MODAIS ══ */}

      <Modal open={showNewMonth} onClose={() => setShowNewMonth(false)} title="Criar novo mês" subtitle="Cada mês tem sua própria configuração e equipe." t={t}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label="Mês / ano" type="month" value={newMonthVal} onChange={setNewMonthVal} t={t} />
          {availableMonths.includes(newMonthVal) ? (
            <>
              <Notice tone="warning" t={t}>Este mês já existe.</Notice>
              <Btn onClick={() => { setCurrentMonth(newMonthVal); setShowNewMonth(false); }} variant="primary" fullWidth t={t}>Ir para o mês</Btn>
            </>
          ) : (
            <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: t.text, marginBottom: 6 }}>Copiar a equipe do mês anterior?</div>
              <div style={{ fontSize: 12.5, color: t.muted, marginBottom: 14 }}>
                {availableMonths.length > 0 ? <>Referência: <strong style={{ color: t.text }}>{monthLabel(availableMonths[0])}</strong>. Os colaboradores são copiados com chave Pix e modo de pagamento, sem ocorrências.</> : "Nenhum mês anterior disponível."}
              </div>
              <div style={{ display: "flex", gap: 10 }} className="stack-mobile">
                <Btn onClick={() => createNewMonth(true)} variant="primary" fullWidth t={t} icon="copy">Copiar e criar</Btn>
                <Btn onClick={() => createNewMonth(false)} variant="secondary" fullWidth t={t}>Criar em branco</Btn>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal open={showDesconto} onClose={() => setShowDesconto(false)} title="Adicionar custo" subtitle="Deduzido do total da taxa antes do cálculo." t={t}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label="Descrição" value={newDesconto.nome} onChange={(v) => setNewDesconto({ ...newDesconto, nome: v })} placeholder="Ex.: taxa de cartão, insumos" t={t} />
          <Segmented label="Tipo" value={newDesconto.tipo} onChange={(v) => setNewDesconto({ ...newDesconto, tipo: v })} t={t} options={[{ value: "fixo", label: "Valor em R$" }, { value: "pct", label: "% do total" }]} />
          <Input label={newDesconto.tipo === "pct" ? "Percentual" : "Valor"} type="number" value={newDesconto.valor} onChange={(v) => setNewDesconto({ ...newDesconto, valor: v })} min={0} step={newDesconto.tipo === "pct" ? 0.1 : 10} suffix={newDesconto.tipo === "pct" ? "%" : undefined} prefix={newDesconto.tipo === "pct" ? undefined : "R$"} t={t} />
          {newDesconto.valor > 0 && (
            <Notice tone="neutral" t={t}>
              Custo calculado: <strong>{fmt(newDesconto.tipo === "pct" ? (config.totalTaxa * newDesconto.valor) / 100 : newDesconto.valor)}</strong>. A taxa líquida ficará em <strong>{fmt(Math.max(0, totalTaxaLiq - (newDesconto.tipo === "pct" ? (config.totalTaxa * newDesconto.valor) / 100 : newDesconto.valor)))}</strong>.
            </Notice>
          )}
          <Btn onClick={addDesconto} variant="primary" fullWidth t={t}>Adicionar custo</Btn>
        </div>
      </Modal>

      {/* Formulário de colaborador (novo e edição compartilham a mesma estrutura) */}
      {[
        { open: showNewEmp, form: newEmpForm, setForm: setNewEmpForm, onClose: () => setShowNewEmp(false), title: "Adicionar colaborador", submit: addEmployee, submitLabel: "Adicionar colaborador" },
        { open: !!editingEmp, form: editingEmp || EMPTY_EMP_FORM, setForm: setEditingEmp, onClose: () => setEditingEmp(null), title: "Editar colaborador", submit: saveEditingEmp, submitLabel: "Salvar alterações" },
      ].map((m) => (
        <Modal key={m.title} open={m.open} onClose={m.onClose} title={m.title} subtitle="Dados usados no cálculo e no relatório de pagamento." t={t} width={540}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input label="Nome completo" value={m.form.name} onChange={(v) => m.setForm({ ...m.form, name: v })} placeholder="Nome do colaborador" t={t} />
            <Select label="Função" value={m.form.roleId || roles[0]?.id || ""} onChange={(v) => m.setForm({ ...m.form, roleId: v })} t={t} options={roles.map((r) => ({ value: r.id, label: `${r.name} (${r.points} pts) — ${r.sector}` }))} />
            <Input label="Chave Pix" value={m.form.pix || ""} onChange={(v) => m.setForm({ ...m.form, pix: v })} placeholder="CPF, e-mail, telefone ou chave aleatória" t={t} monospace hint="Aparece no relatório de pagamento. Opcional." />
            <Segmented label="Forma de pagamento" value={m.form.payMode || "pontos"} onChange={(v) => m.setForm({ ...m.form, payMode: v })} t={t} options={PAY_MODES} />
            {(m.form.payMode || "pontos") === "fixo" ? (
              <>
                <Input label="Valor fixo mensal" type="number" value={m.form.valorFixo || 0} onChange={(v) => m.setForm({ ...m.form, valorFixo: v })} min={0} step={50} prefix="R$" t={t} />
                <Notice tone="info" t={t}>Recebe este valor do fundo, sem consumir pontos. Advertências e suspensões em pontos não se aplicam; use “Desconto em R$” quando necessário. Atestado e bônus continuam valendo.</Notice>
              </>
            ) : (
              <Notice tone="neutral" t={t}>Recebe os pontos da função ({roles.find((r) => r.id === (m.form.roleId || roles[0]?.id))?.points || 0} pts) × valor por ponto ({fmt(valorPorPonto)}).</Notice>
            )}
            <Btn onClick={m.submit} variant="primary" fullWidth t={t}>{m.submitLabel}</Btn>
          </div>
        </Modal>
      ))}

      <Modal open={!!adjTarget} onClose={() => setAdjTarget(null)} title="Registrar ocorrência" subtitle={adjTargetEmp ? `${adjTargetEmp.name} · ${adjTargetEmp.fixo ? "valor fixo mensal" : `${adjTargetEmp.ptsBase} pts base`}` : ""} t={t}>
        {adjTarget && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Select label="Tipo de ocorrência" value={adjOptions.some((a) => a.key === adjForm.type) ? adjForm.type : adjOptions[0]?.key} onChange={(v) => setAdjForm({ ...adjForm, type: v })} t={t}
              options={adjOptions.map((a) => ({ value: a.key, label: `${a.label}${a.fromCasa ? " (pago pela Casa)" : a.custom ? " (valor livre)" : a.special ? " (por dia)" : ` (${a.delta} pt)`}` }))} />
            {currentAdjType?.fromCasa && <Notice tone="success" t={t}>Bônus pago pela Casa: não afeta o fundo nem o valor por ponto dos demais.</Notice>}
            {currentAdjType?.special && <Input label="Dias de atestado" type="number" value={adjForm.atestadoDays} onChange={(v) => setAdjForm({ ...adjForm, atestadoDays: v })} min={1} t={t} hint={adjTargetEmp ? `Desconto de ${fmt(((adjTargetEmp.fixo ? adjTargetEmp.valorFixo : adjTargetEmp.ptsBase * valorPorPonto) / 30) * num(adjForm.atestadoDays))} → Casa` : ""} />}
            {currentAdjType?.custom && (
              <>
                <Input label="Valor do desconto" type="number" value={adjForm.valor} onChange={(v) => setAdjForm({ ...adjForm, valor: v })} min={0} step={10} prefix="R$" t={t} hint={adjTargetEmp ? `Valor atual a receber: ${fmt(adjTargetEmp.valor)}. O desconto é limitado a esse valor e retorna à Casa.` : ""} />
                {adjTargetEmp && num(adjForm.valor) > adjTargetEmp.valorFundo && <Notice tone="warning" t={t}>O valor supera o que o colaborador receberia do fundo; será aplicado apenas até {fmt(adjTargetEmp.valorFundo)}.</Notice>}
              </>
            )}
            <Input label={currentAdjType?.custom ? "Motivo" : "Observação (opcional)"} value={adjForm.note} onChange={(v) => setAdjForm({ ...adjForm, note: v })} placeholder={currentAdjType?.custom ? "Ex.: adiantamento, uniforme, quebra de caixa" : "Motivo ou detalhe"} t={t} />
            <Btn onClick={addAdj} variant="primary" fullWidth t={t}>Confirmar ocorrência</Btn>
          </div>
        )}
      </Modal>

      <Modal open={showAudit} onClose={() => setShowAudit(false)} title="Registro de atividades" subtitle="Últimas 50 ações desta conta." t={t} width={580}>
        <div style={{ maxHeight: 420, overflowY: "auto" }}>
          {auditLog.length === 0 && <div style={{ color: t.muted, textAlign: "center", padding: "24px 0", fontSize: 13 }}>Nenhuma ação registrada.</div>}
          {auditLog.map((log) => (
            <div key={log.id} style={{ padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
              <div style={{ fontSize: 13, color: t.text }}>{log.action}</div>
              <div style={{ fontSize: 11.5, color: t.faint, marginTop: 2 }}>{log.user} · {log.time}</div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  HISTÓRICO TAB
// ═══════════════════════════════════════════════════════
function HistoricoTab({ user, roles, availableMonths, generatePDF, config: currentConfig, t }) {
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [compareA, setCompareA] = useState(availableMonths[0] || "");
  const [compareB, setCompareB] = useState(availableMonths[1] || "");

  useEffect(() => {
    if (!db || !user || availableMonths.length === 0) { setLoading(false); return; }
    setLoading(true);
    Promise.all(availableMonths.map(async (m) => {
      const [cfgSnap, empSnap] = await Promise.all([
        get(ref(db, `users/${user.uid}/months/${m}/config`)),
        get(ref(db, `users/${user.uid}/months/${m}/employees`)),
      ]);
      const cfg = cfgSnap.exists() ? { ...CONFIG_DEFAULT, ...cfgSnap.val() } : CONFIG_DEFAULT;
      const emps = empSnap.exists() ? Object.values(empSnap.val()) : [];
      return [m, { cfg, emps, calc: calcEngine(cfg, roles, emps) }];
    })).then((entries) => { setData(Object.fromEntries(entries)); setLoading(false); })
      .catch((err) => { console.error("Erro ao carregar histórico:", err); setLoading(false); });
  }, [user, roles, availableMonths]);

  if (loading) return <div style={{ textAlign: "center", padding: "60px 0", color: t.muted, fontSize: 13 }}>Carregando histórico...</div>;

  const sorted = availableMonths.filter((m) => data[m]).sort().reverse();
  const maxValor = Math.max(...sorted.map((m) => data[m]?.calc.totalPago || 0), 1);
  const hasAnyDescontos = sorted.some((m) => (data[m]?.calc.totalDescontos || 0) > 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card t={t} title="Resumo por mês" subtitle="Valores recalculados com a pontuação atual das funções.">
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <Th t={t}>Mês</Th><Th t={t} align="center">Colab.</Th><Th t={t} align="right">Total da taxa</Th>
                {hasAnyDescontos && <><Th t={t} align="right">Custos</Th><Th t={t} align="right">Taxa líquida</Th></>}
                <Th t={t} align="right">Fundo</Th><Th t={t} align="right">Distribuído</Th><Th t={t} align="right">Casa recebe</Th><Th t={t}></Th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((m) => {
                const d = data[m];
                return (
                  <tr key={m} className="row-hover">
                    <Td t={t} strong>{monthLabel(m)}</Td>
                    <Td t={t} align="center" mono>{d.emps.length}</Td>
                    <Td t={t} align="right" mono color={t.muted}>{fmt(d.cfg.totalTaxa)}</Td>
                    {hasAnyDescontos && <Td t={t} align="right" mono color={t.orange}>{d.calc.totalDescontos > 0 ? `−${fmt(d.calc.totalDescontos)}` : <Dash t={t} />}</Td>}
                    {hasAnyDescontos && <Td t={t} align="right" mono>{fmt(d.calc.totalTaxaLiq)}</Td>}
                    <Td t={t} align="right" mono>{fmt(d.calc.pool)}</Td>
                    <Td t={t} align="right" mono strong style={{ fontFamily: FONT_DISPLAY, fontSize: 14 }}>{fmt(d.calc.totalPago)}</Td>
                    <Td t={t} align="right" mono>{fmt(d.calc.casaFinal)}</Td>
                    <Td t={t} align="right"><Btn size="sm" variant="ghost" t={t} icon="download" onClick={() => generatePDF({ config: d.cfg, empData: d.calc.empData, monthLbl: monthLabel(m), calc: d.calc })}>Relatório</Btn></Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {sorted.length >= 2 && (
        <Card t={t} title="Evolução do valor distribuído">
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 150, padding: "0 4px" }}>
            {[...sorted].reverse().map((m) => {
              const d = data[m];
              const totalDist = d.calc.totalPago;
              const h = Math.max(6, (totalDist / maxValor) * 110);
              return (
                <div key={m} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <div className="num" style={{ fontSize: 10.5, color: t.text, fontWeight: 600, textAlign: "center", whiteSpace: "nowrap" }}>{fmt(totalDist)}</div>
                  <div style={{ width: "100%", maxWidth: 56, background: t.primary, borderRadius: "4px 4px 0 0", height: h, transition: "height 0.5s cubic-bezier(0.16,1,0.3,1)" }} />
                  <div style={{ fontSize: 10.5, color: t.muted, textAlign: "center", lineHeight: 1.3 }}>{monthLabel(m).split(" ")[0].slice(0, 3)}<br />{m.split("-")[0]}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {availableMonths.length >= 2 && (
        <Card t={t} title="Comparativo entre meses">
          <div style={{ display: "flex", gap: 14, marginBottom: 18, flexWrap: "wrap" }}>
            <Select label="Mês A" value={compareA} onChange={setCompareA} t={t} options={availableMonths.filter((m) => data[m]).map((m) => ({ value: m, label: monthLabel(m) }))} />
            <Select label="Mês B" value={compareB} onChange={setCompareB} t={t} options={availableMonths.filter((m) => data[m]).map((m) => ({ value: m, label: monthLabel(m) }))} />
          </div>
          {data[compareA] && data[compareB] && compareA !== compareB && (() => {
            const a = data[compareA], b = data[compareB];
            const metrics = [
              { label: "Total da taxa", va: a.cfg.totalTaxa, vb: b.cfg.totalTaxa, f: fmt },
              ...(hasAnyDescontos ? [
                { label: "Custos", va: a.calc.totalDescontos, vb: b.calc.totalDescontos, f: fmt },
                { label: "Taxa líquida", va: a.calc.totalTaxaLiq, vb: b.calc.totalTaxaLiq, f: fmt },
              ] : []),
              { label: "Fundo", va: a.calc.pool, vb: b.calc.pool, f: fmt },
              { label: "Colaboradores", va: a.emps.length, vb: b.emps.length, f: (v) => v },
              { label: "Pontos usados", va: a.calc.totalPtsLiq, vb: b.calc.totalPtsLiq, f: (v) => `${v} pts` },
              { label: "Valor distribuído", va: a.calc.totalPago, vb: b.calc.totalPago, f: fmt },
              { label: "Casa recebe", va: a.calc.casaFinal, vb: b.calc.casaFinal, f: fmt },
              { label: "Valor por ponto", va: a.calc.valorPorPonto, vb: b.calc.valorPorPonto, f: fmt },
              { label: "Bônus pela Casa", va: a.calc.totalBonusCasa, vb: b.calc.totalBonusCasa, f: fmt },
              { label: "Valores fixos", va: a.calc.totalFixos, vb: b.calc.totalFixos, f: fmt },
            ];
            return (
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead><tr><Th t={t}>Indicador</Th><Th t={t} align="right">{monthLabel(compareA)}</Th><Th t={t} align="right">{monthLabel(compareB)}</Th><Th t={t} align="right">Variação</Th></tr></thead>
                  <tbody>
                    {metrics.map((m) => {
                      const diff = m.vb - m.va;
                      const pctDiff = m.va ? ((diff / m.va) * 100).toFixed(1) : "0.0";
                      const color = diff > 0 ? t.green : diff < 0 ? t.red : t.muted;
                      return (
                        <tr key={m.label} className="row-hover">
                          <Td t={t} strong>{m.label}</Td>
                          <Td t={t} align="right" mono color={t.muted}>{m.f(m.va)}</Td>
                          <Td t={t} align="right" mono strong>{m.f(m.vb)}</Td>
                          <Td t={t} align="right" mono color={color} strong>{diff === 0 ? "—" : `${diff > 0 ? "+" : "−"}${m.f(Math.abs(diff))} (${pctDiff}%)`}</Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </Card>
      )}
    </div>
  );
}
