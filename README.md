# Monevo

Finanças e organização pessoal num só lugar, rodando no seu computador com banco SQLite local.

O Monevo 3 junta duas coisas:

- **A base do [Clara Finance](https://github.com/cesaroeduardo/clara-finance)** (licença MIT, de Eduardo de Cesaro): o visual, os lançamentos, as contas bancárias via Pluggy, os investimentos com cotações, as metas, as categorias com regras e a assistente Clara no chat.
- **Os recursos do Monevo 2**: Início com o resumo do dia, contas a pagar e a receber, contas fixas e parcelas que geram lançamentos sozinhas, orçamento por categoria, dívidas com juros, multa e mora e plano de quitação, cofrinhos ligados aos lançamentos, relatórios com exportação CSV, backup, agenda, tarefas, projetos e áreas, e notas.

Na primeira abertura, o Monevo procura o arquivo do Monevo 2 em `Documentos\Monevo\dados.json` e importa os dados sozinho. Também dá para importar um backup do Monevo 2 em Relatórios › Seus dados.

### Usar na Vercel

O Monevo também roda na Vercel, com os dados guardados num Vercel Blob privado e senha de acesso:

1. No painel do projeto na Vercel, em **Storage**, crie um **Blob** com acesso **Private** e ligue ao projeto. A Vercel cria a variável `BLOB_READ_WRITE_TOKEN` sozinha.
2. Em **Settings › Environment Variables**, crie `MONEVO_PASSWORD` com a senha que você vai usar para entrar.
3. Confira em **Settings › Build and Deployment** que o Framework Preset é **Next.js**, e publique de novo.
4. Para levar os dados do PC: no app do PC, em Relatórios › Seus dados, baixe o backup; no app da Vercel, restaure esse arquivo.

O banco inteiro é baixado do Blob quando muda e enviado de volta a cada alteração. Se dois aparelhos salvarem ao mesmo tempo, o segundo recebe um aviso para recarregar, e nada é sobrescrito.

O texto abaixo é o README original do Clara Finance, mantido como referência da base.

---

<img width="2252" height="1168" alt="Frame 4" src="https://github.com/user-attachments/assets/e158cf5d-3b85-45d5-98d4-2fa4e670e001" />

## Clara Finance (base do projeto)

Se esse projeto for útil pra você, considere me pagar um cafézinho:
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/reidophotoshops)

Aplicativo de finanças pessoais que roda no seu computador com banco SQLite local. Acompanhe receitas, despesas, contas bancárias (via open-finance Pluggy), investimentos e metas em um só lugar.

## Por que eu fiz

