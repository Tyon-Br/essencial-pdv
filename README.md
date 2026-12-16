# PDV Essencial Make e Acessórios

Ponto de venda web, uso interno da loja. React + Vite no Vercel, banco no Supabase (projeto **Essencial PDV**).

## O que tem
- **Vender:** busca por nome ou código (leitor de código de barras funciona: ele digita e aperta Enter), quantidade, preço editável, desconto, forma de pagamento (Pix, dinheiro, débito, crédito à vista, parcelado), WhatsApp da cliente. Ao fechar, baixa o estoque e mostra o cupom com botão para enviar no WhatsApp.
- **Cupom:** usa o *nome no cupom* de cada produto, nunca o nome interno (que pode ter o custo, ex.: "Brinco 02"). Não é documento fiscal.
- **Estoque:** lista, filtros (baixo, zerado), cadastro e edição, entradas e saídas manuais (entrada, perda, troca, brinde, ajuste) com histórico, e botão para baixar a planilha.
- **Vendas:** vendas do dia, reenviar cupom, cancelar venda (devolve ao estoque).
- **Caixa:** total do dia por forma de pagamento, conferência do dinheiro na gaveta e fechamento.
- **Painel:** hoje, mês ou período: vendido, lucro estimado (custo, taxa da maquininha e imposto), ticket médio, mais vendidos, estoque baixo e itens parados.

## Banco (já instalado no Supabase)
- `supabase/migrations/0001_pdv.sql`: tabelas, regras de acesso (RLS) e funções.
- `supabase/seed_produtos.sql`: os 128 produtos da planilha com o estoque inicial (1.670 itens, custo R$ 7.128,42).
- `supabase/nomes-cupom.xlsx` e `produtos-pdv.csv`: lista para revisar os nomes do cupom.
- `scripts/gerar_seed.py`: regenera o seed a partir da planilha.

Só quem está na tabela `membros` vê ou grava qualquer coisa. Vendas e estoque só mudam pelas funções (`registrar_venda`, `cancelar_venda`, `movimentar_estoque`, `fechar_caixa`), então o saldo de estoque sempre bate com o histórico.

## Passo a passo para colocar no ar

### 1. Liberar quem usa (Supabase)
1. No painel do Supabase, projeto **Essencial PDV**, abra **Authentication > Users > Add user > Send invitation** e convide cada e-mail (o seu e o da funcionária).
2. Em **SQL Editor**, rode (trocando os e-mails):
   ```sql
   insert into public.membros (email, nome, papel) values
     ('seu-email@exemplo.com', 'Seu nome', 'dono'),
     ('email-da-funcionaria@exemplo.com', 'Nome dela', 'vendedor');
   ```
3. Em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up** (ninguém de fora cria conta).

### 2. Publicar no Vercel
1. Este código vai para um repositório no seu GitHub.
2. No Vercel (entre com a sua conta), **Add New > Project**, escolha o repositório e clique em **Deploy**. Não precisa configurar nada: o Vercel reconhece Vite sozinho e a ligação com o Supabase já está no código.
3. Copie o endereço que o Vercel der (ex.: `essencial-pdv.vercel.app`).

### 3. Avisar o Supabase do endereço
Em **Authentication > URL Configuration**, coloque o endereço do Vercel em **Site URL** e também em **Redirect URLs**. Sem isso, o link de acesso que chega por e-mail abre no lugar errado.

### 4. Domínio próprio (opcional)
No Vercel, **Project > Settings > Domains > Add**, digite o domínio (ex.: `pdv.suaLoja.com.br`). O Vercel mostra o registro DNS (CNAME ou A) para criar onde o domínio foi registrado (Registro.br, por exemplo). Depois repita o passo 3 com o domínio novo.

### 5. Ajustar taxas
As taxas por forma de pagamento estão em 3% para cartão e 0% para Pix e dinheiro (mesma premissa da planilha). Para usar as taxas reais da Sicredi, edite a tabela `formas_pagamento` no **Table Editor**. O imposto (4%) fica na tabela `parametros`.

## Rodar no computador
```bash
npm install
npm run dev
```
