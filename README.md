# Monevo — finanças e organização pessoal

HTML + CSS + JavaScript puros (sem build). Dados na nuvem com **Supabase** (PostgreSQL + Auth) e hospedagem na **Vercel**.
Sem configurar o Supabase, o app funciona como antes: 100% local, salvando no navegador.

## Programa para Windows (sem servidor)
O app também roda como programa de computador (Electron): abre pelo atalho, funciona sem internet e **salva os dados em um arquivo do PC**.

- **Instalar:** rode `dist\Monevo-Setup-1.0.0.exe`. Ele cria atalhos na Área de Trabalho e no Menu Iniciar.
- **Onde ficam os dados:** `Documentos\Monevo\dados.json`. Uma cópia de segurança por dia vai para `backups` (as 30 mais recentes). Se o arquivo se corromper, o app recupera a cópia mais recente. Em Configurações e dados há o botão “Abrir pasta dos dados”.
- **Trazer os dados do navegador:** no navegador, Configurações e dados → Exportar backup; no programa, Importar backup.
- **Gerar o instalador de novo** (depois de mudar o código): `npm install` e depois `npm run dist`. Para abrir sem instalar: `npm start`.

```
index.html · css/style.css · js/*.js
js/config.js          ← URL e chave PÚBLICA do Supabase (você preenche)
js/cloud.js           ← login, sincronização, migração
supabase/schema.sql   ← tabela + RLS + realtime (rode uma vez)
supabase/verify_rls.sql  ← teste de isolamento entre usuários (opcional)
vercel.json           ← cabeçalhos de segurança (CSP etc.)
tests/cloud.test.js   ← testes automáticos (node tests/cloud.test.js)
desktop/main.js       ← programa para Windows: janela e arquivo de dados
js/desktop.js         ← liga o localStorage ao arquivo de dados (só no programa)
vendor/               ← Chart.js e fonte Manrope locais (npm run vendor)
tests/desktop.test.js ← testes do programa (npm run test:desktop)
```

## 1) Supabase (≈ 5 min)
1. Crie um projeto em https://supabase.com.
2. **SQL Editor** → cole todo o `supabase/schema.sql` → **Run**.
3. **Authentication → Providers → Email**: deixe habilitado (recomendado manter "Confirm email" ligado; senha mínima: 8).
4. **Authentication → URL Configuration**: em *Site URL* coloque o endereço do site (ex.: `https://seu-app.vercel.app`) e em *Redirect URLs* adicione o mesmo endereço (e `http://localhost:3000` para testes). Sem isso os links de confirmação e de recuperação de senha não voltam ao app.
5. **Project Settings → API**: copie a **Project URL** e a chave **anon / publishable**.

## 2) Configurar o app
Edite `js/config.js`:
```js
window.MONEVO_CONFIG = { SUPABASE_URL: 'https://xxxx.supabase.co', SUPABASE_ANON_KEY: 'sua-chave-anon' };
```
> A URL e a chave **anon** são públicas por projeto: quem protege os dados é o RLS. **Nunca** use a chave `service_role` aqui (nem em nenhum arquivo do site).

Teste local: `npx serve .` e abra http://localhost:3000 (ou use a extensão Live Server).

## 3) Deploy na Vercel
- Pelo painel: *Add New → Project* → importe o repositório (Framework: **Other**, sem build command, output = raiz). 
- Ou pelo terminal: `npm i -g vercel` → `vercel` → `vercel --prod`.
- Depois do deploy, confira se o domínio está em *Site URL / Redirect URLs* no Supabase (passo 1.4).
O `vercel.json` já aplica CSP e outros cabeçalhos de segurança (libera apenas jsDelivr, Google Fonts e `*.supabase.co`).