Oi pessoal, sou o [Duda](https://x.com/reidophotoshops). Fiz a Clara para o meu uso pessoal e para estudos, posteriormente liberei o código open-source a pedidos.

Queria organizar as finanças num lugar só, sem abrir um app de banco atrás do outro. O projeto também é laboratório de craft: aprender UI de agentes e UI SDK, com a o chat de agente mostrando dados e tomando ações de acessibilidade dentro do projeto.

O Open Finance entrou pela Pluggy, no fluxo Meu Pluggy, para que eu/você não tenhamos que ficar lançando tudo na mão.

O layout é minimalista: pouco ruído, hierarquia clara, tipografia sóbria e superfície limpa. Zero slop. Não é um app de banco genérico. É uma ferramenta que dá vontade de abrir todo dia, complexa o suficiente para o trabalho e clara o suficiente para não cansar.

A Clara é uma personagem inspirada na minha vó Clarinda: direta, amorosa e conselheira. O chat não é um chatbot genérico colado na lateral. É uma superfície de leitura e ação financeira, com cards ricos, navegação por linguagem natural e ações simples. Hoje o cérebro é um mock determinístico sobre os dados locais.

Texto completo em: [Mais um app de finanças, só que bonito](https://mamaevireidev.com.br/ateneu/mais-um-app-de-financas-so-que-bonito-cf2eb2).

## Telas

<img width="1918" height="989" alt="image" src="https://github.com/user-attachments/assets/b1c57a40-12c5-44eb-b49b-1fe010096795" />

Visão geral com dados fictícios: gastos por categoria, investimentos e faturas dos cartões.

<img width="1917" height="938" alt="image" src="https://github.com/user-attachments/assets/adf1b693-03b3-4254-80bd-6cc6cc83053b" />

Metas com valores reservados, prazos e acompanhamento do progresso.

<img width="1919" height="988" alt="image" src="https://github.com/user-attachments/assets/2f4d6c1e-3056-4b36-9cc5-e57a5db01c3b" />

Agente com componentes agênticos.

## Recursos

- Dashboard com resultado mensal, entradas, saídas, fluxo acumulado e gráficos
- Lançamentos manuais, categorias personalizadas e regras de classificação automática
- Integração opcional com Meu Pluggy para importar contas, transações e investimentos
- Metas com valor desejado, prazo e acompanhamento de progresso
- Modo de demonstração com dados fictícios (isolado dos seus dados pessoais)
- Tema claro/escuro, ocultação de valores e interface responsiva
- Interface 100% em português, valores em reais (BRL)

## Como rodar

**Requisitos:** Node.js 22.13+ e npm

### Instalação rápida

**Windows:**
```powershell
git clone https://github.com/cesaroeduardo/clara-finance.git
cd clara-finance
.\setup-windows.cmd
npm run dev
```

**macOS:**
```bash
git clone https://github.com/cesaroeduardo/clara-finance.git
cd clara-finance
chmod +x ./setup-macos.sh
./setup-macos.sh
npm run dev
```

**Manual (se Node e toolchain já estiverem instalados):**
```bash
git clone https://github.com/cesaroeduardo/clara-finance.git
cd clara-finance
npm ci
npm run dev
```

Abra http://127.0.0.1:3000 no navegador.

### Configuração opcional

**Meu Pluggy (opcional):** a Clara funciona com lançamentos manuais e com dados fictícios. Em Contas, o botão Pluggy abre o passo a passo. No endereço local (`127.0.0.1`), a mesma tela aceita o Client ID e o Client Secret, confere com a Pluggy e grava `data/pluggy-credentials.json` só neste computador.

Também dá para usar o `.env.local`, copiado de `.env.example`:
```dotenv
PLUGGY_CLIENT_ID=seu_client_id
PLUGGY_CLIENT_SECRET=seu_client_secret
```

O arquivo colado na tela vale na frente do `.env.local`. Com acesso pela rede (`ALLOW_LAN_ACCESS`) ou preview público, a tela não grava credencial: use o `.env.local` na máquina que roda o servidor.

O Client ID e o Client Secret saem de [dashboard.pluggy.ai](https://dashboard.pluggy.ai/), depois de conectar os bancos em [meu.pluggy.ai](https://meu.pluggy.ai/). O guia oficial está em [Uso pessoal com Meu Pluggy](https://docs.pluggy.ai/pt/docs/guides/meu-pluggy-personal-use) e em [onde clicar no Dashboard](https://docs.pluggy.ai/pt/docs/guides/dashboard-connectors). O itemId é outro dado: fica em Demo, Itens conectados, e entra em Adicionar conexão. Não é o Client Secret.

**Logo.dev (logos de instituições):** Adicione em `.env.local`:
```dotenv
NEXT_PUBLIC_LOGO_DEV_PUBLISHABLE_KEY=pk_sua_chave_publicavel
```

Obtenha a chave em [logo.dev/dashboard/api-keys](https://www.logo.dev/dashboard/api-keys). Reinicie `npm run dev` após adicionar.

**Acesso pela rede local:** Em `.env.local`:
```dotenv
ALLOW_LAN_ACCESS=true
```

Reinicie e acesse por `http://IP-DO-COMPUTADOR:3000` de outro dispositivo na sua rede. Use apenas em rede confiável (sem login).

## Comandos úteis

```bash
npm run dev          # Inicia em modo desenvolvimento
npm run build        # Compila para produção
npm start            # Inicia versão compilada
npm run db:backup    # Backup do banco SQLite
npm test             # Testes unitários
npm run test:e2e     # Testes end-to-end (Chrome)
npm run typecheck    # Verificação de tipos TypeScript
npm run lint         # Linter
```

## Aplicativo desktop

A janela Electron abre o mesmo servidor Next em `127.0.0.1`. O `npm run dev`, o `npm run build` e o deploy web continuam iguais.

### Baixar

Os instaladores da tag `desktop-vX.Y.Z` ficam na [última release](https://github.com/cesaroeduardo/clara-finance/releases/latest).

- Windows: instalador NSIS e executável portátil
- macOS Apple Silicon (arm64): dmg e zip
- macOS Intel (x64): dmg e zip

Os arquivos saem sem assinatura de código.

No macOS, o Gatekeeper pede confirmação na primeira abertura. Abra o dmg, arraste `Clara Finance` para Aplicativos, clique com o botão direito no app e escolha Abrir. Se o sistema ainda recusar, no Terminal:

```bash
xattr -cr "/Applications/Clara Finance.app"
```

### Desenvolvimento

Na primeira vez:

```bash
npm run desktop:install
npm run desktop:dev
```

A janela usa o servidor de desenvolvimento e o banco `data/finances.sqlite`. A porta padrão é `3210`. Outra porta: `CLARA_DESKTOP_PORT=3300 npm run desktop:dev`.

### Build local

Windows, na própria máquina. O NSIS e o portátil saem em `desktop/release/`. Se o prebuild do `better-sqlite3` não carregar no Electron, o script recompila o módulo nessa plataforma.

```powershell
npm run desktop:dist:win
```

macOS, num Mac. O comando gera dmg e zip para arm64 e x64 em `desktop/release/`. O pacote inclui os prebuilds `darwin-arm64` e `darwin-x64`. O app carrega o arquivo da arquitetura em que abre. Sem certificado da Apple, o build usa `identity` nulo e `CSC_IDENTITY_AUTO_DISCOVERY=false`, e segue sem notarização.

```bash
npm run desktop:dist:mac
```

No Linux, a pasta descompactada fica em `desktop/release/linux-unpacked/`:

```bash
npm run desktop:dist:linux
```

No app instalado, o banco fica em `Clara Finance/finances.sqlite` na pasta de dados do usuário. O `npm run desktop:start`, a partir do código, usa o `data/finances.sqlite` do repositório.

A Pluggy é opcional. Em Contas, o botão Pluggy explica os passos e aceita o Client ID e o Client Secret. O app confere com `POST https://api.pluggy.ai/auth` e guarda o resultado no cofre do sistema (Electron safeStorage), no arquivo `pluggy-credentials.bin` da pasta de dados do usuário. Se o sistema não tiver cofre, o mesmo arquivo fica só com permissão do usuário. O segredo não vai para o renderizador de novo e não sai da máquina, fora a chamada direta à API da Pluggy.

O `.env.local` continua valendo como reserva, na pasta de dados do usuário ou ao lado do executável. Credencial colada no app passa na frente dele. Apagar no app volta a usar o `.env.local`, se ele existir. Logo.dev, para logos, continua nesse arquivo.

### Publicar uma release

Crie e envie a tag. O workflow Desktop gera o Windows e o macOS e publica os artefatos na mesma release. A versão dentro do app passa a ser o `X.Y.Z` da tag.

```bash
git tag desktop-v0.2.0
git push origin desktop-v0.2.0
```

O app instalado, no Windows e no macOS, avisa quando existe uma tag estável mais nova e abre a página da release no navegador. A instalação fica manual.

Fora do desktop:

- Webhook do Pluggy precisa de URL pública. A sincronização manual na interface continua, se as credenciais estiverem no ambiente.
- Voz neural (XTTS) não sobe com a janela. Use `npm run dev:voice` no modo web. O microfone da janela fica liberado para a gravação do navegador.

## Tecnologias

Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Recharts, Better-SQLite3

## Dados e privacidade

- Banco SQLite em `data/finances.sqlite` (ou caminho definido em `DATABASE_PATH`)
- Dados pessoais e dados fictícios isolados
- Backups salvos em `data/backups/`
- Hooks de pre-commit protegem contra publicação acidental de dados privados
- Nenhuma criptografia automática do banco: mantenha `finances.sqlite` em armazenamento protegido
- Credenciais da Pluggy ficam no computador: cofre do app no desktop, ou `data/pluggy-credentials.json` no modo web local. A Clara envia esses dados só para a API da Pluggy

## Licença

MIT
