# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Uma pessoa só: o próprio dono do projeto, usando no próprio computador (e às vezes no celular) para cuidar do dinheiro e da rotina. Uso frequente e rápido: lançar um gasto, ver o que vence, marcar uma tarefa, conferir o saldo.

## Product Purpose

"Caderno de Contas" junta, num só lugar, a vida financeira pessoal (lançamentos, contas a pagar, parcelas e recorrências, dívidas, orçamento, metas, investimentos, relatórios) e a organização pessoal (início do dia, calendário, tarefas, projetos e áreas, notas). Sucesso: abrir o app e saber em segundos quanto dinheiro há, o que vence e o que fazer hoje.

## Positioning

Finanças e organização com o mesmo peso e ligadas entre si: contas a pagar e receitas a receber aparecem na agenda e no Início ao lado de tarefas e compromissos. Saldo real (só o que já entrou e saiu) separado do saldo previsto. Funciona 100% local, sem conta e sem servidor.

## Operating Context

- Roda localmente (`npx serve .`), dados no `localStorage` do navegador; backup por exportar/importar JSON.
- Login/nuvem Supabase existe no código mas está desligado (config vazio) por decisão do usuário.
- Idioma: português do Brasil; moeda BRL.

## Capabilities and Constraints

- HTML, CSS e JavaScript puros, sem build; Chart.js via CDN.
- Componentes próprios de select e calendário (js/ui.js).
- Testes: `node tests/cloud.test.js`.
- Preservar todos os recursos existentes e o formato dos dados salvos.

## Brand Commitments

- Nome "Caderno de Contas".
- Identidade minimalista existente: superfícies chapadas, bordas finas, cor só onde há significado; tema claro/escuro e cor de destaque escolhida pelo usuário. Decisão do usuário: refinar, não substituir.

## Product Principles

1. O que pede ação (vencido, estourado, hoje) aparece primeiro; o resto espera.
2. Lançar algo deve levar poucos segundos, de qualquer tela.
3. Dinheiro e rotina conversam: uma conta é também um compromisso.
4. Números claros: real separado de previsto, sempre com o contexto do mês.
