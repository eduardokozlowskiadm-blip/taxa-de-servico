// @ts-nocheck
// ═══════════════════════════════════════════════════════
//  PREMIAÇÃO — distribuição mensal da premiação da equipe
//  React (create-react-app) · Firebase Realtime Database + Auth
// ═══════════════════════════════════════════════════════
import { Component, useState, useEffect, useMemo, useRef } from "react";
import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getDatabase,
  ref,
  onValue,
  set,
  get,
  push,
  update,
  remove,
  query,
  limitToLast,
  serverTimestamp,
} from "firebase/database";
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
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

// Contato exibido quando a licença está inativa ou expirada — substitua pelos dados reais.
const SUPPORT = { whatsapp: "(11) 99999-9999", email: "premiacao@email.com" };
// Conta sem registro de licença no banco: acesso liberado (mesmo comportamento da versão anterior).
const LICENCA_PADRAO = { active: true };

// ═══════════════════════════════════════════════════════
//  FORMATAÇÃO E UTILITÁRIOS
// ═══════════════════════════════════════════════════════
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const PCT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const NUM_FMT = {
  money: new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  percent: new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }),
  decimal: new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }),
  int: new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }),
};
const DECIMALS = { money: 2, percent: 2, decimal: 2, int: 0 };

const num = (v) => {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Todo o cálculo financeiro é feito em centavos (números inteiros) para fechar ao centavo.
const toCents = (v) => Math.round(num(v) * 100);
const reais = (c) => c / 100;
const fmt = (v) => BRL.format(num(v) || 0);
const fmtPct = (v) => `${PCT.format(num(v) || 0)}%`;
const fmtNum = (v, kind = "decimal") => (NUM_FMT[kind] || NUM_FMT.decimal).format(num(v) || 0);
const plural = (n, um, varios) => `${fmtNum(n, "decimal")} ${n === 1 ? um : varios}`;
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Texto digitado no padrão brasileiro → número. "1.250,50" → 1250.5 · "12,5" → 12.5 · "10.5" → 10.5
const parseBR = (raw) => {
  let s = String(raw == null ? "" : raw).replace(/[^\d.,-]/g, "");
  if (!/\d/.test(s)) return NaN;
  const negativo = s.startsWith("-");
  s = s.replace(/-/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".").replace(/,/g, "");
  else if ((s.match(/\./g) || []).length > 1 || /^[1-9]\d{0,2}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return NaN;
  return negativo ? -n : n;
};
// Número → texto para edição (sem separador de milhar, vírgula decimal)
const toEditText = (v, kind) => {
  const n = num(v);
  if (kind === "int") return String(Math.round(n));
  const fator = 10 ** (DECIMALS[kind] ?? 2);
  return String(Math.round(n * fator) / fator).replace(".", ",");
};

const uid = () => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    }
  } catch (e) {
    /* usa o gerador alternativo */
  }
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
};

const isMonthKey = (k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(k || ""));
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const monthLabel = (key) => {
  if (!isMonthKey(key)) return String(key || "");
  const [y, m] = key.split("-");
  return capitalize(new Date(+y, +m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }));
};
const shiftMonth = (key, delta) => {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
};
const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => capitalize(new Date(2000, i, 1).toLocaleDateString("pt-BR", { month: "long" })));
const now = () => new Date().toLocaleString("pt-BR");
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Validade da licença: "AAAA-MM-DD" vale até 23:59 do próprio dia, no fuso do usuário.
const parseLicenseDate = (v) => {
  if (v == null || v === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v).trim());
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(23, 59, 59, 999);
  return d;
};

const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
const byName = (a, b) => collator.compare(a.name || "", b.name || "");
const SECTOR_ORDER = ["Salão", "Bar", "Cozinha", "Limpeza", "Administrativo"];
const sectorRank = (s) => {
  const i = SECTOR_ORDER.indexOf(s);
  return i === -1 ? SECTOR_ORDER.length : i;
};
const sortRoles = (list) =>
  [...list].sort(
    (a, b) =>
      sectorRank(a.sector) - sectorRank(b.sector) ||
      collator.compare(a.sector, b.sector) ||
      b.points - a.points ||
      collator.compare(a.name, b.name)
  );

// O Firebase devolve listas como array ou como objeto, conforme as chaves — normaliza para array.
const toArray = (v) => {
  if (Array.isArray(v)) return v.filter(Boolean);
  if (v && typeof v === "object") return Object.values(v).filter(Boolean);
  return [];
};
// Chave Pix comparável: e-mail em minúsculas; demais chaves só com letras e números.
const pixNorm = (p) => {
  const s = String(p || "").trim().toLowerCase();
  return s.includes("@") ? s : s.replace(/[^0-9a-z]/g, "");
};

