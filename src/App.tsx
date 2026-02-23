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

// ═══════════════════════════════════════════════════════
//  🔥 FIREBASE CONFIG
//  ⚠️  SEGURANÇA: Mova estas chaves para variáveis de ambiente!
//  Crie um arquivo .env na raiz do projeto com:
//    REACT_APP_FIREBASE_API_KEY=sua_chave_aqui
//    REACT_APP_FIREBASE_AUTH_DOMAIN=...
//    REACT_APP_FIREBASE_DATABASE_URL=...
//    REACT_APP_FIREBASE_PROJECT_ID=...
//    REACT_APP_FIREBASE_STORAGE_BUCKET=...
//    REACT_APP_FIREBASE_MESSAGING_SENDER_ID=...
//    REACT_APP_FIREBASE_APP_ID=...
//  Configure também as Security Rules no Firebase Console:
//  {
//    "rules": {
//      "users": {
//        "$uid": {
//          ".read": "auth != null && auth.uid == $uid",
//          ".write": "auth != null && auth.uid == $uid"
//        }
//      }
//    }
//  }
// ═══════════════════════════════════════════════════════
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

// FIX #3: Guard against "already exists" error on hot reload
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
//  ACCESS CONTROL
// ═══════════════════════════════════════════════════════
function BlockedScreen({ reason, t }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: t.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        className="slide-up"
        style={{ maxWidth: 420, width: "100%", textAlign: "center" }}
      >
        <div style={{ fontSize: 48, marginBottom: 20 }}>🔒</div>
        <div
          style={{
            fontFamily: "'Fraunces', serif",
            fontSize: 24,
            fontWeight: 800,
            color: t.text,
            marginBottom: 12,
          }}
        >
          Acesso Suspenso
        </div>
        <div
          style={{
            fontSize: 14,
            color: t.muted,
            lineHeight: 1.7,
            marginBottom: 28,
          }}
        >
          {reason ||
            "Sua licença expirou ou está inativa. Entre em contato para renovar o acesso."}
        </div>
        <div
          style={{
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: 14,
            padding: 24,
            marginBottom: 20,
          }}
        >
          <div style={{ fontSize: 12, color: t.muted, marginBottom: 8 }}>
            Suporte & Renovação
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: t.accent }}>
            📱 WhatsApp: (11) 99999-9999
          </div>
          <div style={{ fontSize: 13, color: t.muted, marginTop: 6 }}>
            taxa.servico@email.com
          </div>
        </div>
        <button
          onClick={() => signOut(auth)}
          style={{
            background: "transparent",
            border: `1px solid ${t.border}`,
            borderRadius: 8,
            padding: "9px 24px",
            color: t.muted,
            fontSize: 13,
            cursor: "pointer",
            fontFamily: "'Instrument Sans', sans-serif",
          }}
        >
          Sair da conta
        </button>
      </div>
    </div>
  );
}

function ExpiredScreen({ expiresAt, t }) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background: t.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        className="slide-up"
        style={{ maxWidth: 420, width: "100%", textAlign: "center" }}
      >
        <div style={{ fontSize: 48, marginBottom: 20 }}>⏰</div>
        <div
          style={{
            fontFamily: "'Fraunces', serif",
            fontSize: 24,
            fontWeight: 800,
            color: t.text,
            marginBottom: 12,
          }}
        >
          Licença Expirada
        </div>
        <div
          style={{
            fontSize: 14,
            color: t.muted,
            lineHeight: 1.7,
            marginBottom: 28,
          }}
        >
          Seu acesso expirou em{" "}
          <strong style={{ color: t.orange }}>{expiresAt}</strong>.<br />
          Renove para continuar usando o sistema.
        </div>
        <div
          style={{
            background: t.card,
            border: `1px solid ${t.accentBorder}`,
            borderRadius: 14,
            padding: 24,
            marginBottom: 20,
          }}
        >
          <div style={{ fontSize: 12, color: t.muted, marginBottom: 8 }}>
            Renovar Agora
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, color: t.accent }}>
            📱 WhatsApp: (11) 99999-9999
          </div>
          <div style={{ fontSize: 13, color: t.muted, marginTop: 6 }}>
            taxa.servico@email.com
          </div>
        </div>
        <button
          onClick={() => signOut(auth)}
          style={{
            background: "transparent",
            border: `1px solid ${t.border}`,
            borderRadius: 8,
            padding: "9px 24px",
            color: t.muted,
            fontSize: 13,
            cursor: "pointer",
            fontFamily: "'Instrument Sans', sans-serif",
          }}
        >
          Sair da conta
        </button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  CONSTANTS & HELPERS
// ═══════════════════════════════════════════════════════
const fmt = (v) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    v || 0
  );
