# Monevo

Meu app de finanças e organização pessoal. Junta num lugar só o dinheiro (contas, lançamentos, cartões, dívidas, metas) e o dia a dia (agenda, tarefas, projetos e notas). Uso no PC, no celular como app instalado e na web.

Site: [monevo7k.vercel.app](https://monevo7k.vercel.app) (pede senha: os dados são meus).

O projeto está em mudança constante. Começou como o Monevo 2, um app meu para Windows, e hoje roda sobre a base do [Clara Finance](https://github.com/cesaroeduardo/clara-finance), de Eduardo de Cesaro (licença MIT). Muito do código ainda vem de lá e vai sendo reescrito aos poucos.

![Visão geral do Monevo](docs/prints/visao-geral.png)

<sub>Todos os prints usam o modo de demonstração, com dados fictícios.</sub>

| Início | Niko |
| --- | --- |
| ![Início](docs/prints/inicio.png) | ![Conversa com o Niko](docs/prints/niko.png) |
| **Lançamentos** | **Metas** |
| ![Lançamentos](docs/prints/lancamentos.png) | ![Metas](docs/prints/metas.png) |

| Tema claro | Celular |
| --- | --- |
| ![Visão geral no tema claro](docs/prints/visao-geral-claro.png) | <img src="docs/prints/celular-inicio.png" alt="Início no celular" width="280"> |

## O que tem

**Finanças**

- Início com o resumo do dia: saldo em conta, contas a vencer, tarefas e compromissos
- Lançamentos, contas a pagar e a receber, transferências entre contas
- Recorrentes: contas fixas e parcelas que viram lançamento sozinhas
- Orçamento por categoria e limite de gastos do mês
- Dívidas com juros, multa e mora, e plano de quitação
- Metas e cofrinhos ligados aos lançamentos
- Investimentos com cotações
- Relatórios com exportação CSV, backup e restauração
- Bancos via Open Finance com a Pluggy (opcional)

**Organização pessoal**

- Agenda, tarefas, projetos e áreas, notas
- Captura rápida de tarefa, nota ou evento

**Niko**

O assistente do chat, um gatinho em pixel art. Ele entende mensagens do jeito que a gente escreve:

- "gastei 20 no mercado" ou "recebi 500 de freela" anota o lançamento; "desfazer" apaga
- "qual o saldo no dia 18", "quanto posso gastar no sábado", "o que vence essa semana"
- "quanto gastei com mercado esse mês", "dá pra comprar um tênis de 300?", "qual foi meu último gasto"

Essas perguntas são respondidas por regras, sem IA e na hora. O que as regras não entendem vai para o Gemini, se houver chave configurada. A IA recebe um resumo dos dados (saldos, gastos do mês, contas a vencer, últimos lançamentos e metas), só responde e não altera nada.

**App**

- Instalável no celular (PWA), com barra inferior no estilo de app
- Tema claro e escuro, ocultar valores, modo de demonstração com dados fictícios

## Rodar no computador

Requisitos: Node.js 22.13 ou mais novo (até 24) e npm.

```bash
git clone https://github.com/pedromarcelinoxd/monevo.git
cd monevo
npm ci
npm run dev
```

Abra http://127.0.0.1:3000. Os dados ficam num SQLite em `data/finances.sqlite`.

No Windows, `setup-windows.cmd` instala o que falta. No macOS, use `setup-macos.sh`.

## Publicar na Vercel

1. Em **Storage**, crie um **Blob** privado e ligue ao projeto. A Vercel cria `BLOB_READ_WRITE_TOKEN`.
2. Em **Settings › Environment Variables**, crie `MONEVO_PASSWORD` com a senha de acesso.
3. Publique. Para levar os dados do PC, baixe o backup em Relatórios › Seus dados e restaure no site.

O banco é guardado inteiro no Blob e enviado de volta a cada alteração. Se dois aparelhos salvarem ao mesmo tempo, o segundo recebe um aviso para recarregar, e nada é sobrescrito.

## Variáveis opcionais

| Variável | Para quê |
| --- | --- |
| `GEMINI_API_KEY` | Liga a IA do Niko. Chave grátis em [aistudio.google.com](https://aistudio.google.com) |
| `GEMINI_MODEL` | Troca o modelo do Gemini (padrão: `gemini-3.6-flash`) |
| `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` | Bancos via [Meu Pluggy](https://meu.pluggy.ai/). Também dá para colar em Contas, no botão Pluggy |
| `NEXT_PUBLIC_LOGO_DEV_PUBLISHABLE_KEY` | Logos de bancos e lojas via [logo.dev](https://www.logo.dev) |
| `ALLOW_LAN_ACCESS=true` | Acesso por outro aparelho na rede de casa |

No PC, coloque essas variáveis em `.env.local` (há um modelo em `.env.example`).

No plano gratuito do Gemini, o Google pode usar as perguntas e o resumo dos dados enviados para melhorar os produtos dele.

## Comandos

```bash
npm run dev          # desenvolvimento
npm run build        # compila para produção
npm start            # roda a versão compilada
npm test             # testes
npm run test:e2e     # testes no navegador
npm run typecheck    # tipos
npm run lint         # lint
npm run db:backup    # backup do banco
```

App desktop (Electron): `npm run desktop:install` e `npm run desktop:dev`. Instaladores: `npm run desktop:dist:win`, `desktop:dist:mac` ou `desktop:dist:linux`.

## Tecnologias

Next.js 16, React 19, TypeScript, Tailwind CSS 4, SQLite (better-sqlite3), Vercel Blob, Recharts, @ui-sdk/react, Gemini.

## Licença

MIT. O código derivado do Clara Finance mantém o aviso de copyright original em [LICENSE](LICENSE), e os componentes adaptados da TuffUI mantêm os avisos de licença no próprio código.