## Interface
- **Novo** (botão no topo ou o “+” da barra inferior no celular): lançamento, tarefa, compromisso, nota, parcela/assinatura ou meta, de qualquer tela.
- **Busca rápida** (`Ctrl K` ou `/`): encontra lançamentos, tarefas, compromissos e notas, e leva a qualquer tela ou ação.
- **Alertas** (sino): contas vencidas ou vencendo em 7 dias, orçamentos estourados e avisos de dívidas. As telas de resumo mostram só uma faixa curta com a contagem.
- **Mês de referência** com setas no topo do Painel, Transações e Orçamento (no teclado, `←` e `→`).
- **Ordenar Transações:** clique no título da coluna (Data, Descrição, Categoria, Situação ou Valor); clicar de novo inverte a ordem. A escolha fica salva.
- **Cofrinhos** (aba Investimentos): cadastre cofrinhos e caixinhas do banco, use Guardar e Resgatar (que lançam nas Transações, na categoria “Cofrinho”: guardar sai do saldo, resgatar volta; editar ou excluir o lançamento atualiza o cofrinho) e, em “Atualizar saldo”, informe o saldo que o banco mostra para registrar o rendimento. Cada cofrinho tem extrato e meta opcional, e o total entra no patrimônio líquido.
- **Atalhos:** `N` novo lançamento · `H` ocultar/mostrar valores.
- **Configurações e dados** (rodapé do menu): tema claro/escuro, cor de destaque, backup, dados de exemplo e “Apagar tudo”.
- **Celular:** menu lateral vira gaveta e há uma barra inferior com Início, Transações, Novo, Agenda e Mais.

## Como funciona
- **Conta:** cadastro, login, logout e "Esqueci minha senha" (link por e-mail → tela de nova senha).
- **Dados:** cada registro (receitas/despesas, metas, investimentos, dívidas, recorrências, tarefas, eventos, notas, projetos, áreas) é uma linha em `public.records`; os **orçamentos** e o plano de dívidas são linhas únicas (`budgets`, `debtPlan`). As categorias ficam definidas no código; o que você orça por categoria é salvo.
- **Segurança:** RLS ativo e forçado; cada usuário só lê/escreve linhas com o próprio `user_id`; visitantes sem login não acessam nada. Rode `supabase/verify_rls.sql` para comprovar.
- **Salvamento automático:** ~0,7 s após cada alteração. O menu lateral mostra *Salvando… / Salvo na nuvem às HH:MM / Erro (nova tentativa) / Sem internet*. Se falhar, o dado continua no aparelho e o envio é repetido (com espera crescente); ao sair/fechar com pendências, o app avisa.
- **Sincronização entre aparelhos:** Realtime + verificação a cada 45 s e ao voltar para a aba (botão "Sincronizar agora"). Exclusões viram "lixeira" (`deleted = true`) para chegarem aos outros aparelhos. Conflito: se você tem uma edição ainda não enviada no mesmo item, ela prevalece; nos demais casos vale a versão mais recente do servidor.
- **Migração do localStorage:** no primeiro login em um navegador com dados antigos, o app pergunta se deseja importá-los. Ele guarda uma cópia (`caderno_pre_migracao`), faz a mesclagem (nunca apaga nada, os dados da nuvem têm prioridade), envia e **confere a contagem no banco** antes de marcar como concluída. Os dados locais originais permanecem intactos. Dados de um navegador nunca vão para outra conta sem a sua confirmação.
- **Backup:** *Exportar/Importar backup* continuam no menu lateral. Importar substitui os dados (inclusive na nuvem), por isso pede confirmação.
- **Sair:** remove do aparelho o cache da conta (seguro para computadores compartilhados), depois de garantir que tudo foi enviado.

## Testes
`node tests/cloud.test.js` (sem internet): usa um Supabase simulado e verifica cadastro/login/recuperação de senha, persistência, sincronização entre dois aparelhos (realtime, exclusão, conflito), isolamento por usuário (RLS), migração, erros de rede, recorrências sem duplicar e backup. O teste real contra o seu projeto é: criar duas contas, abrir em dois navegadores e conferir.

`npm run test:desktop` abre o programa numa pasta temporária e verifica: arquivo de dados criado, gráficos e fonte sem internet, dados e preferências voltando do arquivo ao reabrir, edição salva antes de fechar, backup diário e nenhuma requisição para a internet.

## Limpeza opcional
```sql
delete from public.records where deleted and updated_at < now() - interval '90 days';
```
