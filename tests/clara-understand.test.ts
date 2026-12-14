import assert from "node:assert/strict";
import { test } from "node:test";
import {
  affordReply,
  billsReply,
  carryOverDate,
  compareReply,
  earnedReply,
  fixMessage,
  lastEntryReply,
  parsePeriod,
  spentReply,
} from "../src/lib/clara-understand";
import { parseBalanceOn, parseQuickEntry, parseSpendUntil } from "../src/lib/clara-quick-entry";
import type { FinanceData } from "../src/lib/types";

const TODAY = "2026-12-14"; // segunda-feira

const tx = (
  id: string,
  description: string,
  amount: number,
  date: string,
  category: string,
  kind: "income" | "expense" = "expense",
  status: "paid" | "pending" = "paid",
) => ({
  id,
  description,
  amount,
  kind,
  date,
  status,
  category,
  accountId: null,
  source: "manual",
  currency: "BRL",
  installmentNumber: null,
  installmentTotal: null,
});

const category = (name: string) => ({
  id: name,
  name,
  color: "#22c55e",
  imageSlug: null,
  sortOrder: 0,
  taxonomyKey: null,
});

const data = {
  mode: "demo",
  transactions: [
    tx("1", "Mercado Extra", 8000, "2026-12-13", "Alimentação"),
    tx("2", "iFood", 4500, "2026-12-10", "Restaurantes"),
    tx("3", "Uber", 2500, "2026-12-08", "Transporte"),
    tx("4", "Uber", 3000, "2026-12-13", "Transporte"),
    tx("5", "Salário", 450000, "2026-12-05", "Salário", "income"),
    tx("6", "Mercado Extra", 10000, "2026-11-10", "Alimentação"),
    tx("7", "Freela site", 80000, "2026-11-20", "Freelance", "income"),
    tx("8", "Luz", 15000, "2026-12-16", "Contas da casa", "expense", "pending"),
    tx("9", "Internet", 10000, "2026-12-22", "Contas da casa", "expense", "pending"),
    tx("10", "Água", 6000, "2026-12-01", "Contas da casa", "expense", "pending"),
  ],
  categories: ["Alimentação", "Restaurantes", "Transporte", "Salário", "Freelance", "Contas da casa", "Compras", "Sem categoria"].map(category),
  categoryRules: [],
  accounts: [],
  investments: [],
  goals: [],
  connections: [],
  recurrings: [],
  plan: { monthlyLimit: 0, fixedCost: 0, monthlySavings: 0, expectedSalary: 0, expectedFreelance: 0 },
  plans: {},
  pluggyConfigured: false,
  updatedAt: "2026-01-01T00:00:00.000Z",
} as unknown as FinanceData;

test("corrige abreviações e erros de digitação", () => {
  assert.equal(fixMessage("qto vc acha q sobra hj"), "quanto você acha que sobra hoje");
  assert.equal(fixMessage("qual o sadlo no dia 18"), "qual o saldo no dia 18");
  assert.equal(fixMessage("qaunto posso gastar sabado"), "quanto posso gastar sábado");
  assert.equal(fixMessage("gastei 20 conto no posto"), "gastei 20 reais no posto");
  assert.equal(fixMessage("qnt gastei com mercdo"), "quanto gastei com mercado");
});

test("entende períodos soltos na frase", () => {
  assert.deepEqual(parsePeriod("ontem", TODAY), { from: "2026-12-13", to: "2026-12-13", label: "ontem" });
  assert.equal(parsePeriod("semana passada", TODAY)?.from, "2026-12-07");
  assert.equal(parsePeriod("semana passada", TODAY)?.to, "2026-12-13");
  assert.equal(parsePeriod("essa semana", TODAY)?.from, "2026-12-14");
  assert.equal(parsePeriod("ultimos 7 dias", TODAY)?.from, "2026-12-08");
  assert.equal(parsePeriod("em novembro", TODAY)?.from, "2026-11-01");
  assert.equal(parsePeriod("mes passado", TODAY)?.to, "2026-11-30");
  assert.equal(parsePeriod("no sabado", TODAY)?.from, "2026-12-12");
});

test("quanto gastei: categoria, loja e período", () => {
  assert.match(spentReply("quanto gastei com mercado esse mês?", data, TODAY)!, /R\$\s80,00/);
  assert.match(spentReply("quanto gastei de uber?", data, TODAY)!, /R\$\s55,00.*2 lançamentos/);
  assert.match(spentReply("quanto gastei ontem", data, TODAY)!, /^Ontem você gastou R\$\s110,00/);
  assert.match(spentReply("gastos da semana passada", data, TODAY)!, /R\$\s180,00, em 4/);
  assert.match(spentReply("quanto gastei com alimentação em novembro?", data, TODAY)!, /R\$\s100,00/);
  assert.match(spentReply("quanto gastei com compras ontem", data, TODAY)!, /^Não achei gastos com Compras ontem/);
  assert.equal(spentReply("onde gastei mais?", data, TODAY), null);
});

test("quanto recebi", () => {
  assert.match(earnedReply("quanto recebi esse mês?", data, TODAY)!, /R\$\s4\.500,00/);
  assert.match(earnedReply("quanto entrou de freela em novembro", data, TODAY)!, /R\$\s800,00/);
});

test("o que vence", () => {
  assert.match(billsReply("o que vence essa semana?", data, TODAY)!, /^Nesta semana vence 1 conta.*Luz/);
  assert.match(billsReply("o que vence essa semana?", data, TODAY)!, /atrasadas/);
  assert.match(billsReply("tenho conta pra pagar amanhã?", data, TODAY)!, /^Nada pra pagar amanhã/);
  assert.match(billsReply("contas até o dia 22", data, TODAY)!, /2 contas.*R\$\s250,00/);
  assert.match(billsReply("o que vence semana que vem", data, TODAY)!, /Internet/);
});

test("dá pra comprar?", () => {
  // Sem limite definido: decide só pelo saldo depois das contas.
  assert.match(affordReply("posso comprar um tênis de 30?", data, TODAY)!, /^Dá sim/);
  assert.match(affordReply("posso comprar um tênis de 300?", data, TODAY)!, /^Dá, mas passa do limite/);
  assert.match(affordReply("dá pra gastar 50 mil no sábado?", data, TODAY)!, /^Melhor não/);
  assert.equal(affordReply("posso gastar quanto hoje?", data, TODAY), null);
});

test("último gasto e comparação com o mês passado", () => {
  assert.match(lastEntryReply("qual foi meu último gasto?", data, TODAY)!, /Uber|Mercado Extra/);
  assert.match(lastEntryReply("qual a última entrada?", data, TODAY)!, /Salário/);
  assert.match(compareReply("gastei mais que mês passado?", data, TODAY)!, /neste mês.*novembro/);
});

test("saldo, quanto cabe e lançamento continuam com as variações", () => {
  assert.equal(parseBalanceOn(fixMessage("qto vou ter no dia 18?"), TODAY)?.date, "2026-12-18");
  assert.equal(parseSpendUntil(fixMessage("qnt posso gastar ate sabado"), TODAY)?.date, "2026-12-19");
  assert.equal(parseQuickEntry(fixMessage("gastei 20 conto no mercado"), data, TODAY)?.amount, 2000);
});

test("\"e no dia 25?\" troca só a data da pergunta anterior", () => {
  assert.equal(
    carryOverDate("e no dia 25?", ["qual o saldo eu vou ter no dia 18"]),
    "qual o saldo eu vou ter e no dia 25".replace("ter e no", "ter no"),
  );
  assert.equal(carryOverDate("e o aluguel?", ["qual o saldo no dia 18"]), null);
});
