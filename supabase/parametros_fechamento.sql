-- Parâmetros do fechamento do mês (aplicado em 20/12 como dado, sem mudar a estrutura).
insert into public.parametros (chave, valor, descricao) values
 ('fixo_mensal', 3000, 'Custo fixo do mês (aluguel, funcionária, investimento, outros), em R$'),
 ('fechamento_desconto_percent', 7, 'Desconto sobre o vendido no fechamento do mês (imposto + cartão), em %'),
 ('fechamento_guardar_percent', 50, 'Parte da sobra do dia guardada para o fixo até o mês estar pago, em %')
on conflict (chave) do nothing;
