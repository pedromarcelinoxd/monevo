import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { db, getData } from "../src/lib/db";
import { categoryFallback, listCategoryRules } from "../src/lib/category-rules";
import { POST, PATCH, DELETE } from "../src/app/api/manage/[resource]/route";
import { GET } from "../src/app/api/data/route";
import {
  cardInvoiceAmount,
  shiftMonth,
  isCnpjIncome,
  netWorth,
  spendingPace,
  summarize,
} from "../src/lib/analytics";
import {
  formatMoneyInput,
  localDate,
  maskMoneyInput,
  parseMoney,
} from "../src/lib/format";
import {
  categorizeTransaction,
  cleanTransactionDescription,
} from "../src/lib/categorize";
import { syncAll, transactionKind } from "../src/lib/pluggy";

fs.mkdirSync("work", { recursive: true });
const directory = fs.mkdtempSync(
  path.join(process.cwd(), "work", "finance-tests-"),
);
process.env.DATABASE_PATH = path.join(directory, "test.sqlite");
const database = db();
after(() => {
  database.close();
});
function req(
  method: string,
  resource: string,
  body: unknown,
  mode = "personal",
  origin = "http://localhost:3013",
) {
  return new NextRequest(
    `http://localhost:3013/api/manage/${resource}?mode=${mode}`,
    {
      method,
      headers: {
        host: "localhost:3013",
        origin,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
}
const ctx = (resource: string) => ({ params: Promise.resolve({ resource }) });
const transaction = {
  description: "Mercado teste",
  amount: 12345,
  kind: "expense",
  date: "2026-11-10",
  status: "paid",
  category: "Alimentação",
  accountId: null,
};

test("banco cria demonstração isolada dos dados pessoais", () => {
  const demo = getData("demo");
  assert.ok(demo.transactions.length > 0);
  assert.equal(
    demo.transactions.some((row) => row.category === "Moradia"),
    false,
  );
  assert.equal(
    demo.categories.some((row) => row.name === "Moradia"),
    false,
  );
  assert.equal(
    demo.transactions
      .filter(
        (row) =>
          row.category === "Contas da casa" &&
          row.date.startsWith(localDate().slice(0, 7)),
      )
      .reduce((total, row) => total + row.amount, 0),
    130000,
  );
  assert.equal(demo.investments.length, 7);
  assert.equal(
    demo.investments.reduce((total, row) => total + row.balance, 0),
    15_000_000,
  );
  assert.ok(demo.recurrings.some((row) => row.type === "fixed"));
  assert.ok(demo.recurrings.some((row) => row.type === "installment"));
  assert.equal(getData("personal").transactions.length, 0);
  assert.equal("groups" in getData("personal"), false);
  assert.ok(
    getData("personal").categories.some((row) => row.name === "Educação"),
  );
  assert.equal(database.pragma("journal_mode", { simple: true }), "wal");
});
test("cartão Sicredi fictício tem faturas passadas, atuais e futuras isoladas", () => {
  const demo = getData("demo");
  const month = localDate().slice(0, 7);
  const card = demo.accounts.find((row) => row.id === "demo-credit-sicredi");
  assert.equal(card?.institution, "Sicredi");
  assert.equal(card?.type, "CREDIT");
  for (let offset = -2; offset <= 5; offset++) {
    const key = shiftMonth(month, offset);
    const rows: import("../src/lib/types").Transaction[] =
      demo.transactions.filter(
        (row) => row.accountId === card?.id && row.date.startsWith(key),
      );
    assert.equal(rows.length, 3);
    assert.ok(cardInvoiceAmount(demo, card!.id, key) > 0);
    const notebook = rows.find((row) =>
      row.description.includes("Notebook"),
    );
    assert.equal(notebook?.installmentNumber, offset + 3);
    assert.equal(notebook?.installmentTotal, 8);
  }
  assert.equal(cardInvoiceAmount(demo, card!.id, month), 36500);
  assert.equal(
    getData("personal").transactions.some((row) => row.accountId === card?.id),
    false,
  );
});

test("Ultravioleta fictício tem compras e parcelas nos oito meses de faturas", () => {
  const demo = getData("demo");
  const month = localDate().slice(0, 7);
  for (let offset = -2; offset <= 5; offset++) {
    const key = shiftMonth(month, offset);
    const rows = demo.transactions.filter(
      (row) => row.accountId === "demo-credit" && row.date.startsWith(key),
    );
    assert.equal(rows.length, 4);
    assert.ok(cardInvoiceAmount(demo, "demo-credit", key) > 0);
    assert.equal(rows.filter((row) => row.installmentTotal === 10).length, 2);
    assert.ok(
      rows.every((row) => row.status === (offset < 0 ? "paid" : "pending")),
    );
  }
  assert.equal(cardInvoiceAmount(demo, "demo-credit", month), 46590);
  assert.equal(
    demo.transactions.some(
      (row) => row.id === "demo-iphone" || row.id === "demo-sofa",
    ),
    false,
  );
});

test("categorias podem ser criadas, renomeadas e excluídas", async () => {
  const created = await POST(
    req("POST", "categories", {
      name: "Cursos",
      color: "#6366F1",
      imageSlug: null,
    }),
    ctx("categories"),
  );
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.ok(
    getData("personal").categories.some((row) => row.name === "Cursos"),
  );
  const renamed = await PATCH(
    req("PATCH", "categories", {
      id,
      name: "Cursos online",
      color: "#4F46E5",
      imageSlug: null,
    }),
    ctx("categories"),
  );
  assert.equal(renamed.status, 200);
  assert.ok(
    getData("personal").categories.some((row) => row.name === "Cursos online"),
  );
  const removed = await DELETE(
    req("DELETE", "categories", { id }),
    ctx("categories"),
  );
  assert.equal(removed.status, 200);
  assert.ok(
    !getData("personal").categories.some((row) => row.name === "Cursos online"),
  );
});
test("valores brasileiros mantêm centavos e aceitam milhar com ponto", () => {
  assert.equal(parseMoney("1234,56"), 123456);
  assert.equal(parseMoney("0,01"), 1);
  assert.equal(parseMoney("0.29"), 29);
  assert.equal(parseMoney("1.234,56"), 123456);
  assert.equal(parseMoney("1.000.000"), 100000000);
  assert.equal(parseMoney("1.000.000,00"), 100000000);
  assert.ok(Number.isNaN(parseMoney("-20")));
  assert.equal(formatMoneyInput(123456), "1.234,56");
  assert.equal(formatMoneyInput(100000000), "1.000.000,00");
  assert.equal(maskMoneyInput("1500"), "1.500");
  assert.equal(maskMoneyInput("1500,5"), "1.500,5");
  assert.equal(maskMoneyInput("1000000,00"), "1.000.000,00");
  assert.equal(maskMoneyInput("1.234,56"), "1.234,56");
});
test("lançamento é persistido, validado e isolado por modo", async () => {
  const result = await POST(
    req("POST", "transactions", transaction),
    ctx("transactions"),
  );
  assert.equal(result.status, 201);
  const { id } = await result.json();
  assert.equal(getData("personal").transactions[0].amount, 12345);
  assert.equal(
    (
      await PATCH(
        req("PATCH", "transactions", { ...transaction, id }, "demo"),
        ctx("transactions"),
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await PATCH(
        req("PATCH", "transactions", { ...transaction, id, amount: -1 }),
        ctx("transactions"),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await POST(
        req("POST", "transactions", {
          ...transaction,
          accountId: "missing-account",
        }),
        ctx("transactions"),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await POST(
        req("POST", "transactions", { ...transaction, date: "2026-02-31" }),
        ctx("transactions"),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await PATCH(
        req("PATCH", "transactions", { ...transaction, id, status: "pending" }),
        ctx("transactions"),
      )
    ).status,
    200,
  );
  assert.equal(
    getData("personal").transactions.find((t) => t.id === id)?.status,
    "pending",
  );
  assert.equal(
    (await DELETE(req("DELETE", "transactions", { id }), ctx("transactions")))
      .status,
    200,
  );
  assert.equal(getData("personal").transactions.length, 0);
});
test("requisições de outro site e payloads inválidos são recusados", async () => {
  assert.equal(
    (
      await POST(
        req(
          "POST",
          "transactions",
          transaction,
          "personal",
          "https://example.com",
        ),
        ctx("transactions"),
      )
    ).status,
    403,
  );
  assert.equal(
    (await PATCH(req("PATCH", "transactions", {}), ctx("transactions"))).status,
    400,
  );
  assert.equal(
    (await POST(req("POST", "transactions", null), ctx("transactions"))).status,
    400,
  );
  const response = await GET(
    new NextRequest("http://localhost/api/data?mode=other"),
  );
  assert.equal(response.status, 400);
  assert.equal(
    (await GET(new NextRequest("http://example.com/api/data"))).status,
    403,
  );
});
test("resumo separa transferências, moedas e categorias", () => {
  const data = getData("personal");
  data.transactions = [
    {
      ...transaction,
      id: "1",
      amount: 100000,
      kind: "income",
      currency: "BRL",
      source: "manual",
    },
    {
      ...transaction,
      id: "2",
      amount: 9900,
      kind: "expense",
      currency: "BRL",
      source: "manual",
    },
    {
      ...transaction,
      id: "3",
      amount: 20000,
      kind: "transfer",
      currency: "BRL",
      source: "manual",
    },
    {
      ...transaction,
      id: "4",
      amount: 999999,
      kind: "expense",
      currency: "USD",
      source: "manual",
    },
  ] as typeof data.transactions;
  assert.equal(summarize(data, "2026-11").balance, 90100);
  assert.equal(summarize(data, "2026-11").expenses, 9900);
  assert.equal(summarize(data, "2026-11", "Transporte").expenses, 0);
  assert.equal(summarize(data, "2026-11", "Alimentação").expenses, 9900);
});
test("patrimônio soma contas e investimentos e reconstrói a variação do mês", () => {
  const today = localDate();
  const month = today.slice(0, 7);
  const previous = new Date(`${month}-15T12:00:00`);
  previous.setMonth(previous.getMonth() - 1);
  const prev = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, "0")}`;
  const wealth = netWorth(
    {
      mode: "personal",
      categories: [],
      categoryRules: [],
      accounts: [
        {
          id: "a1",
          name: "Conta",
          institution: "Banco",
          type: "BANK",
          balance: 100000,
          availableCreditLimit: null,
          creditLimit: null,
          color: "#000",
          currency: "BRL",
          itemId: null,
        },
        {
          id: "a2",
          name: "Cartão",
          institution: "Banco",
          type: "CREDIT",
          balance: -20000,
          availableCreditLimit: 80000,
          creditLimit: 100000,
          color: "#000",
          currency: "BRL",
          itemId: null,
        },
        {
          id: "usd",
          name: "Dólar",
          institution: "Banco",
          type: "BANK",
          balance: 99999,
          availableCreditLimit: null,
          creditLimit: null,
          color: "#000",
          currency: "USD",
          itemId: null,
        },
      ],
      investments: [
        {
          id: "i1",
          name: "CDB",
          institution: "Banco",
          type: "FIXED_INCOME",
          balance: 50000,
          invested: 45000,
          currency: "BRL",
          source: "manual",
        },
      ],
      transactions: [
        {
          id: "t1",
          description: "Salário",
          amount: 30000,
          kind: "income",
          date: `${month}-05`,
          status: "paid",
          category: "Salário",
          accountId: "a1",
          source: "manual",
          currency: "BRL",
          installmentNumber: null,
          installmentTotal: null,
        },
        {
          id: "t2",
          description: "Mercado",
          amount: 5000,
          kind: "expense",
          date: `${month}-08`,
          status: "paid",
          category: "Alimentação",
          accountId: "a1",
          source: "manual",
          currency: "BRL",
          installmentNumber: null,
          installmentTotal: null,
        },
        {
          id: "t3",
          description: "Aplicação",
          amount: 10000,
          kind: "transfer",
          date: `${month}-09`,
          status: "paid",
          category: "Investimento",
          accountId: "a1",
          source: "manual",
          currency: "BRL",
          installmentNumber: null,
          installmentTotal: null,
        },
        {
          id: "t4",
          description: "Renda antiga",
          amount: 8000,
          kind: "income",
          date: `${prev}-20`,
          status: "paid",
          category: "Salário",
          accountId: "a1",
          source: "manual",
          currency: "BRL",
          installmentNumber: null,
          installmentTotal: null,
        },
      ],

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
      updatedAt: today,
    },
    3,
  );
  assert.equal(wealth.current, 130000);
  assert.equal(wealth.change, 25000);
  assert.equal(wealth.series.length, 3);
  assert.equal(wealth.series.at(-1)?.value, 130000);
  assert.equal(wealth.series.at(-2)?.value, 105000);
  assert.equal(wealth.empty, false);
});
test("progresso de metas é acumulado sem criar movimento bancário", async () => {
  const result = await POST(
    req("POST", "goals", {
      name: "Reserva teste",
      description: "Detalhes da meta\nhttps://example.com/reserva",
      target: 500000,
      current: 10000,
      deadline: "2027-01-01",
      icon: "shield",
      color: "#2563eb",
    }),
    ctx("goals"),
  );
  assert.equal(result.status, 201);
  const { id } = await result.json();
  assert.equal(
    (
      await PATCH(
        req("PATCH", "goals", { id, contribution: 10001 }),
        ctx("goals"),
      )
    ).status,
    200,
  );
  assert.equal(
    getData("personal").goals.find((g) => g.id === id)?.current,
    20001,
  );
  const savedGoal = getData("personal").goals.find((goal) => goal.id === id)!;
  assert.equal(
    savedGoal.description,
    "Detalhes da meta\nhttps://example.com/reserva",
  );
  const update = await PATCH(
    req("PATCH", "goals", {
      ...savedGoal,
      category: "Compras",
      description: "Novo link: www.example.com",
    }),
    ctx("goals"),
  );
  assert.equal(update.status, 200);
  assert.equal(
    getData("personal").goals.find((goal) => goal.id === id)?.category,
    "Compras",
  );
  assert.equal(
    getData("personal").goals.find((goal) => goal.id === id)?.description,
    "Novo link: www.example.com",
  );
  assert.equal(getData("personal").transactions.length, 0);
});
test("remove prefixo de operação Open Finance da descrição", () => {
  assert.equal(
    cleanTransactionDescription("Pagamento efetuado|CONSULTORIA DE TESTE"),
    "CONSULTORIA DE TESTE",
  );
  assert.equal(
    cleanTransactionDescription(
      "Transferência enviada pelo Pix|RGE SUL DISTRIBUIDORA DE ENERGIA S.A",
    ),
    "RGE SUL DISTRIBUIDORA DE ENERGIA S.A",
  );
  assert.equal(
    cleanTransactionDescription("Transferência Recebida|Eduardo De Cesaro"),
    "Eduardo De Cesaro",
  );
  assert.equal(
    cleanTransactionDescription("NOLL &amp; CIA LTDA"),
    "NOLL & CIA LTDA",
  );
  assert.equal(cleanTransactionDescription("Uber* Trip"), "Uber* Trip");
});

test("regras do banco classificam descrição em categoria e grupo", () => {
  const rules = listCategoryRules(database, "personal");
  const fallback = categoryFallback(database, "personal");
  assert.deepEqual(
    categorizeTransaction({ description: "Udemy Course" }, rules, fallback),
    { category: "Educação" },
  );
  assert.deepEqual(
    categorizeTransaction(
      { description: "Pagamento efetuado|Uber* Trip" },
      rules,
      fallback,
    ),
    { category: "Transporte" },
  );
  assert.deepEqual(
    categorizeTransaction(
      { description: "IOF de compra internacional" },
      rules,
      fallback,
    ),
    { category: "Taxas" },
  );
  assert.deepEqual(
    categorizeTransaction(
      { description: "Lançamento sem regra" },
      rules,
      fallback,
    ),
    { category: "Sem categoria" },
  );
  assert.deepEqual(
    categorizeTransaction(
      { description: "Transferência própria", kind: "transfer" },
      rules,
      fallback,
    ),
    { category: "Transferências" },
  );
});

test("fatura, aplicação e resgate usam tipo transferência", () => {
  assert.equal(
    transactionKind({
      type: "CREDIT",
      operationType: "PAGAMENTO_FATURA",
      description: "",
    }),
    "transfer",
  );
  assert.equal(
    transactionKind({
      type: "DEBIT",
      description: "Pagamento de fatura",
    }),
    "transfer",
  );
  assert.equal(
    transactionKind({
      type: "DEBIT",
      operationType: "APLICACAO_FINANCEIRA",
      description: "Aplicação Tesouro Selic",
    }),
    "transfer",
  );
  assert.equal(
    transactionKind({
      type: "CREDIT",
      operationType: "RESGATE_APLIC_FINANCEIRA",
      description: "",
    }),
    "transfer",
  );
  assert.equal(
    transactionKind({
      type: "DEBIT",
      operationType: "OUTROS",
      description: "Aplicação Nu Investimentos",
    }),
    "transfer",
  );
  assert.equal(
    transactionKind({ type: "DEBIT", description: "Aplicação RDB" }),
    "transfer",
  );
  assert.equal(
    transactionKind({ type: "CREDIT", description: "Resgate RDB" }),
    "transfer",
  );
  assert.equal(
    transactionKind({
      type: "DEBIT",
      description: "Compra de Renda Variável",
    }),
    "transfer",
  );
  assert.equal(
    transactionKind({ type: "DEBIT", description: "Compra de criptomoedas" }),
    "transfer",
  );
  assert.equal(
    transactionKind({ type: "CREDIT", description: "Resgate de Cashback" }),
    "income",
  );
  assert.equal(
    transactionKind({
      type: "DEBIT",
      operationType: "",
      description: "Mercado Extra",
    }),
    "expense",
  );
  assert.equal(
    transactionKind({
      type: "CREDIT",
      operationType: "ESTORNO",
      description: "",
    }),
    "income",
  );
  assert.equal(
    transactionKind({
      type: "CREDIT",
      operationType: "RENDIMENTO_APLIC_FINANCEIRA",
      description: "",
    }),
    "income",
  );
});
test("sincronização paginada é idempotente, preserva classificação e mantém dados em falhas", async () => {
  const originalFetch = global.fetch;
  const originalRule = getData("personal").categoryRules.find(
    (rule) => rule.match === "uber",
  )!;
  const targetCategory = getData("personal").categories.find(
    (category) => category.name === "Educação",
  )!;
  assert.equal(
    (
      await PATCH(
        req("PATCH", "category-rules", {
          ...originalRule,
          categoryId: targetCategory.id,
        }),
        ctx("category-rules"),
      )
    ).status,
    200,
  );
  process.env.PLUGGY_CLIENT_ID = "test-client";
  process.env.PLUGGY_CLIENT_SECRET = "test-secret";
  const itemId = "10000000-0000-4000-8000-000000000001";
  database
    .prepare(
      "INSERT INTO connections(id,mode,name) VALUES(?,'personal','Banco teste')",
    )
    .run(itemId);
  let failSecondPage = false,
    denyInvestments = false,
    expired = false,
    authCalls = 0;
  const calls: string[] = [];
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    if (url.pathname === "/auth") {
      authCalls++;
      assert.ok(String(init?.body).includes("test-client"));
      return Response.json({ apiKey: "test-api-key" });
    }
    assert.equal(
      (init?.headers as Record<string, string>)["X-API-KEY"],
      "test-api-key",
    );
    if (url.pathname.startsWith("/items/"))
      return Response.json({
        id: itemId,
        status: "UPDATED",
        connector: { name: "MeuPluggy" },
        consentExpiresAt: expired
          ? "2020-01-01T00:00:00Z"
          : "2099-01-01T00:00:00Z",
      });
    if (url.pathname === "/accounts")
      return Response.json({
        page: 1,
        totalPages: 1,
        results: [
          {
            id: "account-test",
            name: "Conta",
            type: "BANK",
            balance: 1234.56,
            currencyCode: "BRL",
          },
        ],
      });
    if (url.pathname === "/v2/transactions") {
      const after = url.searchParams.get("after");
      if (failSecondPage && after)
        return Response.json({ error: "unavailable" }, { status: 500 });
      if (!after)
        return Response.json({
          next: `?accountId=${url.searchParams.get("accountId")}&after=page-2`,
          results: [
            {
              id: "remote-1",
              description: "Transferência Recebida|Movimento 1",
              amount: 12.34,
              date: "2026-11-10T12:00:00Z",
              type: "CREDIT",
              status: "POSTED",
              currencyCode: "BRL",
            },
          ],
        });
      return Response.json({
        next: null,
        results: [
          {
            id: "remote-2",
            description: "Pagamento efetuado|Uber* Trip",
            amount: -22.56,
            date: "2026-11-10T12:00:00Z",
            type: "DEBIT",
            status: "POSTED",
            currencyCode: "BRL",
          },
        ],
      });
    }
    if (url.pathname === "/investments")
      return denyInvestments
        ? Response.json({}, { status: 403 })
        : Response.json({
            page: 1,
            totalPages: 1,
            results: [
              {
                id: "investment-test",
                name: "CDB teste",
                type: "FIXED_INCOME",
                balance: 1200.25,
                amount: 1300,
                amountOriginal: 1100.5,
                currencyCode: "BRL",
              },
            ],
          });
    throw new Error(`Unexpected endpoint ${url.pathname}`);
  }) as typeof fetch;
  try {
    assert.equal((await syncAll())[0].ok, true);
    let data = getData("personal");
    assert.equal(data.transactions.length, 2);
    assert.equal(data.accounts[0].balance, 123456);
    assert.equal(data.accounts[0].institution, "Banco teste");
    assert.equal(data.investments[0].institution, "Banco teste");
    const credit = data.transactions.find((t) => t.id === "remote-1");
    assert.equal(credit?.description, "Movimento 1");
    const uber = data.transactions.find((t) => t.id === "remote-2");
    assert.equal(uber?.description, "Uber* Trip");
    assert.equal(uber?.amount, 2256);
    assert.equal(uber?.category, "Educação");

    assert.equal(data.investments[0].balance, 120025);
    assert.equal(data.investments[0].invested, 110050);
    database
      .prepare(
        "UPDATE transactions SET category='Minha categoria',kind='transfer',user_categorized=1 WHERE id='remote-2'",
      )
      .run();
    assert.equal((await syncAll())[0].ok, true);
    assert.equal(
      getData("personal").investments.find(
        (row) => row.id === "investment-test",
      )?.invested,
      110050,
    );
    data = getData("personal");
    assert.equal(data.transactions.length, 2);
    assert.equal(
      data.transactions.find((t) => t.id === "remote-2")?.category,
      "Minha categoria",
    );
    assert.equal(
      data.transactions.find((t) => t.id === "remote-2")?.kind,
      "transfer",
    );
    failSecondPage = true;
    assert.equal((await syncAll())[0].ok, false);
    assert.equal(getData("personal").transactions.length, 2);
    failSecondPage = false;
    denyInvestments = true;
    const partial = (await syncAll())[0];
    assert.equal(partial.ok, true);
    assert.ok(partial.warning);
    assert.equal(getData("personal").investments.length, 1);
    expired = true;
    assert.equal((await syncAll())[0].ok, false);
    assert.equal(getData("personal").accounts.length, 1);
    assert.equal(authCalls, 1);
    assert.ok(calls.some((c) => c.includes("/v2/transactions")));
    assert.ok(calls.some((c) => c.includes("after=page-2")));
  } finally {
    global.fetch = originalFetch;
    await PATCH(
      req("PATCH", "category-rules", originalRule),
      ctx("category-rules"),
    );
    delete process.env.PLUGGY_CLIENT_ID;
    delete process.env.PLUGGY_CLIENT_SECRET;
  }
});

test("previsão CNPJ separa salário e freela e usa max(previsto, recebido)", () => {
  assert.equal(
    isCnpjIncome(
      "Transferência Recebida|45.548.809 EDUARDO DE CESARO AMARANTE",
    ),
    true,
  );
  const month = localDate().slice(0, 7);
  const pace = spendingPace(
    {
      mode: "personal",
      categories: [],
      categoryRules: [],
      accounts: [],
      investments: [],
      transactions: [
        {
          id: "s1",
          description:
            "Transferência Recebida|45.548.809 EDUARDO DE CESARO AMARANTE",
          amount: 920_000,
          kind: "income",
          date: `${month}-06`,
          status: "paid",
          category: "Salário",
          accountId: null,
          source: "manual",
          currency: "BRL",
          installmentNumber: null,
          installmentTotal: null,
        },
        {
          id: "f1",
          description:
            "Transferência Recebida|45.548.809 EDUARDO DE CESARO AMARANTE",
          amount: 160_000,
          kind: "income",
          date: `${month}-10`,
          status: "paid",
          category: "Freela",
          accountId: null,
          source: "manual",
          currency: "BRL",
          installmentNumber: null,
          installmentTotal: null,
        },
      ],

      goals: [],
      connections: [],
      recurrings: [],
      plan: {
        monthlyLimit: 500_000,
        fixedCost: 200_000,
        monthlySavings: 500_000,
        expectedSalary: 880_000,
        expectedFreelance: 200_000,
      },
      plans: {},
      pluggyConfigured: false,
      updatedAt: localDate(),
    },
    month,
  );
  assert.equal(pace.salaryReceived, 920_000);
  assert.equal(pace.freelanceReceived, 160_000);
  assert.equal(pace.forecastSalary, 920_000);
  assert.equal(pace.forecastFreelance, 200_000);
  assert.equal(pace.forecastIncome, 1_120_000);
  // Limite Visor = renda − guardar (não o teto digitado 5000).
  assert.equal(pace.monthlyLimit, 1_120_000 - 500_000);
  assert.equal(pace.typedTeto, 500_000);
});

test("planejamento é salvo por mês e herda o mês anterior", async () => {
  await PATCH(
    req("PATCH", "plan", {
      month: "2026-10",
      monthlyLimit: 400_000,
      fixedCost: 150_000,
      monthlySavings: 300_000,
      expectedSalary: 850_000,
      expectedFreelance: 100_000,
    }),
    ctx("plan"),
  );
  await PATCH(
    req("PATCH", "plan", {
      month: "2026-11",
      monthlyLimit: 500_000,
      fixedCost: 200_000,
      monthlySavings: 500_000,
      expectedSalary: 880_000,
      expectedFreelance: 250_000,
    }),
    ctx("plan"),
  );
  const data = getData("personal");
  assert.equal(data.plans["2026-10"]?.expectedFreelance, 100_000);
  assert.equal(data.plans["2026-11"]?.expectedFreelance, 250_000);
  assert.equal(data.plans["2026-10"]?.monthlyLimit, 400_000);
  assert.equal(data.plans["2026-11"]?.monthlyLimit, 500_000);
  const { planForMonth } = await import("../src/lib/analytics");
  assert.equal(planForMonth(data, "2026-12").expectedFreelance, 250_000);
  assert.equal(
    planForMonth(data, "2026-09").expectedFreelance,
    data.plan.expectedFreelance,
  );
});

test("datas da meta registram criação e cada nova conclusão sem alterar o histórico na edição", async () => {
  const response = await POST(
    req("POST", "goals", {
      name: "Histórico de meta",
      target: 10000,
      current: 0,
      deadline: "2027-12-31",
      icon: "target",
      color: "#737373",
    }),
    ctx("goals"),
  );
  assert.equal(response.status, 201);
  const { id } = await response.json();
  const read = () => getData("personal").goals.find((goal) => goal.id === id)!;
  const created = read().createdAt;
  assert.ok(created && Number.isFinite(Date.parse(created)));
  assert.equal(read().completedAt, null);
  const save = async (completed: boolean) => {
    const result = await PATCH(
      req("PATCH", "goals", { ...read(), completed }),
      ctx("goals"),
    );
    assert.equal(result.status, 200);
  };
  await save(true);
  assert.ok(
    read().completedAt && Number.isFinite(Date.parse(read().completedAt!)),
  );
  const previous = "2026-01-01T12:00:00.000Z";
  database
    .prepare("UPDATE goals SET completed_at=? WHERE id=?")
    .run(previous, id);
  await save(true);
  assert.equal(read().completedAt, previous);
  assert.equal(read().createdAt, created);
  await save(false);
  assert.equal(read().completedAt, null);
  await save(true);
  assert.notEqual(read().completedAt, previous);
  assert.equal(read().createdAt, created);
  assert.ok(
    getData("demo").goals.every(
      (goal) => goal.createdAt === null && goal.completedAt === null,
    ),
  );
});
