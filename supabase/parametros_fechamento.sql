-- Parâmetros do fechamento do mês (aplicado em 20/12 como dado, sem mudar a estrutura).
insert into public.parametros (chave, valor, descricao) values
 ('fixo_mensal', 3000, 'Custo fixo do mês (aluguel, funcionária, investimento, outros), em R$'),
 ('fechamento_desconto_percent', 7, 'Desconto sobre o vendido no fechamento do mês (imposto + cartão), em %'),
 ('fechamento_guardar_percent', 50, 'Parte da sobra do dia guardada para o fixo até o mês estar pago, em %')
on conflict (chave) do nothing;

-- 20/12 (tarde): fixo do dia sai antes da sobra; metade da sobra vai para o caixa até a meta.
insert into public.parametros (chave, valor, descricao) values
 ('dias_venda_mes', 26, 'Dias de venda no mês, para dividir o fixo por dia'),
 ('meta_caixa', 3000, 'Meta do caixa guardado no mês, em R$ (metade da sobra vai para ele até chegar aqui)')
on conflict (chave) do nothing;
