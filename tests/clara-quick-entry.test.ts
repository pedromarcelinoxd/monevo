import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseAmount,
  parseQuickEntry,
  parseSpendUntil,
} from "../src/lib/clara-quick-entry";
import type { FinanceData } from "../src/lib/types";

const category = (id: string, name: string) => ({
  id,
  name,
  color: "#22c55e",
  imageSlug: null,
  sortOrder: 0,
  taxonomyKey: null,
});

const data = {
  mode: "demo",
  transactions: [],
  categories: [
    category("c1", "Alimentação"),
    category("c2", "Restaurantes"),
    category("c3", "Compras"),
    category("c4", "Transporte"),
    category("c5", "Freelance"),
    category("c6", "Sem categoria"),
  ],
  categoryRules: [],
  accounts: [],
  investments: [],
  goals: [],
  connections: [],
  recurrings: [],
  plan: {
    monthlyLimit: 0,
    fixedCost: 0,
    monthlySavings: 0,
    expectedSalary: 0,
    expectedFreelance: 0,
  },
  plans: {},
  pluggyConfigured: false,
  updatedAt: "2026-01-01T00:00:00.000Z",
} as unknown as FinanceData;

const TODAY = "2026-12-14"; // segunda-feira

test("lê valores em vários formatos", () => {
  assert.equal(parseAmount("20 reais")?.cents, 2000);
  assert.equal(parseAmount("r$ 1.200,50")?.cents, 120050);
  assert.equal(parseAmount("12,90")?.cents, 1290);
  assert.equal(parseAmount("2 mil")?.cents, 200000);
  assert.equal(parseAmount("dia 12 paguei 35")?.cents, 3500);
});

test("gastei 20 reais no mercado vira saída em Alimentação hoje", () => {
  const entry = parseQuickEntry("Clara, gastei 20 reais no mercado", data, TODAY);
  assert.ok(entry);
  assert.equal(entry.kind, "expense");
  assert.equal(entry.amount, 2000);
  assert.equal(entry.description, "Mercado");
  assert.equal(entry.category, "Alimentação");
  assert.equal(entry.date, TODAY);
  assert.equal(entry.status, "paid");
  assert.equal(entry.cash, false);
});

test("entende ontem, dinheiro e acentos", () => {
  const entry = parseQuickEntry("ontem paguei 35,90 de almoço em dinheiro", data, TODAY);
  assert.ok(entry);
  assert.equal(entry.amount, 3590);
  assert.equal(entry.description, "Almoço");
  assert.equal(entry.category, "Restaurantes");
  assert.equal(entry.date, "2026-12-13");
  assert.equal(entry.cash, true);
});

test("recebi 500 de freela vira entrada", () => {
  const entry = parseQuickEntry("recebi 500 de freela", data, TODAY);
  assert.ok(entry);
  assert.equal(entry.kind, "income");
  assert.equal(entry.amount, 50000);
  assert.equal(entry.category, "Freelance");
  assert.equal(entry.description, "Freela");
});

test("comprei um tênis de 300 no shopping", () => {
  const entry = parseQuickEntry("comprei um tênis de 300 no shopping", data, TODAY);
  assert.ok(entry);
  assert.equal(entry.amount, 30000);
  assert.equal(entry.category, "Compras");
  assert.equal(entry.description, "Tênis no shopping");
});

test("perguntas não viram lançamento", () => {
  assert.equal(parseQuickEntry("quanto gastei no mercado?", data, TODAY), null);
  assert.equal(parseQuickEntry("gastei muito esse mês", data, TODAY), null);
  assert.equal(parseQuickEntry("qual foi meu maior gasto", data, TODAY), null);
});

test("quanto posso gastar no sábado no shopping", () => {
  const target = parseSpendUntil(
    "Clara quantos posso gastar no sabado no shopping",
    TODAY,
  );
  assert.ok(target);
  assert.equal(target.date, "2026-12-19");
  assert.equal(target.place, "shopping");
  assert.equal(parseSpendUntil("quanto posso gastar até amanhã?", TODAY)?.date, "2026-12-15");
  assert.equal(parseSpendUntil("posso gastar quanto até dia 20?", TODAY)?.date, "2026-12-20");
  assert.equal(parseSpendUntil("posso gastar quanto hoje?", TODAY), null);
});