const store = {
  get(k, fallback) {
    try {
      const v = window.localStorage.getItem(k);
      return v == null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  },
  set(k, v) {
    try {
      window.localStorage.setItem(k, v);
    } catch (e) {
      /* armazenamento local indisponível */
    }
  },
};

// ═══════════════════════════════════════════════════════
//  DADOS PADRÃO E NORMALIZAÇÃO
// ═══════════════════════════════════════════════════════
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

// "totalTaxa" é o total da premiação — a chave foi mantida para não perder os dados já gravados.
const CONFIG_DEFAULT = {
  totalTaxa: 0,
  casaPct: 40,
  totalPontos: 150,
  divisorMode: "fixed",
  saldoDestino: "fundo",
  observacoes: "",
  descontos: [],
};
// Valores que a versão anterior exibia para meses sem configuração gravada (preservados na migração).
const CONFIG_LEGADO = { ...CONFIG_DEFAULT, totalTaxa: 10000 };

// Tipos de ocorrência.
//  - delta    : pontos retirados (colaboradores por pontos)
//  - special  : atestado — desconto proporcional por dia
//  - custom   : desconto em R$ (valor livre) → retorna à Casa
//  - fromCasa : bônus — pago pela Casa, não sai do fundo
const ADJ_TYPES = [
  { key: "advertencia", label: "Advertência", delta: -1, color: "#B54708" },
  { key: "suspensao1", label: "Suspensão leve", delta: -2, color: "#C4320A" },
  { key: "suspensao2", label: "Suspensão grave", delta: -3, color: "#B42318" },
  { key: "atestado", label: "Atestado médico", delta: 0, color: "#175CD3", special: true },
  { key: "desconto", label: "Desconto em R$", delta: 0, color: "#6941C6", custom: true },
  { key: "bonus", label: "Bônus / Destaque", delta: 1, color: "#0E7C5B", fromCasa: true },
];
const ADJ_BY_KEY = Object.fromEntries(ADJ_TYPES.map((a) => [a.key, a]));

const PAY_MODES = [
  { value: "pontos", label: "Por pontos" },
  { value: "fixo", label: "Valor fixo mensal" },
];

const normalizeConfig = (raw) => {
  const c = { ...CONFIG_DEFAULT, ...(raw && typeof raw === "object" ? raw : {}) };
  return {
    totalTaxa: Math.max(0, num(c.totalTaxa)),
    casaPct: clamp(num(c.casaPct), 0, 100),
    totalPontos: Math.max(1, Math.round(num(c.totalPontos)) || CONFIG_DEFAULT.totalPontos),
    divisorMode: c.divisorMode === "proportional" ? "proportional" : "fixed",
    saldoDestino: c.saldoDestino === "casa" ? "casa" : "fundo",
    observacoes: typeof c.observacoes === "string" ? c.observacoes : "",
    descontos: toArray(c.descontos).map((d, i) => ({
      id: String(d.id || `custo${i}`),
      nome: String(d.nome || "Custo"),
      tipo: d.tipo === "pct" ? "pct" : "fixo",
      valor: Math.max(0, num(d.valor)),
    })),
  };
};

const normalizeRoles = (raw) =>
  sortRoles(
    toArray(raw)
      .filter((r) => r && r.id)
      .map((r) => ({
        id: String(r.id),
        name: String(r.name || "Função"),
        sector: String(r.sector || "Geral"),
        points: Math.max(0, Math.round(num(r.points))),
      }))
  );
const rolesToObj = (list) => Object.fromEntries(list.map((r) => [r.id, { id: r.id, name: r.name, sector: r.sector, points: r.points }]));

// Colaborador no formato gravado no banco (sem valores indefinidos, que o Firebase rejeita).
const cleanEmp = (e) => {
  const payMode = e.payMode === "fixo" ? "fixo" : "pontos";
  return {
    id: String(e.id),
    name: String(e.name || "").trim(),
    roleId: String(e.roleId || ""),
    pix: String(e.pix || "").trim(),
    payMode,
    valorFixo: payMode === "fixo" ? Math.max(0, num(e.valorFixo)) : 0,
    comissaoAtiva: !!e.comissaoAtiva,
    comissaoPct: clamp(num(e.comissaoPct), 0, 100),
    comissaoBase: Math.max(0, num(e.comissaoBase)),
    comissaoRef: String(e.comissaoRef || "").trim(),
    adjustments: toArray(e.adjustments).map((a, i) => ({
      id: String(a.id || `oc${i}`),
      type: String(a.type || ""),
      note: String(a.note || ""),
      atestadoDays: Math.max(0, num(a.atestadoDays)),
      valor: Math.max(0, num(a.valor)),
    })),
  };
};

const configToSave = (c) => {
  const n = normalizeConfig(c);
  return { ...n, descontos: n.descontos.map((d) => ({ id: d.id, nome: d.nome, tipo: d.tipo, valor: d.valor })) };
};

// ═══════════════════════════════════════════════════════
//  MOTOR DE CÁLCULO v8 — exato ao centavo
//
//  1. Premiação líquida = total − custos (custos limitados ao total)
//  2. Fundo = líquida × (100% − retenção da Casa); Casa (base) = líquida − fundo
//  3. Valores fixos mensais saem do fundo antes dos pontos
//  4. Valor do ponto = (fundo − fixos) ÷ pontos, arredondado PARA BAIXO ao centavo
//     (nunca distribui mais do que o fundo; a sobra de centavos fica no saldo)
//       - fixed        : ÷ total de pontos configurado
//       - proportional : ÷ soma dos pontos dos colaboradores por pontos
//  5. Por colaborador, na ordem: ocorrências em pontos → atestados (base ÷ 30 por dia)
//     → descontos em R$ (limitados ao que restar) → bônus pago pela Casa
//  6. Comissão: base do mês × percentual. Calculada à parte, paga pela Casa,
//     não entra no fundo nem altera o valor do ponto.
//  7. Déficit do fundo (pagamentos maiores que o fundo) é coberto pela parte da Casa,
//     para que Casa + colaboradores + saldo retido = premiação líquida, sempre.
// ═══════════════════════════════════════════════════════
function calcEngine(rawConfig, roles, rawEmployees) {
  const config = normalizeConfig(rawConfig);
  const employees = (rawEmployees || []).map(cleanEmp);
  const roleMap = new Map((roles || []).map((r) => [r.id, r]));

  // 1 — Total, custos e premiação líquida
  const brutoC = toCents(config.totalTaxa);
  const custosLista = config.descontos.map((d) => {
    const valorC = d.tipo === "pct" ? Math.round((brutoC * Math.min(d.valor, 100)) / 100) : toCents(d.valor);
    return { ...d, valorC, valorCalc: reais(valorC) };
  });
  const custosSolicitadosC = custosLista.reduce((s, d) => s + d.valorC, 0);
  const custosC = Math.min(custosSolicitadosC, brutoC);
  const liquidoC = brutoC - custosC;

  // 2 — Parte da Casa e fundo dos colaboradores
  const casaPct = config.casaPct;
  const distPct = 100 - casaPct;
  const poolC = Math.round((liquidoC * distPct) / 100);
  const casaBaseC = liquidoC - poolC;

  // 3 e 4 — Valores fixos e valor do ponto
  const isFixo = (e) => e.payMode === "fixo";
  const pontosDaFuncao = (e) => (isFixo(e) ? 0 : (roleMap.get(e.roleId) || {}).points || 0);
  const fixosC = employees.reduce((s, e) => s + (isFixo(e) ? toCents(e.valorFixo) : 0), 0);
  const somaPontosBase = employees.reduce((s, e) => s + pontosDaFuncao(e), 0);
  const divisorMode = config.divisorMode;
  const divisor = divisorMode === "proportional" ? somaPontosBase : config.totalPontos;
  const poolPontosC = Math.max(0, poolC - fixosC);
  const vppC = divisor > 0 ? Math.floor(poolPontosC / divisor) : 0;
  const residuoC = divisor > 0 ? poolPontosC - vppC * divisor : 0;

  // 5 e 6 — Cálculo individual
  const empData = employees.map((emp) => {
    const role = roleMap.get(emp.roleId) || null;
    const fixo = isFixo(emp);
    const valorFixoC = fixo ? toCents(emp.valorFixo) : 0;
    const ptsBase = pontosDaFuncao(emp);
    const baseMensalC = fixo ? valorFixoC : ptsBase * vppC;
    const valorDiaC = Math.round(baseMensalC / 30);
    const efeitos = {};
    let ptsLiq = ptsBase;
    let ptsBonus = 0;

    // a) Ocorrências em pontos e bônus, na ordem de registro
    emp.adjustments.forEach((adj) => {
      const at = ADJ_BY_KEY[adj.type];
      if (!at) {
        efeitos[adj.id] = { aplicado: false, pts: 0, valor: 0, motivo: "Tipo de ocorrência desconhecido" };
        return;
      }
      if (at.special || at.custom) return;
      if (at.fromCasa) {
        ptsBonus += at.delta;
        efeitos[adj.id] = { aplicado: true, pts: at.delta, valor: reais(at.delta * vppC), motivo: "" };
        return;
      }
      if (fixo) {
        efeitos[adj.id] = { aplicado: false, pts: 0, valor: 0, motivo: "Não se aplica a valor fixo" };
        return;
      }
      const antes = ptsLiq;
      ptsLiq = Math.max(0, ptsLiq + at.delta);
      const retirados = antes - ptsLiq;
      efeitos[adj.id] = {
        aplicado: retirados > 0,
        pts: retirados ? -retirados : 0,
        valor: reais(retirados * vppC),
        motivo: retirados ? "" : "Sem pontos restantes",
      };
    });

    const valorBrutoC = fixo ? valorFixoC : ptsLiq * vppC;
    let restanteC = valorBrutoC;

    // b) Atestados: valor do dia = base mensal ÷ 30 (mês comercial); 30 dias zeram a base
    let atdDias = 0;
    let diasAcum = 0;
    let atestadoPretendidoC = 0;
    let descAtestadoC = 0;
    emp.adjustments.forEach((adj) => {
      const at = ADJ_BY_KEY[adj.type];
      if (!at || !at.special) return;
      const dias = Math.max(0, num(adj.atestadoDays));
      atdDias += dias;
      diasAcum = Math.min(30, diasAcum + dias);
      const alvoC = diasAcum >= 30 ? baseMensalC : Math.round(valorDiaC * diasAcum);
      const pretendidoC = Math.max(0, alvoC - atestadoPretendidoC);
      atestadoPretendidoC += pretendidoC;
      const aplicadoC = Math.min(pretendidoC, restanteC);
      restanteC -= aplicadoC;
      descAtestadoC += aplicadoC;
      efeitos[adj.id] = {
        aplicado: aplicadoC > 0,
        pts: 0,
        valor: reais(aplicadoC),
        limitado: aplicadoC < pretendidoC,
        motivo: aplicadoC < pretendidoC ? "Limitado ao valor a receber" : "",
      };
    });

    // c) Descontos em R$: limitados ao que restar da premiação
    let descPersC = 0;
    let descPersSolicitadoC = 0;
    let qtdDescontos = 0;
    emp.adjustments.forEach((adj) => {
      const at = ADJ_BY_KEY[adj.type];
      if (!at || !at.custom) return;
      const pretendidoC = toCents(adj.valor);
      descPersSolicitadoC += pretendidoC;
      qtdDescontos += 1;
      const aplicadoC = Math.min(pretendidoC, restanteC);
      restanteC -= aplicadoC;
      descPersC += aplicadoC;
      efeitos[adj.id] = {
        aplicado: aplicadoC > 0,
        pts: 0,
        valor: reais(aplicadoC),
        limitado: aplicadoC < pretendidoC,
        motivo: aplicadoC < pretendidoC ? "Limitado ao valor a receber" : "",
      };
    });

    const valorFundoC = restanteC;
    const valorBonusC = Math.max(0, ptsBonus) * vppC;

    // d) Comissão — calculada à parte
    const comissaoAtiva = !!emp.comissaoAtiva;
    const comissaoBaseC = comissaoAtiva ? toCents(emp.comissaoBase) : 0;
    const comissaoPct = comissaoAtiva ? emp.comissaoPct : 0;
    const comissaoC = comissaoAtiva ? Math.round((comissaoBaseC * comissaoPct) / 100) : 0;

    const premiacaoC = valorFundoC + valorBonusC;
    const ptsDescPuni = ptsBase - ptsLiq;
    return {
      ...emp,
      role,
      fixo,
      valorFixo: reais(valorFixoC),
      ptsBase,
      ptsLiq,
      ptsDescPuni,
      ptsBonusCasa: ptsBonus,
      baseMensal: reais(baseMensalC),
      valorDia: reais(valorDiaC),
      atdDias,
      descAtestado: reais(descAtestadoC),
      descAtestadoPretendido: reais(atestadoPretendidoC),
      descPersonalizado: reais(descPersC),
      descPersonalizadoBruto: reais(descPersSolicitadoC),
      qtdDescontos,
      valorBruto: reais(valorBrutoC),
      valorFundo: reais(valorFundoC),
      valorBonus: reais(valorBonusC),
      comissaoAtiva,
      comissaoPct,
      comissaoBase: reais(comissaoBaseC),
      comissao: reais(comissaoC),
      premiacao: reais(premiacaoC),
      valor: reais(premiacaoC + comissaoC),
      efeitos,
      pixRepetido: false,
      cents: { valorFundoC, valorBonusC, comissaoC, descAtestadoC, descPersC, retPontosC: ptsDescPuni * vppC },
    };
  });

  // Chaves Pix repetidas (mesma conta recebendo por mais de um colaborador)
  const pixCount = {};
  empData.forEach((e) => {
    const k = pixNorm(e.pix);
    if (k) pixCount[k] = (pixCount[k] || 0) + 1;
  });
  empData.forEach((e) => {
    const k = pixNorm(e.pix);
    e.pixRepetido = !!k && pixCount[k] > 1;
  });

  // 7 — Totais e conferências (tudo em centavos)
  const soma = (k) => empData.reduce((s, e) => s + e.cents[k], 0);
  const totalPagoFundoC = soma("valorFundoC");
  const totalBonusC = soma("valorBonusC");
  const totalComissoesC = soma("comissaoC");
  const retPontosC = soma("retPontosC");
  const retAtestadosC = soma("descAtestadoC");
  const retDescontosC = soma("descPersC");
  const totalRetornoC = retPontosC + retAtestadosC + retDescontosC;
  const saldoFundoC = poolC - totalPagoFundoC - totalRetornoC;
  const deficitC = Math.max(0, -saldoFundoC);
  const saldoDestino = config.saldoDestino;
  const saldoParaCasaC = saldoDestino === "casa" ? Math.max(0, saldoFundoC) : 0;
  const saldoRetidoC = saldoDestino === "fundo" ? Math.max(0, saldoFundoC) : 0;
  const casaFinalC = casaBaseC + totalRetornoC + saldoParaCasaC - totalBonusC - deficitC;
  const totalPremiacaoPagaC = totalPagoFundoC + totalBonusC;
  const conferenciaFundoC = totalPagoFundoC + totalRetornoC + saldoFundoC;
  const conferenciaGeralC = casaFinalC + totalPremiacaoPagaC + saldoRetidoC;
  const integro = conferenciaFundoC === poolC && conferenciaGeralC === liquidoC && custosC + liquidoC === brutoC;

  const totalPtsLiq = empData.reduce((s, e) => s + e.ptsLiq, 0);
  const totalPtsDescontados = empData.reduce((s, e) => s + e.ptsDescPuni, 0);
  const ptsSemDono = divisorMode === "fixed" ? Math.max(0, divisor - somaPontosBase) : 0;
  const ptsExcedentes = divisorMode === "fixed" ? Math.max(0, somaPontosBase - divisor) : 0;

  return {
    config,
    empData,
    bruto: reais(brutoC),
    custosLista,
    custosSolicitados: reais(custosSolicitadosC),
    custos: reais(custosC),
    custosExcedem: custosSolicitadosC > brutoC,
    liquido: reais(liquidoC),
    casaPct,
    distPct,
    pool: reais(poolC),
    casaBase: reais(casaBaseC),
    totalFixos: reais(fixosC),
    qtdFixos: employees.filter(isFixo).length,
    fixosExcedemFundo: fixosC > poolC,
    poolPontos: reais(poolPontosC),
    divisor,
    divisorMode,
    totalPontosConfig: config.totalPontos,
    somaPontosBase,
    vpp: reais(vppC),
    residuo: reais(residuoC),
    totalPtsLiq,
    totalPtsDescontados,
    ptsSemDono,
    ptsExcedentes,
    valSemDono: reais(ptsSemDono * vppC),
    totalPagoFundo: reais(totalPagoFundoC),
    totalBonus: reais(totalBonusC),
    totalComissoes: reais(totalComissoesC),
    totalPremiacaoPaga: reais(totalPremiacaoPagaC),
    totalAPagar: reais(totalPremiacaoPagaC + totalComissoesC),
    retPontos: reais(retPontosC),
    retAtestados: reais(retAtestadosC),
    retDescontos: reais(retDescontosC),
    totalRetorno: reais(totalRetornoC),
    saldoFundo: reais(saldoFundoC),
    deficit: reais(deficitC),
    saldoDestino,
    saldoParaCasa: reais(saldoParaCasaC),
    saldoRetido: reais(saldoRetidoC),
    casaFinal: reais(casaFinalC),
    conferenciaFundo: reais(conferenciaFundoC),
    conferenciaGeral: reais(conferenciaGeralC),
    integro,
    qtdComissao: empData.filter((e) => e.comissaoAtiva).length,
    qtdComissaoSemBase: empData.filter((e) => e.comissaoAtiva && e.comissaoBase <= 0).length,
    qtdSemFuncao: empData.filter((e) => !e.fixo && !e.role).length,
    qtdSemPix: empData.filter((e) => !e.pix).length,
    qtdPixRepetido: empData.filter((e) => e.pixRepetido).length,
  };
}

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

// Fontes carregadas uma única vez via <link> (mais rápido que @import dentro do CSS)
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Manrope:wght@500;600;700;800&display=swap";
function ensureFonts() {
  if (typeof document === "undefined" || document.getElementById("premiacao-fonts")) return;
  const preGoogle = document.createElement("link");
  preGoogle.rel = "preconnect";
  preGoogle.href = "https://fonts.googleapis.com";
  const preStatic = document.createElement("link");
  preStatic.rel = "preconnect";
  preStatic.href = "https://fonts.gstatic.com";
  preStatic.crossOrigin = "anonymous";
  const css = document.createElement("link");
  css.id = "premiacao-fonts";
  css.rel = "stylesheet";
  css.href = FONTS_HREF;
  document.head.appendChild(preGoogle);
  document.head.appendChild(preStatic);
  document.head.appendChild(css);
}
ensureFonts();

// ═══════════════════════════════════════════════════════
//  GLOBAL STYLES
// ═══════════════════════════════════════════════════════
const GlobalStyles = ({ theme: t }) => (
  <style>{`
    :root { color-scheme: ${t === THEMES.dark ? "dark" : "light"}; }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { -webkit-text-size-adjust: 100%; }
    body { background: ${t.bg}; color: ${t.text}; font-family: ${FONT_BODY}; -webkit-font-smoothing: antialiased; font-size: 14px; line-height: 1.5; }
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: ${t.borderStrong}; border-radius: 4px; }
    input, select, textarea, button { font-family: ${FONT_BODY}; }
    input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: 2px solid ${t.primary}; outline-offset: 1px; }
    .ts-control:focus { border-color: ${t.primary} !important; box-shadow: 0 0 0 3px ${t.primary}1F; outline: none; }
    .ts-control:disabled { opacity: 0.55; cursor: not-allowed; }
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
    .modal-panel { max-height: 92vh; max-height: 92dvh; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    .link-btn { background: none; border: none; padding: 0; font: inherit; font-weight: 600; color: ${t.primary}; cursor: pointer; }
    .link-btn:hover { text-decoration: underline; }
    table { border-collapse: collapse; width: 100%; }
    th { font-weight: 600; }
    .app-shell { display: grid; grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; }
    .app-nav-wrap, .app-nav { min-width: 0; }
    .app-nav { position: sticky; top: 0; height: 100vh; overflow-y: auto; }
    .app-nav-list { display: flex; flex-direction: column; gap: 2px; }
    .app-nav-bottom { margin-top: auto; }
    .topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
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
      input, select, textarea { font-size: 16px !important; }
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
  sheet: "M4 3h16v18H4zM4 9h16M4 15h16M10 3v18",
};

function Icon({ name, size = 16, color = "currentColor", stroke = 1.75, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }} aria-hidden="true">
      <path d={ICONS[name] || ""} />
    </svg>
  );
}

// ═══════════════════════════════════════════════════════
//  TOAST SYSTEM (com ação "Desfazer")
// ═══════════════════════════════════════════════════════
let _toastFn = null;
const toast = (msg, type = "success", opts) => _toastFn && _toastFn(msg, type, opts || {});

function ToastContainer({ theme: t }) {
  const [toasts, setToasts] = useState([]);
  useEffect(() => {
    _toastFn = (msg, type, opts) => {
      const id = uid();
      setToasts((p) => [...p.slice(-3), { id, msg, type, action: opts.action }]);
      setTimeout(() => setToasts((p) => p.filter((x) => x.id !== id)), opts.duration || (opts.action ? 7000 : 3800));
    };
    return () => {
      _toastFn = null;
    };
  }, []);
  const dismiss = (id) => setToasts((p) => p.filter((x) => x.id !== id));
  const colors = { success: t.green, error: t.red, info: t.blue, warning: t.orange };
  const icons = { success: "check", error: "close", info: "info", warning: "alert" };
  return (
    <div role="status" aria-live="polite" style={{ position: "fixed", top: "max(16px, env(safe-area-inset-top))", right: 16, zIndex: 9999, display: "flex", flexDirection: "column", gap: 8, maxWidth: "calc(100vw - 32px)" }}>
      {toasts.map((x) => (
        <div key={x.id} className="toast-enter" style={{ background: t.surface, border: `1px solid ${t.border}`, borderLeft: `3px solid ${colors[x.type]}`, borderRadius: 8, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10, minWidth: 260, maxWidth: 400, boxShadow: "0 8px 24px #0F172A1A" }}>
          <Icon name={icons[x.type]} size={16} color={colors[x.type]} />
          <span style={{ fontSize: 13, color: t.text, fontWeight: 500, flex: 1 }}>{x.msg}</span>
          {x.action && (
            <button
              type="button"
              className="link-btn"
              style={{ fontSize: 13, whiteSpace: "nowrap" }}
              onClick={() => {
                dismiss(x.id);
                x.action.onClick();
              }}
            >
              {x.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  UI PRIMITIVES
// ═══════════════════════════════════════════════════════
let _idSeq = 0;
function useStableId(prefix) {
  const r = useRef(null);
  if (r.current === null) {
    _idSeq += 1;
    r.current = `${prefix}-${_idSeq}`;
  }
  return r.current;
}

function Chip({ color, children, small, title }) {
  return (
    <span title={title} style={{ background: color + "14", color, border: `1px solid ${color}33`, borderRadius: 4, padding: small ? "1px 6px" : "2px 8px", fontSize: small ? 10.5 : 11.5, fontWeight: 600, whiteSpace: "nowrap", letterSpacing: 0.2, lineHeight: 1.5, display: "inline-flex", alignItems: "center", gap: 4 }}>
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

function Field({ label, children, t, hint, htmlFor }) {
  const labelStyle = { fontSize: 12, color: t.muted, fontWeight: 600 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 140 }}>
      {label && (htmlFor ? <label htmlFor={htmlFor} style={labelStyle}>{label}</label> : <div style={labelStyle}>{label}</div>)}
      {children}
      {hint && <div style={{ fontSize: 11.5, color: t.faint }}>{hint}</div>}
    </div>
  );
}

// Campo numérico: seleciona tudo ao focar (digitar substitui o valor), aceita vírgula,
// permite apagar, Enter confirma, Esc desfaz. Atualiza o cálculo a cada tecla.
function NumericControl({ id, value, onChange, onCommit, kind = "decimal", min = 0, max, placeholder, disabled, style, ariaLabel }) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(() => fmtNum(value, kind));
  const startRef = useRef(num(value));
  const keepSelectionRef = useRef(false);
  const revertedRef = useRef(false);

  useEffect(() => {
    if (!focused) setText(fmtNum(value, kind));
  }, [value, kind, focused]);

  const limitar = (n) => {
    let v = n;
    if (min != null) v = Math.max(min, v);
    if (max != null) v = Math.min(max, v);
    return kind === "int" ? Math.round(v) : v;
  };
  const emit = (n) => {
    if (n !== num(value)) onChange(n);
  };

  const handleChange = (e) => {
    const casas = DECIMALS[kind] ?? 2;
    let s = e.target.value.replace(kind === "int" ? /\D/g : /[^\d.,]/g, "");
    const virgula = s.indexOf(",");
    if (virgula >= 0) s = s.slice(0, virgula + 1) + s.slice(virgula + 1).replace(/[.,]/g, "").slice(0, casas);
    s = s.slice(0, 16);
    setText(s);
    const n = parseBR(s);
    if (Number.isFinite(n)) emit(limitar(n));
    else if ((min ?? 0) <= 0) emit(limitar(0));
  };

  const handleFocus = (e) => {
    setFocused(true);
    startRef.current = num(value);
    revertedRef.current = false;
    keepSelectionRef.current = true;
    setText(toEditText(value, kind));
    const el = e.target;
    const selecionar = () => {
      try {
        if (document.activeElement === el) el.setSelectionRange(0, el.value.length);
      } catch (err) {
        /* campo sem suporte a seleção */
      }
    };
    if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(selecionar);
    else setTimeout(selecionar, 0);
  };

  const handleMouseUp = (e) => {
    if (keepSelectionRef.current) {
      e.preventDefault();
      keepSelectionRef.current = false;
    }
  };

  const handleBlur = () => {
    setFocused(false);
    keepSelectionRef.current = false;
    if (revertedRef.current) {
      revertedRef.current = false;
      return;
    }
    let final = num(value);
    if (!Number.isFinite(parseBR(text)) && (min ?? 0) > 0) {
      final = startRef.current;
      emit(final);
    }
    if (onCommit && final !== startRef.current) onCommit(final, startRef.current);
  };

  const handleKeyDown = (e) => {
    keepSelectionRef.current = false;
    if (e.currentTarget.form) return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      revertedRef.current = true;
      emit(startRef.current);
      e.currentTarget.blur();
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={kind === "int" ? "numeric" : "decimal"}
      autoComplete="off"
      spellCheck={false}
      className="ts-control"
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onMouseUp={handleMouseUp}
      onKeyDown={handleKeyDown}
      style={style}
    />
  );
}

function Input({ label, type = "text", value, onChange, onCommit, kind, min, max, suffix, prefix, placeholder, t, monospace, hint, disabled, autoComplete, name, ariaLabel, maxLength, list }) {
  const id = useStableId("campo");
  const radius = prefix && suffix ? 0 : prefix ? "0 6px 6px 0" : suffix ? "6px 0 0 6px" : 6;
  const inputStyle = {
    background: t.input, border: `1px solid ${t.border}`, borderRadius: radius,
    color: t.text, padding: "9px 12px", fontSize: 14, width: "100%", outline: "none",
    fontFamily: monospace ? FONT_MONO : "inherit", transition: "border-color 0.15s, box-shadow 0.15s", minWidth: 0,
  };
  const addon = { background: t.bg, border: `1px solid ${t.border}`, padding: "9px 12px", color: t.muted, fontSize: 13, whiteSpace: "nowrap", display: "flex", alignItems: "center" };
  return (
    <Field label={label} t={t} hint={hint} htmlFor={id}>
      <div style={{ display: "flex" }}>
        {prefix && <span style={{ ...addon, borderRight: "none", borderRadius: "6px 0 0 6px" }}>{prefix}</span>}
        {type === "number" ? (
          <NumericControl id={id} value={value} onChange={onChange} onCommit={onCommit} kind={kind || "decimal"} min={min ?? 0} max={max} placeholder={placeholder} disabled={disabled} ariaLabel={ariaLabel} style={inputStyle} />
        ) : (
          <input
            id={id}
            className="ts-control"
            type={type}
            name={name}
            value={value ?? ""}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete={autoComplete}
            aria-label={ariaLabel}
            maxLength={maxLength}
            list={list}
            onChange={(e) => onChange(e.target.value)}
            style={inputStyle}
          />
        )}
        {suffix && <span style={{ ...addon, borderLeft: "none", borderRadius: "0 6px 6px 0" }}>{suffix}</span>}
      </div>
    </Field>
  );
}

function Select({ label, value, onChange, options, t, hint, disabled, ariaLabel }) {
  const id = useStableId("lista");
  return (
    <Field label={label} t={t} hint={hint} htmlFor={id}>
      <select
        id={id}
        className="ts-control"
        value={value}
        disabled={disabled}
        aria-label={label ? undefined : ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        style={{ background: t.input, border: `1px solid ${t.border}`, borderRadius: 6, color: t.text, padding: "9px 12px", fontSize: 14, width: "100%", outline: "none", cursor: "pointer", transition: "border-color 0.15s, box-shadow 0.15s" }}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}

function Segmented({ label, value, onChange, options, t }) {
  return (
    <Field label={label} t={t}>
      <div role="radiogroup" aria-label={label} style={{ display: "flex", background: t.bg, border: `1px solid ${t.border}`, borderRadius: 6, padding: 3, gap: 3 }}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(o.value)} style={{ flex: 1, background: active ? t.surface : "transparent", color: active ? t.text : t.muted, border: active ? `1px solid ${t.border}` : "1px solid transparent", borderRadius: 4, padding: "7px 10px", fontSize: 13, fontWeight: active ? 600 : 500, cursor: "pointer", boxShadow: active ? "0 1px 2px #0F172A14" : "none", transition: "all 0.15s" }}>
              {o.label}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

function Btn({ onClick, children, variant = "primary", size = "md", disabled, fullWidth, t, icon, title, type = "button" }) {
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
    <button type={type} onClick={onClick} disabled={disabled} className="btn-press" title={title}
      style={{ ...variants[variant], borderRadius: 6, padding: pad, fontSize: fs, fontWeight: 600, cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, width: fullWidth ? "100%" : undefined, transition: "background 0.15s, opacity 0.15s", lineHeight: 1.2, ...(variants[variant].padding ? { padding: variants[variant].padding } : {}) }}>
      {icon && <Icon name={icon} size={size === "sm" ? 13 : 15} />}
      {children}
    </button>
  );
}

function IconBtn({ onClick, icon, t, title, color, size = 32 }) {
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} className="btn-press" style={{ width: size, height: size, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "transparent", border: `1px solid ${t.border}`, borderRadius: 6, color: color || t.muted, cursor: "pointer", flexShrink: 0 }}>
      <Icon name={icon} size={15} />
    </button>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Modal acessível: Esc fecha, Tab fica dentro, foco volta ao botão de origem, Enter envia (quando há onSubmit)
function Modal({ open, onClose, title, subtitle, children, t, width = 500, onSubmit }) {
  const panelRef = useRef(null);
  const closeRef = useRef(onClose);
  const titleId = useStableId("dialogo");
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return undefined;
    const anterior = document.activeElement;
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (closeRef.current) closeRef.current();
        return;
      }
      const painel = panelRef.current;
      if (e.key !== "Tab" || !painel) return;
      const els = Array.from(painel.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!els.length) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const ponteiroFino = typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches;
    const timer = setTimeout(() => {
      const painel = panelRef.current;
      if (!painel) return;
      const alvo = ponteiroFino ? painel.querySelector("input:not([disabled]), select:not([disabled]), textarea:not([disabled])") : null;
      (alvo || painel).focus();
    }, 30);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflowAnterior;
      if (anterior && typeof anterior.focus === "function") anterior.focus();
    };
  }, [open]);

  if (!open) return null;
  const corpo = onSubmit ? (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  ) : (
    children
  );
  return (
    <div className="fade-in" style={{ position: "fixed", inset: 0, background: "#0A254066", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="slide-up modal-panel" style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 12, width: "100%", maxWidth: width, boxShadow: "0 24px 64px #0F172A33", overflowY: "auto", outline: "none" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, padding: "20px 24px 0" }}>
          <div>
            <div id={titleId} style={{ fontSize: 17, fontWeight: 700, color: t.text, fontFamily: FONT_DISPLAY, letterSpacing: -0.2 }}>{title}</div>
            {subtitle && <div style={{ fontSize: 13, color: t.muted, marginTop: 3 }}>{subtitle}</div>}
          </div>
          <IconBtn onClick={onClose} icon="close" t={t} title="Fechar" size={30} />
        </div>
        <div style={{ padding: 24 }}>{corpo}</div>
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

function Notice({ tone, title, children, t, action }) {
  const color = { info: t.blue, warning: t.orange, danger: t.red, success: t.green, neutral: t.muted }[tone || "info"];
  const icon = { info: "info", warning: "alert", danger: "alert", success: "check", neutral: "info" }[tone || "info"];
  return (
    <div style={{ background: color + "0E", border: `1px solid ${color}33`, borderRadius: 8, padding: "12px 16px", display: "flex", gap: 12, alignItems: "flex-start", flexWrap: action ? "wrap" : "nowrap" }}>
      <Icon name={icon} size={16} color={color} style={{ marginTop: 2 }} />
      <div style={{ flex: 1, minWidth: 200 }}>
        {title && <div style={{ fontWeight: 600, color, fontSize: 13, marginBottom: children ? 3 : 0 }}>{title}</div>}
        {children && <div style={{ fontSize: 13, color: t.muted, lineHeight: 1.55 }}>{children}</div>}
      </div>
      {action && <div style={{ alignSelf: "center" }}>{action}</div>}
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

// Barra de pontos: distribuídos · retirados por ocorrências · sem destino
function PointsBar({ calc, t, height = 10, labels = false }) {
  const total = Math.max(calc.divisor, calc.somaPontosBase, 1);
  const w = (v) => `${Math.min(100, (v / total) * 100)}%`;
  const excedeu = calc.ptsExcedentes > 0;
  const seg = { display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", transition: "width 0.6s cubic-bezier(0.16,1,0.3,1)" };
  return (
    <div
      role="img"
      aria-label={`${calc.totalPtsLiq} pontos distribuídos, ${calc.totalPtsDescontados} retirados por ocorrências, ${calc.ptsSemDono} sem destino, de ${calc.divisor}`}
      style={{ height, borderRadius: height > 12 ? 6 : height / 2, overflow: "hidden", display: "flex", background: t.track }}
    >
      <div className="num" style={{ ...seg, width: w(calc.totalPtsLiq), minWidth: labels && calc.totalPtsLiq > 0 ? 40 : 0, background: excedeu ? t.red : t.primary, color: "#fff" }}>
        {labels && calc.totalPtsLiq > 8 ? `${calc.totalPtsLiq} pts` : ""}
      </div>
      {calc.totalPtsDescontados > 0 && (
        <div className="num" style={{ ...seg, width: w(calc.totalPtsDescontados), background: `${t.red}99`, color: "#fff" }}>
          {labels && calc.totalPtsDescontados > 6 ? `${calc.totalPtsDescontados} retirados` : ""}
        </div>
      )}
      {labels && calc.ptsSemDono > 0 && (
        <div className="num" style={{ ...seg, flex: 1, color: t.muted }}>{calc.ptsSemDono > 4 ? `${calc.ptsSemDono} pts livres` : ""}</div>
      )}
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

// Observações com salvamento automático (após uma pausa na digitação e ao sair do campo)
function NotesField({ value, onSave, t, placeholder }) {
  const [text, setText] = useState(value || "");
  const [focused, setFocused] = useState(false);
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  });
  useEffect(() => {
    if (!focused) setText(value || "");
  }, [value, focused]);
  useEffect(() => {
    if (!focused || text === (value || "")) return undefined;
    const timer = setTimeout(() => saveRef.current(text), 700);
    return () => clearTimeout(timer);
  }, [text, value, focused]);
  return (
    <textarea
      className="ts-control"
      aria-label="Observações do período"
      value={text}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        setFocused(false);
        if (text !== (value || "")) saveRef.current(text);
      }}
      style={{ width: "100%", background: t.input, border: `1px solid ${t.border}`, borderRadius: 6, color: t.text, padding: "10px 12px", fontSize: 13.5, resize: "vertical", minHeight: 80, outline: "none", transition: "border-color 0.15s, box-shadow 0.15s" }}
    />
  );
}

// ═══════════════════════════════════════════════════════
//  RELATÓRIO (HTML para impressão / PDF) E PLANILHA (CSV)
// ═══════════════════════════════════════════════════════
const escHtml = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const descreverOcorrencias = (emp) =>
  emp.adjustments
    .map((a) => {
      const at = ADJ_BY_KEY[a.type];
      if (!at) return "";
      const ef = emp.efeitos[a.id] || {};
      if (at.special) return `Atestado ${fmtNum(a.atestadoDays)}d`;
      if (at.custom) return `Desconto ${fmt(ef.valor ?? a.valor)}`;
      if (!at.fromCasa && !ef.aplicado) return `${at.label} (não aplicada)`;
      return at.label;
    })
    .filter(Boolean)
    .join(", ");

function openBlob(content, type, filename) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  if (filename) {
    a.download = filename;
  } else {
    a.target = "_blank";
    a.rel = "noopener";
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function generateReport({ calc, monthLbl }) {
  const c = calc;
  const config = c.config;
  const temComissao = c.qtdComissao > 0;
  const colunas = temComissao ? 11 : 10;

  const rows = [...c.empData]
    .sort((a, b) => b.valor - a.valor || byName(a, b))
    .map((emp, i) => {
      const desc = emp.descAtestado + emp.descPersonalizado;
      return `<tr style="background:${i % 2 === 0 ? "#fff" : "#F8FAFC"}">
      <td style="padding:9px 12px;font-weight:600">${escHtml(emp.name)}</td>
      <td style="padding:9px 12px;color:#64748B;font-size:11.5px">${escHtml(emp.role ? emp.role.name : "Sem função")} · ${escHtml(emp.role ? emp.role.sector : "—")}</td>
      <td style="padding:9px 12px;text-align:center">${emp.fixo ? `<span style="color:#6941C6;font-weight:600">Fixo</span>` : "Pontos"}</td>
      <td style="padding:9px 12px;text-align:center">${emp.fixo ? "—" : emp.ptsBase}</td>
      <td style="padding:9px 12px;text-align:center;font-weight:700">${emp.fixo ? "—" : emp.ptsLiq}</td>
      <td style="padding:9px 12px;font-size:11px;color:#64748B">${escHtml(descreverOcorrencias(emp)) || "—"}</td>
      <td style="padding:9px 12px;text-align:right;color:#B42318">${desc > 0 ? "-" + fmt(desc) : "—"}</td>
      <td style="padding:9px 12px;text-align:right;color:#0E7C5B">${emp.valorBonus > 0 ? "+" + fmt(emp.valorBonus) : "—"}</td>
      ${temComissao ? `<td style="padding:9px 12px;text-align:right">${emp.comissaoAtiva ? `${fmt(emp.comissao)}<div style="font-size:10.5px;color:#64748B">${fmtPct(emp.comissaoPct)} de ${fmt(emp.comissaoBase)}</div>` : "—"}</td>` : ""}
      <td style="padding:9px 12px;text-align:right;font-weight:700">${fmt(emp.valor)}</td>
      <td style="padding:9px 12px;font-family:monospace;font-size:11px;color:#0A2540">${escHtml(emp.pix) || "—"}</td>
    </tr>`;
    })
    .join("");

  const custosRows = c.custosLista
    .map((d) => `<tr><td style="padding:6px 12px">${escHtml(d.nome)}</td><td style="padding:6px 12px;color:#64748B">${d.tipo === "pct" ? fmtPct(d.valor) : "Fixo"}</td><td style="padding:6px 12px;text-align:right;color:#B42318;font-weight:600">-${fmt(d.valorCalc)}</td></tr>`)
    .join("");

  const ledger = [
    [`Total da premiação`, fmt(c.bruto)],
    ...(c.custos > 0 ? [[`Custos deduzidos${c.custosExcedem ? " (limitados ao total)" : ""}`, `-${fmt(c.custos)}`], [`Premiação líquida`, fmt(c.liquido)]] : []),
    [`Fundo dos colaboradores (${fmtPct(c.distPct)} de ${fmt(c.liquido)})`, fmt(c.pool)],
    ...(c.qtdFixos > 0 ? [[`Valores fixos mensais (${c.qtdFixos})`, fmt(c.totalFixos)]] : []),
    [`Valor por ponto (${fmt(c.poolPontos)} ÷ ${c.divisor} pts, arredondado ao centavo)`, fmt(c.vpp)],
    [`Retorno à Casa — ocorrências (pontos)`, `+${fmt(c.retPontos)}`],
    [`Retorno à Casa — atestados`, `+${fmt(c.retAtestados)}`],
    [`Retorno à Casa — descontos em R$`, `+${fmt(c.retDescontos)}`],
    ...(c.totalBonus > 0 ? [[`Bônus pagos pela Casa (não saem do fundo)`, `-${fmt(c.totalBonus)}`]] : []),
    [`Saldo do fundo${c.saldoFundo > 0 ? (c.saldoDestino === "casa" ? " — retorna à Casa" : " — fica no fundo") : ""}${c.residuo > 0 ? ` (inclui ${fmt(c.residuo)} de arredondamento)` : ""}`, fmt(c.saldoFundo)],
    ...(c.deficit > 0 ? [[`Déficit do fundo coberto pela Casa`, `-${fmt(c.deficit)}`]] : []),
  ];
  const casaPartes = [`base ${fmt(c.casaBase)}`, `retornos ${fmt(c.totalRetorno)}`];
  if (c.saldoParaCasa > 0) casaPartes.push(`saldo ${fmt(c.saldoParaCasa)}`);
  const casaMenos = [];
  if (c.totalBonus > 0) casaMenos.push(`bônus ${fmt(c.totalBonus)}`);
  if (c.deficit > 0) casaMenos.push(`déficit ${fmt(c.deficit)}`);

  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Relatório de Premiação — ${escHtml(monthLbl)}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Segoe UI',system-ui,Arial,sans-serif;background:#fff;color:#0F172A;padding:36px;font-size:12.5px}
.toolbar{display:flex;justify-content:flex-end;margin-bottom:18px}
.toolbar button{font:600 12.5px 'Segoe UI',system-ui,Arial,sans-serif;background:#0A2540;color:#fff;border:1px solid #0A2540;border-radius:6px;padding:8px 14px;cursor:pointer}
.header{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:16px;border-bottom:2px solid #0A2540;margin-bottom:24px;gap:16px}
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
.tw{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:12px}
thead th{padding:9px 12px;text-align:left;font-weight:600;font-size:10.5px;letter-spacing:0.5px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #CBD5E1}
tbody td{border-bottom:1px solid #EEF2F7}
tfoot td{padding:10px 12px;border-top:2px solid #0A2540;font-weight:700}
.ledger{border:1px solid #E3E8EF;border-radius:10px;padding:6px 16px;margin-top:16px}
.ledger .r{display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid #EEF2F7}
.ledger .r:last-child{border-bottom:none}
.ledger .r.strong{font-weight:700}
.ledger .r.check{color:#0E7C5B;font-size:11.5px}
.obs{background:#F8FAFC;border:1px solid #E3E8EF;border-radius:8px;padding:12px 14px;margin-top:16px;font-size:12px;color:#334155}
.footer{text-align:center;font-size:10px;color:#94A3B8;margin-top:28px;padding-top:12px;border-top:1px solid #E3E8EF}
@page{margin:12mm}
@media print{body{padding:0}.toolbar{display:none}.band{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="toolbar"><button type="button" onclick="window.print()">Imprimir ou salvar em PDF</button></div>
<div class="header">
  <div class="logo">Premiação<small>Relatório de distribuição</small></div>
  <div class="meta"><strong>${escHtml(monthLbl)}</strong>Emitido em ${new Date().toLocaleDateString("pt-BR")} · ${plural(c.empData.length, "colaborador", "colaboradores")}</div>
</div>
<div class="band">
  <div><div class="l">Total da premiação</div><div class="v">${fmt(c.bruto)}</div><div class="s">${c.custos > 0 ? `líquido ${fmt(c.liquido)} após custos` : "valor total do mês"}</div></div>
  <div><div class="l">Fundo colaboradores</div><div class="v">${fmt(c.pool)}</div><div class="s">${fmtPct(c.distPct)} do total líquido</div></div>
  <div><div class="l">Valor por ponto</div><div class="v">${fmt(c.vpp)}</div><div class="s">${c.totalPtsLiq}/${c.divisor} pts${c.qtdFixos > 0 ? ` · ${plural(c.qtdFixos, "fixo", "fixos")}` : ""}</div></div>
  <div><div class="l">Casa recebe</div><div class="v">${fmt(c.casaFinal)}</div><div class="s">${c.deficit > 0 ? "após cobrir o déficit" : "base + retornos − bônus"}</div></div>
</div>
${c.custos > 0 ? `
<div class="section">Custos deduzidos do total</div>
<div class="tw"><table>
  <thead><tr><th>Descrição</th><th>Tipo</th><th style="text-align:right">Valor</th></tr></thead>
  <tbody>${custosRows}</tbody>
  <tfoot><tr><td colspan="2">Total de custos${c.custosExcedem ? " (limitado ao total da premiação)" : ""}</td><td style="text-align:right;color:#B42318">-${fmt(c.custos)}</td></tr></tfoot>
</table></div>` : ""}
<div class="section">Distribuição individual</div>
<div class="tw"><table>
  <thead><tr><th>Colaborador</th><th>Função · Setor</th><th style="text-align:center">Modo</th><th style="text-align:center">Pts base</th><th style="text-align:center">Pts líq.</th><th>Ocorrências</th><th style="text-align:right">Descontos</th><th style="text-align:right">Bônus</th>${temComissao ? `<th style="text-align:right">Comissão</th>` : ""}<th style="text-align:right">A receber</th><th>Chave Pix</th></tr></thead>
  <tbody>${rows || `<tr><td colspan="${colunas}" style="padding:16px 12px;color:#64748B;text-align:center">Nenhum colaborador neste mês.</td></tr>`}</tbody>
  <tfoot><tr><td colspan="4">Totais</td><td style="text-align:center">${c.totalPtsLiq} pts</td><td></td><td style="text-align:right;color:#B42318">-${fmt(c.retAtestados + c.retDescontos)}</td><td style="text-align:right;color:#0E7C5B">${c.totalBonus > 0 ? "+" + fmt(c.totalBonus) : "—"}</td>${temComissao ? `<td style="text-align:right">${fmt(c.totalComissoes)}</td>` : ""}<td style="text-align:right">${fmt(c.totalAPagar)}</td><td></td></tr></tfoot>
</table></div>
<div class="ledger">
  ${ledger.map(([l, v]) => `<div class="r"><span>${escHtml(l)}</span><span>${v}</span></div>`).join("")}
  <div class="r strong"><span>Casa recebe (${casaPartes.join(" + ")}${casaMenos.length ? ` − ${casaMenos.join(" − ")}` : ""})</span><span>${fmt(c.casaFinal)}</span></div>
  ${temComissao ? `<div class="r"><span>Comissões pagas pela Casa — calculadas à parte, fora da premiação</span><span>${fmt(c.totalComissoes)}</span></div>
  <div class="r strong"><span>Total a pagar aos colaboradores (premiação ${fmt(c.totalPremiacaoPaga)} + comissões ${fmt(c.totalComissoes)})</span><span>${fmt(c.totalAPagar)}</span></div>` : ""}
  <div class="r check"><span>Conferência: Casa ${fmt(c.casaFinal)} + colaboradores ${fmt(c.totalPremiacaoPaga)}${c.saldoRetido > 0 ? ` + saldo retido ${fmt(c.saldoRetido)}` : ""} = premiação líquida ${fmt(c.liquido)}</span><span>${c.integro ? "✓" : "divergência"}</span></div>
</div>
${config.observacoes ? `<div class="obs"><strong>Observações do gestor:</strong> ${escHtml(config.observacoes)}</div>` : ""}
<div class="footer">Documento gerado automaticamente · Premiação · ${new Date().toLocaleString("pt-BR")}</div>
</body></html>`;

  openBlob(html, "text/html;charset=utf-8");
}

// Planilha para Excel em português: separador ";" e vírgula decimal. Chave Pix preservada como texto.
function exportCsv({ calc, mes }) {
  const cell = (v) => {
    let s = String(v == null ? "" : v);
    if (/^[=+@\t\r-]/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const texto = (v) => {
    const s = String(v || "");
    if (!s) return "";
    const formula = `="${s.replace(/"/g, '""')}"`;
    return `"${formula.replace(/"/g, '""')}"`;
  };
  const dinheiro = (v) => (Math.round(num(v) * 100) / 100).toFixed(2).replace(".", ",");
  const header = ["Colaborador", "Função", "Setor", "Forma de pagamento", "Pontos base", "Pontos líquidos", "Ocorrências", "Premiação bruta (R$)", "Descontos (R$)", "Bônus (R$)", "Premiação a pagar (R$)", "Comissão (%)", "Base da comissão (R$)", "Comissão (R$)", "Total a pagar (R$)", "Chave Pix"];
  const linhas = [...calc.empData].sort(byName).map((e) => [
    cell(e.name),
    cell(e.role ? e.role.name : "Sem função"),
    cell(e.role ? e.role.sector : ""),
    cell(e.fixo ? "Valor fixo mensal" : "Por pontos"),
    e.fixo ? "" : String(e.ptsBase),
    e.fixo ? "" : String(e.ptsLiq),
    cell(descreverOcorrencias(e)),
    dinheiro(e.valorBruto),
    dinheiro(e.descAtestado + e.descPersonalizado),
    dinheiro(e.valorBonus),
    dinheiro(e.premiacao),
    e.comissaoAtiva ? fmtNum(e.comissaoPct, "percent") : "",
    e.comissaoAtiva ? dinheiro(e.comissaoBase) : "",
    dinheiro(e.comissao),
    dinheiro(e.valor),
    texto(e.pix),
  ]);
  const total = ["Total", "", "", "", "", String(calc.totalPtsLiq), "", dinheiro(calc.empData.reduce((s, e) => s + e.valorBruto, 0)), dinheiro(calc.retAtestados + calc.retDescontos), dinheiro(calc.totalBonus), dinheiro(calc.totalPremiacaoPaga), "", "", dinheiro(calc.totalComissoes), dinheiro(calc.totalAPagar), ""];
  const csv = "﻿" + [header.map(cell), ...linhas, total].map((r) => r.join(";")).join("\r\n");
  openBlob(csv, "text/csv;charset=utf-8", `premiacao-${mes}.csv`);
}

// ═══════════════════════════════════════════════════════
//  TELAS DE ACESSO
// ═══════════════════════════════════════════════════════
function Splash({ msg, t = THEMES.light }) {
  return (
    <div style={{ minHeight: "100vh", background: t.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <GlobalStyles theme={t} />
      <div role="status" style={{ color: t.muted, fontFamily: FONT_BODY, fontSize: 14 }}>{msg}</div>
    </div>
  );
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("Erro na interface:", error, info);
  }
  render() {
    if (!this.state.error) return this.props.children;
    const t = THEMES.light;
    return (
      <div style={{ minHeight: "100vh", background: t.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <GlobalStyles theme={t} />
        <div style={{ maxWidth: 440, width: "100%", background: t.surface, border: `1px solid ${t.border}`, borderRadius: 12, padding: 32, textAlign: "center" }}>
          <div style={{ width: 44, height: 44, borderRadius: 10, background: t.red + "14", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}><Icon name="alert" size={20} color={t.red} /></div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700, color: t.text, marginBottom: 8 }}>Algo deu errado ao exibir esta tela</div>
          <div style={{ fontSize: 13.5, color: t.muted, lineHeight: 1.7, marginBottom: 22 }}>As informações já salvas não foram afetadas. Recarregue a página para continuar.</div>
          <Btn onClick={() => window.location.reload()} variant="primary" t={t}>Recarregar</Btn>
        </div>
      </div>
    );
  }
}

function AccessScreen({ title, message, t, contactTitle }) {
  const zap = SUPPORT.whatsapp.replace(/\D/g, "");
  return (
    <div style={{ minHeight: "100vh", background: t.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <GlobalStyles theme={t} />
      <div className="slide-up" style={{ maxWidth: 440, width: "100%", background: t.surface, border: `1px solid ${t.border}`, borderRadius: 12, padding: 32, textAlign: "center" }}>
        <div style={{ width: 44, height: 44, borderRadius: 10, background: t.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}><Icon name="lock" size={20} color={t.primary} /></div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 700, color: t.text, marginBottom: 8 }}>{title}</div>
        <div style={{ fontSize: 13.5, color: t.muted, lineHeight: 1.7, marginBottom: 22 }}>{message}</div>
        <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: 16, marginBottom: 18, textAlign: "left" }}>
          <div style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 }}>{contactTitle}</div>
          <a href={`https://wa.me/55${zap}`} target="_blank" rel="noopener noreferrer" style={{ display: "block", fontSize: 14, fontWeight: 600, color: t.text, textDecoration: "none" }}>WhatsApp: {SUPPORT.whatsapp}</a>
          <a href={`mailto:${SUPPORT.email}`} style={{ display: "block", fontSize: 13, color: t.muted, marginTop: 2, textDecoration: "none" }}>{SUPPORT.email}</a>
        </div>
        <Btn onClick={() => signOut(auth)} variant="ghost" t={t} icon="logout">Sair da conta</Btn>
      </div>
    </div>
  );
}

const AUTH_ERRORS = {
  "auth/user-not-found": "Usuário não encontrado.",
  "auth/wrong-password": "Senha incorreta.",
  "auth/invalid-email": "E-mail inválido.",
  "auth/email-already-in-use": "E-mail já cadastrado.",
  "auth/weak-password": "A senha precisa ter no mínimo 6 caracteres.",
  "auth/invalid-credential": "E-mail ou senha inválidos.",
  "auth/missing-password": "Informe a senha.",
  "auth/missing-email": "Informe seu e-mail.",
  "auth/user-disabled": "Esta conta foi desativada.",
  "auth/too-many-requests": "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.",
  "auth/network-request-failed": "Sem conexão com a internet. Verifique a rede e tente de novo.",
};

function LoginScreen() {
  const t = THEMES.light;
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState("login");

  const handle = async () => {
    if (loading) return;
    const mail = email.trim();
    if (!mail || !pass) {
      setError("Preencha e-mail e senha.");
      return;
    }
    setLoading(true);
    setError("");
    setInfo("");
    try {
      if (mode === "login") await signInWithEmailAndPassword(auth, mail, pass);
      else await createUserWithEmailAndPassword(auth, mail, pass);
    } catch (e) {
      setError(AUTH_ERRORS[e && e.code] || "Não foi possível concluir agora. Tente de novo.");
      setLoading(false);
    }
  };

  const resetPassword = async () => {
    const mail = email.trim();
    setError("");
    setInfo("");
    if (!mail) {
      setError("Informe seu e-mail acima para receber o link de redefinição.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, mail);
      setInfo(`Se houver uma conta para ${mail}, enviamos um link para redefinir a senha.`);
    } catch (e) {
      setError(AUTH_ERRORS[e && e.code] || "Não foi possível enviar o e-mail de redefinição.");
    }
  };

  const switchMode = (m) => {
    setMode(m);
    setError("");
    setInfo("");
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", background: t.bg }} className="login-shell">
      <GlobalStyles theme={t} />
      <style>{`@media (max-width: 900px){ .login-shell{ grid-template-columns: 1fr !important; } .login-side{ display:none !important; } }`}</style>
      <div className="login-side" style={{ background: t.nav, color: "#fff", padding: 48, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 8, background: "#FFFFFF14", border: "1px solid #FFFFFF22", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 15 }}>PR</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16 }}>Premiação</div>
        </div>
        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 34, fontWeight: 700, lineHeight: 1.15, letterSpacing: -0.8, maxWidth: 420 }}>Distribuição da premiação com transparência e controle.</div>
          <div style={{ fontSize: 14, color: "#C7D2E1", marginTop: 16, maxWidth: 420, lineHeight: 1.7 }}>Cadastre a equipe, registre ocorrências, feche o mês e gere o relatório com chave Pix de cada colaborador.</div>
        </div>
        <div style={{ fontSize: 12, color: "#8FA3BF" }}>Ambiente seguro · dados sincronizados em nuvem</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <form
          className="slide-up"
          style={{ width: "100%", maxWidth: 400 }}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            handle();
          }}
        >
          <div style={{ marginBottom: 28 }}>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 700, color: t.text, letterSpacing: -0.4 }}>{mode === "login" ? "Acessar conta" : "Criar conta"}</div>
            <div style={{ fontSize: 13.5, color: t.muted, marginTop: 6 }}>{mode === "login" ? "Informe suas credenciais para continuar." : "Preencha os dados para começar a usar."}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Input label="E-mail" type="email" name="email" autoComplete="email" value={email} onChange={setEmail} placeholder="seu@email.com" t={t} />
            <Input label="Senha" type="password" name="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={pass} onChange={setPass} placeholder="••••••••" t={t} />
          </div>
          {mode === "login" && (
            <div style={{ textAlign: "right", marginTop: 10 }}>
              <button type="button" className="link-btn" style={{ fontSize: 12.5 }} onClick={resetPassword}>Esqueceu a senha?</button>
            </div>
          )}
          {error && <div style={{ marginTop: 14 }}><Notice tone="danger" t={t}>{error}</Notice></div>}
          {info && <div style={{ marginTop: 14 }}><Notice tone="success" t={t}>{info}</Notice></div>}
          <div style={{ marginTop: 22 }}>
            <Btn type="submit" disabled={loading} variant="primary" size="lg" fullWidth t={t}>{loading ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta"}</Btn>
          </div>
          <div style={{ textAlign: "center", marginTop: 18, fontSize: 13, color: t.muted }}>
            {mode === "login" ? (
              <>Não tem conta? <button type="button" className="link-btn" onClick={() => switchMode("register")}>Criar agora</button></>
            ) : (
              <>Já tem conta? <button type="button" className="link-btn" onClick={() => switchMode("login")}>Entrar</button></>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  APLICATIVO
// ═══════════════════════════════════════════════════════
const TABS = [
  { id: "dashboard", label: "Visão geral", icon: "dashboard" },
  { id: "employees", label: "Colaboradores", icon: "users" },
  { id: "calc", label: "Cálculo", icon: "calc" },
  { id: "saldo", label: "Saldo e retornos", icon: "scale" },
  { id: "config", label: "Configuração", icon: "config" },
  { id: "historico", label: "Histórico", icon: "history" },
];
const EMPTY_EMP_FORM = { name: "", roleId: "", pix: "", payMode: "pontos", valorFixo: 0, comissaoAtiva: false, comissaoPct: 0, comissaoBase: 0, comissaoRef: "" };
const EMPTY_ADJ_FORM = { type: "advertencia", note: "", atestadoDays: 1, valor: 0 };

const initialTab = () => {
  try {
    const h = window.location.hash.replace("#", "");
    return TABS.some((x) => x.id === h) ? h : "dashboard";
  } catch (e) {
    return "dashboard";
  }
};
const describePay = (e) => `${e.payMode === "fixo" ? ` · fixo ${fmt(e.valorFixo)}` : ""}${e.comissaoAtiva ? ` · comissão ${fmtPct(e.comissaoPct)}` : ""}`;
const describeChanges = (a, b, roles) => {
  const nomeFuncao = (id) => (roles.find((r) => r.id === id) || {}).name || "sem função";
  const out = [];
  if (a.name !== b.name) out.push(`nome: ${a.name} → ${b.name}`);
  if (a.roleId !== b.roleId) out.push(`função: ${nomeFuncao(a.roleId)} → ${nomeFuncao(b.roleId)}`);
  if (a.pix !== b.pix) out.push("chave Pix alterada");
  if (a.payMode !== b.payMode) out.push(`pagamento: ${b.payMode === "fixo" ? `valor fixo ${fmt(b.valorFixo)}` : "por pontos"}`);
  else if (b.payMode === "fixo" && a.valorFixo !== b.valorFixo) out.push(`valor fixo: ${fmt(a.valorFixo)} → ${fmt(b.valorFixo)}`);
  if (a.comissaoAtiva !== b.comissaoAtiva) out.push(b.comissaoAtiva ? `comissão ativada (${fmtPct(b.comissaoPct)})` : "comissão desativada");
  else if (b.comissaoAtiva) {
    if (a.comissaoPct !== b.comissaoPct) out.push(`comissão: ${fmtPct(a.comissaoPct)} → ${fmtPct(b.comissaoPct)}`);
    if (a.comissaoBase !== b.comissaoBase) out.push(`base da comissão: ${fmt(a.comissaoBase)} → ${fmt(b.comissaoBase)}`);
  }
  return out.join("; ");
};
const listarNomes = (lista, max = 6) => {
  const nomes = lista.map((e) => e.name);
  return nomes.length > max ? `${nomes.slice(0, max).join(", ")} e mais ${nomes.length - max}` : nomes.join(", ");
};

export default function App() {
  return (
    <ErrorBoundary>
      <Root />
    </ErrorBoundary>
  );
}

function Root() {
  const [themeKey, setThemeKey] = useState(() => (store.get("premiacao:tema", "light") === "dark" ? "dark" : "light"));
  const t = THEMES[themeKey];
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [license, setLicense] = useState(null);

  useEffect(() => {
    store.set("premiacao:tema", themeKey);
  }, [themeKey]);

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return undefined;
    }
    return onAuthStateChanged(
      auth,
      (u) => {
        setUser(u);
        setAuthLoading(false);
      },
      () => setAuthLoading(false)
    );
  }, []);

  // Licença acompanhada em tempo real: renovação ou bloqueio valem sem recarregar a página
  useEffect(() => {
    setLicense(null);
    if (!user || !db) return undefined;
    return onValue(
      ref(db, `users/${user.uid}/license`),
      (s) => {
        const v = s.val();
        if (!s.exists()) setLicense(LICENCA_PADRAO);
        else setLicense(v && typeof v === "object" ? v : { active: v === true });
      },
      (err) => {
        console.error("Erro ao verificar a licença:", err);
        setLicense(LICENCA_PADRAO);
      }
    );
  }, [user]);

  useEffect(() => {
    if (!user) document.title = "Premiação";
  }, [user]);

  if (!auth || !db) return <Splash msg="Não foi possível conectar ao servidor. Verifique a conexão e recarregue a página." />;
  if (authLoading) return <Splash msg="Verificando sessão..." />;
  if (!user) return <LoginScreen />;
  if (license === null) return <Splash msg="Verificando licença..." t={t} />;
  if (!license.active) {
    return <AccessScreen t={t} title="Acesso suspenso" message={license.reason || "Sua licença expirou ou está inativa. Entre em contato para renovar o acesso."} contactTitle="Suporte e renovação" />;
  }
  const exp = license.expiresAt ? parseLicenseDate(license.expiresAt) : null;
  if (exp && exp < new Date()) {
    return <AccessScreen t={t} title="Licença expirada" message={`Seu acesso expirou em ${exp.toLocaleDateString("pt-BR")}. Renove para continuar usando o sistema.`} contactTitle="Renovar agora" />;
  }
  const daysLeft = exp ? Math.round((startOfDay(exp) - startOfDay(new Date())) / 86400000) : null;
  return <Workspace key={user.uid} user={user} t={t} themeKey={themeKey} setThemeKey={setThemeKey} daysLeft={daysLeft} />;
}