const fmtPct = (v) => `${Number(v || 0).toFixed(1)}%`;
const uid = () => Math.random().toString(36).slice(2, 9);
const monthKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (key) => {
  const [y, m] = key.split("-");
  return new Date(+y, +m - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
};
const now = () => new Date().toLocaleString("pt-BR");

// FIX #5: Hardcoded IDs to avoid regeneration on every reload
const ROLES_DEFAULT = [
  {
    id: "role_lider_salao",
    name: "Líder de Salão",
    sector: "Salão",
    points: 12,
  },
  { id: "role_garcom", name: "Garçom", sector: "Salão", points: 10 },
  { id: "role_garconete", name: "Garçonete", sector: "Salão", points: 10 },
  { id: "role_barman", name: "Barman", sector: "Salão", points: 8 },
  { id: "role_cumim", name: "Cumim", sector: "Salão", points: 8 },
  { id: "role_caixa", name: "Operadora de Caixa", sector: "Salão", points: 5 },
  {
    id: "role_acesso",
    name: "Controlador de Acesso",
    sector: "Salão",
    points: 3,
  },
  {
    id: "role_lider_cozinha",
    name: "Líder de Cozinha",
    sector: "Cozinha",
    points: 8,
  },
  {
    id: "role_cozinheiro",
    name: "Cozinheiro(a)",
    sector: "Cozinha",
    points: 6,
  },
  {
    id: "role_churrasqueiro1",
    name: "1º Churrasqueiro",
    sector: "Cozinha",
    points: 8,
  },
  {
    id: "role_churrasqueiro2",
    name: "2º Churrasqueiro",
    sector: "Cozinha",
    points: 7,
  },
  {
    id: "role_aux_cozinha",
    name: "Auxiliar de Cozinha",
    sector: "Cozinha",
    points: 4,
  },
  {
    id: "role_aux_limpeza",
    name: "Auxiliar de Limpeza",
    sector: "Limpeza",
    points: 3,
  },
];

const CONFIG_DEFAULT = {
  totalTaxa: 10000,
  casaPct: 40,
  totalPontos: 150,
  divisorMode: "fixed",
  saldoDestino: "fundo",
  observacoes: "",
};

const ADJ_TYPES = [
  {
    key: "advertencia",
    label: "Advertência",
    delta: -1,
    color: "#f59e0b",
    icon: "⚠️",
  },
  {
    key: "suspensao1",
    label: "Suspensão Leve",
    delta: -2,
    color: "#f97316",
    icon: "🚫",
  },
  {
    key: "suspensao2",
    label: "Suspensão Grave",
    delta: -3,
    color: "#ef4444",
    icon: "🛑",
  },
  {
    key: "atestado",
    label: "Atestado Médico",
    delta: 0,
    color: "#6366f1",
    icon: "⚕️",
    special: true,
  },
  {
    key: "bonus",
    label: "Bônus / Destaque",
    delta: 1,
    color: "#10b981",
    icon: "⭐",
  },
];

// ═══════════════════════════════════════════════════════
//  THEME
// ═══════════════════════════════════════════════════════
const THEMES = {
  dark: {
    bg: "#080b10",
    surface: "#0f1318",
    card: "#141920",
    border: "#1c2330",
    text: "#f1f5f9",
    muted: "#64748b",
    accent: "#c9a84c",
    accentSoft: "#c9a84c18",
    accentBorder: "#c9a84c30",
    green: "#10b981",
    red: "#ef4444",
    blue: "#6366f1",
    orange: "#f97316",
    headerBg: "#0a0d12",
  },
  light: {
    bg: "#f8f5f0",
    surface: "#ffffff",
    card: "#faf9f7",
    border: "#e8e0d5",
    text: "#1a1510",
    muted: "#78716c",
    accent: "#9a6f2a",
    accentSoft: "#9a6f2a12",
    accentBorder: "#9a6f2a28",
    green: "#059669",
    red: "#dc2626",
    blue: "#4f46e5",
    orange: "#ea580c",
    headerBg: "#1a1510",
  },
};

// ═══════════════════════════════════════════════════════
//  GLOBAL STYLES
// ═══════════════════════════════════════════════════════
const GlobalStyles = ({ theme: t }) => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,600;0,9..144,800;1,9..144,300&family=Instrument+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: ${t.bg}; color: ${
    t.text
  }; font-family: 'Instrument Sans', sans-serif; -webkit-font-smoothing: antialiased; }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: ${t.surface}; }
    ::-webkit-scrollbar-thumb { background: ${t.border}; border-radius: 3px; }
    input, select, textarea { font-family: 'Instrument Sans', sans-serif; }
    input[type=month]::-webkit-calendar-picker-indicator { filter: ${
      t === THEMES.dark ? "invert(1)" : "none"
    }; opacity: 0.5; }
    .fade-in { animation: fadeIn 0.3s ease; }
    .slide-up { animation: slideUp 0.35s cubic-bezier(0.16,1,0.3,1); }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes slideUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
    @keyframes toast-in { from { opacity: 0; transform: translateX(100%); } to { opacity: 1; transform: translateX(0); } }
    @keyframes toast-out { from { opacity: 1; } to { opacity: 0; } }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    .toast-enter { animation: toast-in 0.35s cubic-bezier(0.16,1,0.3,1); }
    .toast-exit { animation: toast-out 0.25s ease forwards; }
    .hover-lift { transition: transform 0.2s ease, box-shadow 0.2s ease; }
    .hover-lift:hover { transform: translateY(-2px); }
    .btn-press:active { transform: scale(0.97); }
    table { border-collapse: collapse; width: 100%; }
    @media (max-width: 768px) {
      .hide-mobile { display: none !important; }
      .stack-mobile { flex-direction: column !important; }
    }
  `}</style>
);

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
  const colors = {
    success: t.green,
    error: t.red,
    info: t.accent,
    warning: t.orange,
  };
  const icons = { success: "✓", error: "✕", info: "◆", warning: "⚠" };
  return (
    <div
      style={{
        position: "fixed",
        top: 20,
        right: 20,
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      {toasts.map((x) => (
        <div
          key={x.id}
          className="toast-enter"
          style={{
            background: t.card,
            border: `1px solid ${colors[x.type]}44`,
            borderLeft: `3px solid ${colors[x.type]}`,
            borderRadius: 10,
            padding: "12px 18px",
            display: "flex",
            alignItems: "center",
            gap: 12,
            minWidth: 280,
            maxWidth: 380,
            boxShadow: "0 8px 32px #00000044",
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              background: colors[x.type] + "22",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: colors[x.type],
              fontSize: 12,
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {icons[x.type]}
          </span>
          <span style={{ fontSize: 13, color: t.text, fontWeight: 500 }}>
            {x.msg}
          </span>
        </div>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  UI PRIMITIVES
// ═══════════════════════════════════════════════════════
function Chip({ color, children, small }) {
  return (
    <span
      style={{
        background: color + "18",
        color,
        border: `1px solid ${color}35`,
        borderRadius: 5,
        padding: small ? "1px 6px" : "2px 9px",
        fontSize: small ? 10 : 11,
        fontWeight: 700,
        whiteSpace: "nowrap",
        letterSpacing: 0.3,
      }}
    >
      {children}
    </span>
  );
}

function MetricCard({ title, value, sub, accent, icon, t, delta }) {
  return (
    <div
      className="hover-lift"
      style={{
        background: t.card,
        border: `1px solid ${t.border}`,
        borderRadius: 14,
        padding: "20px 22px",
        flex: 1,
        minWidth: 160,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: `linear-gradient(90deg, ${accent}, ${accent}00)`,
        }}
      />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 12,
        }}
      >
        <div
          style={{
            fontSize: 11,
            color: t.muted,
            fontWeight: 600,
            letterSpacing: 1,
            textTransform: "uppercase",
          }}
        >
          {title}
        </div>
        {icon && <span style={{ fontSize: 16, opacity: 0.6 }}>{icon}</span>}
      </div>
      <div
        style={{
          fontSize: 24,
          fontWeight: 800,
          color: accent,
          fontFamily: "'Fraunces', serif",
          lineHeight: 1,
        }}
      >
        {value}
      </div>
      <div
        style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}
      >
        {sub && <div style={{ fontSize: 12, color: t.muted }}>{sub}</div>}
        {delta !== undefined && delta !== 0 && (
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: delta > 0 ? t.green : t.red,
            }}
          >
            {delta > 0 ? "▲" : "▼"} {fmtPct(Math.abs(delta))}
          </span>
        )}
      </div>
    </div>
  );
}

function Field({ label, children, t }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1 }}>
      {label && (
        <label
          style={{
            fontSize: 11,
            color: t.muted,
            fontWeight: 600,
            letterSpacing: 0.5,
            textTransform: "uppercase",
          }}
        >
          {label}
        </label>
      )}
      {children}
    </div>
  );
}

function Input({
  label,
  type = "text",
  value,
  onChange,
  min,
  max,
  step,
  suffix,
  placeholder,
  t,
  monospace,
}) {
  const inputStyle = {
    background: t.bg,
    border: `1px solid ${t.border}`,
    borderRadius: suffix ? "8px 0 0 8px" : 8,
    color: t.text,
    padding: "9px 12px",
    fontSize: 13,
    width: "100%",
    outline: "none",
    fontFamily: monospace ? "'JetBrains Mono', monospace" : "inherit",
    transition: "border-color 0.2s",
  };
  return (
    <Field label={label} t={t}>
      <div style={{ display: "flex" }}>
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(e) =>
            onChange(
              type === "number"
                ? parseFloat(e.target.value) || 0
                : e.target.value
            )
          }
          min={min}
          max={max}
          step={step}
          style={inputStyle}
          onFocus={(e) => (e.target.style.borderColor = t.accent)}
          onBlur={(e) => (e.target.style.borderColor = t.border)}
        />
        {suffix && (
          <span
            style={{
              background: t.surface,
              border: `1px solid ${t.border}`,
              borderLeft: "none",
              borderRadius: "0 8px 8px 0",
              padding: "9px 12px",
              color: t.muted,
              fontSize: 13,
              whiteSpace: "nowrap",
            }}
          >
            {suffix}
          </span>
        )}
      </div>
    </Field>
  );
}

function Select({ label, value, onChange, options, t }) {
  return (
    <Field label={label} t={t}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          background: t.bg,
          border: `1px solid ${t.border}`,
          borderRadius: 8,
          color: t.text,
          padding: "9px 12px",
          fontSize: 13,
          width: "100%",
          outline: "none",
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Btn({
  onClick,
  children,
  variant = "primary",
  size = "md",
  disabled,
  fullWidth,
  t,
}) {
  const pad =
    size === "sm" ? "6px 13px" : size === "lg" ? "13px 28px" : "9px 18px";
  const fs = size === "sm" ? 12 : size === "lg" ? 14 : 13;
  const variants = {
    primary: {
      background: `linear-gradient(135deg, ${t.accent}, ${t.accent}cc)`,
      color: "#0a0a0a",
      border: "none",
      boxShadow: `0 4px 14px ${t.accent}30`,
    },
    danger: {
      background: t.red + "18",
      color: t.red,
      border: `1px solid ${t.red}30`,
    },
    ghost: {
      background: "transparent",
      color: t.muted,
      border: `1px solid ${t.border}`,
    },
    success: {
      background: t.green + "18",
      color: t.green,
      border: `1px solid ${t.green}30`,
    },
    surface: {
      background: t.surface,
      color: t.text,
      border: `1px solid ${t.border}`,
    },
    warning: {
      background: t.orange + "18",
      color: t.orange,
      border: `1px solid ${t.orange}30`,
    },
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="btn-press"
      style={{
        ...variants[variant],
        borderRadius: 8,
        padding: pad,
        fontSize: fs,
        fontWeight: 700,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.4 : 1,
        whiteSpace: "nowrap",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        width: fullWidth ? "100%" : undefined,
        justifyContent: fullWidth ? "center" : undefined,
        transition: "opacity 0.2s, transform 0.1s",
        fontFamily: "'Instrument Sans', sans-serif",
      }}
    >
      {children}
    </button>
  );
}

function Modal({ open, onClose, title, children, t, width = 480 }) {
  if (!open) return null;
  return (
    <div
      className="fade-in"
      style={{
        position: "fixed",
        inset: 0,
        background: "#00000077",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 20,
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="slide-up"
        style={{
          background: t.card,
          border: `1px solid ${t.border}`,
          borderRadius: 18,
          padding: 32,
          width: "100%",
          maxWidth: width,
          boxShadow: "0 32px 80px #00000066",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 24,
          }}
        >
          <div
            style={{
              fontSize: 17,
              fontWeight: 800,
              color: t.text,
              fontFamily: "'Fraunces', serif",
            }}
          >
            {title}
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: t.muted,
              cursor: "pointer",
              fontSize: 20,
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SectionTitle({ children, t, action }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 16,
      }}
    >
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          color: t.text,
          letterSpacing: 0.3,
        }}
      >
        {children}
      </div>
      {action}
    </div>
  );
}

function MiniBar({ value, max, color, t }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  return (
    <div
      style={{
        height: 6,
        background: t.border,
        borderRadius: 3,
        overflow: "hidden",
        width: "100%",
      }}
    >
      <div
        style={{
          height: "100%",
          width: `${pct}%`,
          background: color,
          borderRadius: 3,
          transition: "width 0.6s cubic-bezier(0.16,1,0.3,1)",
        }}
      />
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  CALC ENGINE v5 — Equação sempre fecha
//
//  PRINCÍPIO FUNDAMENTAL:
//    Pool = totalPago + totalRetorno + saldoFundo   (SEMPRE, sem max/clamp)
//
//  Por colaborador:
//    valorBruto    = ptsLiq × vpp
//    retAtestCap   = min(retAtestado, valorBruto)   ← FIX: garante valor ≥ 0
//    valor         = valorBruto - retAtestCap       ← o que o colaborador recebe
//    ptsDescPuni   = max(0, ptsBase - ptsLiq)       ← pontos perdidos por punições
//    retorno_emp   = ptsDescPuni × vpp + retAtestCap
//
//  Totais:
//    totalPago     = Σ valor        = Σ ptsLiq × vpp - Σ retAtestCap
//    totalRetorno  = Σ retorno_emp  = Σ ptsDescPuni × vpp + Σ retAtestCap
//    ──────────────────────────────────────────────────────────────
//    totalPago + totalRetorno       = Σ (ptsLiq + ptsDescPuni) × vpp
//
//    Para punição:  ptsLiq + ptsDescPuni = ptsBase          ← OK
//    Para bônus:    ptsLiq + 0           = ptsBase + bonus  ← draw extra do saldo
//    ──────────────────────────────────────────────────────────────
//    saldoFundo = pool - totalPago - totalRetorno            ← SEM max()
//               = vpp × (divisor - Σ ptsLiq)
//
//    Se saldoFundo < 0 → sobreDistribuicao = true (bônus excederam o saldo disponível)
//    A equação continua fechada mesmo com sobreDistribuicao.
//
//  VERIFICAÇÃO: totalPago + totalRetorno + saldoFundo = pool   ✓ SEMPRE
// ═══════════════════════════════════════════════════════
function calcEngine(config, roles, employees) {
  const distPct = 100 - config.casaPct;
  const pool = (config.totalTaxa * distPct) / 100;
  const casaBase = config.totalTaxa - pool;
  const totalPontosConfig = config.totalPontos || 150;
  const divisorMode = config.divisorMode || "fixed";
  const saldoDestino = config.saldoDestino || "fundo";

  // ── 1. Soma dos pontos BASE dos colaboradores ──
  const somaPontosBase = employees.reduce((s, emp) => {
    const role = roles.find((r) => r.id === emp.roleId);
    return s + (role ? role.points : 0);
  }, 0);

  // ── 2. Divisor e valor por ponto ──
  const divisor =
    divisorMode === "proportional"
      ? Math.max(somaPontosBase, 1)
      : totalPontosConfig;
  const vpp = pool / divisor;

  // ── 3. Dados por colaborador ──
  const empData = employees.map((emp) => {
    const role = roles.find((r) => r.id === emp.roleId);
    const ptsBase = role ? role.points : 0;
    let ptsLiq = ptsBase;
    let atdDias = 0;
    let retAtestadoBruto = 0;

    (emp.adjustments || []).forEach((adj) => {
      const atype = ADJ_TYPES.find((a) => a.key === adj.type);
      if (!atype) return;
      if (atype.special) {
        const dias = adj.atestadoDays || 0;
        atdDias += dias;
        // Desconto diário = cota mensal do colaborador / 30 dias
        retAtestadoBruto += ((ptsBase * vpp) / 30) * dias;
      } else {
        ptsLiq += atype.delta;
      }
    });
    ptsLiq = Math.max(ptsLiq, 0);

    const valorBruto = ptsLiq * vpp;

    // FIX #9: Cap atestado deduction so it never exceeds the employee's allocation.
    // This guarantees: valor + retAtestadoCap = valorBruto = ptsLiq * vpp
    // Without this cap, retAtestado > valorBruto would leak value into the equation.
    const retAtestadoCap = Math.min(retAtestadoBruto, valorBruto);
    const valor = valorBruto - retAtestadoCap;

    // Pontos perdidos por punições (contribuem ao retorno casa)
    const ptsDescPuni = Math.max(0, ptsBase - ptsLiq);

    return {
      ...emp,
      ptsBase,
      ptsLiq,
      atdDias,
      // Desconto de atestado efetivamente descontado (capped)
      descAtestado: retAtestadoCap,
      // Valor bruto antes do desconto de atestado (para exibição)
      valorBruto,
      // Valor líquido que o colaborador recebe no bolso
      valor,
      ptsDescPuni,
      role,
    };
  });

  // ── 4. Totais ──
  const totalPago = empData.reduce((s, e) => s + e.valor, 0);
  const totalPtsLiq = empData.reduce((s, e) => s + e.ptsLiq, 0);
  const retDescPontos = empData.reduce((s, e) => s + e.ptsDescPuni * vpp, 0);
  const retAtestados = empData.reduce((s, e) => s + e.descAtestado, 0);
  const totalRetorno = retDescPontos + retAtestados;

  // ── 5. Saldo — SEM max(), equação sempre fecha ──
  // FIX #10: Remove max() so the equation ALWAYS closes:
  //   totalPago + totalRetorno + saldoFundo = pool  ✓ (mathematically guaranteed)
  // Negative saldoFundo means bonuses over-drew the fund — surfaced as sobreDistribuicao warning.
  const saldoFundo = pool - totalPago - totalRetorno;
  // Equivalently: saldoFundo = vpp * (divisor - totalPtsLiq)

  // FIX #10b: Flag over-distribution caused by bonuses
  const sobreDistribuicao = saldoFundo < 0;

  // ── 6. Casa recebe ──
  // Saldo only adds to casa when > 0 (no negative transfer)
  const casaFinal =
    casaBase +
    totalRetorno +
    (saldoDestino === "casa" && saldoFundo > 0 ? saldoFundo : 0);

  // ── 7. Integridade — com a abordagem acima, a equação SEMPRE fecha ──
  const verificacaoDelta = Math.abs(
    totalPago + totalRetorno + saldoFundo - pool
  );
  const integro = verificacaoDelta < 0.01; // always true unless floating point error

  // FIX #11: ptsSemDono baseado no divisor, não em totalPontos fixo
  // "Pontos sem dono" = pontos do divisor não ocupados por nenhum colaborador (base)
  // Com bônus, o saldo é consumido; com punições, ele cresce.
  const ptsSemDono = Math.max(0, divisor - somaPontosBase);
  // Saldo financeiro disponível para o gestor (pode ser 0 se sobreDistribuicao)
  const valSemDono = Math.max(0, saldoFundo);

  return {
    empData,
    // pontos
    totalPtsLiq,
    // FIX #8: Expose totalPtsUsados alias (used by HistoricoTab)
    totalPtsUsados: totalPtsLiq,
    somaPontosBase,
    divisor,
    ptsSemDono,
    // financeiro
    pool,
    casaBase,
    casaFinal,
    vpp,
    totalPago,
    retDescPontos,
    retAtestados,
    // FIX #7: Single declaration of totalRetornoCasa (was duplicated)
    totalRetornoCasa: totalRetorno,
    valDescPontosCasa: retDescPontos,
    valDescAtestadoCasa: retAtestados,
    saldoFundo,
    valSemDono,
    // meta
    distPct,
    divisorMode,
    saldoDestino,
    integro,
    verificacaoDelta,
    sobreDistribuicao,
    // aliases
    valorPorPonto: vpp,
    totalPontos: totalPontosConfig,
  };
}

// ═══════════════════════════════════════════════════════
//  PDF GENERATOR
// ═══════════════════════════════════════════════════════
function generatePDF({ config, empData, monthLbl, calc }) {
  const {
    pool,
    casaFinal,
    vpp: valorPorPonto,
    totalPtsLiq: totalPtsUsados,
    totalRetornoCasa,
    valDescPontosCasa,
    valDescAtestadoCasa,
  } = calc;
  const distPct = 100 - config.casaPct;

  const rows = empData
    .map((emp, i) => {
      const base = emp.role?.points || 0;
      const adjs = (emp.adjustments || [])
        .map((a) => {
          const at = ADJ_TYPES.find((x) => x.key === a.type);
          return at
            ? at.special
              ? `Atestado ${a.atestadoDays}d`
              : at.label
            : "";
        })
        .join(", ");
      return `<tr style="background:${i % 2 === 0 ? "#fff" : "#fafaf8"}">
      <td style="padding:9px 12px;font-weight:600">${emp.name}</td>
      <td style="padding:9px 12px;color:#666;font-size:12px">${
        emp.role?.name || "—"
      } / ${emp.role?.sector || "—"}</td>
      <td style="padding:9px 12px;text-align:center">${base}</td>
      <td style="padding:9px 12px;font-size:11px;color:#888">${adjs || "—"}</td>
      <td style="padding:9px 12px;text-align:center;font-weight:800;color:${
        emp.ptsLiq < base ? "#dc2626" : emp.ptsLiq > base ? "#059669" : "#111"
      }">${emp.ptsLiq}</td>
      <td style="padding:9px 12px;text-align:right;font-weight:800;color:#059669">${fmt(
        emp.valor
      )}</td>
      <td style="padding:9px 12px;text-align:center;color:#6366f1;font-size:12px">${
        emp.atdDias > 0 ? `${emp.atdDias}d / -${fmt(emp.descAtestado)}` : "—"
      }</td>
    </tr>`;
    })
    .join("");

  const totalDistribuido = empData.reduce((s, e) => s + e.valor, 0);

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/>
<title>Relatório — ${monthLbl}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',Arial,sans-serif;background:#fff;color:#111;padding:40px}
.header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:20px;border-bottom:3px solid #c9a84c;margin-bottom:28px}
.logo{font-size:24px;font-weight:900;letter-spacing:-0.5px}.logo span{color:#c9a84c}
.meta{text-align:right;font-size:12px;color:#666}
.meta strong{display:block;font-size:16px;color:#111;margin-bottom:4px}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px}
.card{background:#f9f7f4;border:1px solid #e8e0d5;border-radius:12px;padding:16px;border-top:3px solid #c9a84c}
.card-t{font-size:10px;color:#888;font-weight:700;letter-spacing:1px;text-transform:uppercase;margin-bottom:6px}
.card-v{font-size:22px;font-weight:900;color:#c9a84c}
.card-s{font-size:11px;color:#999;margin-top:3px}
.section{font-size:14px;font-weight:800;margin:22px 0 12px;padding-left:12px;border-left:4px solid #c9a84c}
table{width:100%;border-collapse:collapse;font-size:12px}
thead tr{background:#1a1510;color:#fff}
thead th{padding:10px 12px;text-align:left;font-weight:700;font-size:11px;letter-spacing:0.5px}
tfoot tr{background:#fef9ed;font-weight:800}
tfoot td{padding:10px 12px;border-top:2px solid #c9a84c}
.retorno{background:#fff5f5;border:1px solid #fecaca;border-radius:10px;padding:16px;margin-top:20px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.retorno-item{text-align:center}
.retorno-label{font-size:10px;color:#888;font-weight:700;text-transform:uppercase;margin-bottom:4px}
.retorno-value{font-size:16px;font-weight:900;color:#dc2626}
.formula{background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:16px;margin-top:20px}
.formula-title{font-size:12px;font-weight:800;color:#166534;margin-bottom:8px}
.formula code{font-size:11px;color:#374151;line-height:2;display:block;font-family:'Courier New',monospace}
.obs{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:14px;margin-top:16px;font-size:12px;color:#92400e}
.footer{text-align:center;font-size:10px;color:#999;margin-top:28px;padding-top:14px;border-top:1px solid #eee}
@media print{body{padding:20px}}
</style></head><body>
<div class="header">
  <div><div class="logo">★ Taxa de <span>Serviço</span></div><div style="font-size:13px;color:#888;margin-top:4px">Gestão & Distribuição de Pontos</div></div>
  <div class="meta"><strong>Relatório Mensal</strong>Período: ${monthLbl}<br>Emitido: ${new Date().toLocaleDateString(
    "pt-BR"
  )}<br>Colaboradores: ${empData.length}</div>
</div>
<div class="cards">
  <div class="card"><div class="card-t">Total da Taxa</div><div class="card-v">${fmt(
    config.totalTaxa
  )}</div><div class="card-s">valor arrecadado</div></div>
  <div class="card"><div class="card-t">Fundo Colaboradores</div><div class="card-v">${fmt(
    pool
  )}</div><div class="card-s">${fmtPct(distPct)} do total</div></div>
  <div class="card"><div class="card-t">Valor por Ponto</div><div class="card-v">${fmt(
    valorPorPonto
  )}</div><div class="card-s">${totalPtsUsados}/${
    config.totalPontos
  } pts usados</div></div>
  <div class="card" style="border-top-color:#dc2626"><div class="card-t">Casa Recebe</div><div class="card-v" style="color:#dc2626">${fmt(
    casaFinal
  )}</div><div class="card-s">base + retornos</div></div>
</div>
<div class="section">Distribuição Individual</div>
<table>
  <thead><tr><th>Colaborador</th><th>Função / Setor</th><th style="text-align:center">Pts Base</th><th>Ocorrências</th><th style="text-align:center">Pts Líquido</th><th style="text-align:right">Valor (R$)</th><th style="text-align:center">Atestado</th></tr></thead>
  <tbody>${rows}</tbody>
  <tfoot><tr><td colspan="4">TOTAIS</td><td style="text-align:center">${totalPtsUsados} pts</td><td style="text-align:right">${fmt(
    totalDistribuido
  )}</td><td></td></tr></tfoot>
</table>
<div class="retorno">
  <div class="retorno-item"><div class="retorno-label">Retorno por Ocorrências</div><div class="retorno-value">+${fmt(
    valDescPontosCasa
  )}</div></div>
  <div class="retorno-item"><div class="retorno-label">Retorno por Atestados</div><div class="retorno-value">+${fmt(
    valDescAtestadoCasa
  )}</div></div>
  <div class="retorno-item"><div class="retorno-label">Total Retorno à Casa</div><div class="retorno-value">+${fmt(
    totalRetornoCasa
  )}</div></div>
</div>
${
  config.observacoes
    ? `<div class="obs">📝 <strong>Observações do gestor:</strong> ${config.observacoes}</div>`
    : ""
}
<div class="formula">
  <div class="formula-title">🔢 Fórmula Aplicada</div>
  <code>Fundo = ${fmt(config.totalTaxa)} × ${fmtPct(distPct)} = ${fmt(
    pool
  )}</code>
  <code>Valor/ponto = ${fmt(pool)} ÷ ${calc.divisor} pts (${
    calc.divisorMode === "proportional" ? "proporcional" : "fixo"
  }) = ${fmt(valorPorPonto)}</code>
  <code>Desc. atestado = min(Pts_base × Vpp ÷ 30 × Dias, PtsLiq × Vpp) — limitado à cota do colaborador</code>
  <code>Retornos à Casa = Descontos ocorrências + Descontos atestados</code>
  <code>Saldo do fundo = ${fmt(calc.saldoFundo)} ${
    calc.saldoDestino === "casa"
      ? "→ incluído na Casa"
      : "→ aguarda decisão do gestor"
  }</code>
  <code style="color:#166534;font-weight:800">✓ Pago ${fmt(
    totalDistribuido
  )} + Retornos ${fmt(totalRetornoCasa)} + Saldo ${fmt(
    calc.saldoFundo
  )} = Fundo ${fmt(pool)}</code>
</div>
<div class="footer">Documento gerado automaticamente · Taxa de Serviço · ${new Date().toLocaleString(
    "pt-BR"
  )}</div>
</body></html>`;

  // Use blob URL to avoid popup blocker issues
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ═══════════════════════════════════════════════════════
//  LOGIN SCREEN
// ═══════════════════════════════════════════════════════
function LoginScreen() {
  const t = THEMES.dark;
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("login");

  const handle = async () => {
    if (!email || !pass) {
      setError("Preencha e-mail e senha.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      mode === "login"
        ? await signInWithEmailAndPassword(auth, email, pass)
        : await createUserWithEmailAndPassword(auth, email, pass);
    } catch (e) {
      const msgs = {
        "auth/user-not-found": "Usuário não encontrado.",
        "auth/wrong-password": "Senha incorreta.",
        "auth/invalid-email": "E-mail inválido.",
        "auth/email-already-in-use": "E-mail já cadastrado.",
        "auth/weak-password": "Senha: mínimo 6 caracteres.",
        "auth/invalid-credential": "Credenciais inválidas.",
      };
      setError(msgs[e.code] || e.message);
    }
    setLoading(false);
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: t.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <GlobalStyles theme={t} />
      <div
        style={{
          position: "absolute",
          top: -200,
          right: -200,
          width: 600,
          height: 600,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${t.accent}08, transparent 70%)`,
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -150,
          left: -150,
          width: 400,
          height: 400,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${t.blue}06, transparent 70%)`,
          pointerEvents: "none",
        }}
      />
      <div
        className="slide-up"
        style={{ width: "100%", maxWidth: 420, position: "relative" }}
      >
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 18,
              background: `linear-gradient(135deg, ${t.accent}, ${t.accent}88)`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
              margin: "0 auto 20px",
              boxShadow: `0 12px 40px ${t.accent}30`,
            }}
          >
            ★
          </div>
          <div
            style={{
              fontFamily: "'Fraunces', serif",
              fontSize: 28,
              fontWeight: 800,
              color: t.text,
              letterSpacing: -0.5,
            }}
          >
            Taxa de Serviço
          </div>
          <div style={{ fontSize: 13, color: t.muted, marginTop: 6 }}>
            Gestão & Distribuição de Pontos
          </div>
        </div>
        <div
          style={{
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: 20,
            padding: 36,
            boxShadow: "0 24px 64px #00000055",
          }}
        >
          <div
            style={{
              fontFamily: "'Fraunces', serif",
              fontSize: 18,
              fontWeight: 600,
              color: t.text,
              marginBottom: 28,
            }}
          >
            {mode === "login" ? "Bem-vindo de volta" : "Criar nova conta"}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input
              label="E-mail"
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="seu@email.com"
              t={t}
            />
            <Input
              label="Senha"
              type="password"
              value={pass}
              onChange={setPass}
              placeholder="••••••••"
              t={t}
            />
          </div>
          {error && (
            <div
              style={{
                marginTop: 16,
                background: t.red + "18",
                border: `1px solid ${t.red}30`,
                borderRadius: 8,
                padding: "10px 14px",
                fontSize: 13,
                color: t.red,
              }}
            >
              {error}
            </div>
          )}
          <button
            onClick={handle}
            disabled={loading}
            style={{
              marginTop: 24,
              width: "100%",
              background: `linear-gradient(135deg, ${t.accent}, ${t.accent}cc)`,
              color: "#0a0a0a",
              border: "none",
              borderRadius: 10,
              padding: "13px 0",
              fontSize: 14,
              fontWeight: 800,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.7 : 1,
              fontFamily: "'Instrument Sans', sans-serif",
              boxShadow: `0 6px 20px ${t.accent}35`,
              transition: "all 0.2s",
            }}
          >
            {loading
              ? "Aguarde..."
              : mode === "login"
              ? "Entrar"
              : "Criar conta"}
          </button>
          <div
            style={{
              textAlign: "center",
              marginTop: 20,
              fontSize: 13,
              color: t.muted,
            }}
          >
            {mode === "login" ? (
              <>
                Não tem conta?{" "}
                <span
                  style={{
                    color: t.accent,
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                  onClick={() => {
                    setMode("register");
                    setError("");
                  }}
                >
                  Criar agora
                </span>
              </>
            ) : (
              <>
                Já tem conta?{" "}
                <span
                  style={{
                    color: t.accent,
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                  onClick={() => {
                    setMode("login");
                    setError("");
                  }}
                >
                  Entrar
                </span>
              </>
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
export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [license, setLicense] = useState(null);
  const [themeKey, setThemeKey] = useState("dark");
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
  const [adjForm, setAdjForm] = useState({
    type: "advertencia",
    note: "",
    atestadoDays: 1,
  });
  const [newEmpForm, setNewEmpForm] = useState({ name: "", roleId: "" });
  const [newRoleForm, setNewRoleForm] = useState({
    name: "",
    sector: "",
    points: 10,
  });
  const [showNewEmp, setShowNewEmp] = useState(false);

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

  // ── DB paths ──
  const dbPath = useCallback((sub) => `users/${user?.uid}/${sub}`, [user]);
  const mPath = useCallback(
    (sub) => `users/${user?.uid}/months/${currentMonth}/${sub}`,
    [user, currentMonth]
  );

  // ── Audit logger ──
  const logAudit = useCallback(
    (action) => {
      if (!db || !user) return;
      push(ref(db, `users/${user.uid}/audit`), {
        action,
        user: user.email,
        time: now(),
      });
    },
    [user]
  );

  // ── Load global data ──
  useEffect(() => {
    if (!db || !user) return;
    const u1 = onValue(ref(db, dbPath("roles")), (s) => {
      if (s.exists()) setRolesState(Object.values(s.val()));
      else {
        setRolesState(ROLES_DEFAULT);
        set(
          ref(db, dbPath("roles")),
          Object.fromEntries(ROLES_DEFAULT.map((r) => [r.id, r]))
        );
      }
    });
    const u2 = onValue(ref(db, dbPath("months")), (s) => {
      if (s.exists()) {
        const keys = Object.keys(s.val()).sort().reverse();
        setAvailableMonths([...new Set([...keys])].sort().reverse());
      } else {
        setAvailableMonths([monthKey()]);
      }
    });
    const u3 = onValue(ref(db, dbPath("userProfile")), (s) => {
      if (s.exists()) setUserProfile(s.val());
      else
        set(ref(db, dbPath("userProfile")), {
          role: "admin",
          name: user.email.split("@")[0],
        });
    });
    // FIX #4: Inject Firebase push key as `id` field
    const u4 = onValue(ref(db, dbPath("audit")), (s) => {
      if (s.exists()) {
        const entries = Object.entries(s.val())
          .map(([id, val]) => ({ id, ...val }))
          .slice(-50)
          .reverse();
        setAuditLogState(entries);
      }
    });
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user, dbPath]);

  // ── Load monthly data ──
  useEffect(() => {
    if (!db || !user) return;
    setDbLoading(true);
    setConfigState(CONFIG_DEFAULT);
    setEmployeesState([]);
    const u1 = onValue(ref(db, mPath("config")), (s) => {
      setConfigState(
        s.exists() ? { ...CONFIG_DEFAULT, ...s.val() } : CONFIG_DEFAULT
      );
    });
    const u2 = onValue(ref(db, mPath("employees")), (s) => {
      setEmployeesState(s.exists() ? Object.values(s.val()) : []);
      setDbLoading(false);
    });
    return () => {
      u1();
      u2();
    };
  }, [user, currentMonth, mPath]);

  // ── Savers ──
  const saveConfig = useCallback(
    (c) => {
      if (db) set(ref(db, mPath("config")), c);
    },
    [mPath]
  );
  const saveRoles = useCallback(
    (r) => {
      if (!db) return;
      const o = {};
      r.forEach((x) => (o[x.id] = x));
      set(ref(db, dbPath("roles")), o);
    },
    [dbPath]
  );
  const saveEmps = useCallback(
    (e) => {
      if (!db) return;
      // Intentional: set null deletes the node when list is empty
      if (e.length === 0) {
        set(ref(db, mPath("employees")), null);
        return;
      }
      const o = {};
      e.forEach((x) => (o[x.id] = x));
      set(ref(db, mPath("employees")), o);
    },
    [mPath]
  );

  const setConfig = (c) => {
    setConfigState(c);
    saveConfig(c);
  };
  const setRoles = (r) => {
    setRolesState(r);
    saveRoles(r);
  };
  const setEmployees = (e) => {
    setEmployeesState(e);
    saveEmps(e);
  };

  // ── New month ──
  const createNewMonth = async (autoCopy) => {
    const key = newMonthVal;
    setAvailableMonths((prev) => [...new Set([key, ...prev])].sort().reverse());
    if (autoCopy && employees.length > 0) {
      const fresh = employees.map((e) => ({
        ...e,
        id: uid(),
        adjustments: [],
      }));
      const o = {};
      fresh.forEach((x) => (o[x.id] = x));
      await set(ref(db, `users/${user.uid}/months/${key}/employees`), o);
      toast(`Colaboradores copiados para ${monthLabel(key)}`, "info");
    }
    setCurrentMonth(key);
    setShowNewMonth(false);
    setTab("dashboard");
    logAudit(`Novo mês criado: ${monthLabel(key)}`);
  };

  // ── Employee CRUD ──
  const addEmployee = () => {
    if (!newEmpForm.name || !newEmpForm.roleId) {
      toast("Preencha nome e função", "error");
      return;
    }
    const emp = {
      id: uid(),
      name: newEmpForm.name,
      roleId: newEmpForm.roleId,
      adjustments: [],
    };
    setEmployees([...employees, emp]);
    logAudit(`Colaborador adicionado: ${newEmpForm.name}`);
    toast(`${newEmpForm.name} adicionado`, "success");
    setNewEmpForm({ name: "", roleId: roles[0]?.id || "" });
    setShowNewEmp(false);
  };
  const removeEmployee = (id) => {
    const e = employees.find((x) => x.id === id);
    setEmployees(employees.filter((x) => x.id !== id));
    logAudit(`Colaborador removido: ${e?.name}`);
    toast(`${e?.name} removido`, "info");
  };
  const updateEmployee = (id, patch) =>
    setEmployees(employees.map((e) => (e.id !== id ? e : { ...e, ...patch })));

  const addAdj = () => {
    if (!adjTarget) return;
    const adj = {
      id: uid(),
      type: adjForm.type,
      note: adjForm.note,
      atestadoDays: adjForm.atestadoDays,
    };
    updateEmployee(adjTarget, {
      adjustments: [
        ...(employees.find((e) => e.id === adjTarget)?.adjustments || []),
        adj,
      ],
    });
    // FIX #6: Renamed from `t` to `adjType` to avoid shadowing the theme variable
    const adjType = ADJ_TYPES.find((a) => a.key === adjForm.type);
    logAudit(
      `Ocorrência: ${adjType?.label} em ${
        employees.find((e) => e.id === adjTarget)?.name
      }`
    );
    toast(`${adjType?.label} registrada`, "success");
    setAdjTarget(null);
  };
  const removeAdj = (empId, adjId) =>
    updateEmployee(empId, {
      adjustments: (
        employees.find((e) => e.id === empId)?.adjustments || []
      ).filter((a) => a.id !== adjId),
    });

  // ── Roles ──
  const addRole = () => {
    if (!newRoleForm.name || !newRoleForm.sector) {
      toast("Preencha nome e setor", "error");
      return;
    }
    setRoles([...roles, { id: uid(), ...newRoleForm }]);
    setNewRoleForm({ name: "", sector: "", points: 10 });
    toast("Função adicionada", "success");
  };

  // FIX #15: Memoize calcEngine — only recomputes when data actually changes
  const calc = useMemo(
    () => calcEngine(config, roles, employees),
    [config, roles, employees]
  );

  const {
    empData,
    totalPtsLiq: totalPtsUsados,
    pool,
    casaFinal,
    vpp: valorPorPonto,
    totalRetornoCasa,
    valDescPontosCasa,
    valDescAtestadoCasa,
    ptsSemDono,
    valSemDono,
    distPct,
    integro,
    saldoDestino,
    sobreDistribuicao,
  } = calc;
  const totalDistribuido = calc.totalPago;

  const tabs = [
    { id: "dashboard", label: "Dashboard", icon: "◈" },
    { id: "config", label: "Configuração", icon: "⚙" },
    { id: "employees", label: "Colaboradores", icon: "◎" },
    { id: "calc", label: "Cálculo", icon: "◇" },
    { id: "saldo", label: "Saldo", icon: "△" },
    { id: "historico", label: "Histórico", icon: "↻" },
  ];

  // ── Auth + License loading ──
  const spinner = (msg) => (
    <div
      style={{
        minHeight: "100vh",
        background: THEMES.dark.bg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          color: THEMES.dark.muted,
          fontFamily: "Instrument Sans",
          fontSize: 14,
        }}
      >
        {msg}
      </div>
    </div>
  );
  if (authLoading) return spinner("Verificando sessão...");
  if (!user) return <LoginScreen />;
  if (license === null) return spinner("Verificando licença...");

  // ── License gate ──
  if (!license.active)
    return (
      <>
        <GlobalStyles theme={t} />
        <BlockedScreen reason={license.reason} t={t} />
      </>
    );
  if (license.expiresAt) {
    // FIX #8 (date): More robust date parsing
    const exp = new Date(license.expiresAt);
    exp.setHours(23, 59, 59, 999);
    if (exp < new Date())
      return (
        <>
          <GlobalStyles theme={t} />
          <ExpiredScreen expiresAt={exp.toLocaleDateString("pt-BR")} t={t} />
        </>
      );
  }

  return (
    <div style={{ minHeight: "100vh", background: t.bg, color: t.text }}>
      <GlobalStyles theme={t} />
      <ToastContainer theme={t} />

      {/* ── HEADER ── */}
      <header
        style={{
          background: t.headerBg,
          borderBottom: `1px solid ${t.border}`,
          position: "sticky",
          top: 0,
          zIndex: 100,
        }}
      >
        <div
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: "0 24px",
            display: "flex",
            alignItems: "center",
            gap: 16,
            height: 60,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 9,
                background: `linear-gradient(135deg, ${t.accent}, ${t.accent}88)`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 14,
                fontWeight: 900,
              }}
            >
              ★
            </div>
            <span
              style={{
                fontFamily: "'Fraunces', serif",
                fontWeight: 800,
                fontSize: 16,
                color: t.text,
                letterSpacing: -0.3,
              }}
            >
              Taxa de Serviço
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              marginLeft: 8,
              padding: "0 12px",
              borderLeft: `1px solid ${t.border}`,
            }}
          >
            <select
              value={currentMonth}
              onChange={(e) => setCurrentMonth(e.target.value)}
              style={{
                background: "transparent",
                border: "none",
                color: t.accent,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                outline: "none",
                fontFamily: "'Instrument Sans', sans-serif",
              }}
            >
              {availableMonths.map((m) => (
                <option key={m} value={m} style={{ background: t.card }}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
            <Btn
              onClick={() => setShowNewMonth(true)}
              variant="ghost"
              size="sm"
              t={t}
            >
              + Mês
            </Btn>
          </div>
          <div style={{ flex: 1 }} />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: t.green + "15",
                border: `1px solid ${t.green}25`,
                borderRadius: 6,
                padding: "4px 10px",
              }}
            >
              <div
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: "50%",
                  background: t.green,
                }}
              />
              <span style={{ fontSize: 11, color: t.green, fontWeight: 600 }}>
                Sincronizado
              </span>
            </div>
            {/* Over-distribution warning in header */}
            {sobreDistribuicao && (
              <div
                style={{
                  background: t.red + "20",
                  border: `1px solid ${t.red}40`,
                  borderRadius: 6,
                  padding: "4px 10px",
                  fontSize: 11,
                  color: t.red,
                  fontWeight: 700,
                }}
              >
                ⚠️ Bônus excedem o saldo
              </div>
            )}
            {license?.expiresAt &&
              (() => {
                const daysLeft = Math.ceil(
                  (new Date(license.expiresAt + "T23:59:59") - new Date()) /
                    86400000
                );
                if (daysLeft <= 7)
                  return (
                    <div
                      style={{
                        background: t.orange + "20",
                        border: `1px solid ${t.orange}40`,
                        borderRadius: 6,
                        padding: "4px 10px",
                        fontSize: 11,
                        color: t.orange,
                        fontWeight: 700,
                      }}
                    >
                      ⏰ Expira em {daysLeft}d
                    </div>
                  );
                return null;
              })()}
            <Chip color={t.accent}>{employees.length} colaboradores</Chip>
            <button
              onClick={() =>
                setThemeKey((k) => (k === "dark" ? "light" : "dark"))
              }
              style={{
                background: t.surface,
                border: `1px solid ${t.border}`,
                borderRadius: 7,
                padding: "5px 10px",
                cursor: "pointer",
                color: t.text,
                fontSize: 13,
              }}
            >
              {themeKey === "dark" ? "☀️" : "🌙"}
            </button>
            <button
              onClick={() => setShowAudit(true)}
              style={{
                background: t.surface,
                border: `1px solid ${t.border}`,
                borderRadius: 7,
                padding: "5px 10px",
                cursor: "pointer",
                color: t.muted,
                fontSize: 12,
              }}
            >
              Log
            </button>
            <Btn onClick={() => signOut(auth)} variant="ghost" size="sm" t={t}>
              Sair
            </Btn>
          </div>
        </div>
        <div
          style={{
            maxWidth: 1280,
            margin: "0 auto",
            padding: "0 24px",
            display: "flex",
            gap: 2,
            overflowX: "auto",
          }}
        >
          {tabs.map((tab_) => (
            <button
              key={tab_.id}
              onClick={() => setTab(tab_.id)}
              style={{
                background: "none",
                border: "none",
                borderBottom:
                  tab === tab_.id
                    ? `2px solid ${t.accent}`
                    : "2px solid transparent",
                color: tab === tab_.id ? t.accent : t.muted,
                padding: "11px 16px",
                cursor: "pointer",
                fontWeight: 600,
                fontSize: 13,
                whiteSpace: "nowrap",
                display: "flex",
                alignItems: "center",
                gap: 6,
                transition: "color 0.2s",
                fontFamily: "'Instrument Sans', sans-serif",
              }}
            >
              <span style={{ fontSize: 12 }}>{tab_.icon}</span>
              {tab_.label}
            </button>
          ))}
        </div>
      </header>

      {/* ── CONTENT ── */}
      <main
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: "28px 24px",
          opacity: dbLoading ? 0.5 : 1,
          transition: "opacity 0.2s",
        }}
        className="fade-in"
      >
        {/* ══════════════════════════════════════════════
            DASHBOARD
        ══════════════════════════════════════════════ */}
        {tab === "dashboard" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div>
                <div
                  style={{
                    fontFamily: "'Fraunces', serif",
                    fontSize: 32,
                    fontWeight: 800,
                    color: t.text,
                    letterSpacing: -1,
                    lineHeight: 1,
                  }}
                >
                  {monthLabel(currentMonth)}
                </div>
                <div style={{ fontSize: 13, color: t.muted, marginTop: 6 }}>
                  Visão geral do período
                </div>
              </div>
              <Btn
                onClick={() =>
                  generatePDF({
                    config,
                    empData,
                    monthLbl: monthLabel(currentMonth),
                    calc,
                  })
                }
                variant="success"
                t={t}
              >
                📄 PDF
              </Btn>
            </div>

            {/* Over-distribution alert */}
            {sobreDistribuicao && (
              <div
                style={{
                  background: t.red + "12",
                  border: `1px solid ${t.red}35`,
                  borderRadius: 12,
                  padding: "14px 20px",
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                }}
              >
                <span style={{ fontSize: 20, flexShrink: 0 }}>⚠️</span>
                <div>
                  <div
                    style={{ fontWeight: 800, color: t.red, marginBottom: 4 }}
                  >
                    Atenção: Bônus excedem o saldo disponível
                  </div>
                  <div style={{ fontSize: 13, color: t.muted }}>
                    Os bônus concedidos excederam o saldo do fundo em{" "}
                    <strong style={{ color: t.red }}>
                      {fmt(Math.abs(calc.saldoFundo))}
                    </strong>
                    . A equação financeira continua fechada — o déficit saiu do
                    saldo que seria do fundo. Revise os bônus ou aumente o total
                    de pontos configurados.
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              <MetricCard
                t={t}
                title="Total da Taxa"
                value={fmt(config.totalTaxa)}
                accent={t.muted}
                icon="💰"
                sub={monthLabel(currentMonth)}
              />
              <MetricCard
                t={t}
                title="Fundo Colaboradores"
                value={fmt(pool)}
                accent={t.accent}
                icon="◈"
                sub={fmtPct(distPct) + " do total"}
              />
              <MetricCard
                t={t}
                title="Total Distribuído"
                value={fmt(totalDistribuido)}
                accent={t.green}
                icon="✓"
                sub={`${totalPtsUsados}/${config.totalPontos} pts`}
              />
              <MetricCard
                t={t}
                title="Casa Recebe"
                value={fmt(casaFinal)}
                accent={t.red}
                icon="🏠"
                sub={`base + ${fmt(totalRetornoCasa)} retornos`}
              />
              <MetricCard
                t={t}
                title="Valor por Ponto"
                value={fmt(valorPorPonto)}
                accent={t.blue}
                icon="◇"
                sub="por ponto líquido"
              />
              <MetricCard
                t={t}
                title="Saldo do Fundo"
                value={fmt(calc.saldoFundo)}
                accent={sobreDistribuicao ? t.red : t.orange}
                icon="◈"
                sub={
                  sobreDistribuicao
                    ? "⚠ saldo negativo (bônus)"
                    : `${ptsSemDono} pts sem destino`
                }
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 20,
              }}
            >
              <div
                style={{
                  background: t.card,
                  border: `1px solid ${t.border}`,
                  borderRadius: 16,
                  padding: 24,
                }}
              >
                <SectionTitle t={t}>
                  ◈ Distribuição de {config.totalPontos} Pontos
                </SectionTitle>
                <div
                  style={{
                    height: 20,
                    borderRadius: 10,
                    overflow: "hidden",
                    display: "flex",
                    marginBottom: 16,
                  }}
                >
                  <div
                    style={{
                      width: `${Math.min(
                        (totalPtsUsados / calc.divisor) * 100,
                        100
                      )}%`,
                      background: sobreDistribuicao
                        ? `linear-gradient(90deg, ${t.red}, ${t.orange})`
                        : `linear-gradient(90deg, ${t.green}, ${t.accent})`,
                      transition: "width 0.8s cubic-bezier(0.16,1,0.3,1)",
                      minWidth: totalPtsUsados > 0 ? 8 : 0,
                    }}
                  />
                  {ptsSemDono > 0 && (
                    <div style={{ flex: 1, background: t.border }} />
                  )}
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 20,
                    flexWrap: "wrap",
                    marginBottom: 20,
                  }}
                >
                  {[
                    {
                      color: t.green,
                      label: "Distribuídos",
                      v: `${totalPtsUsados} pts`,
                    },
                    {
                      color: t.orange,
                      label: "Saldo do fundo",
                      v: `${ptsSemDono} pts · ${fmt(
                        valSemDono
                      )} (aguarda decisão)`,
                    },
                  ].map((l) => (
                    <div
                      key={l.label}
                      style={{ display: "flex", alignItems: "center", gap: 7 }}
                    >
                      <div
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 3,
                          background: l.color,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ fontSize: 12, color: t.muted }}>
                        {l.label}:
                      </span>
                      <span
                        style={{ fontSize: 12, fontWeight: 700, color: t.text }}
                      >
                        {l.v}
                      </span>
                    </div>
                  ))}
                </div>
                {totalRetornoCasa > 0 && (
                  <div
                    style={{
                      background: t.red + "10",
                      border: `1px solid ${t.red}20`,
                      borderRadius: 10,
                      padding: 14,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        color: t.red,
                        fontWeight: 700,
                        marginBottom: 8,
                        letterSpacing: 0.5,
                        textTransform: "uppercase",
                      }}
                    >
                      Retorno à Casa
                    </div>
                    <div style={{ display: "flex", gap: 16 }}>
                      <div>
                        <div style={{ fontSize: 10, color: t.muted }}>
                          Ocorrências
                        </div>
                        <div style={{ fontWeight: 800, color: t.red }}>
                          {fmt(valDescPontosCasa)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 10, color: t.muted }}>
                          Atestados
                        </div>{" "}
                        <div style={{ fontWeight: 800, color: t.red }}>
                          {fmt(valDescAtestadoCasa)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 10, color: t.muted }}>
                          Total
                        </div>{" "}
                        <div style={{ fontWeight: 800, color: t.red }}>
                          {fmt(totalRetornoCasa)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* FIX #1: e.pts → e.ptsLiq in ranking */}
              <div
                style={{
                  background: t.card,
                  border: `1px solid ${t.border}`,
                  borderRadius: 16,
                  padding: 24,
                }}
              >
                <SectionTitle t={t}>◎ Ranking de Colaboradores</SectionTitle>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  {[...empData]
                    .sort((a, b) => b.valor - a.valor)
                    .slice(0, 8)
                    .map((e, i) => (
                      <div
                        key={e.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <div
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 6,
                            background: i === 0 ? t.accent + "30" : t.surface,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 11,
                            fontWeight: 800,
                            color: i === 0 ? t.accent : t.muted,
                            flexShrink: 0,
                          }}
                        >
                          {i + 1}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              marginBottom: 4,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 600,
                                color: t.text,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {e.name}
                            </span>
                            <span
                              style={{
                                fontSize: 13,
                                fontWeight: 800,
                                color: t.green,
                                flexShrink: 0,
                                marginLeft: 8,
                              }}
                            >
                              {fmt(e.valor)}
                            </span>
                          </div>
                          {/* FIX #1: was e.pts (undefined), now correctly e.ptsLiq */}
                          <MiniBar
                            value={e.ptsLiq}
                            max={calc.divisor}
                            color={i === 0 ? t.accent : t.green}
                            t={t}
                          />
                        </div>
                        {/* FIX #1: was e.pts, now e.ptsLiq */}
                        <div
                          style={{
                            fontSize: 11,
                            color: t.muted,
                            flexShrink: 0,
                            width: 40,
                            textAlign: "right",
                          }}
                        >
                          {e.ptsLiq}pts
                        </div>
                      </div>
                    ))}
                  {empData.length === 0 && (
                    <div
                      style={{
                        textAlign: "center",
                        color: t.muted,
                        fontSize: 13,
                        padding: "20px 0",
                      }}
                    >
                      Nenhum colaborador ainda
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div
              style={{
                background: t.card,
                border: `1px solid ${t.border}`,
                borderRadius: 16,
                padding: 24,
              }}
            >
              <SectionTitle t={t}>📝 Observações do Período</SectionTitle>
              <textarea
                value={config.observacoes || ""}
                onChange={(e) =>
                  setConfig({ ...config, observacoes: e.target.value })
                }
                placeholder="Adicione observações sobre este período — será incluída no relatório PDF..."
                style={{
                  width: "100%",
                  background: t.bg,
                  border: `1px solid ${t.border}`,
                  borderRadius: 8,
                  color: t.text,
                  padding: "12px 14px",
                  fontSize: 13,
                  resize: "vertical",
                  minHeight: 80,
                  outline: "none",
                  fontFamily: "'Instrument Sans', sans-serif",
                }}
              />
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            CONFIGURAÇÃO
            FIX #14: Preview now uses calcEngine result directly — no more duplicated logic
        ══════════════════════════════════════════════ */}
        {tab === "config" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                background: t.card,
                border: `1px solid ${t.border}`,
                borderRadius: 16,
                padding: 24,
              }}
            >
              <SectionTitle t={t}>💵 Configuração Financeira</SectionTitle>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                <Input
                  label="Total da Taxa de Serviço"
                  type="number"
                  value={config.totalTaxa}
                  onChange={(v) => setConfig({ ...config, totalTaxa: v })}
                  min={0}
                  step={100}
                  suffix="R$"
                  t={t}
                />
                <Input
                  label="% Retenção da Casa"
                  type="number"
                  value={config.casaPct}
                  onChange={(v) =>
                    setConfig({
                      ...config,
                      casaPct: Math.min(100, Math.max(0, v)),
                    })
                  }
                  min={0}
                  max={100}
                  step={1}
                  suffix="%"
                  t={t}
                />
                <Input
                  label="Total de Pontos do Período"
                  type="number"
                  value={config.totalPontos}
                  onChange={(v) =>
                    setConfig({ ...config, totalPontos: Math.max(1, v) })
                  }
                  min={1}
                  step={1}
                  t={t}
                />
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 16,
                  flexWrap: "wrap",
                  marginTop: 16,
                }}
              >
                <Select
                  label="Modo de Valor por Ponto"
                  value={config.divisorMode || "fixed"}
                  onChange={(v) => setConfig({ ...config, divisorMode: v })}
                  t={t}
                  options={[
                    {
                      value: "fixed",
                      label: `Fixo — Pool ÷ ${config.totalPontos} pts configurados`,
                    },
                    {
                      value: "proportional",
                      label:
                        "Proporcional — Pool ÷ pts dos colaboradores cadastrados",
                    },
                  ]}
                />
                <Select
                  label="Destino do Saldo do Fundo"
                  value={config.saldoDestino || "fundo"}
                  onChange={(v) => setConfig({ ...config, saldoDestino: v })}
                  t={t}
                  options={[
                    {
                      value: "fundo",
                      label: "◈ Fica no fundo — gestor decide",
                    },
                    {
                      value: "casa",
                      label: "🏠 Retorna à Casa automaticamente",
                    },
                  ]}
                />
              </div>

              {/* FIX #14: Uses calc (calcEngine result) directly — single source of truth */}
              <div
                style={{
                  marginTop: 20,
                  background: t.bg,
                  borderRadius: 12,
                  padding: 18,
                }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fill, minmax(155px, 1fr))",
                    gap: 16,
                    marginBottom: 16,
                  }}
                >
                  {[
                    {
                      label: "Casa (base)",
                      v: fmt(calc.casaBase),
                      color: t.blue,
                      sub: fmtPct(config.casaPct) + " do total",
                    },
                    {
                      label: "Fundo colaboradores",
                      v: fmt(calc.pool),
                      color: t.accent,
                      sub: fmtPct(calc.distPct) + " do total",
                    },
                    {
                      label: "Valor por ponto",
                      v: fmt(calc.vpp),
                      color: t.green,
                      sub: `÷ ${calc.divisor} pts (${
                        calc.divisorMode === "proportional"
                          ? "proporcional"
                          : "fixo"
                      })`,
                    },
                    {
                      label: "Retorno à Casa",
                      v: fmt(calc.totalRetornoCasa),
                      color: t.orange,
                      sub: "ocorrências + atestados",
                    },
                    {
                      label: "Casa recebe (total)",
                      v: fmt(calc.casaFinal),
                      color: t.red,
                      sub:
                        calc.saldoDestino === "casa"
                          ? "base + retornos + saldo"
                          : "base + retornos",
                    },
                  ].map((x) => (
                    <div
                      key={x.label}
                      style={{
                        padding: "12px 0",
                        borderBottom: `1px solid ${t.border}`,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 10,
                          color: t.muted,
                          marginBottom: 4,
                          fontWeight: 600,
                          letterSpacing: 0.5,
                          textTransform: "uppercase",
                        }}
                      >
                        {x.label}
                      </div>
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 900,
                          color: x.color,
                          fontFamily: "'Fraunces', serif",
                          lineHeight: 1.1,
                        }}
                      >
                        {x.v}
                      </div>
                      <div
                        style={{ fontSize: 11, color: t.muted, marginTop: 4 }}
                      >
                        {x.sub}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Balanço do fundo — equação sempre fecha com o novo engine */}
                <div
                  style={{
                    background: t.surface,
                    border: `1px solid ${
                      integro ? t.green + "40" : t.red + "40"
                    }`,
                    borderRadius: 10,
                    padding: "14px 16px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 12,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        color: t.muted,
                        fontWeight: 700,
                        letterSpacing: 0.5,
                        textTransform: "uppercase",
                      }}
                    >
                      ◈ Balanço do Fundo — {fmt(calc.pool)}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: integro ? t.green : t.red,
                      }}
                    >
                      {integro
                        ? "✓ Fechado"
                        : `⚠ Divergência R$${calc.verificacaoDelta.toFixed(2)}`}
                    </div>
                  </div>
                  {sobreDistribuicao && (
                    <div
                      style={{
                        background: t.red + "12",
                        border: `1px solid ${t.red}25`,
                        borderRadius: 8,
                        padding: "10px 12px",
                        marginBottom: 12,
                        fontSize: 12,
                        color: t.red,
                      }}
                    >
                      ⚠️ <strong>Sobredistribuição:</strong> Bônus excederam o
                      saldo em {fmt(Math.abs(calc.saldoFundo))}. O saldo está
                      negativo — revise os bônus concedidos.
                    </div>
                  )}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(4,1fr)",
                      gap: 12,
                    }}
                  >
                    {[
                      {
                        label: "Pago líquido",
                        v: fmt(calc.totalPago),
                        color: t.green,
                        note: "colaboradores",
                      },
                      {
                        label: "Retorno à Casa",
                        v: fmt(calc.totalRetornoCasa),
                        color: t.red,
                        note: "ocorr. + atestados",
                      },
                      {
                        label: "Saldo do fundo",
                        v: fmt(calc.saldoFundo),
                        color: sobreDistribuicao ? t.red : t.orange,
                        note:
                          calc.saldoDestino === "casa"
                            ? "→ Casa"
                            : "→ gestor decide",
                      },
                      {
                        label: "Total conferido",
                        v: fmt(
                          calc.totalPago +
                            calc.totalRetornoCasa +
                            calc.saldoFundo
                        ),
                        color: integro ? t.green : t.red,
                        note: `deve ser ${fmt(calc.pool)}`,
                      },
                    ].map((x) => (
                      <div key={x.label}>
                        <div
                          style={{
                            fontSize: 10,
                            color: t.muted,
                            marginBottom: 3,
                          }}
                        >
                          {x.label}
                        </div>
                        <div
                          style={{
                            fontWeight: 900,
                            color: x.color,
                            fontSize: 15,
                            fontFamily: "'Fraunces', serif",
                          }}
                        >
                          {x.v}
                        </div>
                        <div
                          style={{ fontSize: 10, color: t.muted, marginTop: 2 }}
                        >
                          {x.note}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Roles */}
            <div
              style={{
                background: t.card,
                border: `1px solid ${t.border}`,
                borderRadius: 16,
                padding: 24,
              }}
            >
              <SectionTitle
                t={t}
                action={
                  <Btn onClick={addRole} variant="primary" size="sm" t={t}>
                    + Adicionar
                  </Btn>
                }
              >
                🏷️ Funções & Pontuação
              </SectionTitle>
              <div
                style={{
                  display: "flex",
                  gap: 12,
                  marginBottom: 20,
                  flexWrap: "wrap",
                }}
              >
                <Input
                  label="Nome da Função"
                  value={newRoleForm.name}
                  onChange={(v) => setNewRoleForm({ ...newRoleForm, name: v })}
                  t={t}
                  placeholder="ex: Garçom"
                />
                <Input
                  label="Setor"
                  value={newRoleForm.sector}
                  onChange={(v) =>
                    setNewRoleForm({ ...newRoleForm, sector: v })
                  }
                  t={t}
                  placeholder="ex: Salão"
                />
                <Input
                  label="Pontos Base"
                  type="number"
                  value={newRoleForm.points}
                  onChange={(v) =>
                    setNewRoleForm({ ...newRoleForm, points: v })
                  }
                  min={1}
                  t={t}
                />
              </div>
              {[...new Set(roles.map((r) => r.sector))].map((sector) => (
                <div key={sector} style={{ marginBottom: 20 }}>
                  <div
                    style={{
                      fontSize: 11,
                      color: t.muted,
                      fontWeight: 700,
                      letterSpacing: 1,
                      textTransform: "uppercase",
                      marginBottom: 10,
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <div style={{ height: 1, background: t.border, flex: 1 }} />
                    {sector}
                    <div style={{ height: 1, background: t.border, flex: 1 }} />
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(220px, 1fr))",
                      gap: 8,
                    }}
                  >
                    {roles
                      .filter((r) => r.sector === sector)
                      .map((r) => (
                        <div
                          key={r.id}
                          style={{
                            background: t.bg,
                            border: `1px solid ${t.border}`,
                            borderRadius: 10,
                            padding: "10px 14px",
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                        >
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 8,
                              background: t.accentSoft,
                              border: `1px solid ${t.accentBorder}`,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 800,
                              color: t.accent,
                              fontSize: 14,
                              flexShrink: 0,
                              fontFamily: "'Fraunces', serif",
                            }}
                          >
                            {r.points}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 600,
                                fontSize: 13,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {r.name}
                            </div>
                            <div style={{ fontSize: 11, color: t.muted }}>
                              {fmt(r.points * valorPorPonto)}/mês
                            </div>
                          </div>
                          <input
                            type="number"
                            value={r.points}
                            min={1}
                            onChange={(e) =>
                              setRoles(
                                roles.map((x) =>
                                  x.id === r.id
                                    ? {
                                        ...x,
                                        points: parseInt(e.target.value) || 0,
                                      }
                                    : x
                                )
                              )
                            }
                            style={{
                              width: 46,
                              background: t.surface,
                              border: `1px solid ${t.border}`,
                              borderRadius: 6,
                              color: t.text,
                              padding: "4px 6px",
                              fontSize: 12,
                              textAlign: "center",
                            }}
                          />
                          <button
                            onClick={() =>
                              setRoles(roles.filter((x) => x.id !== r.id))
                            }
                            style={{
                              background: "none",
                              border: "none",
                              color: t.muted,
                              cursor: "pointer",
                              fontSize: 16,
                              lineHeight: 1,
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            <div
              style={{
                background: t.card,
                border: `1px solid ${t.border}`,
                borderRadius: 16,
                padding: 24,
              }}
            >
              <SectionTitle t={t}>📋 Tipos de Ocorrência</SectionTitle>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {ADJ_TYPES.map((a) => (
                  <div
                    key={a.key}
                    style={{
                      background: a.color + "12",
                      border: `1px solid ${a.color}30`,
                      borderRadius: 10,
                      padding: "12px 16px",
                      minWidth: 160,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 13,
                        color: a.color,
                        marginBottom: 4,
                      }}
                    >
                      {a.icon} {a.label}
                    </div>
                    <div style={{ fontSize: 12, color: t.muted }}>
                      {a.special
                        ? "Desc. proporcional por dia (limitado à cota)"
                        : a.delta > 0
                        ? `+${a.delta} ponto → colaborador`
                        : `${a.delta} ponto(s) → Casa`}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            COLABORADORES
        ══════════════════════════════════════════════ */}
        {tab === "employees" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div
                style={{
                  fontFamily: "'Fraunces', serif",
                  fontSize: 22,
                  fontWeight: 800,
                  color: t.text,
                }}
              >
                {employees.length} Colaboradores
              </div>
              <Btn onClick={() => setShowNewEmp(true)} variant="primary" t={t}>
                + Adicionar Colaborador
              </Btn>
            </div>
            {employees.length === 0 && (
              <div
                style={{
                  textAlign: "center",
                  padding: "60px 0",
                  color: t.muted,
                  fontSize: 14,
                  background: t.card,
                  borderRadius: 16,
                  border: `1px solid ${t.border}`,
                }}
              >
                Nenhum colaborador neste mês.
                <br />
                <span
                  style={{
                    color: t.accent,
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                  onClick={() => setShowNewEmp(true)}
                >
                  Adicionar agora
                </span>
              </div>
            )}
            {empData.map((emp) => {
              const base = emp.role?.points || 0;
              const diff = emp.ptsLiq - base;
              return (
                <div
                  key={emp.id}
                  style={{
                    background: t.card,
                    border: `1px solid ${t.border}`,
                    borderRadius: 16,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      padding: "16px 20px",
                      borderBottom: `1px solid ${t.border}`,
                    }}
                  >
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        background: t.accentSoft,
                        border: `1px solid ${t.accentBorder}`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 900,
                        color: t.accent,
                        fontSize: 18,
                        flexShrink: 0,
                        fontFamily: "'Fraunces', serif",
                      }}
                    >
                      {emp.ptsLiq}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 3,
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: 15 }}>
                          {emp.name}
                        </div>
                        {diff !== 0 && (
                          <Chip color={diff < 0 ? t.red : t.green} small>
                            {diff > 0 ? "+" : ""}
                            {diff} pts
                          </Chip>
                        )}
                        {emp.atdDias > 0 && (
                          <Chip color={t.blue} small>
                            ⚕️ {emp.atdDias}d atestado
                          </Chip>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: t.muted }}>
                        {emp.role?.name} — {emp.role?.sector} — Base: {base} pts
                      </div>
                    </div>
                    <div style={{ textAlign: "right", marginRight: 8 }}>
                      <div
                        style={{
                          fontWeight: 900,
                          fontSize: 20,
                          color: t.green,
                          fontFamily: "'Fraunces', serif",
                        }}
                      >
                        {fmt(emp.valor)}
                      </div>
                      {emp.descAtestado > 0 && (
                        <div style={{ fontSize: 11, color: t.blue }}>
                          -{fmt(emp.descAtestado)} atestado → Casa
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <Btn
                        onClick={() => setEditingEmp(emp)}
                        variant="ghost"
                        size="sm"
                        t={t}
                      >
                        ✏️ Editar
                      </Btn>
                      <Btn
                        onClick={() => removeEmployee(emp.id)}
                        variant="danger"
                        size="sm"
                        t={t}
                      >
                        Remover
                      </Btn>
                    </div>
                  </div>
                  <div style={{ padding: "14px 20px" }}>
                    <div
                      style={{
                        fontSize: 11,
                        color: t.muted,
                        fontWeight: 700,
                        letterSpacing: 0.5,
                        textTransform: "uppercase",
                        marginBottom: 10,
                      }}
                    >
                      Ocorrências
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                        marginBottom: 12,
                      }}
                    >
                      {(emp.adjustments || []).length === 0 && (
                        <span style={{ fontSize: 12, color: t.border }}>
                          Nenhuma ocorrência registrada
                        </span>
                      )}
                      {(emp.adjustments || []).map((adj) => {
                        const aType = ADJ_TYPES.find((a) => a.key === adj.type);
                        return (
                          <div
                            key={adj.id}
                            style={{
                              background: (aType?.color || t.muted) + "15",
                              border: `1px solid ${aType?.color || t.muted}30`,
                              borderRadius: 7,
                              padding: "5px 10px",
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              fontSize: 12,
                            }}
                          >
                            <span
                              style={{ color: aType?.color, fontWeight: 700 }}
                            >
                              {aType?.icon} {aType?.label}
                            </span>
                            {adj.note && (
                              <span style={{ color: t.muted }}>
                                · {adj.note}
                              </span>
                            )}
                            {aType?.special && adj.atestadoDays > 0 && (
                              <span style={{ color: t.blue }}>
                                · {adj.atestadoDays}d · -
                                {fmt(
                                  (((emp.role?.points || 0) * valorPorPonto) /
                                    30) *
                                    adj.atestadoDays
                                )}
                              </span>
                            )}
                            {!aType?.special && (
                              <span style={{ color: aType?.color }}>
                                {aType?.delta > 0 ? "+" : ""}
                                {aType?.delta}pt
                              </span>
                            )}
                            <button
                              onClick={() => removeAdj(emp.id, adj.id)}
                              style={{
                                background: "none",
                                border: "none",
                                color: t.muted,
                                cursor: "pointer",
                                fontSize: 14,
                                lineHeight: 1,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <Btn
                      onClick={() => {
                        setAdjTarget(emp.id);
                        setAdjForm({
                          type: "advertencia",
                          note: "",
                          atestadoDays: 1,
                        });
                      }}
                      variant="ghost"
                      size="sm"
                      t={t}
                    >
                      + Registrar Ocorrência
                    </Btn>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ══════════════════════════════════════════════
            CÁLCULO
        ══════════════════════════════════════════════ */}
        {tab === "calc" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div
                style={{
                  fontFamily: "'Fraunces', serif",
                  fontSize: 22,
                  fontWeight: 800,
                  color: t.text,
                }}
              >
                Cálculo — {monthLabel(currentMonth)}
              </div>
              <Btn
                onClick={() =>
                  generatePDF({
                    config,
                    empData,
                    monthLbl: monthLabel(currentMonth),
                    calc,
                  })
                }
                variant="success"
                t={t}
              >
                📄 PDF
              </Btn>
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              <MetricCard
                t={t}
                title="Total da Taxa"
                value={fmt(config.totalTaxa)}
                accent={t.muted}
                sub={monthLabel(currentMonth)}
              />
              <MetricCard
                t={t}
                title="Casa (base)"
                value={fmt((config.totalTaxa * config.casaPct) / 100)}
                accent={t.blue}
                sub={fmtPct(config.casaPct)}
              />
              <MetricCard
                t={t}
                title="Retorno à Casa"
                value={fmt(totalRetornoCasa)}
                accent={t.red}
                sub="ocorrências + atestados"
              />
              <MetricCard
                t={t}
                title="Casa Recebe (total)"
                value={fmt(casaFinal)}
                accent={t.red}
                sub="base + retornos"
              />
              <MetricCard
                t={t}
                title="Fundo Colaboradores"
                value={fmt(pool)}
                accent={t.accent}
                sub={fmtPct(distPct)}
              />
              <MetricCard
                t={t}
                title="Valor por Ponto"
                value={fmt(valorPorPonto)}
                accent={t.green}
                sub={`÷ ${calc.divisor} pts (${
                  calc.divisorMode === "proportional" ? "proporcional" : "fixo"
                })`}
              />
            </div>
            <div
              style={{
                background: t.card,
                border: `1px solid ${t.border}`,
                borderRadius: 16,
                padding: 24,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <SectionTitle t={t}>📊 Distribuição Individual</SectionTitle>
                <Chip color={totalPtsUsados > calc.divisor ? t.red : t.green}>
                  {totalPtsUsados} / {calc.divisor} pts
                </Chip>
              </div>
              <div
                style={{
                  height: 6,
                  background: t.border,
                  borderRadius: 3,
                  marginBottom: 20,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(
                      (totalPtsUsados / calc.divisor) * 100,
                      100
                    )}%`,
                    background:
                      totalPtsUsados > calc.divisor
                        ? `linear-gradient(90deg, ${t.red}, #dc2626)`
                        : `linear-gradient(90deg, ${t.accent}, ${t.green})`,
                    borderRadius: 3,
                    transition: "width 0.6s",
                  }}
                />
              </div>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                      {[
                        "Colaborador",
                        "Função / Setor",
                        "Pts Base",
                        "Ocorrências",
                        "Pts Líquido",
                        "Valor (R$)",
                        "Desc. Atestado",
                      ].map((h) => (
                        <th
                          key={h}
                          style={{
                            textAlign: "left",
                            padding: "8px 12px",
                            fontSize: 11,
                            color: t.muted,
                            fontWeight: 700,
                            letterSpacing: 0.5,
                            textTransform: "uppercase",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...empData]
                      .sort((a, b) => b.valor - a.valor)
                      .map((emp, i) => {
                        const base = emp.role?.points || 0,
                          diff = emp.ptsLiq - base;
                        return (
                          <tr
                            key={emp.id}
                            style={{
                              borderBottom: `1px solid ${t.border}22`,
                              background:
                                i % 2 === 0 ? "transparent" : t.bg + "44",
                            }}
                          >
                            <td
                              style={{
                                padding: "11px 12px",
                                fontWeight: 600,
                                fontSize: 13,
                              }}
                            >
                              {emp.name}
                            </td>
                            <td
                              style={{
                                padding: "11px 12px",
                                fontSize: 12,
                                color: t.muted,
                              }}
                            >
                              {emp.role?.name} / {emp.role?.sector}
                            </td>
                            <td
                              style={{
                                padding: "11px 12px",
                                fontSize: 13,
                                color: t.muted,
                                textAlign: "center",
                              }}
                            >
                              {base}
                            </td>
                            <td style={{ padding: "11px 12px" }}>
                              {(emp.adjustments?.length || 0) > 0 ? (
                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    gap: 4,
                                  }}
                                >
                                  {emp.adjustments.map((adj) => {
                                    const aType = ADJ_TYPES.find(
                                      (a) => a.key === adj.type
                                    );
                                    return (
                                      <Chip
                                        key={adj.id}
                                        color={aType?.color || t.muted}
                                        small
                                      >
                                        {aType?.icon} {aType?.label}
                                        {!aType?.special &&
                                          (aType?.delta > 0
                                            ? ` +${aType?.delta}`
                                            : ` ${aType?.delta}`)}
                                        {aType?.special
                                          ? ` ${adj.atestadoDays}d`
                                          : ""}
                                      </Chip>
                                    );
                                  })}
                                </div>
                              ) : (
                                <span style={{ fontSize: 12, color: t.border }}>
                                  —
                                </span>
                              )}
                            </td>
                            <td
                              style={{
                                padding: "11px 12px",
                                textAlign: "center",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                  justifyContent: "center",
                                }}
                              >
                                <span
                                  style={{
                                    fontWeight: 900,
                                    fontSize: 15,
                                    color:
                                      emp.ptsLiq < base
                                        ? t.red
                                        : emp.ptsLiq > base
                                        ? t.green
                                        : t.text,
                                    fontFamily: "'Fraunces', serif",
                                  }}
                                >
                                  {emp.ptsLiq}
                                </span>
                                {diff !== 0 && (
                                  <span
                                    style={{
                                      fontSize: 11,
                                      color: diff < 0 ? t.red : t.green,
                                    }}
                                  >
                                    ({diff > 0 ? "+" : ""}
                                    {diff})
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: "11px 12px" }}>
                              <span
                                style={{
                                  fontWeight: 900,
                                  fontSize: 15,
                                  color: t.green,
                                  fontFamily: "'Fraunces', serif",
                                }}
                              >
                                {fmt(emp.valor)}
                              </span>
                            </td>
                            <td style={{ padding: "11px 12px", fontSize: 12 }}>
                              {emp.descAtestado > 0 ? (
                                <Chip color={t.blue}>
                                  -{fmt(emp.descAtestado)} ({emp.atdDias}d)
                                </Chip>
                              ) : (
                                <span style={{ color: t.border }}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: `2px solid ${t.accentBorder}` }}>
                      <td
                        colSpan={4}
                        style={{
                          padding: "11px 12px",
                          fontWeight: 700,
                          fontSize: 13,
                          color: t.accent,
                        }}
                      >
                        TOTAIS
                      </td>
                      <td
                        style={{
                          padding: "11px 12px",
                          fontWeight: 900,
                          color: t.accent,
                          fontSize: 15,
                          fontFamily: "'Fraunces', serif",
                          textAlign: "center",
                        }}
                      >
                        {totalPtsUsados} pts
                      </td>
                      <td
                        style={{
                          padding: "11px 12px",
                          fontWeight: 900,
                          color: t.green,
                          fontSize: 15,
                          fontFamily: "'Fraunces', serif",
                        }}
                      >
                        {fmt(totalDistribuido)}
                      </td>
                      <td
                        style={{
                          padding: "11px 12px",
                          fontWeight: 700,
                          color: t.blue,
                          fontSize: 13,
                        }}
                      >
                        -{fmt(empData.reduce((s, e) => s + e.descAtestado, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
            <div
              style={{
                background: t.card,
                border: `1px solid ${t.border}`,
                borderRadius: 16,
                padding: 24,
              }}
            >
              <SectionTitle t={t}>🔢 Fórmula Aplicada</SectionTitle>
              <div
                style={{
                  background: t.bg,
                  borderRadius: 10,
                  padding: 18,
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 12,
                  color: t.muted,
                  lineHeight: 2.2,
                }}
              >
                <div>
                  Fundo ={" "}
                  <span style={{ color: t.text }}>{fmt(config.totalTaxa)}</span>{" "}
                  × <span style={{ color: t.text }}>{fmtPct(distPct)}</span> ={" "}
                  <span style={{ color: t.accent, fontWeight: 700 }}>
                    {fmt(pool)}
                  </span>
                </div>
                <div>
                  Valor/ponto ={" "}
                  <span style={{ color: t.text }}>{fmt(pool)}</span> ÷{" "}
                  <span style={{ color: t.text }}>
                    {calc.divisor} pts (
                    {calc.divisorMode === "proportional"
                      ? "proporcional"
                      : "fixo"}
                    )
                  </span>{" "}
                  ={" "}
                  <span style={{ color: t.green, fontWeight: 700 }}>
                    {fmt(valorPorPonto)}
                  </span>
                </div>
                <div>
                  Desc. atestado = min(Pts_base × Valor/ponto ÷ 30 × Dias,
                  PtsLiq × Valor/ponto)
                </div>
                <div style={{ color: t.red }}>
                  Retorno Casa = Desc. ocorrências + Desc. atestados ={" "}
                  <span style={{ fontWeight: 700 }}>
                    {fmt(totalRetornoCasa)}
                  </span>
                </div>
                <div style={{ color: sobreDistribuicao ? t.red : t.orange }}>
                  Saldo fundo ={" "}
                  <span style={{ fontWeight: 700 }}>
                    {fmt(calc.saldoFundo)}
                  </span>
                  {sobreDistribuicao
                    ? " ⚠ NEGATIVO (bônus excederam o saldo)"
                    : calc.saldoDestino === "casa"
                    ? " → incluído na Casa"
                    : " → aguarda decisão"}
                </div>
                <div style={{ color: t.red, fontWeight: 700 }}>
                  Casa total = {fmt(calc.casaBase)} + {fmt(totalRetornoCasa)}
                  {calc.saldoDestino === "casa" && calc.saldoFundo > 0
                    ? ` + ${fmt(calc.saldoFundo)} (saldo)`
                    : ""}{" "}
                  = {fmt(casaFinal)}
                </div>
                <div
                  style={{
                    color: integro ? t.green : t.red,
                    fontWeight: 800,
                    marginTop: 4,
                  }}
                >
                  {integro
                    ? `✓ Pago ${fmt(totalDistribuido)} + Retorno ${fmt(
                        totalRetornoCasa
                      )} + Saldo ${fmt(calc.saldoFundo)} = Fundo ${fmt(pool)}`
                    : `⚠ Divergência detectada: ${fmt(calc.verificacaoDelta)}`}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════
            SALDO
        ══════════════════════════════════════════════ */}
        {tab === "saldo" &&
          (() => {
            const descontos = empData
              .map((emp) => {
                let td = 0;
                const oc = (emp.adjustments || [])
                  .filter((adj) => {
                    const aType = ADJ_TYPES.find((a) => a.key === adj.type);
                    return aType && !aType.special && aType.delta < 0;
                  })
                  .map((adj) => {
                    const aType = ADJ_TYPES.find((a) => a.key === adj.type);
                    td += Math.abs(aType.delta);
                    return { ...adj, aType };
                  });
                return { ...emp, td, oc, vd: td * valorPorPonto };
              })
              .filter((e) => e.td > 0);
            const totDesc = descontos.reduce((s, e) => s + e.td, 0);
            const totalDescAtestado = empData.reduce(
              (s, e) => s + e.descAtestado,
              0
            );
            return (
              <div
                style={{ display: "flex", flexDirection: "column", gap: 20 }}
              >
                {/* Integrity banner */}
                <div
                  style={{
                    background: calc.integro ? t.green + "12" : t.red + "15",
                    border: `1px solid ${
                      calc.integro ? t.green + "30" : t.red + "40"
                    }`,
                    borderRadius: 12,
                    padding: "12px 18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 10 }}
                  >
                    <span style={{ fontSize: 20 }}>
                      {calc.integro ? "✓" : "⚠"}
                    </span>
                    <div>
                      <div
                        style={{
                          fontWeight: 800,
                          color: calc.integro ? t.green : t.red,
                          fontSize: 13,
                        }}
                      >
                        {calc.integro
                          ? "Balanço Financeiro Fechado"
                          : "Divergência Detectada"}
                      </div>
                      <div style={{ fontSize: 12, color: t.muted }}>
                        Pago {fmt(calc.totalPago)} + Retorno{" "}
                        {fmt(calc.totalRetornoCasa)} + Saldo{" "}
                        {fmt(calc.saldoFundo)} ={" "}
                        {fmt(
                          calc.totalPago +
                            calc.totalRetornoCasa +
                            calc.saldoFundo
                        )}{" "}
                        {calc.integro
                          ? `= Pool ${fmt(pool)} ✓`
                          : `≠ Pool ${fmt(pool)}`}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: t.muted }}>
                    Modo:{" "}
                    {calc.divisorMode === "proportional"
                      ? "Proporcional"
                      : "Fixo"}{" "}
                    · Saldo → {calc.saldoDestino === "casa" ? "Casa" : "Fundo"}
                  </div>
                </div>

                {sobreDistribuicao && (
                  <div
                    style={{
                      background: t.red + "12",
                      border: `1px solid ${t.red}35`,
                      borderRadius: 12,
                      padding: "14px 20px",
                    }}
                  >
                    <div
                      style={{ fontWeight: 800, color: t.red, marginBottom: 4 }}
                    >
                      ⚠️ Sobredistribuição por Bônus
                    </div>
                    <div style={{ fontSize: 13, color: t.muted }}>
                      Os bônus concedidos consumiram{" "}
                      {fmt(Math.abs(calc.saldoFundo))} além do saldo disponível.
                      O balanço continua fechado matematicamente, mas o fundo
                      está zerado/negativo. Revise os bônus ou aumente o total
                      de pontos.
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  <MetricCard
                    t={t}
                    title="Pago Líquido"
                    value={fmt(calc.totalPago)}
                    accent={t.green}
                    sub="colaboradores recebem"
                    icon="✓"
                  />
                  <MetricCard
                    t={t}
                    title="Retorno (Ocorrências)"
                    value={fmt(calc.retDescPontos)}
                    accent={t.red}
                    sub={`${totDesc} pts × ${fmt(valorPorPonto)}`}
                    icon="⚠️"
                  />
                  <MetricCard
                    t={t}
                    title="Retorno (Atestados)"
                    value={fmt(calc.retAtestados)}
                    accent={t.blue}
                    sub="proporcional por dias (limitado à cota)"
                    icon="⚕️"
                  />
                  <MetricCard
                    t={t}
                    title="Saldo do Fundo"
                    value={fmt(calc.saldoFundo)}
                    accent={sobreDistribuicao ? t.red : t.orange}
                    sub={
                      calc.saldoDestino === "casa"
                        ? "→ vai para Casa"
                        : "→ gestor decide"
                    }
                    icon="◇"
                  />
                  <MetricCard
                    t={t}
                    title="Casa Recebe (total)"
                    value={fmt(casaFinal)}
                    accent={t.red}
                    sub="base + retornos + saldo→casa"
                    icon="🏠"
                  />
                </div>

                <div
                  style={{
                    background: t.card,
                    border: `1px solid ${t.border}`,
                    borderRadius: 16,
                    padding: 24,
                  }}
                >
                  <SectionTitle t={t}>
                    🎯 Destinação dos {calc.divisor} Pontos (divisor)
                  </SectionTitle>
                  <div
                    style={{
                      height: 28,
                      borderRadius: 10,
                      overflow: "hidden",
                      display: "flex",
                      marginBottom: 16,
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(
                          (totalPtsUsados / calc.divisor) * 100,
                          100
                        )}%`,
                        background: sobreDistribuicao
                          ? `linear-gradient(90deg, ${t.red}, ${t.orange})`
                          : `linear-gradient(90deg, ${t.green}, ${t.accent})`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#fff",
                        minWidth: totalPtsUsados > 0 ? 40 : 0,
                      }}
                    >
                      {totalPtsUsados > 8 ? `${totalPtsUsados}pts` : ""}
                    </div>
                    {ptsSemDono > 0 && (
                      <div
                        style={{
                          flex: 1,
                          background: t.border,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 700,
                          color: t.muted,
                        }}
                      >
                        {ptsSemDono > 4 ? `${ptsSemDono}pts livres` : ""}
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                    {[
                      {
                        color: t.green,
                        label: "Distribuídos",
                        v: `${totalPtsUsados} pts · ${fmt(totalDistribuido)}`,
                      },
                      {
                        color: sobreDistribuicao ? t.red : t.orange,
                        label: "Saldo do fundo",
                        v: `${ptsSemDono} pts · ${fmt(valSemDono)}`,
                      },
                    ].map((l) => (
                      <div
                        key={l.label}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 3,
                            background: l.color,
                          }}
                        />
                        <span style={{ fontSize: 12, color: t.muted }}>
                          {l.label}:
                        </span>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: t.text,
                          }}
                        >
                          {l.v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {empData.filter((e) => e.atdDias > 0).length > 0 && (
                  <div
                    style={{
                      background: t.card,
                      border: `1px solid ${t.blue}25`,
                      borderRadius: 16,
                      padding: 24,
                    }}
                  >
                    <SectionTitle t={t}>
                      ⚕️ Descontos Proporcionais de Atestado → Casa
                    </SectionTitle>
                    <div
                      style={{ fontSize: 12, color: t.muted, marginBottom: 12 }}
                    >
                      Desconto = min(Pts_base × Valor/ponto ÷ 30 × Dias, PtsLiq
                      × Valor/ponto) — limitado à cota do colaborador para que o
                      balanço sempre feche.
                    </div>
                    <table>
                      <thead>
                        <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                          {[
                            "Colaborador",
                            "Pts Base",
                            "Valor/dia",
                            "Dias",
                            "Desconto → Casa",
                          ].map((h) => (
                            <th
                              key={h}
                              style={{
                                textAlign: "left",
                                padding: "8px 12px",
                                fontSize: 11,
                                color: t.muted,
                                fontWeight: 700,
                              }}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {empData
                          .filter((e) => e.atdDias > 0)
                          .map((emp, i) => {
                            const vd =
                              ((emp.role?.points || 0) * valorPorPonto) / 30;
                            return (
                              <tr
                                key={emp.id}
                                style={{
                                  borderBottom: `1px solid ${t.border}22`,
                                  background:
                                    i % 2 ? t.bg + "44" : "transparent",
                                }}
                              >
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    fontWeight: 600,
                                  }}
                                >
                                  {emp.name}
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  {emp.role?.points || 0} pts
                                </td>
                                <td
                                  style={{
                                    padding: "10px 12px",
                                    color: t.blue,
                                  }}
                                >
                                  {fmt(vd)}/dia
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  {emp.atdDias} dia(s)
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  <span
                                    style={{ fontWeight: 800, color: t.red }}
                                  >
                                    +{fmt(emp.descAtestado)} Casa
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                      <tfoot>
                        <tr style={{ borderTop: `2px solid ${t.blue}30` }}>
                          <td
                            colSpan={4}
                            style={{
                              padding: "10px 12px",
                              fontWeight: 700,
                              color: t.blue,
                            }}
                          >
                            TOTAL → CASA
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              fontWeight: 900,
                              color: t.red,
                            }}
                          >
                            +{fmt(totalDescAtestado)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                {descontos.length > 0 && (
                  <div
                    style={{
                      background: t.card,
                      border: `1px solid ${t.red}20`,
                      borderRadius: 16,
                      padding: 24,
                    }}
                  >
                    <SectionTitle t={t}>
                      📋 Descontos por Ocorrências → Casa
                    </SectionTitle>
                    <table>
                      <thead>
                        <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                          {[
                            "Colaborador",
                            "Função",
                            "Ocorrências",
                            "Pts Descontados",
                            "Valor → Casa",
                          ].map((h) => (
                            <th
                              key={h}
                              style={{
                                textAlign: "left",
                                padding: "8px 12px",
                                fontSize: 11,
                                color: t.muted,
                                fontWeight: 700,
                              }}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {descontos.map((emp, i) => (
                          <tr
                            key={emp.id}
                            style={{
                              borderBottom: `1px solid ${t.border}22`,
                              background: i % 2 ? t.bg + "44" : "transparent",
                            }}
                          >
                            <td
                              style={{ padding: "10px 12px", fontWeight: 600 }}
                            >
                              {emp.name}
                            </td>
                            <td
                              style={{
                                padding: "10px 12px",
                                color: t.muted,
                                fontSize: 12,
                              }}
                            >
                              {emp.role?.name}
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: 4,
                                }}
                              >
                                {emp.oc.map((adj) => (
                                  <Chip
                                    key={adj.id}
                                    color={adj.aType?.color || t.red}
                                    small
                                  >
                                    {adj.aType?.icon} {adj.aType?.label}{" "}
                                    {adj.aType?.delta}pt
                                  </Chip>
                                ))}
                              </div>
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <span style={{ fontWeight: 800, color: t.red }}>
                                -{emp.td} pts
                              </span>
                            </td>
                            <td style={{ padding: "10px 12px" }}>
                              <span style={{ fontWeight: 800, color: t.red }}>
                                +{fmt(emp.vd)} Casa
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr style={{ borderTop: `2px solid ${t.red}30` }}>
                          <td
                            colSpan={3}
                            style={{
                              padding: "10px 12px",
                              fontWeight: 700,
                              color: t.red,
                            }}
                          >
                            TOTAL → CASA
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              fontWeight: 900,
                              color: t.red,
                            }}
                          >
                            -{totDesc} pts
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              fontWeight: 900,
                              color: t.red,
                            }}
                          >
                            +{fmt(calc.retDescPontos)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}

        {/* ══════════════════════════════════════════════
            HISTÓRICO
        ══════════════════════════════════════════════ */}
        {tab === "historico" && (
          <HistoricoTab
            user={user}
            roles={roles}
            availableMonths={availableMonths}
            generatePDF={generatePDF}
            config={config}
            t={t}
          />
        )}
      </main>

      {/* ══ MODALS ══ */}
      <Modal
        open={showNewMonth}
        onClose={() => setShowNewMonth(false)}
        title="📅 Criar Novo Mês"
        t={t}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input
            label="Mês / Ano"
            type="month"
            value={newMonthVal}
            onChange={setNewMonthVal}
            t={t}
          />
          {availableMonths.includes(newMonthVal) && (
            <div
              style={{
                background: t.orange + "18",
                border: `1px solid ${t.orange}30`,
                borderRadius: 8,
                padding: "10px 14px",
                fontSize: 13,
                color: t.orange,
              }}
            >
              ⚠️ Este mês já existe. Navegar para ele?
            </div>
          )}
          {!availableMonths.includes(newMonthVal) && employees.length > 0 && (
            <div
              style={{
                background: t.blue + "12",
                border: `1px solid ${t.blue}25`,
                borderRadius: 10,
                padding: 16,
              }}
            >
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: t.text,
                  marginBottom: 8,
                }}
              >
                Copiar colaboradores?
              </div>
              <div style={{ fontSize: 12, color: t.muted, marginBottom: 14 }}>
                {employees.length} colaboradores do mês atual serão copiados sem
                ocorrências.
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <Btn
                  onClick={() => createNewMonth(true)}
                  variant="primary"
                  fullWidth
                  t={t}
                >
                  ✓ Copiar e Criar
                </Btn>
                <Btn
                  onClick={() => createNewMonth(false)}
                  variant="ghost"
                  fullWidth
                  t={t}
                >
                  Mês em Branco
                </Btn>
              </div>
            </div>
          )}
          {(availableMonths.includes(newMonthVal) ||
            employees.length === 0) && (
            <Btn
              onClick={() => createNewMonth(false)}
              variant="primary"
              fullWidth
              t={t}
            >
              {availableMonths.includes(newMonthVal)
                ? "Ir para o mês"
                : "Criar mês"}
            </Btn>
          )}
        </div>
      </Modal>

      <Modal
        open={showNewEmp}
        onClose={() => setShowNewEmp(false)}
        title="➕ Adicionar Colaborador"
        t={t}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input
            label="Nome completo"
            value={newEmpForm.name}
            onChange={(v) => setNewEmpForm({ ...newEmpForm, name: v })}
            placeholder="Nome do colaborador"
            t={t}
          />
          <Select
            label="Função"
            value={newEmpForm.roleId || roles[0]?.id || ""}
            onChange={(v) => setNewEmpForm({ ...newEmpForm, roleId: v })}
            t={t}
            options={roles.map((r) => ({
              value: r.id,
              label: `${r.name} (${r.points}pts) — ${r.sector}`,
            }))}
          />
          <Btn onClick={addEmployee} variant="primary" fullWidth t={t}>
            Adicionar Colaborador
          </Btn>
        </div>
      </Modal>

      <Modal
        open={!!editingEmp}
        onClose={() => setEditingEmp(null)}
        title="✏️ Editar Colaborador"
        t={t}
      >
        {editingEmp && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input
              label="Nome"
              value={editingEmp.name}
              onChange={(v) => setEditingEmp({ ...editingEmp, name: v })}
              t={t}
            />
            <Select
              label="Função"
              value={editingEmp.roleId}
              onChange={(v) => setEditingEmp({ ...editingEmp, roleId: v })}
              t={t}
              options={roles.map((r) => ({
                value: r.id,
                label: `${r.name} (${r.points}pts) — ${r.sector}`,
              }))}
            />
            <Btn
              onClick={() => {
                updateEmployee(editingEmp.id, {
                  name: editingEmp.name,
                  roleId: editingEmp.roleId,
                });
                logAudit(`Colaborador editado: ${editingEmp.name}`);
                toast("Colaborador atualizado", "success");
                setEditingEmp(null);
              }}
              variant="primary"
              fullWidth
              t={t}
            >
              Salvar Alterações
            </Btn>
          </div>
        )}
      </Modal>

      <Modal
        open={!!adjTarget}
        onClose={() => setAdjTarget(null)}
        title="📋 Registrar Ocorrência"
        t={t}
      >
        {adjTarget && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                background: t.bg,
                borderRadius: 10,
                padding: "10px 14px",
                fontSize: 13,
                color: t.muted,
              }}
            >
              Colaborador:{" "}
              <strong style={{ color: t.text }}>
                {employees.find((e) => e.id === adjTarget)?.name}
              </strong>
            </div>
            <Select
              label="Tipo de Ocorrência"
              value={adjForm.type}
              onChange={(v) => setAdjForm({ ...adjForm, type: v })}
              t={t}
              options={ADJ_TYPES.map((a) => ({
                value: a.key,
                label: `${a.icon} ${a.label}${
                  !a.special
                    ? a.delta > 0
                      ? ` (+${a.delta}pt)`
                      : ` (${a.delta}pt)`
                    : ""
                }`,
              }))}
            />
            {ADJ_TYPES.find((a) => a.key === adjForm.type)?.special && (
              <Input
                label="Dias de Atestado"
                type="number"
                value={adjForm.atestadoDays}
                onChange={(v) => setAdjForm({ ...adjForm, atestadoDays: v })}
                min={1}
                t={t}
              />
            )}
            {ADJ_TYPES.find((a) => a.key === adjForm.type)?.special &&
              adjForm.atestadoDays > 0 &&
              (() => {
                const emp = empData.find((e) => e.id === adjTarget);
                const ptsBase = emp?.role?.points || 0;
                const vd = (ptsBase * valorPorPonto) / 30;
                const ptsLiqEst = Math.max(ptsBase, 1); // approximation before new adj is saved
                const descBruto = vd * adjForm.atestadoDays;
                const descCap = Math.min(descBruto, ptsLiqEst * valorPorPonto);
                return (
                  <div
                    style={{
                      background: t.blue + "12",
                      border: `1px solid ${t.blue}25`,
                      borderRadius: 8,
                      padding: "10px 14px",
                      fontSize: 13,
                      color: t.blue,
                    }}
                  >
                    Desconto estimado: <strong>{fmt(descCap)}</strong> retorna à
                    Casa
                    {descBruto > descCap && (
                      <span style={{ color: t.orange }}>
                        {" "}
                        (limitado à cota do colaborador)
                      </span>
                    )}
                  </div>
                );
              })()}
            <Input
              label="Observação (opcional)"
              value={adjForm.note}
              onChange={(v) => setAdjForm({ ...adjForm, note: v })}
              placeholder="Motivo ou detalhe..."
              t={t}
            />
            <Btn onClick={addAdj} variant="primary" fullWidth t={t}>
              Confirmar Ocorrência
            </Btn>
          </div>
        )}
      </Modal>

      <Modal
        open={showAudit}
        onClose={() => setShowAudit(false)}
        title="📜 Log de Auditoria"
        t={t}
        width={560}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            maxHeight: 400,
            overflowY: "auto",
          }}
        >
          {auditLog.length === 0 && (
            <div
              style={{ color: t.muted, textAlign: "center", padding: "24px 0" }}
            >
              Nenhuma ação registrada
            </div>
          )}
          {/* FIX #4: log.id now properly set from Firebase push key */}
          {auditLog.map((log) => (
            <div
              key={log.id}
              style={{
                background: t.bg,
                border: `1px solid ${t.border}`,
                borderRadius: 8,
                padding: "10px 14px",
              }}
            >
              <div style={{ fontSize: 13, color: t.text, fontWeight: 500 }}>
                {log.action}
              </div>
              <div style={{ fontSize: 11, color: t.muted, marginTop: 4 }}>
                {log.user} · {log.time}
              </div>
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
function HistoricoTab({
  user,
  roles,
  availableMonths,
  generatePDF,
  config: currentConfig,
  t,
}) {
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [compareA, setCompareA] = useState(availableMonths[0] || "");
  const [compareB, setCompareB] = useState(availableMonths[1] || "");

  useEffect(() => {
    if (!db || !user || availableMonths.length === 0) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all(
      availableMonths.map(async (m) => {
        const [cfgSnap, empSnap] = await Promise.all([
          get(ref(db, `users/${user.uid}/months/${m}/config`)),
          get(ref(db, `users/${user.uid}/months/${m}/employees`)),
        ]);
        const cfg = cfgSnap.exists()
          ? { ...CONFIG_DEFAULT, ...cfgSnap.val() }
          : CONFIG_DEFAULT;
        const emps = empSnap.exists() ? Object.values(empSnap.val()) : [];
        return [m, { cfg, emps, calc: calcEngine(cfg, roles, emps) }];
      })
    )
      .then((entries) => {
        setData(Object.fromEntries(entries));
        setLoading(false);
      })
      .catch((err) => {
        console.error("Erro ao carregar histórico:", err);
        setLoading(false);
      });
  }, [user, roles, availableMonths]);

  if (loading)
    return (
      <div style={{ textAlign: "center", padding: "60px 0", color: t.muted }}>
        <div style={{ fontSize: 24, marginBottom: 12 }}>⏳</div>
        Carregando histórico...
      </div>
    );

  const sorted = availableMonths
    .filter((m) => data[m])
    .sort()
    .reverse();
  const maxValor = Math.max(
    ...sorted.map((m) => data[m]?.calc.totalPago || 0),
    1
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div
        style={{
          background: t.card,
          border: `1px solid ${t.border}`,
          borderRadius: 16,
          padding: 24,
        }}
      >
        <SectionTitle t={t}>📅 Resumo por Mês</SectionTitle>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                {[
                  "Mês",
                  "Colaboradores",
                  "Total Taxa",
                  "Fundo",
                  "Pts Usados",
                  "Distribuído",
                  "Casa Recebe",
                  "",
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: "left",
                      padding: "8px 12px",
                      fontSize: 11,
                      color: t.muted,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((m, i) => {
                const d = data[m];
                const totalDist = d.calc.totalPago;
                return (
                  <tr
                    key={m}
                    style={{
                      borderBottom: `1px solid ${t.border}22`,
                      background: i % 2 ? t.bg + "44" : "transparent",
                    }}
                  >
                    <td
                      style={{
                        padding: "11px 12px",
                        fontWeight: 700,
                        color: t.text,
                      }}
                    >
                      {monthLabel(m)}
                    </td>
                    <td style={{ padding: "11px 12px" }}>
                      <Chip color={t.blue}>{d.emps.length}</Chip>
                    </td>
                    <td style={{ padding: "11px 12px", color: t.muted }}>
                      {fmt(d.cfg.totalTaxa)}
                    </td>
                    <td
                      style={{
                        padding: "11px 12px",
                        fontWeight: 700,
                        color: t.accent,
                      }}
                    >
                      {fmt(d.calc.pool)}
                    </td>
                    <td style={{ padding: "11px 12px" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            width: 50,
                            height: 5,
                            background: t.border,
                            borderRadius: 3,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              height: "100%",
                              width: `${Math.min(
                                (d.calc.totalPtsLiq / d.calc.divisor) * 100,
                                100
                              )}%`,
                              background: t.green,
                              borderRadius: 3,
                            }}
                          />
                        </div>
                        {/* FIX #2: was d.calc.totalPtsUsados (undefined alias), now d.calc.totalPtsLiq */}
                        <span style={{ fontSize: 12 }}>
                          {d.calc.totalPtsLiq}/{d.calc.divisor}
                        </span>
                      </div>
                    </td>
                    <td
                      style={{
                        padding: "11px 12px",
                        fontWeight: 900,
                        color: t.green,
                        fontFamily: "'Fraunces', serif",
                      }}
                    >
                      {fmt(totalDist)}
                    </td>
                    <td
                      style={{
                        padding: "11px 12px",
                        fontWeight: 700,
                        color: t.red,
                      }}
                    >
                      {fmt(d.calc.casaFinal)}
                    </td>
                    <td style={{ padding: "11px 12px" }}>
                      <Btn
                        size="sm"
                        variant="ghost"
                        t={t}
                        onClick={() =>
                          generatePDF({
                            config: d.cfg,
                            empData: d.calc.empData,
                            monthLbl: monthLabel(m),
                            calc: d.calc,
                          })
                        }
                      >
                        PDF
                      </Btn>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {sorted.length >= 2 && (
        <div
          style={{
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: 16,
            padding: 24,
          }}
        >
          <SectionTitle t={t}>📈 Evolução do Valor Distribuído</SectionTitle>
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              gap: 10,
              height: 140,
              padding: "0 4px",
            }}
          >
            {[...sorted].reverse().map((m) => {
              const d = data[m];
              const totalDist = d.calc.totalPago;
              const h = Math.max(12, (totalDist / maxValor) * 120);
              return (
                <div
                  key={m}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      fontSize: 10,
                      color: t.green,
                      fontWeight: 700,
                      textAlign: "center",
                    }}
                  >
                    {fmt(totalDist)}
                  </div>
                  <div
                    style={{
                      width: "100%",
                      background: `linear-gradient(180deg, ${t.accent}, ${t.green})`,
                      borderRadius: "6px 6px 0 0",
                      height: h,
                      transition: "height 0.6s cubic-bezier(0.16,1,0.3,1)",
                    }}
                  />
                  <div
                    style={{
                      fontSize: 10,
                      color: t.muted,
                      textAlign: "center",
                      wordBreak: "break-word",
                      lineHeight: 1.3,
                    }}
                  >
                    {monthLabel(m).split(" ")[0]}
                    <br />
                    {m.split("-")[0]}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {availableMonths.length >= 2 && (
        <div
          style={{
            background: t.card,
            border: `1px solid ${t.border}`,
            borderRadius: 16,
            padding: 24,
          }}
        >
          <SectionTitle t={t}>🔍 Comparativo entre Meses</SectionTitle>
          <div
            style={{
              display: "flex",
              gap: 14,
              marginBottom: 20,
              flexWrap: "wrap",
            }}
          >
            <Select
              label="Mês A"
              value={compareA}
              onChange={setCompareA}
              t={t}
              options={availableMonths
                .filter((m) => data[m])
                .map((m) => ({ value: m, label: monthLabel(m) }))}
            />
            <Select
              label="Mês B"
              value={compareB}
              onChange={setCompareB}
              t={t}
              options={availableMonths
                .filter((m) => data[m])
                .map((m) => ({ value: m, label: monthLabel(m) }))}
            />
          </div>
          {data[compareA] &&
            data[compareB] &&
            compareA !== compareB &&
            (() => {
              const a = data[compareA],
                b = data[compareB];
              // FIX #2: Use totalPtsLiq consistently (totalPtsUsados alias now also available but use canonical)
              const metrics = [
                {
                  label: "Total da Taxa",
                  va: a.cfg.totalTaxa,
                  vb: b.cfg.totalTaxa,
                  f: fmt,
                },
                {
                  label: "Fundo Distrib.",
                  va: a.calc.pool,
                  vb: b.calc.pool,
                  f: fmt,
                },
                {
                  label: "Colaboradores",
                  va: a.emps.length,
                  vb: b.emps.length,
                  f: (v) => v,
                },
                // FIX #2: was a.calc.totalPtsUsados (undefined) — now correctly a.calc.totalPtsLiq
                {
                  label: "Pontos Usados",
                  va: a.calc.totalPtsLiq,
                  vb: b.calc.totalPtsLiq,
                  f: (v) => `${v} pts`,
                },
                {
                  label: "Valor Distribuído",
                  va: a.calc.totalPago,
                  vb: b.calc.totalPago,
                  f: fmt,
                },
                {
                  label: "Casa Recebe",
                  va: a.calc.casaFinal,
                  vb: b.calc.casaFinal,
                  f: fmt,
                },
                {
                  label: "Valor por Ponto",
                  va: a.calc.valorPorPonto,
                  vb: b.calc.valorPorPonto,
                  f: fmt,
                },
                {
                  label: "Retorno à Casa",
                  va: a.calc.totalRetornoCasa,
                  vb: b.calc.totalRetornoCasa,
                  f: fmt,
                },
              ];
              return (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fill, minmax(260px, 1fr))",
                    gap: 12,
                  }}
                >
                  {metrics.map((m) => {
                    const diff = m.vb - m.va;
                    const pctDiff = m.va ? ((diff / m.va) * 100).toFixed(1) : 0;
                    const color =
                      diff > 0 ? t.green : diff < 0 ? t.red : t.muted;
                    return (
                      <div
                        key={m.label}
                        style={{
                          background: t.bg,
                          border: `1px solid ${t.border}`,
                          borderRadius: 12,
                          padding: "14px 16px",
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            color: t.muted,
                            fontWeight: 700,
                            marginBottom: 10,
                            textTransform: "uppercase",
                            letterSpacing: 0.5,
                          }}
                        >
                          {m.label}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginBottom: 8,
                          }}
                        >
                          <div>
                            <div
                              style={{
                                fontSize: 10,
                                color: t.muted,
                                marginBottom: 2,
                              }}
                            >
                              {monthLabel(compareA)}
                            </div>
                            <div
                              style={{
                                fontWeight: 700,
                                color: t.muted,
                                fontFamily: "'Fraunces', serif",
                              }}
                            >
                              {m.f(m.va)}
                            </div>
                          </div>
                          <div style={{ textAlign: "right" }}>
                            <div
                              style={{
                                fontSize: 10,
                                color: t.muted,
                                marginBottom: 2,
                              }}
                            >
                              {monthLabel(compareB)}
                            </div>
                            <div
                              style={{
                                fontWeight: 800,
                                color: t.text,
                                fontFamily: "'Fraunces', serif",
                              }}
                            >
                              {m.f(m.vb)}
                            </div>
                          </div>
                        </div>
                        <div
                          style={{
                            background: color + "15",
                            border: `1px solid ${color}25`,
                            borderRadius: 6,
                            padding: "5px 10px",
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <span
                            style={{ color, fontWeight: 800, fontSize: 13 }}
                          >
                            {diff >= 0 ? "▲" : "▼"} {m.f(Math.abs(diff))}
                          </span>
                          <span style={{ color: t.muted, fontSize: 11 }}>
                            {pctDiff}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
        </div>
      )}
    </div>
  );
}