function Workspace({ user, t, themeKey, setThemeKey, daysLeft }) {
  const base = `users/${user.uid}`;
  const [rolesTemplate, setRolesTemplate] = useState(null);
  const [monthsData, setMonthsData] = useState(null);
  const [auditLog, setAuditLog] = useState([]);
  const [online, setOnline] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(monthKey());
  const [tab, setTabState] = useState(initialTab);

  // Modais e formulários
  const [showNewMonth, setShowNewMonth] = useState(false);
  const [newMonth, setNewMonth] = useState(() => ({ y: new Date().getFullYear(), m: new Date().getMonth() + 1 }));
  const [showAudit, setShowAudit] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [adjTarget, setAdjTarget] = useState(null);
  const [adjForm, setAdjForm] = useState(EMPTY_ADJ_FORM);
  const [newEmpForm, setNewEmpForm] = useState(EMPTY_EMP_FORM);
  const [showNewEmp, setShowNewEmp] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState({ name: "", sector: "", points: 10 });
  const [showDesconto, setShowDesconto] = useState(false);
  const [newDesconto, setNewDesconto] = useState({ nome: "", valor: 0, tipo: "fixo" });
  const [empSearch, setEmpSearch] = useState("");
  const [confirm, setConfirm] = useState(null);

  const monthReadyRef = useRef(false);
  const ensuredRef = useRef(null);
  if (ensuredRef.current === null) ensuredRef.current = new Set();
  const monthsRef = useRef(null);

  // ── Sincronização em tempo real (uma única assinatura por área de dados) ──
  useEffect(() => {
    if (!db) return undefined;
    const erroLeitura = (err) => {
      console.error(err);
      toast("Não foi possível carregar os dados. Verifique a conexão.", "error");
    };
    const offs = [
      onValue(
        ref(db, `${base}/roles`),
        (s) => {
          if (s.exists()) {
            setRolesTemplate(normalizeRoles(s.val()));
          } else {
            setRolesTemplate(ROLES_DEFAULT);
            set(ref(db, `${base}/roles`), rolesToObj(ROLES_DEFAULT)).catch(() => {});
          }
        },
        erroLeitura
      ),
      onValue(ref(db, `${base}/months`), (s) => setMonthsData(s.val() || {}), erroLeitura),
      onValue(query(ref(db, `${base}/audit`), limitToLast(50)), (s) => {
        const lista = [];
        s.forEach((child) => {
          lista.push({ id: child.key, ...child.val() });
        });
        setAuditLog(lista.reverse());
      }),
    ];
    get(ref(db, `${base}/userProfile`))
      .then((s) => (s.exists() ? null : set(ref(db, `${base}/userProfile`), { role: "admin", name: (user.email || "").split("@")[0] })))
      .catch(() => {});
    return () => offs.forEach((off) => off());
  }, [base, user.email]);

  // ── Status da conexão (avisa "offline" só depois de alguns segundos) ──
  useEffect(() => {
    if (!db) return undefined;
    let timer = null;
    const off = onValue(ref(db, ".info/connected"), (s) => {
      clearTimeout(timer);
      if (s.val() === true) setOnline(true);
      else timer = setTimeout(() => setOnline(false), 4000);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);

  useEffect(() => {
    monthsRef.current = monthsData;
  });

  // ── Meses gravados pela versão anterior: congela as funções e a configuração exibidas hoje,
  //    para que mudanças futuras de pontuação não alterem meses já fechados ──
  useEffect(() => {
    if (!db || !monthsData || !rolesTemplate) return;
    const patch = {};
    Object.entries(monthsData).forEach(([m, node]) => {
      if (!isMonthKey(m) || !node || typeof node !== "object") return;
      if (!node.roles) patch[`${m}/roles`] = rolesToObj(rolesTemplate);
      if (!node.config) patch[`${m}/config`] = configToSave(CONFIG_LEGADO);
    });
    if (Object.keys(patch).length) update(ref(db, `${base}/months`), patch).catch((e) => console.error("Falha ao preservar meses anteriores:", e));
  }, [monthsData, rolesTemplate, base]);

  // ── Abre no último mês visto (ou no mais recente com dados) ──
  useEffect(() => {
    if (!monthsData || monthReadyRef.current) return;
    monthReadyRef.current = true;
    const keys = Object.keys(monthsData).filter(isMonthKey).sort();
    const salvo = store.get(`premiacao:mes:${user.uid}`, "");
    if (salvo && keys.includes(salvo)) setCurrentMonth(salvo);
    else if (keys.length && !keys.includes(monthKey())) {
      const atePresente = keys.filter((k) => k <= monthKey());
      setCurrentMonth(atePresente.length ? atePresente[atePresente.length - 1] : keys[keys.length - 1]);
    }
  }, [monthsData, user.uid]);

  useEffect(() => {
    if (monthReadyRef.current) store.set(`premiacao:mes:${user.uid}`, currentMonth);
  }, [currentMonth, user.uid]);

  useEffect(() => {
    document.title = `Premiação · ${monthLabel(currentMonth)}`;
  }, [currentMonth]);

  const setTab = (id) => {
    setTabState(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
      window.scrollTo({ top: 0 });
    } catch (e) {
      /* navegador sem suporte */
    }
  };

  // ── Dados derivados do mês selecionado ──
  const loading = monthsData === null || rolesTemplate === null;
  const existingMonths = useMemo(() => Object.keys(monthsData || {}).filter((k) => isMonthKey(k) && monthsData[k]).sort().reverse(), [monthsData]);
  const availableMonths = useMemo(() => (existingMonths.includes(currentMonth) ? existingMonths : [...existingMonths, currentMonth].sort().reverse()), [existingMonths, currentMonth]);
  const latestMonth = existingMonths[0] || currentMonth;
  const monthNode = (monthsData && monthsData[currentMonth]) || null;
  const config = useMemo(() => normalizeConfig(monthNode ? monthNode.config || CONFIG_LEGADO : CONFIG_DEFAULT), [monthNode]);
  const roles = useMemo(() => (monthNode && monthNode.roles ? normalizeRoles(monthNode.roles) : rolesTemplate || ROLES_DEFAULT), [monthNode, rolesTemplate]);
  const employees = useMemo(() => toArray(monthNode && monthNode.employees).map(cleanEmp).sort(byName), [monthNode]);
  const empById = useMemo(() => Object.fromEntries(employees.map((e) => [e.id, e])), [employees]);
  const calc = useMemo(() => calcEngine(config, roles, employees), [config, roles, employees]);
  const empData = calc.empData;
  const filteredEmps = useMemo(() => {
    const q = fold(empSearch.trim());
    if (!q) return empData;
    return empData.filter((e) => fold(e.name).includes(q) || fold(e.role ? e.role.name : "").includes(q));
  }, [empData, empSearch]);
  const comissaoEmps = useMemo(() => empData.filter((e) => e.comissaoAtiva), [empData]);
  const sectors = useMemo(() => [...new Set(roles.map((r) => r.sector))], [roles]);
  const newMonthKey = `${newMonth.y}-${String(newMonth.m).padStart(2, "0")}`;
  const sourceMonth = useMemo(() => {
    const anteriores = existingMonths.filter((k) => k < newMonthKey);
    if (anteriores.length) return anteriores[0];
    return existingMonths.length ? existingMonths[existingMonths.length - 1] : null;
  }, [existingMonths, newMonthKey]);
  const historyData = useMemo(() => {
    if (tab !== "historico" || !monthsData) return [];
    return existingMonths.map((m) => {
      const node = monthsData[m];
      const cfg = normalizeConfig(node.config || CONFIG_LEGADO);
      const rls = node.roles ? normalizeRoles(node.roles) : rolesTemplate || ROLES_DEFAULT;
      const emps = toArray(node.employees).map(cleanEmp);
      return { m, cfg, emps, calc: calcEngine(cfg, rls, emps) };
    });
  }, [tab, monthsData, existingMonths, rolesTemplate]);

  // ── Gravação: sempre no caminho exato alterado (evita sobrescrever o trabalho de outro gestor) ──
  const isLatest = currentMonth >= latestMonth;
  const fail = (e) => {
    console.error(e);
    toast("Não foi possível salvar. Verifique a conexão e tente de novo.", "error");
  };
  const monthPath = (m = currentMonth) => `${base}/months/${m}`;
  // Mês ainda sem registro: grava configuração e funções antes da primeira alteração
  const ensureMonth = () => {
    if (!db || monthNode || ensuredRef.current.has(currentMonth)) return;
    ensuredRef.current.add(currentMonth);
    update(ref(db, monthPath()), { config: configToSave(config), roles: rolesToObj(roles) }).catch(fail);
  };
  const logAudit = (action, mes = currentMonth) => {
    if (!db) return;
    push(ref(db, `${base}/audit`), { action, user: user.email || "", time: now(), ts: serverTimestamp(), mes }).catch(() => {});
  };
  const logChange = (label, f) => (novo, antigo) => logAudit(`${label}: ${f(antigo)} → ${f(novo)}`);
  const setConfigField = (field, value) => {
    if (!db) return;
    ensureMonth();
    update(ref(db, `${monthPath()}/config`), { [field]: value }).catch(fail);
  };
  const putEmployee = (emp, mes = currentMonth) => {
    if (!db) return;
    if (mes === currentMonth) ensureMonth();
    set(ref(db, `${monthPath(mes)}/employees/${emp.id}`), cleanEmp(emp)).catch(fail);
  };
  const deleteEmployee = (id) => {
    if (db) remove(ref(db, `${monthPath()}/employees/${id}`)).catch(fail);
  };
  const saveRoles = (list) => {
    if (!db) return;
    ensureMonth();
    const obj = rolesToObj(list);
    set(ref(db, `${monthPath()}/roles`), obj).catch(fail);
    if (isLatest) set(ref(db, `${base}/roles`), obj).catch(fail);
  };

  // ── Colaboradores ──
  // Função exibida no formulário: a do cadastro, ou a primeira da lista se ela não existir mais
  const funcaoDoForm = (roleId) => (roles.some((r) => r.id === roleId) ? roleId : roles[0] ? roles[0].id : "");
  const validateEmpForm = (f, editingId) => {
    const name = (f.name || "").trim();
    if (!name) return "Informe o nome do colaborador.";
    if (!funcaoDoForm(f.roleId)) return "Cadastre uma função antes de adicionar colaboradores.";
    if (employees.some((e) => e.id !== editingId && collator.compare(e.name, name) === 0)) return "Já existe um colaborador com esse nome neste mês. Inclua o sobrenome para diferenciar.";
    if (f.payMode === "fixo" && num(f.valorFixo) <= 0) return "Informe o valor fixo mensal.";
    if (f.comissaoAtiva && !(num(f.comissaoPct) > 0)) return "Informe o percentual da comissão.";
    return "";
  };
  const pixRepetidoCom = (pix, ignoreId) => {
    const k = pixNorm(pix);
    return k ? employees.find((e) => e.id !== ignoreId && pixNorm(e.pix) === k) || null : null;
  };
  const openNewEmp = () => {
    setNewEmpForm({ ...EMPTY_EMP_FORM, roleId: roles[0] ? roles[0].id : "" });
    setShowNewEmp(true);
  };
  const submitNewEmp = () => {
    const erro = validateEmpForm(newEmpForm, null);
    if (erro) {
      toast(erro, "error");
      return;
    }
    const emp = cleanEmp({ ...newEmpForm, roleId: funcaoDoForm(newEmpForm.roleId), id: uid(), adjustments: [] });
    putEmployee(emp);
    const dup = pixRepetidoCom(emp.pix, emp.id);
    logAudit(`Colaborador adicionado: ${emp.name}${describePay(emp)}`);
    toast(dup ? `${emp.name} adicionado. Atenção: mesma chave Pix de ${dup.name}.` : `${emp.name} adicionado`, dup ? "warning" : "success");
    setShowNewEmp(false);
  };
  const openEditEmp = (id) => {
    if (empById[id]) setEditingEmp({ ...empById[id] });
  };
  const submitEditEmp = () => {
    if (!editingEmp) return;
    const atual = empById[editingEmp.id];
    if (!atual) {
      setEditingEmp(null);
      return;
    }
    const erro = validateEmpForm(editingEmp, editingEmp.id);
    if (erro) {
      toast(erro, "error");
      return;
    }
    const novo = cleanEmp({ ...atual, ...editingEmp, roleId: funcaoDoForm(editingEmp.roleId), adjustments: atual.adjustments });
    putEmployee(novo);
    const mudancas = describeChanges(atual, novo, roles);
    logAudit(`Colaborador editado: ${novo.name}${mudancas ? ` (${mudancas})` : ""}`);
    const dup = pixRepetidoCom(novo.pix, novo.id);
    toast(dup ? `Alterações salvas. Atenção: mesma chave Pix de ${dup.name}.` : "Colaborador atualizado", dup ? "warning" : "success");
    setEditingEmp(null);
  };
  const askRemoveEmployee = (id) => {
    const emp = empById[id];
    if (!emp) return;
    const mes = currentMonth;
    setConfirm({
      title: `Remover ${emp.name}?`,
      message: `${emp.name} sai da distribuição de ${monthLabel(mes)}${emp.adjustments.length ? ", junto com as ocorrências registradas" : ""}. Os outros meses não são alterados.`,
      confirmLabel: "Remover",
      onConfirm: () => {
        deleteEmployee(emp.id);
        logAudit(`Colaborador removido: ${emp.name}`);
        toast(`${emp.name} removido`, "info", {
          action: {
            label: "Desfazer",
            onClick: () => {
              putEmployee(emp, mes);
              logAudit(`Remoção desfeita: ${emp.name}`, mes);
            },
          },
        });
      },
    });
  };

  // ── Ocorrências ──
  const adjTargetEmp = adjTarget ? empData.find((e) => e.id === adjTarget) || null : null;
  const adjOptions = ADJ_TYPES.filter((a) => !(adjTargetEmp && adjTargetEmp.fixo && !a.special && !a.custom && !a.fromCasa));
  const adjTipo = adjOptions.some((a) => a.key === adjForm.type) ? adjForm.type : (adjOptions[0] || ADJ_TYPES[0]).key;
  const currentAdjType = ADJ_BY_KEY[adjTipo];
  const openAdj = (id) => {
    const emp = empById[id];
    if (!emp) return;
    setAdjForm({ ...EMPTY_ADJ_FORM, type: emp.payMode === "fixo" ? "desconto" : "advertencia" });
    setAdjTarget(id);
  };
  const submitAdj = () => {
    const emp = adjTarget ? empById[adjTarget] : null;
    if (!emp) return;
    const at = currentAdjType;
    if (at.custom && num(adjForm.valor) <= 0) {
      toast("Informe o valor do desconto", "error");
      return;
    }
    if (at.special && num(adjForm.atestadoDays) <= 0) {
      toast("Informe os dias de atestado", "error");
      return;
    }
    const adj = { id: uid(), type: at.key, note: (adjForm.note || "").trim(), atestadoDays: at.special ? num(adjForm.atestadoDays) : 0, valor: at.custom ? num(adjForm.valor) : 0 };
    putEmployee({ ...emp, adjustments: [...emp.adjustments, adj] });
    logAudit(`Ocorrência: ${at.label}${at.custom ? ` ${fmt(adj.valor)}` : ""}${at.special ? ` ${plural(adj.atestadoDays, "dia", "dias")}` : ""} — ${emp.name}${adj.note ? ` (${adj.note})` : ""}`);
    toast(`${at.label} registrada para ${emp.name}`, "success");
    setAdjTarget(null);
  };
  const restoreAdj = (mes, empId, adj, idx) => {
    const node = monthsRef.current?.[mes]?.employees?.[empId];
    if (!node) {
      toast("Não foi possível desfazer: colaborador não encontrado.", "error");
      return;
    }
    const emp = cleanEmp(node);
    if (emp.adjustments.some((a) => a.id === adj.id)) return;
    const lista = [...emp.adjustments];
    lista.splice(Math.min(idx, lista.length), 0, adj);
    putEmployee({ ...emp, adjustments: lista }, mes);
    logAudit(`Remoção desfeita: ${(ADJ_BY_KEY[adj.type] || {}).label || "ocorrência"} — ${emp.name}`, mes);
  };
  const removeAdj = (empId, adj) => {
    const emp = empById[empId];
    if (!emp) return;
    const mes = currentMonth;
    const idx = emp.adjustments.findIndex((a) => a.id === adj.id);
    putEmployee({ ...emp, adjustments: emp.adjustments.filter((a) => a.id !== adj.id) });
    const label = (ADJ_BY_KEY[adj.type] || {}).label || "Ocorrência";
    logAudit(`Ocorrência removida: ${label} — ${emp.name}`);
    toast(`${label} removida de ${emp.name}`, "info", { action: { label: "Desfazer", onClick: () => restoreAdj(mes, empId, adj, idx) } });
  };

  // ── Custos ──
  const openDesconto = () => {
    setNewDesconto({ nome: "", valor: 0, tipo: "fixo" });
    setShowDesconto(true);
  };
  const submitDesconto = () => {
    const nome = (newDesconto.nome || "").trim();
    const valor = num(newDesconto.valor);
    if (!nome || valor <= 0) {
      toast("Preencha a descrição e o valor do custo", "error");
      return;
    }
    const item = { id: uid(), nome, tipo: newDesconto.tipo === "pct" ? "pct" : "fixo", valor: newDesconto.tipo === "pct" ? Math.min(valor, 100) : valor };
    setConfigField("descontos", [...config.descontos, item]);
    logAudit(`Custo adicionado: ${nome} (${item.tipo === "pct" ? fmtPct(item.valor) : fmt(item.valor)})`);
    toast(`Custo "${nome}" adicionado`, "success");
    setShowDesconto(false);
  };
  const removeDesconto = (item) => {
    const mes = currentMonth;
    setConfigField("descontos", config.descontos.filter((d) => d.id !== item.id));
    logAudit(`Custo removido: ${item.nome}`);
    toast(`Custo "${item.nome}" removido`, "info", {
      action: {
        label: "Desfazer",
        onClick: () => {
          const atual = normalizeConfig(monthsRef.current?.[mes]?.config);
          if (atual.descontos.some((d) => d.id === item.id)) return;
          update(ref(db, `${monthPath(mes)}/config`), { descontos: [...atual.descontos, item] }).catch(fail);
          logAudit(`Remoção desfeita: custo ${item.nome}`, mes);
        },
      },
    });
  };

  // ── Funções ──
  const submitRole = () => {
    const name = (newRoleForm.name || "").trim();
    const sector = (newRoleForm.sector || "").trim();
    if (!name || !sector) {
      toast("Preencha o nome e o setor da função", "error");
      return;
    }
    if (roles.some((r) => collator.compare(r.name, name) === 0 && collator.compare(r.sector, sector) === 0)) {
      toast("Essa função já existe nesse setor", "error");
      return;
    }
    const role = { id: uid(), name, sector, points: Math.max(0, Math.round(num(newRoleForm.points))) };
    saveRoles([...roles, role]);
    logAudit(`Função adicionada: ${name} (${sector}) — ${plural(role.points, "ponto", "pontos")}`);
    toast(`Função ${name} adicionada`, "success");
    setNewRoleForm({ name: "", sector: "", points: 10 });
  };
  const setRolePoints = (id, pts) => saveRoles(roles.map((r) => (r.id === id ? { ...r, points: pts } : r)));
  const askRemoveRole = (role) => {
    const usando = employees.filter((e) => e.roleId === role.id);
    if (usando.length) {
      toast(`${role.name} está em uso por ${plural(usando.length, "colaborador", "colaboradores")}. Troque a função deles antes de remover.`, "warning");
      return;
    }
    if (roles.length <= 1) {
      toast("Mantenha pelo menos uma função cadastrada.", "warning");
      return;
    }
    setConfirm({
      title: `Remover a função ${role.name}?`,
      message: `A função deixa de existir em ${monthLabel(currentMonth)}${isLatest ? " e nos próximos meses criados a partir dele" : ""}. Meses anteriores não são alterados.`,
      confirmLabel: "Remover função",
      onConfirm: () => {
        saveRoles(roles.filter((r) => r.id !== role.id));
        logAudit(`Função removida: ${role.name} (${role.sector})`);
        toast(`Função ${role.name} removida`, "info");
      },
    });
  };

  // ── Meses ──
  const openNewMonth = () => {
    const [y, m] = shiftMonth(latestMonth, 1).split("-").map(Number);
    setNewMonth({ y, m });
    setShowNewMonth(true);
  };
  const createNewMonth = (copiarEquipe) => {
    const key = newMonthKey;
    if (!db || !isMonthKey(key)) return;
    if (monthsData && monthsData[key]) {
      setCurrentMonth(key);
      setShowNewMonth(false);
      return;
    }
    const src = sourceMonth && monthsData ? monthsData[sourceMonth] : null;
    const srcConfig = normalizeConfig(src ? src.config || CONFIG_LEGADO : CONFIG_DEFAULT);
    const srcRoles = src && src.roles ? normalizeRoles(src.roles) : rolesTemplate || ROLES_DEFAULT;
    const payload = { config: configToSave({ ...srcConfig, totalTaxa: 0, observacoes: "" }), roles: rolesToObj(srcRoles) };
    let copiados = 0;
    if (copiarEquipe && src) {
      const emps = toArray(src.employees).map(cleanEmp);
      copiados = emps.length;
      if (copiados) payload.employees = Object.fromEntries(emps.map((e) => [e.id, { ...e, adjustments: [], comissaoBase: 0 }]));
    }
    ensuredRef.current.add(key);
    update(ref(db, monthPath(key)), payload).catch(fail);
    setCurrentMonth(key);
    setShowNewMonth(false);
    setTab("dashboard");
    logAudit(`Novo mês criado: ${monthLabel(key)}${copiados ? ` · ${plural(copiados, "colaborador copiado", "colaboradores copiados")} de ${monthLabel(sourceMonth)}` : ""}`, key);
    toast(copiados ? `${monthLabel(key)} criado com ${plural(copiados, "colaborador", "colaboradores")} de ${monthLabel(sourceMonth)}` : `${monthLabel(key)} criado`, "success");
  };
  const anoAtual = new Date().getFullYear();
  const anosExistentes = existingMonths.map((k) => +k.slice(0, 4));
  const anoMin = Math.min(anoAtual - 1, newMonth.y, ...anosExistentes);
  const anoMax = Math.max(anoAtual + 1, newMonth.y, ...anosExistentes);
  const yearOptions = [];
  for (let y = anoMax; y >= anoMin; y -= 1) yearOptions.push({ value: String(y), label: String(y) });

  const openPdf = () => generateReport({ calc, monthLbl: monthLabel(currentMonth) });
  const openCsv = () => exportCsv({ calc, mes: currentMonth });

  // ── Textos e alertas ──
  const tabTitle = (TABS.find((x) => x.id === tab) || TABS[0]).label;
  const temComissao = calc.qtdComissao > 0;
  const modoLabel = calc.divisorMode === "proportional" ? "proporcional" : "fixo";
  const casaSub = calc.deficit > 0 ? "após cobrir o déficit do fundo" : calc.saldoParaCasa > 0 ? "base + retornos + saldo − bônus" : "base + retornos − bônus";
  const saldoSub = calc.deficit > 0 ? "déficit coberto pela Casa" : calc.saldoDestino === "casa" ? "retorna à Casa" : calc.ptsSemDono > 0 ? `${calc.ptsSemDono} pts sem destino` : "fica no fundo";
  const saldoCor = calc.deficit > 0 ? t.red : t.orange;
  const qtdPontos = employees.length - calc.qtdFixos;
  const resumoEquipe =
    employees.length === 0
      ? "Nenhum colaborador cadastrado"
      : [calc.qtdFixos > 0 ? `${qtdPontos} por pontos · ${calc.qtdFixos} com valor fixo` : "Todos por pontos", temComissao ? `${calc.qtdComissao} com comissão` : ""].filter(Boolean).join(" · ");
  const motivosDeficit = [];
  if (calc.ptsExcedentes > 0) motivosDeficit.push(`os colaboradores somam ${calc.somaPontosBase} pts, acima dos ${calc.divisor} configurados`);
  if (calc.fixosExcedemFundo) motivosDeficit.push(`os valores fixos (${fmt(calc.totalFixos)}) superam o fundo (${fmt(calc.pool)})`);

  const alertas = [];
  if (calc.bruto <= 0) {
    alertas.push(
      <Notice key="zero" tone="info" title="Informe o total da premiação deste mês" t={t} action={<Btn size="sm" variant="secondary" t={t} onClick={() => setTab("config")}>Abrir configuração</Btn>}>
        Os valores ficam zerados até o total ser lançado em Configuração.
      </Notice>
    );
  }
  if (calc.deficit > 0) {
    alertas.push(
      <Notice key="deficit" tone="danger" title="O fundo não cobre os pagamentos" t={t}>
        Faltam {fmt(calc.deficit)} no fundo{motivosDeficit.length ? ` — ${motivosDeficit.join(" e ")}` : ""}. A diferença sai da parte da Casa. Revise o total de pontos, os valores fixos ou as ocorrências.
      </Notice>
    );
  }
  if (calc.qtdSemFuncao > 0) {
    alertas.push(
      <Notice key="semfuncao" tone="warning" title={`${plural(calc.qtdSemFuncao, "colaborador sem função", "colaboradores sem função")}`} t={t} action={<Btn size="sm" variant="secondary" t={t} onClick={() => setTab("employees")}>Ver colaboradores</Btn>}>
        Quem recebe por pontos e está sem função válida fica com R$ 0,00. Edite o cadastro e escolha uma função.
      </Notice>
    );
  }
  if (calc.custosExcedem) {
    alertas.push(
      <Notice key="custos-exc" tone="warning" title="Os custos superam o total da premiação" t={t}>
        Custos lançados: {fmt(calc.custosSolicitados)}. Foram limitados a {fmt(calc.custos)} e a premiação líquida ficou zerada.
      </Notice>
    );
  } else if (calc.custos > 0) {
    alertas.push(
      <Notice key="custos" tone="warning" title={`Custos ativos: ${config.descontos.map((d) => d.nome).join(", ")}`} t={t}>
        {fmt(calc.custos)} deduzidos do total antes do cálculo. Base do cálculo: {fmt(calc.liquido)}.
      </Notice>
    );
  }
  if (calc.qtdComissaoSemBase > 0) {
    alertas.push(
      <Notice key="comissao" tone="info" title={`${plural(calc.qtdComissaoSemBase, "comissão sem base informada", "comissões sem base informada")}`} t={t} action={<Btn size="sm" variant="secondary" t={t} onClick={() => setTab("employees")}>Lançar bases</Btn>}>
        Informe a base do mês (ex.: vendas) de cada colaborador com comissão.
      </Notice>
    );
  }

  const ordenadosPorValor = [...empData].sort((a, b) => b.valor - a.valor || byName(a, b));
  const custoPreview = newDesconto.tipo === "pct" ? Math.round((toCents(calc.bruto) * Math.min(num(newDesconto.valor), 100)) / 100) / 100 : num(newDesconto.valor);
  const atestadoDias = num(adjForm.atestadoDays);
  const atestadoPreview = adjTargetEmp ? Math.min(atestadoDias >= 30 ? adjTargetEmp.baseMensal : Math.round(toCents(adjTargetEmp.valorDia) * atestadoDias) / 100, adjTargetEmp.valorFundo) : 0;

  const thFoot = { padding: 12, fontWeight: 700, borderTop: `2px solid ${t.borderStrong}` };

  return (
    <div style={{ minHeight: "100vh", background: t.bg, color: t.text }}>
      <GlobalStyles theme={t} />
      <ToastContainer theme={t} />

      <div className="app-shell">
        {/* ── NAVEGAÇÃO LATERAL ── */}
        <div className="app-nav-wrap" style={{ background: t.nav }}>
          <nav className="app-nav" aria-label="Seções" style={{ background: t.nav, color: t.navText, display: "flex", flexDirection: "column", padding: "20px 14px", borderRight: `1px solid ${t.navBorder}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px", marginBottom: 22 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: "#FFFFFF14", border: "1px solid #FFFFFF22", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 13, color: "#fff" }}>PR</div>
              <div>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 14.5, color: "#fff", lineHeight: 1.1 }}>Premiação</div>
                <div style={{ fontSize: 11, color: t.navText, marginTop: 2 }}>Gestão de distribuição</div>
              </div>
            </div>

            <div className="app-nav-list">
              {TABS.map((tab_) => {
                const active = tab === tab_.id;
                return (
                  <button key={tab_.id} type="button" className="nav-item" aria-current={active ? "page" : undefined} onClick={() => setTab(tab_.id)} style={{ display: "flex", alignItems: "center", gap: 10, background: active ? t.navActiveBg : "transparent", color: active ? t.navActive : t.navText, border: "none", borderRadius: 7, padding: "9px 10px", cursor: "pointer", fontWeight: active ? 600 : 500, fontSize: 13.5, textAlign: "left", whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s", position: "relative" }}>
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
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: online ? "#2DBE8A" : "#F0A050" }} />
                  <span style={{ fontSize: 11.5, color: t.navText }}>{online ? "Sincronizado" : "Offline · salva ao reconectar"}</span>
                </div>
                {daysLeft !== null && daysLeft <= 7 && <div style={{ marginTop: 10, fontSize: 11.5, color: "#F0A050", padding: "0 4px" }}>{daysLeft <= 0 ? "Licença expira hoje" : `Licença expira em ${plural(daysLeft, "dia", "dias")}`}</div>}
              </div>
            </div>
          </nav>
        </div>

        {/* ── CONTEÚDO ── */}
        <div style={{ minWidth: 0 }}>
          <header style={{ background: t.surface, borderBottom: `1px solid ${t.border}`, position: "sticky", top: 0, zIndex: 100 }}>
            <div style={{ padding: "0 28px", display: "flex", alignItems: "center", gap: 14, minHeight: 60, flexWrap: "wrap" }}>
              <h1 style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 16, color: t.text, letterSpacing: -0.2 }}>{tabTitle}</h1>
              <div style={{ display: "flex", alignItems: "center", gap: 6, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 6, padding: "4px 6px 4px 10px" }}>
                <Icon name="calendar" size={14} color={t.muted} />
                <select value={currentMonth} onChange={(e) => setCurrentMonth(e.target.value)} aria-label="Mês de referência" style={{ background: "transparent", border: "none", color: t.text, fontSize: 13, fontWeight: 600, cursor: "pointer", padding: "3px 4px" }}>
                  {availableMonths.map((m) => <option key={m} value={m} style={{ background: t.surface, color: t.text }}>{monthLabel(m)}</option>)}
                </select>
                <button type="button" onClick={openNewMonth} title="Novo mês" aria-label="Criar novo mês" style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 4, width: 26, height: 26, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: t.primary }}><Icon name="plus" size={13} /></button>
              </div>
              <div style={{ flex: 1 }} />
              <div className="topbar-actions">
                {calc.deficit > 0 && <Chip color={t.red}>Fundo com déficit</Chip>}
                {!online && <Chip color={t.orange}>Offline</Chip>}
                {daysLeft !== null && daysLeft <= 7 && <Chip color={t.orange}>{daysLeft <= 0 ? "Licença: expira hoje" : `Licença: ${plural(daysLeft, "dia", "dias")}`}</Chip>}
                <Chip color={t.muted}>{plural(employees.length, "colaborador", "colaboradores")}</Chip>
                <IconBtn onClick={() => setThemeKey(themeKey === "dark" ? "light" : "dark")} icon={themeKey === "dark" ? "sun" : "moon"} t={t} title={themeKey === "dark" ? "Usar tema claro" : "Usar tema escuro"} />
                <IconBtn onClick={() => setShowAudit(true)} icon="log" t={t} title="Registro de atividades" />
                <Btn onClick={() => signOut(auth)} variant="ghost" size="sm" t={t} icon="logout">Sair</Btn>
              </div>
            </div>
          </header>

          <main style={{ maxWidth: 1240, margin: "0 auto", padding: "26px 28px 60px" }} className="fade-in">
            {loading && <div role="status" style={{ textAlign: "center", padding: "80px 0", color: t.muted, fontSize: 13 }}>Carregando dados...</div>}

            {/* ══ VISÃO GERAL ══ */}
            {!loading && tab === "dashboard" && (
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
                    { l: "Total da premiação", v: fmt(calc.bruto), s: calc.custos > 0 ? `líquido ${fmt(calc.liquido)} após custos` : "valor total do mês" },
                    { l: "Fundo dos colaboradores", v: fmt(calc.pool), s: `${fmtPct(calc.distPct)} do total líquido` },
                    { l: "Distribuído", v: fmt(calc.totalPremiacaoPaga), s: `${calc.totalPtsLiq}/${calc.divisor} pts${calc.qtdFixos > 0 ? ` · ${plural(calc.qtdFixos, "fixo", "fixos")}` : ""}` },
                    { l: "Casa recebe", v: fmt(calc.casaFinal), s: casaSub },
                  ].map((x) => (
                    <div key={x.l} className="band-cell" style={{ padding: "18px 22px" }}>
                      <div style={{ fontSize: 10.5, letterSpacing: 0.8, textTransform: "uppercase", color: "#C7D2E1", marginBottom: 8 }}>{x.l}</div>
                      <div className="num" style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 700, letterSpacing: -0.5, lineHeight: 1 }}>{x.v}</div>
                      <div style={{ fontSize: 11.5, color: "#C7D2E1", marginTop: 8 }}>{x.s}</div>
                    </div>
                  ))}
                </div>

                {alertas}

                <div className="stat-grid">
                  <Stat t={t} title="Valor por ponto" value={fmt(calc.vpp)} sub={`÷ ${calc.divisor} pts (${modoLabel})`} />
                  <Stat t={t} title="Retorno à Casa" value={fmt(calc.totalRetorno)} sub="ocorrências, atestados e descontos" color={t.red} />
                  <Stat t={t} title="Bônus pagos pela Casa" value={fmt(calc.totalBonus)} sub="não saem do fundo" color={t.green} />
                  <Stat t={t} title="Saldo do fundo" value={fmt(calc.saldoFundo)} sub={saldoSub} color={saldoCor} />
                  {calc.qtdFixos > 0 && <Stat t={t} title="Valores fixos" value={fmt(calc.totalFixos)} sub={`${plural(calc.qtdFixos, "colaborador", "colaboradores")} com valor fixo`} color={t.purple} />}
                  {temComissao && <Stat t={t} title="Comissões" value={fmt(calc.totalComissoes)} sub="pagas pela Casa · fora do fundo" color={t.accent} />}
                  {temComissao && <Stat t={t} title="Total a pagar" value={fmt(calc.totalAPagar)} sub="premiação + comissões" />}
                </div>

                <div className="grid-2">
                  <Card t={t} title={`Distribuição de ${calc.divisor} pontos`} subtitle="Pontos consumidos pelos colaboradores por pontos.">
                    <div style={{ marginBottom: 14 }}><PointsBar calc={calc} t={t} /></div>
                    <LedgerRow t={t} label="Pontos distribuídos" value={`${calc.totalPtsLiq} pts`} />
                    {calc.totalPtsDescontados > 0 && <LedgerRow t={t} label="Pontos retirados por ocorrências" value={`${calc.totalPtsDescontados} pts`} sub={`${fmt(calc.retPontos)} retornam à Casa`} />}
                    {calc.divisorMode === "fixed" ? <LedgerRow t={t} label="Pontos sem destino" value={`${calc.ptsSemDono} pts`} sub={fmt(calc.valSemDono)} /> : <LedgerRow t={t} label="Pontos sem destino" value="0 pts" sub="modo proporcional: o fundo é dividido entre os cadastrados" />}
                    {calc.ptsExcedentes > 0 && <LedgerRow t={t} label="Pontos acima do configurado" value={`+${calc.ptsExcedentes} pts`} color={t.red} />}
                    {calc.qtdFixos > 0 && <LedgerRow t={t} label="Valores fixos (fora dos pontos)" value={fmt(calc.totalFixos)} color={t.purple} />}
                    <LedgerRow t={t} label="Retorno por ocorrências" value={`+${fmt(calc.retPontos)}`} color={t.red} />
                    <LedgerRow t={t} label="Retorno por atestados" value={`+${fmt(calc.retAtestados)}`} color={t.red} />
                    <LedgerRow t={t} label="Retorno por descontos em R$" value={`+${fmt(calc.retDescontos)}`} color={t.red} />
                    <LedgerRow t={t} label="Total retornado à Casa" value={`+${fmt(calc.totalRetorno)}`} color={t.red} strong />
                  </Card>
                  <Card t={t} title="Maiores valores do mês" subtitle={temComissao ? "Ordenado pelo valor a receber (premiação + comissão)." : "Ordenado pelo valor a receber."}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {(() => {
                        const top = ordenadosPorValor.slice(0, 8);
                        const max = Math.max(...top.map((e) => e.valor), 1);
                        return top.map((e, i) => (
                          <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <div className="num" style={{ width: 20, fontSize: 12, color: t.faint, fontWeight: 600, textAlign: "right" }}>{i + 1}</div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, gap: 8 }}>
                                <span style={{ fontSize: 13, fontWeight: 600, color: t.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.name} <span style={{ color: t.muted, fontWeight: 400 }}>· {e.fixo ? "Fixo" : `${e.ptsLiq} pts`}{e.comissao > 0 ? " + comissão" : ""}</span></span>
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

                <Card t={t} title="Observações do período" subtitle="Aparecem no relatório. Salvas automaticamente.">
                  <NotesField t={t} value={config.observacoes} onSave={(v) => setConfigField("observacoes", v)} placeholder="Ex.: fechamento com dois feriados; conferido com o gerente." />
                </Card>
              </div>
            )}

            {/* ══ COLABORADORES ══ */}
            {!loading && tab === "employees" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: -0.4 }}>{plural(employees.length, "colaborador", "colaboradores")}</div>
                    <div style={{ fontSize: 13, color: t.muted, marginTop: 4 }}>{resumoEquipe}</div>
                  </div>
                  <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <input type="search" className="ts-control" aria-label="Buscar colaborador" value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="Buscar por nome ou função" style={{ background: t.input, border: `1px solid ${t.border}`, borderRadius: 6, padding: "8px 12px", fontSize: 13, color: t.text, outline: "none", minWidth: 220, transition: "border-color 0.15s, box-shadow 0.15s" }} />
                    <Btn onClick={openNewEmp} variant="primary" t={t} icon="plus">Adicionar colaborador</Btn>
                  </div>
                </div>

                {comissaoEmps.length > 0 && (
                  <Card t={t} title="Comissões do mês" subtitle="Lance a base de cada colaborador (ex.: vendas do mês). A comissão é calculada à parte, paga pela Casa, e não altera o fundo da premiação." action={<Chip color={t.accent}>{fmt(calc.totalComissoes)}</Chip>}>
                    <div style={{ overflowX: "auto" }}>
                      <table>
                        <thead>
                          <tr><Th t={t}>Colaborador</Th><Th t={t} align="center">Percentual</Th><Th t={t}>Base do mês</Th><Th t={t} align="right">Comissão</Th></tr>
                        </thead>
                        <tbody>
                          {comissaoEmps.map((e) => (
                            <tr key={e.id}>
                              <Td t={t} strong style={{ whiteSpace: "nowrap" }}>{e.name}<div style={{ fontSize: 11.5, fontWeight: 400, color: t.muted, marginTop: 2 }}>{e.comissaoRef || (e.role ? e.role.name : "Sem função")}</div></Td>
                              <Td t={t} align="center" mono>{fmtPct(e.comissaoPct)}</Td>
                              <Td t={t} style={{ minWidth: 200 }}>
                                <Input type="number" kind="money" prefix="R$" ariaLabel={`Base da comissão de ${e.name}`} value={empById[e.id] ? empById[e.id].comissaoBase : 0} onChange={(v) => empById[e.id] && putEmployee({ ...empById[e.id], comissaoBase: v })} onCommit={logChange(`Base da comissão de ${e.name}`, fmt)} t={t} />
                              </Td>
                              <Td t={t} align="right" mono strong style={{ fontFamily: FONT_DISPLAY }}>{fmt(e.comissao)}</Td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan={3} style={{ ...thFoot, fontWeight: 600 }}>Total de comissões</td>
                            <td className="num" style={{ ...thFoot, textAlign: "right" }}>{fmt(calc.totalComissoes)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </Card>
                )}

                {employees.length === 0 && (
                  <Card t={t} style={{ textAlign: "center", padding: "56px 24px" }}>
                    <div style={{ width: 44, height: 44, borderRadius: 10, background: t.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}><Icon name="users" size={20} color={t.primary} /></div>
                    <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>Nenhum colaborador neste mês</div>
                    <div style={{ fontSize: 13, color: t.muted, marginBottom: 18 }}>Adicione a equipe para calcular a distribuição.</div>
                    <Btn onClick={openNewEmp} variant="primary" t={t} icon="plus">Adicionar colaborador</Btn>
                  </Card>
                )}

                {filteredEmps.map((emp) => {
                  const diff = emp.ptsLiq - emp.ptsBase;
                  const totalDesc = emp.descAtestado + emp.descPersonalizado;
                  return (
                    <Card key={emp.id} t={t} padding={0}>
                      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 20px", flexWrap: "wrap" }}>
                        <div className="num" style={{ width: 46, height: 46, borderRadius: 10, background: emp.fixo ? t.purple + "14" : t.primarySoft, border: `1px solid ${emp.fixo ? t.purple + "33" : t.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: emp.fixo ? t.purple : t.primary, fontSize: emp.fixo ? 11 : 17, flexShrink: 0, fontFamily: FONT_DISPLAY }}>{emp.fixo ? "FIXO" : emp.ptsLiq}</div>
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3, flexWrap: "wrap" }}>
                            <div style={{ fontWeight: 600, fontSize: 15 }}>{emp.name}</div>
                            <PayModeChip emp={emp} t={t} />
                            {!emp.fixo && diff !== 0 && <Chip color={diff < 0 ? t.red : t.green} small>{diff > 0 ? "+" : "−"}{Math.abs(diff)} pts</Chip>}
                            {emp.atdDias > 0 && <Chip color={t.blue} small>{fmtNum(emp.atdDias)}d atestado</Chip>}
                            {emp.descPersonalizado > 0 && <Chip color={t.purple} small>desconto −{fmt(emp.descPersonalizado)}</Chip>}
                            {emp.valorBonus > 0 && <Chip color={t.green} small>bônus +{fmt(emp.valorBonus)}</Chip>}
                            {emp.comissaoAtiva && <Chip color={t.accent} small>comissão {fmtPct(emp.comissaoPct)}</Chip>}
                            {emp.pixRepetido && <Chip color={t.orange} small title="Outro colaborador usa a mesma chave Pix">Pix repetido</Chip>}
                            {!emp.role && <Chip color={t.red} small>Sem função</Chip>}
                          </div>
                          <div style={{ fontSize: 12.5, color: t.muted, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <span>{emp.role ? `${emp.role.name} · ${emp.role.sector}` : "Função removida — edite o cadastro"}</span>
                            <span style={{ color: t.faint }}>·</span>
                            <span>{emp.fixo ? `Fixo ${fmt(emp.valorFixo)}/mês` : `Base ${emp.ptsBase} pts`}</span>
                            <span style={{ color: t.faint }}>·</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: emp.pix ? FONT_MONO : "inherit", fontSize: emp.pix ? 12 : 12.5, color: emp.pix ? t.text : t.faint }}><Icon name="pix" size={12} color={emp.pix ? t.green : t.faint} />{emp.pix || "Pix não informado"}</span>
                          </div>
                        </div>
                        <div style={{ textAlign: "right", marginRight: 6 }}>
                          <div className="num" style={{ fontWeight: 700, fontSize: 20, color: t.text, fontFamily: FONT_DISPLAY, letterSpacing: -0.3 }}>{fmt(emp.valor)}</div>
                          {totalDesc > 0 && <div style={{ fontSize: 11.5, color: t.red }}>−{fmt(totalDesc)} retornam à Casa</div>}
                          {emp.valorBonus > 0 && <div style={{ fontSize: 11.5, color: t.green }}>inclui bônus pago pela Casa</div>}
                          {emp.comissao > 0 && <div style={{ fontSize: 11.5, color: t.accent }}>inclui comissão de {fmt(emp.comissao)}</div>}
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <IconBtn onClick={() => openEditEmp(emp.id)} icon="edit" t={t} title={`Editar ${emp.name}`} />
                          <IconBtn onClick={() => askRemoveEmployee(emp.id)} icon="trash" t={t} title={`Remover ${emp.name}`} color={t.red} />
                        </div>
                      </div>
                      <div style={{ padding: "12px 20px 14px", borderTop: `1px solid ${t.border}`, background: t.bg + "80", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", marginRight: 4 }}>Ocorrências</span>
                        {emp.adjustments.length === 0 && <span style={{ fontSize: 12.5, color: t.faint }}>Nenhuma registrada</span>}
                        {emp.adjustments.map((adj) => {
                          const aType = ADJ_BY_KEY[adj.type];
                          const ef = emp.efeitos[adj.id] || {};
                          const c = aType ? aType.color : t.muted;
                          const inativa = !aType || (!aType.fromCasa && !ef.aplicado);
                          let detalhe;
                          if (!aType) detalhe = "tipo desconhecido";
                          else if (aType.special) detalhe = `${fmtNum(adj.atestadoDays)}d · −${fmt(ef.valor)}`;
                          else if (aType.custom) detalhe = `−${fmt(ef.valor)}${ef.limitado ? ` de ${fmt(adj.valor)}` : ""}`;
                          else if (aType.fromCasa) detalhe = `+${aType.delta} pt · +${fmt(ef.valor)} (Casa)`;
                          else detalhe = ef.aplicado ? `−${Math.abs(ef.pts)} pt · −${fmt(ef.valor)}` : ef.motivo || "não aplicada";
                          return (
                            <span key={adj.id} title={ef.motivo || undefined} style={{ background: c + "12", border: `1px solid ${c}33`, borderRadius: 5, padding: "4px 8px", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, opacity: inativa ? 0.7 : 1 }}>
                              <span style={{ color: c, fontWeight: 600 }}>{aType ? aType.label : adj.type}</span>
                              <span className="num" style={{ color: t.muted }}>{detalhe}</span>
                              {adj.note && <span style={{ color: t.faint }}>· {adj.note}</span>}
                              <button type="button" onClick={() => removeAdj(emp.id, adj)} title="Remover ocorrência" aria-label={`Remover ${aType ? aType.label : "ocorrência"} de ${emp.name}`} style={{ background: "none", border: "none", color: t.muted, cursor: "pointer", display: "inline-flex", padding: 0 }}><Icon name="close" size={12} /></button>
                            </span>
                          );
                        })}
                        <div style={{ flex: 1 }} />
                        <Btn onClick={() => openAdj(emp.id)} variant="ghost" size="sm" t={t} icon="plus">Registrar ocorrência</Btn>
                      </div>
                    </Card>
                  );
                })}
                {employees.length > 0 && filteredEmps.length === 0 && <div style={{ textAlign: "center", color: t.muted, fontSize: 13, padding: 24 }}>Nenhum colaborador encontrado para "{empSearch}".</div>}
              </div>
            )}

            {/* ══ CÁLCULO ══ */}
            {!loading && tab === "calc" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                  <div>
                    <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: t.text, letterSpacing: -0.4 }}>Cálculo — {monthLabel(currentMonth)}</div>
                    <div style={{ fontSize: 13, color: t.muted, marginTop: 4 }}>Memória de cálculo e distribuição individual.</div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Btn onClick={openCsv} variant="secondary" t={t} icon="sheet" title="Planilha para Excel (CSV)">Planilha</Btn>
                    <Btn onClick={openPdf} variant="secondary" t={t} icon="download">Relatório</Btn>
                  </div>
                </div>

                {calc.qtdPixRepetido > 0 && (
                  <Notice tone="warning" title="Chave Pix repetida" t={t}>
                    {listarNomes(empData.filter((e) => e.pixRepetido))} usam a mesma chave Pix. Confira antes de pagar.
                  </Notice>
                )}
                {calc.qtdSemPix > 0 && (
                  <Notice tone="info" title={plural(calc.qtdSemPix, "colaborador sem chave Pix", "colaboradores sem chave Pix")} t={t}>
                    {listarNomes(empData.filter((e) => !e.pix))}.
                  </Notice>
                )}

                <div className="stat-grid">
                  <Stat t={t} title="Total da premiação" value={fmt(calc.bruto)} sub={calc.custos > 0 ? `líquido ${fmt(calc.liquido)}` : monthLabel(currentMonth)} />
                  {calc.custos > 0 && <Stat t={t} title="Custos" value={`−${fmt(calc.custos)}`} color={t.orange} sub={plural(config.descontos.length, "item", "itens")} />}
                  <Stat t={t} title="Casa (base)" value={fmt(calc.casaBase)} sub={fmtPct(calc.casaPct)} />
                  <Stat t={t} title="Fundo dos colaboradores" value={fmt(calc.pool)} sub={fmtPct(calc.distPct)} />
                  <Stat t={t} title="Valor por ponto" value={fmt(calc.vpp)} sub={`÷ ${calc.divisor} pts`} />
                  <Stat t={t} title="Retorno à Casa" value={fmt(calc.totalRetorno)} color={t.red} sub="ocorrências + atestados + descontos" />
                  {temComissao && <Stat t={t} title="Comissões" value={fmt(calc.totalComissoes)} color={t.accent} sub="à parte, pagas pela Casa" />}
                  <Stat t={t} title="Casa recebe (total)" value={fmt(calc.casaFinal)} sub={casaSub} />
                </div>

                <Card t={t} title="Distribuição individual" subtitle="Ordenado pelo valor a receber." action={<Chip color={calc.ptsExcedentes > 0 ? t.red : t.primary}>{calc.totalPtsLiq} / {calc.divisor} pts</Chip>}>
                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead>
                        <tr>
                          <Th t={t}>Colaborador</Th><Th t={t}>Função · Setor</Th><Th t={t} align="center">Pts base</Th><Th t={t} align="center">Pts líq.</Th><Th t={t}>Ocorrências</Th><Th t={t} align="right">Descontos</Th><Th t={t} align="right">Bônus</Th>{temComissao && <Th t={t} align="right">Comissão</Th>}<Th t={t} align="right">A receber</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {ordenadosPorValor.map((emp) => {
                          const diff = emp.ptsLiq - emp.ptsBase;
                          const desc = emp.descAtestado + emp.descPersonalizado;
                          return (
                            <tr key={emp.id} className="row-hover">
                              <Td t={t} strong style={{ whiteSpace: "nowrap" }}>{emp.name}<div style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 400, color: emp.pix ? t.muted : t.faint, marginTop: 2 }}>{emp.pix ? `Pix ${emp.pix}` : "Pix não informado"}</div></Td>
                              <Td t={t} color={t.muted} style={{ fontSize: 12.5 }}>{emp.role ? `${emp.role.name} · ${emp.role.sector}` : "Sem função"}</Td>
                              <Td t={t} align="center" mono color={t.muted}>{emp.fixo ? <Chip color={t.purple} small>Fixo</Chip> : emp.ptsBase}</Td>
                              <Td t={t} align="center" mono>{emp.fixo ? <span style={{ fontSize: 12, color: t.purple }}>{fmt(emp.valorFixo)}</span> : <span style={{ fontWeight: 700, color: diff < 0 ? t.red : diff > 0 ? t.green : t.text }}>{emp.ptsLiq}{diff !== 0 && <span style={{ fontSize: 11, marginLeft: 4, fontWeight: 500 }}>({diff > 0 ? "+" : "−"}{Math.abs(diff)})</span>}</span>}</Td>
                              <Td t={t}>
                                {emp.adjustments.length > 0 ? (
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {emp.adjustments.map((adj) => {
                                      const aType = ADJ_BY_KEY[adj.type];
                                      const ef = emp.efeitos[adj.id] || {};
                                      const label = !aType ? adj.type : aType.custom ? `Desconto ${fmt(ef.valor)}` : aType.special ? `Atestado ${fmtNum(adj.atestadoDays)}d` : aType.label;
                                      return <Chip key={adj.id} color={aType ? aType.color : t.muted} small title={ef.motivo || undefined}>{label}</Chip>;
                                    })}
                                  </div>
                                ) : <Dash t={t} />}
                              </Td>
                              <Td t={t} align="right" mono color={t.red}>{desc > 0 ? `−${fmt(desc)}` : <Dash t={t} />}</Td>
                              <Td t={t} align="right" mono color={t.green}>{emp.valorBonus > 0 ? `+${fmt(emp.valorBonus)}` : <Dash t={t} />}</Td>
                              {temComissao && <Td t={t} align="right" mono color={t.accent}>{emp.comissaoAtiva ? fmt(emp.comissao) : <Dash t={t} />}</Td>}
                              <Td t={t} align="right" mono strong style={{ fontSize: 14.5, fontFamily: FONT_DISPLAY }}>{fmt(emp.valor)}</Td>
                            </tr>
                          );
                        })}
                        {empData.length === 0 && (
                          <tr><td colSpan={temComissao ? 9 : 8} style={{ padding: "22px 10px", textAlign: "center", color: t.muted, fontSize: 13 }}>Nenhum colaborador neste mês.</td></tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={3} style={{ ...thFoot, fontSize: 12.5, color: t.text }}>Totais</td>
                          <td className="num" style={{ ...thFoot, textAlign: "center", whiteSpace: "nowrap" }}>{calc.totalPtsLiq} pts</td>
                          <td style={{ borderTop: `2px solid ${t.borderStrong}` }} />
                          <td className="num" style={{ ...thFoot, color: t.red, textAlign: "right" }}>−{fmt(calc.retAtestados + calc.retDescontos)}</td>
                          <td className="num" style={{ ...thFoot, color: t.green, textAlign: "right" }}>{calc.totalBonus > 0 ? `+${fmt(calc.totalBonus)}` : "—"}</td>
                          {temComissao && <td className="num" style={{ ...thFoot, color: t.accent, textAlign: "right" }}>{fmt(calc.totalComissoes)}</td>}
                          <td className="num" style={{ ...thFoot, textAlign: "right", fontSize: 15, fontFamily: FONT_DISPLAY }}>{fmt(calc.totalAPagar)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </Card>

                <Card t={t} title="Memória de cálculo" subtitle="Todos os valores são calculados em centavos e conferidos no final.">
                  <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: "14px 18px", fontFamily: FONT_MONO, fontSize: 12.5, color: t.muted, lineHeight: 2.1, overflowX: "auto" }}>
                    {calc.custos > 0 && <div>Custos = <span style={{ color: t.red }}>{fmt(calc.custos)}</span>{calc.custosExcedem ? " (limitados ao total)" : ""} → Premiação líquida = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(calc.liquido)}</span></div>}
                    <div>Fundo = {fmt(calc.liquido)} × {fmtPct(calc.distPct)} = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(calc.pool)}</span></div>
                    <div>Casa (base) = {fmt(calc.liquido)} − {fmt(calc.pool)} = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(calc.casaBase)}</span></div>
                    {calc.qtdFixos > 0 && <div>Fundo para pontos = {fmt(calc.pool)} − {fmt(calc.totalFixos)} fixos = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(calc.poolPontos)}</span></div>}
                    <div>Valor por ponto = {fmt(calc.poolPontos)} ÷ {calc.divisor} pts = <span style={{ color: t.text, fontWeight: 600 }}>{fmt(calc.vpp)}</span>{calc.residuo > 0 ? ` (arredondado para baixo ao centavo; sobra de ${fmt(calc.residuo)} no saldo)` : ""}</div>
                    <div>Retorno à Casa = {fmt(calc.retPontos)} ocorrências + {fmt(calc.retAtestados)} atestados + {fmt(calc.retDescontos)} descontos = <span style={{ color: t.red, fontWeight: 600 }}>{fmt(calc.totalRetorno)}</span></div>
                    <div>Bônus = pagos pela Casa ({fmt(calc.totalBonus)}) → não afetam o fundo</div>
                    <div>Saldo do fundo = {fmt(calc.pool)} − {fmt(calc.totalPagoFundo)} pago − {fmt(calc.totalRetorno)} retornos = <span style={{ color: saldoCor, fontWeight: 600 }}>{fmt(calc.saldoFundo)}</span>{calc.deficit > 0 ? " → déficit coberto pela Casa" : calc.saldoDestino === "casa" ? " → incluído na Casa" : " → aguarda decisão"}</div>
                    <div>Casa = {fmt(calc.casaBase)} + {fmt(calc.totalRetorno)}{calc.saldoParaCasa > 0 ? ` + ${fmt(calc.saldoParaCasa)} saldo` : ""} − {fmt(calc.totalBonus)}{calc.deficit > 0 ? ` − ${fmt(calc.deficit)} déficit` : ""} = <span style={{ color: t.text, fontWeight: 700 }}>{fmt(calc.casaFinal)}</span></div>
                    {temComissao && <div>Comissões = Σ base × percentual = <span style={{ color: t.accent, fontWeight: 600 }}>{fmt(calc.totalComissoes)}</span> → pagas pela Casa, fora da premiação</div>}
                    {temComissao && <div>Total a pagar = {fmt(calc.totalPremiacaoPaga)} premiação + {fmt(calc.totalComissoes)} comissões = <span style={{ color: t.text, fontWeight: 700 }}>{fmt(calc.totalAPagar)}</span></div>}
                    <div style={{ color: calc.integro ? t.green : t.red, fontWeight: 600 }}>{calc.integro ? `Conferência do fundo: ${fmt(calc.totalPagoFundo)} + ${fmt(calc.totalRetorno)} + ${fmt(calc.saldoFundo)} = ${fmt(calc.pool)} ✓` : `Divergência detectada: fundo ${fmt(calc.pool)} × conferido ${fmt(calc.conferenciaFundo)}`}</div>
                    <div style={{ color: calc.integro ? t.green : t.red, fontWeight: 600 }}>Conferência geral: Casa {fmt(calc.casaFinal)} + colaboradores {fmt(calc.totalPremiacaoPaga)}{calc.saldoRetido > 0 ? ` + saldo retido ${fmt(calc.saldoRetido)}` : ""} = {fmt(calc.conferenciaGeral)}{calc.integro ? " ✓" : ` (esperado ${fmt(calc.liquido)})`}</div>
                  </div>
                </Card>
              </div>
            )}

            {/* ══ SALDO E RETORNOS ══ */}
            {!loading && tab === "saldo" && (() => {
              const ocorrenciasPts = empData.filter((e) => e.ptsDescPuni > 0);
              const persEmp = empData.filter((e) => e.descPersonalizadoBruto > 0);
              const atdEmp = empData.filter((e) => e.atdDias > 0);
              const bonusEmp = empData.filter((e) => e.valorBonus > 0);
              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                  <Notice tone={calc.integro ? "success" : "danger"} title={calc.integro ? "Balanço do fundo fechado" : "Divergência detectada"} t={t}>
                    Pago {fmt(calc.totalPagoFundo)} + retorno {fmt(calc.totalRetorno)} + saldo {fmt(calc.saldoFundo)} = {fmt(calc.conferenciaFundo)} {calc.integro ? `(fundo ${fmt(calc.pool)})` : `≠ fundo ${fmt(calc.pool)}`}
                  </Notice>

                  <div className="stat-grid">
                    <Stat t={t} title="Pago aos colaboradores" value={fmt(calc.totalPremiacaoPaga)} sub="premiação, inclui bônus da Casa" color={t.green} />
                    <Stat t={t} title="Retorno — ocorrências" value={fmt(calc.retPontos)} sub={`${calc.totalPtsDescontados} pts × ${fmt(calc.vpp)}`} color={t.red} />
                    <Stat t={t} title="Retorno — atestados" value={fmt(calc.retAtestados)} sub="proporcional por dia" color={t.red} />
                    <Stat t={t} title="Retorno — descontos em R$" value={fmt(calc.retDescontos)} sub={plural(persEmp.length, "colaborador", "colaboradores")} color={t.red} />
                    <Stat t={t} title="Saldo do fundo" value={fmt(calc.saldoFundo)} sub={calc.deficit > 0 ? "déficit coberto pela Casa" : calc.saldoDestino === "casa" ? "retorna à Casa" : "gestor decide"} color={saldoCor} />
                    <Stat t={t} title="Casa recebe (total)" value={fmt(calc.casaFinal)} sub={casaSub} />
                    {temComissao && <Stat t={t} title="Comissões" value={fmt(calc.totalComissoes)} sub="à parte, fora do balanço do fundo" color={t.accent} />}
                  </div>

                  {calc.custos > 0 && (
                    <Card t={t} title="Custos deduzidos do total" subtitle={`Base do cálculo após custos: ${fmt(calc.liquido)}`}>
                      {calc.custosLista.map((d) => <LedgerRow key={d.id} t={t} label={d.nome} sub={d.tipo === "pct" ? `${fmtPct(d.valor)} de ${fmt(calc.bruto)}` : "Valor fixo"} value={`−${fmt(d.valorCalc)}`} color={t.red} />)}
                      <LedgerRow t={t} label={calc.custosExcedem ? "Total de custos (limitado ao total da premiação)" : "Total de custos"} value={`−${fmt(calc.custos)}`} color={t.red} strong />
                    </Card>
                  )}

                  <Card t={t} title={`Destinação dos ${calc.divisor} pontos`}>
                    <div style={{ marginBottom: 14 }}><PointsBar calc={calc} t={t} height={22} labels /></div>
                    <div className="stat-grid">
                      {[
                        { label: "Pago pelo fundo", v: fmt(calc.totalPagoFundo), color: t.green, note: `exclui ${fmt(calc.totalBonus)} de bônus (Casa)` },
                        { label: "Retorno à Casa", v: fmt(calc.totalRetorno), color: t.red, note: "ocorrências, atestados e descontos" },
                        { label: "Saldo do fundo", v: fmt(calc.saldoFundo), color: saldoCor, note: calc.deficit > 0 ? "déficit coberto pela Casa" : calc.saldoDestino === "casa" ? "retorna à Casa" : "gestor decide" },
                        { label: "Total conferido", v: fmt(calc.conferenciaFundo), color: calc.integro ? t.green : t.red, note: `deve ser ${fmt(calc.pool)}` },
                      ].map((x) => (
                        <div key={x.label} style={{ padding: "10px 12px", background: t.bg, borderRadius: 8, border: `1px solid ${t.border}` }}>
                          <div style={{ fontSize: 11, color: t.muted, marginBottom: 3 }}>{x.label}</div>
                          <div className="num" style={{ fontWeight: 700, color: x.color, fontSize: 16, fontFamily: FONT_DISPLAY }}>{x.v}</div>
                          <div style={{ fontSize: 11, color: t.faint, marginTop: 2 }}>{x.note}</div>
                        </div>
                      ))}
                    </div>
                    {calc.residuo > 0 && <div style={{ fontSize: 12, color: t.faint, marginTop: 12 }}>O saldo inclui {fmt(calc.residuo)} de arredondamento: o valor do ponto é arredondado para baixo ao centavo para nunca distribuir mais que o fundo.</div>}
                  </Card>

                  {comissaoEmps.length > 0 && (
                    <Card t={t} title="Comissões" subtitle="Calculadas à parte (base × percentual) e pagas pela Casa. Não entram no balanço do fundo.">
                      <div style={{ overflowX: "auto" }}>
                        <table>
                          <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Referência</Th><Th t={t} align="right">Base</Th><Th t={t} align="center">Percentual</Th><Th t={t} align="right">Comissão</Th></tr></thead>
                          <tbody>
                            {comissaoEmps.map((emp) => (
                              <tr key={emp.id} className="row-hover">
                                <Td t={t} strong>{emp.name}</Td>
                                <Td t={t} color={t.muted}>{emp.comissaoRef || <Dash t={t} />}</Td>
                                <Td t={t} align="right" mono>{fmt(emp.comissaoBase)}</Td>
                                <Td t={t} align="center" mono>{fmtPct(emp.comissaoPct)}</Td>
                                <Td t={t} align="right" mono strong color={t.accent}>{fmt(emp.comissao)}</Td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot><tr><td colSpan={4} style={{ ...thFoot, fontWeight: 600 }}>Total pago pela Casa</td><td className="num" style={{ ...thFoot, color: t.accent, textAlign: "right" }}>{fmt(calc.totalComissoes)}</td></tr></tfoot>
                        </table>
                      </div>
                    </Card>
                  )}

                  {bonusEmp.length > 0 && (
                    <Card t={t} title="Bônus pagos pela Casa" subtitle="Não saem do fundo dos colaboradores.">
                      <div style={{ overflowX: "auto" }}>
                        <table>
                          <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Função</Th><Th t={t} align="center">Bônus</Th><Th t={t} align="right">Valor ao colaborador</Th><Th t={t} align="right">Custo à Casa</Th></tr></thead>
                          <tbody>
                            {bonusEmp.map((emp) => (
                              <tr key={emp.id} className="row-hover">
                                <Td t={t} strong>{emp.name}</Td><Td t={t} color={t.muted}>{emp.role ? emp.role.name : "Sem função"}</Td>
                                <Td t={t} align="center"><Chip color={t.green} small>+{emp.ptsBonusCasa} pt</Chip></Td>
                                <Td t={t} align="right" mono color={t.green} strong>+{fmt(emp.valorBonus)}</Td>
                                <Td t={t} align="right" mono color={t.red} strong>−{fmt(emp.valorBonus)}</Td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot><tr><td colSpan={4} style={{ ...thFoot, fontWeight: 600 }}>Total pago pela Casa</td><td className="num" style={{ ...thFoot, color: t.red, textAlign: "right" }}>−{fmt(calc.totalBonus)}</td></tr></tfoot>
                        </table>
                      </div>
                    </Card>
                  )}

                  {atdEmp.length > 0 && (
                    <Card t={t} title="Atestados — desconto proporcional" subtitle="Valor por dia = base mensal ÷ 30 (mês comercial). O desconto retorna à Casa.">
                      <div style={{ overflowX: "auto" }}>
                        <table>
                          <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Base</Th><Th t={t} align="right">Valor por dia</Th><Th t={t} align="center">Dias</Th><Th t={t} align="right">Retorna à Casa</Th></tr></thead>
                          <tbody>
                            {atdEmp.map((emp) => (
                              <tr key={emp.id} className="row-hover">
                                <Td t={t} strong>{emp.name}</Td>
                                <Td t={t} color={t.muted}>{emp.fixo ? `Fixo ${fmt(emp.valorFixo)}` : `${emp.ptsBase} pts · ${fmt(emp.baseMensal)}`}</Td>
                                <Td t={t} align="right" mono>{fmt(emp.valorDia)}</Td>
                                <Td t={t} align="center" mono>{fmtNum(emp.atdDias)}</Td>
                                <Td t={t} align="right" mono color={t.red} strong>+{fmt(emp.descAtestado)}{emp.descAtestadoPretendido > emp.descAtestado + 0.001 && <div style={{ fontSize: 11, color: t.orange, fontWeight: 500 }}>limitado ao valor a receber</div>}</Td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot><tr><td colSpan={4} style={{ ...thFoot, fontWeight: 600 }}>Total</td><td className="num" style={{ ...thFoot, color: t.red, textAlign: "right" }}>+{fmt(calc.retAtestados)}</td></tr></tfoot>
                        </table>
                      </div>
                    </Card>
                  )}

                  {persEmp.length > 0 && (
                    <Card t={t} title="Descontos em R$ (personalizados)" subtitle="Valores lançados manualmente por colaborador. Retornam à Casa.">
                      <div style={{ overflowX: "auto" }}>
                        <table>
                          <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Função</Th><Th t={t}>Lançamentos</Th><Th t={t} align="right">Retorna à Casa</Th></tr></thead>
                          <tbody>
                            {persEmp.map((emp) => (
                              <tr key={emp.id} className="row-hover">
                                <Td t={t} strong>{emp.name}</Td><Td t={t} color={t.muted}>{emp.role ? emp.role.name : "Sem função"}</Td>
                                <Td t={t}>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {emp.adjustments.filter((a) => a.type === "desconto").map((a) => <Chip key={a.id} color={t.purple} small>{fmt(a.valor)}{a.note ? ` · ${a.note}` : ""}</Chip>)}
                                  </div>
                                  {emp.descPersonalizadoBruto > emp.descPersonalizado + 0.001 && <div style={{ fontSize: 11, color: t.orange, marginTop: 4 }}>Limitado ao valor a receber ({fmt(emp.descPersonalizadoBruto)} lançados)</div>}
                                </Td>
                                <Td t={t} align="right" mono color={t.red} strong>+{fmt(emp.descPersonalizado)}</Td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot><tr><td colSpan={3} style={{ ...thFoot, fontWeight: 600 }}>Total</td><td className="num" style={{ ...thFoot, color: t.red, textAlign: "right" }}>+{fmt(calc.retDescontos)}</td></tr></tfoot>
                        </table>
                      </div>
                    </Card>
                  )}

                  {ocorrenciasPts.length > 0 && (
                    <Card t={t} title="Ocorrências em pontos" subtitle="Advertências e suspensões. O valor dos pontos retirados retorna à Casa.">
                      <div style={{ overflowX: "auto" }}>
                        <table>
                          <thead><tr><Th t={t}>Colaborador</Th><Th t={t}>Função</Th><Th t={t}>Ocorrências</Th><Th t={t} align="center">Pts retirados</Th><Th t={t} align="right">Retorna à Casa</Th></tr></thead>
                          <tbody>
                            {ocorrenciasPts.map((emp) => (
                              <tr key={emp.id} className="row-hover">
                                <Td t={t} strong>{emp.name}</Td><Td t={t} color={t.muted}>{emp.role ? emp.role.name : "Sem função"}</Td>
                                <Td t={t}>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {emp.adjustments.filter((a) => { const at = ADJ_BY_KEY[a.type]; return at && !at.special && !at.custom && !at.fromCasa; }).map((a) => {
                                      const at = ADJ_BY_KEY[a.type];
                                      const ef = emp.efeitos[a.id] || {};
                                      return <Chip key={a.id} color={at.color} small title={ef.motivo || undefined}>{at.label} {ef.aplicado ? `−${Math.abs(ef.pts)} pt` : "· sem efeito"}</Chip>;
                                    })}
                                  </div>
                                </Td>
                                <Td t={t} align="center" mono color={t.red} strong>−{emp.ptsDescPuni} pts</Td>
                                <Td t={t} align="right" mono color={t.red} strong>+{fmt(emp.ptsDescPuni * calc.vpp)}</Td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot><tr><td colSpan={3} style={{ ...thFoot, fontWeight: 600 }}>Total</td><td className="num" style={{ ...thFoot, color: t.red, textAlign: "center" }}>−{calc.totalPtsDescontados} pts</td><td className="num" style={{ ...thFoot, color: t.red, textAlign: "right" }}>+{fmt(calc.retPontos)}</td></tr></tfoot>
                        </table>
                      </div>
                    </Card>
                  )}
                </div>
              );
            })()}

            {/* ══ CONFIGURAÇÃO ══ */}
            {!loading && tab === "config" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <Card t={t} title="Parâmetros financeiros" subtitle={`Valores de ${monthLabel(currentMonth)}. Alterações são salvas automaticamente.`}>
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                    <Input label="Total da premiação" type="number" kind="money" value={config.totalTaxa} onChange={(v) => setConfigField("totalTaxa", v)} onCommit={logChange("Total da premiação", fmt)} prefix="R$" t={t} />
                    <Input label="Retenção da Casa" type="number" kind="percent" max={100} value={config.casaPct} onChange={(v) => setConfigField("casaPct", v)} onCommit={logChange("Retenção da Casa", fmtPct)} suffix="%" t={t} />
                    <Input label="Total de pontos do período" type="number" kind="int" min={1} value={config.totalPontos} onChange={(v) => setConfigField("totalPontos", v)} onCommit={logChange("Total de pontos", (v) => `${v} pts`)} disabled={config.divisorMode === "proportional"} hint={config.divisorMode === "proportional" ? "Não é usado no modo proporcional." : undefined} t={t} />
                  </div>
                  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 16 }}>
                    <Select label="Modo de valor por ponto" value={config.divisorMode} onChange={(v) => { setConfigField("divisorMode", v); logAudit(`Modo de valor por ponto: ${v === "proportional" ? "proporcional" : "fixo"}`); }} t={t}
                      options={[{ value: "fixed", label: `Fixo — fundo ÷ ${config.totalPontos} pts configurados` }, { value: "proportional", label: "Proporcional — fundo (menos fixos) ÷ pts dos cadastrados" }]}
                      hint="Valores fixos mensais são descontados do fundo antes de calcular o valor do ponto, em qualquer modo." />
                    <Select label="Destino do saldo do fundo" value={config.saldoDestino} onChange={(v) => { setConfigField("saldoDestino", v); logAudit(`Destino do saldo: ${v === "casa" ? "retorna à Casa" : "fica no fundo"}`); }} t={t}
                      options={[{ value: "fundo", label: "Fica no fundo — gestor decide" }, { value: "casa", label: "Retorna à Casa automaticamente" }]} />
                  </div>

                  <div style={{ marginTop: 20, background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: "6px 18px" }}>
                    <LedgerRow t={t} label="Casa (base)" sub={`${fmtPct(calc.casaPct)} do total líquido`} value={fmt(calc.casaBase)} />
                    <LedgerRow t={t} label="Fundo dos colaboradores" sub={`${fmtPct(calc.distPct)} do total líquido`} value={fmt(calc.pool)} />
                    {calc.qtdFixos > 0 && <LedgerRow t={t} label="Valores fixos mensais" sub={plural(calc.qtdFixos, "colaborador", "colaboradores")} value={fmt(calc.totalFixos)} color={t.purple} />}
                    <LedgerRow t={t} label="Valor por ponto" sub={`÷ ${calc.divisor} pts (${modoLabel})`} value={fmt(calc.vpp)} />
                    <LedgerRow t={t} label="Retorno à Casa" sub="ocorrências, atestados e descontos" value={`+${fmt(calc.totalRetorno)}`} color={t.red} />
                    <LedgerRow t={t} label="Bônus pagos pela Casa" sub="saem da Casa diretamente" value={`−${fmt(calc.totalBonus)}`} color={t.green} />
                    {calc.deficit > 0 && <LedgerRow t={t} label="Déficit do fundo" sub="coberto pela parte da Casa" value={`−${fmt(calc.deficit)}`} color={t.red} />}
                    <LedgerRow t={t} label="Casa recebe (total)" value={fmt(calc.casaFinal)} strong />
                  </div>
                </Card>

                <Card t={t} title="Custos deduzidos do total" subtitle="Valores abatidos da premiação antes do cálculo. A distribuição e a retenção da Casa incidem sobre o valor líquido."
                  action={<Btn onClick={openDesconto} variant="secondary" size="sm" t={t} icon="plus">Adicionar custo</Btn>}>
                  {config.descontos.length === 0 ? (
                    <div style={{ textAlign: "center", padding: "22px 0", color: t.muted, fontSize: 13, background: t.bg, borderRadius: 8, border: `1px dashed ${t.border}` }}>Nenhum custo configurado neste mês.</div>
                  ) : (
                    <div>
                      {calc.custosLista.map((d) => (
                        <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{d.nome}</div>
                            <div style={{ fontSize: 12, color: t.muted }}>{d.tipo === "pct" ? `${fmtPct(d.valor)} de ${fmt(calc.bruto)}` : "Valor fixo"}</div>
                          </div>
                          <div className="num" style={{ fontWeight: 700, color: t.red, fontFamily: FONT_DISPLAY, fontSize: 15 }}>−{fmt(d.valorCalc)}</div>
                          <IconBtn onClick={() => removeDesconto(d)} icon="trash" t={t} title={`Remover custo ${d.nome}`} color={t.red} size={28} />
                        </div>
                      ))}
                      <LedgerRow t={t} label={calc.custosExcedem ? "Total de custos (limitado ao total)" : "Total de custos"} value={`−${fmt(calc.custos)}`} color={t.red} strong />
                      <LedgerRow t={t} label="Premiação líquida (base do cálculo)" value={fmt(calc.liquido)} strong />
                    </div>
                  )}
                </Card>

                <Card t={t} title="Funções e pontuação" subtitle={`A pontuação é registrada em cada mês: alterar aqui vale para ${monthLabel(currentMonth)}${isLatest ? " e para os próximos meses criados a partir dele" : ""}. Meses anteriores não mudam. Use 0 ponto para quem recebe só comissão.`}
                  action={<Btn onClick={submitRole} variant="secondary" size="sm" t={t} icon="plus">Adicionar função</Btn>}>
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitRole();
                    }}
                    style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}
                  >
                    <Input label="Nome da função" value={newRoleForm.name} onChange={(v) => setNewRoleForm({ ...newRoleForm, name: v })} t={t} placeholder="Ex.: Garçom" maxLength={50} />
                    <Input label="Setor" value={newRoleForm.sector} onChange={(v) => setNewRoleForm({ ...newRoleForm, sector: v })} t={t} placeholder="Ex.: Salão" list="lista-setores" maxLength={40} />
                    <Input label="Pontos base" type="number" kind="int" min={0} value={newRoleForm.points} onChange={(v) => setNewRoleForm({ ...newRoleForm, points: v })} t={t} />
                    <datalist id="lista-setores">{sectors.map((s) => <option key={s} value={s} />)}</datalist>
                    <button type="submit" className="sr-only" tabIndex={-1}>Adicionar função</button>
                  </form>
                  {sectors.map((sector) => (
                    <div key={sector} style={{ marginBottom: 18 }}>
                      <div style={{ fontSize: 11, color: t.muted, fontWeight: 600, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 8 }}>{sector}</div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 8 }}>
                        {roles.filter((r) => r.sector === sector).map((r) => (
                          <div key={r.id} style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: "9px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                            <div className="num" style={{ width: 34, height: 34, borderRadius: 7, background: t.surface, border: `1px solid ${t.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: t.primary, fontSize: 14, flexShrink: 0, fontFamily: FONT_DISPLAY }}>{r.points}</div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3 }}>{r.name}</div>
                              <div className="num" style={{ fontSize: 11.5, color: t.muted }}>{fmt(r.points * calc.vpp)}/mês</div>
                            </div>
                            <NumericControl kind="int" min={0} value={r.points} onChange={(v) => setRolePoints(r.id, v)} onCommit={logChange(`Pontuação de ${r.name}`, (v) => plural(v, "ponto", "pontos"))} ariaLabel={`Pontos de ${r.name}`}
                              style={{ width: 52, background: t.input, border: `1px solid ${t.border}`, borderRadius: 5, color: t.text, padding: "5px 6px", fontSize: 12.5, textAlign: "center", outline: "none", transition: "border-color 0.15s, box-shadow 0.15s" }} />
                            <button type="button" onClick={() => askRemoveRole(r)} title="Remover função" aria-label={`Remover a função ${r.name}`} style={{ background: "none", border: "none", color: t.muted, cursor: "pointer", display: "inline-flex" }}><Icon name="close" size={14} /></button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </Card>

                <Card t={t} title="Regras de cálculo" subtitle="Aplicadas ao registrar uma ocorrência ou comissão no colaborador.">
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
                    {ADJ_TYPES.map((a) => (
                      <div key={a.key} style={{ background: t.bg, border: `1px solid ${t.border}`, borderLeft: `3px solid ${a.color}`, borderRadius: 8, padding: "10px 14px" }}>
                        <div style={{ fontWeight: 600, fontSize: 13, color: t.text, marginBottom: 3 }}>{a.label}</div>
                        <div style={{ fontSize: 12, color: t.muted, lineHeight: 1.5 }}>
                          {a.special ? "Desconto proporcional por dia (base ÷ 30), retorna à Casa. Vale para pontos e fixo."
                            : a.custom ? "Valor livre em R$, limitado à premiação do colaborador. Retorna à Casa."
                            : a.fromCasa ? `+${a.delta} ponto pago pela Casa (não sai do fundo).`
                            : `${a.delta} ponto(s) — o valor retorna à Casa. Só para colaboradores por pontos.`}
                        </div>
                      </div>
                    ))}
                    <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderLeft: `3px solid ${t.accent}`, borderRadius: 8, padding: "10px 14px" }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: t.text, marginBottom: 3 }}>Comissão</div>
                      <div style={{ fontSize: 12, color: t.muted, lineHeight: 1.5 }}>Base do mês × percentual, no cadastro do colaborador. Calculada à parte, paga pela Casa; não altera o fundo nem o valor do ponto.</div>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* ══ HISTÓRICO ══ */}
            {!loading && tab === "historico" && <HistoricoTab data={historyData} t={t} />}
          </main>
        </div>
      </div>

      {/* ══ MODAIS ══ */}

      <Modal open={showNewMonth} onClose={() => setShowNewMonth(false)} title="Criar novo mês" subtitle="Cada mês tem sua própria configuração, funções e equipe." t={t}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Select label="Mês" value={String(newMonth.m)} onChange={(v) => setNewMonth({ ...newMonth, m: +v })} t={t} options={MONTH_NAMES.map((n, i) => ({ value: String(i + 1), label: n }))} />
            <Select label="Ano" value={String(newMonth.y)} onChange={(v) => setNewMonth({ ...newMonth, y: +v })} t={t} options={yearOptions} />
          </div>
          {monthsData && monthsData[newMonthKey] ? (
            <>
              <Notice tone="warning" t={t}>{monthLabel(newMonthKey)} já existe.</Notice>
              <Btn onClick={() => { setCurrentMonth(newMonthKey); setShowNewMonth(false); }} variant="primary" fullWidth t={t}>Ir para o mês</Btn>
            </>
          ) : (
            <div style={{ background: t.bg, border: `1px solid ${t.border}`, borderRadius: 8, padding: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: t.text, marginBottom: 6 }}>{sourceMonth ? `Copiar a equipe de ${monthLabel(sourceMonth)}?` : "Primeiro mês da conta"}</div>
              <div style={{ fontSize: 12.5, color: t.muted, marginBottom: 14, lineHeight: 1.55 }}>
                {sourceMonth ? (
                  <>Os colaboradores vêm com chave Pix, forma de pagamento e percentual de comissão — sem ocorrências e com a base de comissão zerada. Funções, retenção da Casa, pontos e custos de <strong style={{ color: t.text }}>{monthLabel(sourceMonth)}</strong> são mantidos; o total da premiação começa em zero.</>
                ) : (
                  "O mês começa com as funções padrão e sem colaboradores."
                )}
              </div>
              <div style={{ display: "flex", gap: 10 }} className="stack-mobile">
                {sourceMonth && <Btn onClick={() => createNewMonth(true)} variant="primary" fullWidth t={t} icon="copy">Copiar equipe e criar</Btn>}
                <Btn onClick={() => createNewMonth(false)} variant={sourceMonth ? "secondary" : "primary"} fullWidth t={t}>{sourceMonth ? "Criar sem equipe" : "Criar mês"}</Btn>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal open={showDesconto} onClose={() => setShowDesconto(false)} title="Adicionar custo" subtitle="Deduzido do total da premiação antes do cálculo." t={t} onSubmit={submitDesconto}>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Input label="Descrição" value={newDesconto.nome} onChange={(v) => setNewDesconto({ ...newDesconto, nome: v })} placeholder="Ex.: taxa de cartão, insumos" t={t} maxLength={60} />
          <Segmented label="Tipo" value={newDesconto.tipo} onChange={(v) => setNewDesconto({ ...newDesconto, tipo: v })} t={t} options={[{ value: "fixo", label: "Valor em R$" }, { value: "pct", label: "% do total" }]} />
          <Input label={newDesconto.tipo === "pct" ? "Percentual" : "Valor"} type="number" kind={newDesconto.tipo === "pct" ? "percent" : "money"} max={newDesconto.tipo === "pct" ? 100 : undefined} value={newDesconto.valor} onChange={(v) => setNewDesconto({ ...newDesconto, valor: v })} suffix={newDesconto.tipo === "pct" ? "%" : undefined} prefix={newDesconto.tipo === "pct" ? undefined : "R$"} t={t} />
          {num(newDesconto.valor) > 0 && (
            <Notice tone="neutral" t={t}>
              Custo calculado: <strong>{fmt(custoPreview)}</strong>. A premiação líquida ficará em <strong>{fmt(Math.max(0, calc.bruto - calc.custosSolicitados - custoPreview))}</strong>.
            </Notice>
          )}
          <Btn type="submit" variant="primary" fullWidth t={t}>Adicionar custo</Btn>
        </div>
      </Modal>

      {/* Formulário de colaborador (novo e edição compartilham a mesma estrutura) */}
      {[
        { key: "novo", open: showNewEmp, form: newEmpForm, setForm: setNewEmpForm, onClose: () => setShowNewEmp(false), title: "Adicionar colaborador", submit: submitNewEmp, submitLabel: "Adicionar colaborador" },
        { key: "editar", open: !!editingEmp, form: editingEmp || EMPTY_EMP_FORM, setForm: setEditingEmp, onClose: () => setEditingEmp(null), title: "Editar colaborador", submit: submitEditEmp, submitLabel: "Salvar alterações" },
      ].map((m) => {
        const f = m.form;
        const setF = (patch) => m.setForm({ ...f, ...patch });
        const roleSel = funcaoDoForm(f.roleId);
        const pontosFuncao = (roles.find((r) => r.id === roleSel) || {}).points || 0;
        const previewComissao = Math.round((toCents(f.comissaoBase) * num(f.comissaoPct)) / 100) / 100;
        const fixo = (f.payMode || "pontos") === "fixo";
        return (
          <Modal key={m.key} open={m.open} onClose={m.onClose} title={m.title} subtitle="Dados usados no cálculo e no relatório de pagamento." t={t} width={540} onSubmit={m.submit}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <Input label="Nome completo" value={f.name} onChange={(v) => setF({ name: v })} placeholder="Nome do colaborador" t={t} maxLength={80} autoComplete="off" />
              <Select label="Função" value={roleSel} onChange={(v) => setF({ roleId: v })} t={t} options={roles.map((r) => ({ value: r.id, label: `${r.name} (${r.points} pts) — ${r.sector}` }))} />
              <Input label="Chave Pix" value={f.pix} onChange={(v) => setF({ pix: v })} placeholder="CPF, e-mail, telefone ou chave aleatória" t={t} monospace hint="Aparece no relatório de pagamento. Opcional." maxLength={80} autoComplete="off" />
              <Segmented label="Forma de pagamento" value={fixo ? "fixo" : "pontos"} onChange={(v) => setF({ payMode: v })} t={t} options={PAY_MODES} />
              {fixo ? (
                <>
                  <Input label="Valor fixo mensal" type="number" kind="money" value={f.valorFixo} onChange={(v) => setF({ valorFixo: v })} prefix="R$" t={t} />
                  <Notice tone="info" t={t}>Recebe este valor do fundo, sem consumir pontos. Advertências e suspensões em pontos não se aplicam; use “Desconto em R$” quando necessário. Atestado e bônus continuam valendo.</Notice>
                </>
              ) : (
                <Notice tone="neutral" t={t}>Recebe os pontos da função ({pontosFuncao} pts) × valor por ponto ({fmt(calc.vpp)}) = {fmt(pontosFuncao * calc.vpp)} no mês.</Notice>
              )}
              <Segmented label="Comissão" value={f.comissaoAtiva ? "sim" : "nao"} onChange={(v) => setF({ comissaoAtiva: v === "sim" })} t={t} options={[{ value: "nao", label: "Sem comissão" }, { value: "sim", label: "Com comissão" }]} />
              {f.comissaoAtiva && (
                <>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <Input label="Percentual" type="number" kind="percent" max={100} value={f.comissaoPct} onChange={(v) => setF({ comissaoPct: v })} suffix="%" t={t} />
                    <Input label="Base do mês" type="number" kind="money" value={f.comissaoBase} onChange={(v) => setF({ comissaoBase: v })} prefix="R$" t={t} />
                  </div>
                  <Input label="Referência da base (opcional)" value={f.comissaoRef} onChange={(v) => setF({ comissaoRef: v })} placeholder="Ex.: vendas próprias no PDV, eventos fechados" t={t} maxLength={60} autoComplete="off" />
                  <Notice tone="info" t={t}>
                    Comissão de <strong>{fmt(previewComissao)}</strong> ({fmt(f.comissaoBase)} × {fmtPct(f.comissaoPct)}). É calculada à parte e paga pela Casa: não altera o fundo nem o valor do ponto. Ao copiar a equipe para um novo mês, o percentual é mantido e a base volta a zero.
                  </Notice>
                </>
              )}
              <Btn type="submit" variant="primary" fullWidth t={t}>{m.submitLabel}</Btn>
            </div>
          </Modal>
        );
      })}

      <Modal open={!!adjTargetEmp} onClose={() => setAdjTarget(null)} title="Registrar ocorrência" subtitle={adjTargetEmp ? `${adjTargetEmp.name} · ${adjTargetEmp.fixo ? "valor fixo mensal" : `${adjTargetEmp.ptsBase} pts base`}` : ""} t={t} onSubmit={submitAdj}>
        {adjTargetEmp && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <Select label="Tipo de ocorrência" value={adjTipo} onChange={(v) => setAdjForm({ ...adjForm, type: v })} t={t}
              options={adjOptions.map((a) => ({ value: a.key, label: `${a.label}${a.fromCasa ? " (pago pela Casa)" : a.custom ? " (valor livre)" : a.special ? " (por dia)" : ` (${a.delta} pt)`}` }))} />
            {currentAdjType.fromCasa && <Notice tone="success" t={t}>Bônus pago pela Casa: +{currentAdjType.delta} ponto ({fmt(currentAdjType.delta * calc.vpp)}). Não afeta o fundo nem o valor por ponto dos demais.</Notice>}
            {currentAdjType.special && (
              <Input label="Dias de atestado" type="number" kind="decimal" max={30} value={adjForm.atestadoDays} onChange={(v) => setAdjForm({ ...adjForm, atestadoDays: v })} t={t}
                hint={`Valor por dia: ${fmt(adjTargetEmp.valorDia)} (base ÷ 30). Desconto estimado: ${fmt(atestadoPreview)}, que retorna à Casa.`} />
            )}
            {currentAdjType.custom && (
              <>
                <Input label="Valor do desconto" type="number" kind="money" value={adjForm.valor} onChange={(v) => setAdjForm({ ...adjForm, valor: v })} prefix="R$" t={t}
                  hint={`Premiação atual pelo fundo: ${fmt(adjTargetEmp.valorFundo)}. O desconto é limitado a esse valor e retorna à Casa.`} />
                {num(adjForm.valor) > adjTargetEmp.valorFundo && <Notice tone="warning" t={t}>O valor supera a premiação do colaborador pelo fundo; será aplicado apenas até {fmt(adjTargetEmp.valorFundo)}.</Notice>}
              </>
            )}
            {!currentAdjType.special && !currentAdjType.custom && !currentAdjType.fromCasa && (
              <Notice tone="neutral" t={t}>Retira {plural(Math.abs(currentAdjType.delta), "ponto", "pontos")} ({fmt(Math.abs(currentAdjType.delta) * calc.vpp)}). O valor retorna à Casa.</Notice>
            )}
            <Input label={currentAdjType.custom ? "Motivo" : "Observação (opcional)"} value={adjForm.note} onChange={(v) => setAdjForm({ ...adjForm, note: v })} placeholder={currentAdjType.custom ? "Ex.: adiantamento, uniforme, quebra de caixa" : "Motivo ou detalhe"} t={t} maxLength={120} />
            <Btn type="submit" variant="primary" fullWidth t={t}>Confirmar ocorrência</Btn>
          </div>
        )}
      </Modal>

      <Modal open={showAudit} onClose={() => setShowAudit(false)} title="Registro de atividades" subtitle="Últimas 50 ações desta conta." t={t} width={580}>
        <div style={{ maxHeight: 420, overflowY: "auto" }}>
          {auditLog.length === 0 && <div style={{ color: t.muted, textAlign: "center", padding: "24px 0", fontSize: 13 }}>Nenhuma ação registrada.</div>}
          {auditLog.map((log) => (
            <div key={log.id} style={{ padding: "10px 0", borderBottom: `1px solid ${t.border}` }}>
              <div style={{ fontSize: 13, color: t.text }}>{log.action}</div>
              <div style={{ fontSize: 11.5, color: t.faint, marginTop: 2 }}>{[log.user, log.time, isMonthKey(log.mes) ? `ref. ${monthLabel(log.mes)}` : ""].filter(Boolean).join(" · ")}</div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm ? confirm.title : ""}
        t={t}
        width={440}
        onSubmit={() => {
          const c = confirm;
          setConfirm(null);
          if (c) c.onConfirm();
        }}
      >
        <div style={{ fontSize: 13.5, color: t.muted, lineHeight: 1.6, marginBottom: 20 }}>{confirm ? confirm.message : ""}</div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }} className="stack-mobile">
          <Btn variant="secondary" t={t} onClick={() => setConfirm(null)}>Cancelar</Btn>
          <Btn type="submit" variant="danger" t={t}>{confirm ? confirm.confirmLabel : "Confirmar"}</Btn>
        </div>
      </Modal>
    </div>
  );
}

// ═══════════════════════════════════════════════════════
//  HISTÓRICO
// ═══════════════════════════════════════════════════════
function HistoricoTab({ data, t }) {
  const meses = data.map((d) => d.m); // do mais recente para o mais antigo
  const chave = meses.join(",");
  // Comparativo padrão: mês anterior (base) → mês mais recente
  const [compareA, setCompareA] = useState(meses[1] || meses[0] || "");
  const [compareB, setCompareB] = useState(meses[0] || "");
  useEffect(() => {
    const lista = chave ? chave.split(",") : [];
    setCompareA((a) => (lista.includes(a) ? a : lista[1] || lista[0] || ""));
    setCompareB((b) => (lista.includes(b) ? b : lista[0] || ""));
  }, [chave]);

  if (!data.length) {
    return (
      <Card t={t} style={{ textAlign: "center", padding: "56px 24px" }}>
        <div style={{ width: 44, height: 44, borderRadius: 10, background: t.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}><Icon name="history" size={20} color={t.primary} /></div>
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>Nenhum mês registrado ainda</div>
        <div style={{ fontSize: 13, color: t.muted }}>Os meses aparecem aqui assim que tiverem dados lançados.</div>
      </Card>
    );
  }

  const porMes = Object.fromEntries(data.map((d) => [d.m, d]));
  const maxValor = Math.max(...data.map((d) => d.calc.totalPremiacaoPaga), 1);
  const temCustos = data.some((d) => d.calc.custos > 0);
  const temComissao = data.some((d) => d.calc.totalComissoes > 0);
  const opcoes = meses.map((m) => ({ value: m, label: monthLabel(m) }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card t={t} title="Resumo por mês" subtitle="Cada mês é calculado com as funções e a pontuação registradas nele.">
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <Th t={t}>Mês</Th><Th t={t} align="center">Colab.</Th><Th t={t} align="right">Total da premiação</Th>
                {temCustos && <><Th t={t} align="right">Custos</Th><Th t={t} align="right">Premiação líquida</Th></>}
                <Th t={t} align="right">Fundo</Th><Th t={t} align="right">Distribuído</Th>
                {temComissao && <Th t={t} align="right">Comissões</Th>}
                <Th t={t} align="right">Casa recebe</Th><Th t={t}><span className="sr-only">Relatório</span></Th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.m} className="row-hover">
                  <Td t={t} strong>{monthLabel(d.m)}</Td>
                  <Td t={t} align="center" mono>{d.emps.length}</Td>
                  <Td t={t} align="right" mono color={t.muted}>{fmt(d.calc.bruto)}</Td>
                  {temCustos && <Td t={t} align="right" mono color={t.orange}>{d.calc.custos > 0 ? `−${fmt(d.calc.custos)}` : <Dash t={t} />}</Td>}
                  {temCustos && <Td t={t} align="right" mono>{fmt(d.calc.liquido)}</Td>}
                  <Td t={t} align="right" mono>{fmt(d.calc.pool)}</Td>
                  <Td t={t} align="right" mono strong style={{ fontFamily: FONT_DISPLAY, fontSize: 14 }}>{fmt(d.calc.totalPremiacaoPaga)}</Td>
                  {temComissao && <Td t={t} align="right" mono color={t.accent}>{d.calc.totalComissoes > 0 ? fmt(d.calc.totalComissoes) : <Dash t={t} />}</Td>}
                  <Td t={t} align="right" mono>{fmt(d.calc.casaFinal)}</Td>
                  <Td t={t} align="right"><Btn size="sm" variant="ghost" t={t} icon="download" onClick={() => generateReport({ calc: d.calc, monthLbl: monthLabel(d.m) })}>Relatório</Btn></Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {data.length >= 2 && (
        <Card t={t} title="Evolução do valor distribuído" subtitle="Premiação paga aos colaboradores, incluindo bônus.">
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 150, padding: "0 4px" }}>
            {[...data].reverse().map((d) => {
              const v = d.calc.totalPremiacaoPaga;
              const h = Math.max(6, (v / maxValor) * 110);
              return (
                <div key={d.m} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <div className="num" style={{ fontSize: 10.5, color: t.text, fontWeight: 600, textAlign: "center", whiteSpace: "nowrap" }}>{fmt(v)}</div>
                  <div title={`${monthLabel(d.m)}: ${fmt(v)}`} style={{ width: "100%", maxWidth: 56, background: t.primary, borderRadius: "4px 4px 0 0", height: h, transition: "height 0.5s cubic-bezier(0.16,1,0.3,1)" }} />
                  <div style={{ fontSize: 10.5, color: t.muted, textAlign: "center", lineHeight: 1.3 }}>{monthLabel(d.m).split(" ")[0].slice(0, 3)}<br />{d.m.split("-")[0]}</div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {data.length >= 2 && (
        <Card t={t} title="Comparativo entre meses" subtitle="Variação do mês base para o mês comparado.">
          <div style={{ display: "flex", gap: 14, marginBottom: 18, flexWrap: "wrap" }}>
            <Select label="Mês base" value={compareA} onChange={setCompareA} t={t} options={opcoes} />
            <Select label="Comparar com" value={compareB} onChange={setCompareB} t={t} options={opcoes} />
          </div>
          {compareA === compareB && <Notice tone="neutral" t={t}>Escolha dois meses diferentes para comparar.</Notice>}
          {porMes[compareA] && porMes[compareB] && compareA !== compareB && (() => {
            const a = porMes[compareA];
            const b = porMes[compareB];
            const inteiro = (v) => fmtNum(v, "int");
            const metrics = [
              { label: "Total da premiação", va: a.calc.bruto, vb: b.calc.bruto, f: fmt },
              ...(temCustos
                ? [
                    { label: "Custos", va: a.calc.custos, vb: b.calc.custos, f: fmt, inverso: true },
                    { label: "Premiação líquida", va: a.calc.liquido, vb: b.calc.liquido, f: fmt },
                  ]
                : []),
              { label: "Fundo", va: a.calc.pool, vb: b.calc.pool, f: fmt },
              { label: "Colaboradores", va: a.emps.length, vb: b.emps.length, f: inteiro },
              { label: "Pontos usados", va: a.calc.totalPtsLiq, vb: b.calc.totalPtsLiq, f: (v) => `${inteiro(v)} pts` },
              { label: "Valor distribuído", va: a.calc.totalPremiacaoPaga, vb: b.calc.totalPremiacaoPaga, f: fmt },
              { label: "Casa recebe", va: a.calc.casaFinal, vb: b.calc.casaFinal, f: fmt },
              { label: "Valor por ponto", va: a.calc.vpp, vb: b.calc.vpp, f: fmt },
              { label: "Bônus pela Casa", va: a.calc.totalBonus, vb: b.calc.totalBonus, f: fmt },
              { label: "Valores fixos", va: a.calc.totalFixos, vb: b.calc.totalFixos, f: fmt },
              ...(temComissao ? [{ label: "Comissões", va: a.calc.totalComissoes, vb: b.calc.totalComissoes, f: fmt }] : []),
            ];
            return (
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead><tr><Th t={t}>Indicador</Th><Th t={t} align="right">{monthLabel(compareA)}</Th><Th t={t} align="right">{monthLabel(compareB)}</Th><Th t={t} align="right">Variação</Th></tr></thead>
                  <tbody>
                    {metrics.map((m) => {
                      const diff = Math.round((m.vb - m.va) * 100) / 100;
                      const subiu = diff > 0;
                      const cor = diff === 0 ? t.muted : subiu !== !!m.inverso ? t.green : t.red;
                      const pct = m.va ? ` (${PCT.format(Math.abs(diff / m.va) * 100)}%)` : " (novo)";
                      return (
                        <tr key={m.label} className="row-hover">
                          <Td t={t} strong>{m.label}</Td>
                          <Td t={t} align="right" mono color={t.muted}>{m.f(m.va)}</Td>
                          <Td t={t} align="right" mono strong>{m.f(m.vb)}</Td>
                          <Td t={t} align="right" mono color={cor} strong>{diff === 0 ? "—" : `${subiu ? "+" : "−"}${m.f(Math.abs(diff))}${pct}`}</Td>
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
