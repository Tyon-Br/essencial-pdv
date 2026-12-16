"""Gera produtos-pdv.csv (para revisão) e o seed SQL a partir das linhas da planilha."""
import sys, json, re, csv
rows = json.load(open(sys.argv[1], encoding='utf-8'))
outdir = sys.argv[2]

MANUAL = {
  'Brinco 3 por 10': 'Kit com 3 brincos',
  'Colares folheados 1011': 'Colar folheado',
  'Esponja JSH/LUX (JSH60503...)': 'Esponja para maquiagem',
  'Lip Gloss Stich QS009/QS0010': 'Lip Gloss Stich',
  'Pulseira Pandora aço 05': 'Pulseira de berloques de aço',
  'Trio zircônia 05': 'Trio de brincos de zircônia',
  'Kit de pincel com 3': 'Kit com 3 pincéis',
  'Paleta de sombras Choco Mix Miamake': 'Paleta de sombras Choco Mix Mia Make',
  'Relógio + pulseira': 'Relógio com pulseira',
}

def nome_cupom(nome, cat):
    if nome in MANUAL: return MANUAL[nome]
    n = nome
    if cat.startswith('Bijuterias'):
        n = re.sub(r'\s*R\$\s*\d+[.,]?\d*', '', n)        # "R$2,50"
        n = re.sub(r'\s+\d{2,4}$', '', n)                  # "03", "1011" no fim
        n = re.sub(r'\baço\b', 'de aço', n) if ' de aço' not in n and 'aço' in n else n
        n = n.replace('de de aço', 'de aço')
        n = n.replace('c/', 'com')
        n = n.replace('colar/brinco', 'colar e brinco')
        for a, b in [('zircônia', 'de zircônia'), ('strass', 'de strass'), ('pérola', 'de pérola'), ('metal', 'de metal'),
                     ('Kit presilha', 'Kit de presilhas'), ('Kit colar e', 'Kit de colar e'), ('Kit colar', 'Kit de colares'),
                     ('Kit brinco', 'Kit de brincos'), ('Kit laço infantil', 'Kit de laços infantis')]:
            n = n.replace(a, b)
        n = n.replace('de de ', 'de ').replace('com de ', 'com ').replace('Kit de colares e', 'Kit de colar e')
    n = n.strip()
    return n[:1].upper() + n[1:]

# códigos únicos: repetições ganham códigos novos depois do maior existente
maior = {}
for r in rows:
    p, num = r['Código'].split('-'); maior[p] = max(maior.get(p, 0), int(num))
vistos = set(); out = []
for r in rows:
    cod = r['Código']; orig = cod
    nome = r['Produto'][:1].upper() + r['Produto'][1:]
    custo = float(r['Custo unit. (R$)']); preco = float(r['Preço de venda usado (R$)'])
    if cod in vistos:
        p = cod.split('-')[0]; maior[p] += 1; cod = f'{p}-{maior[p]:03d}'
    vistos.add(cod)
    if orig == 'BIJ-044':
        # nome interno distinguível: custo + preço
        if not re.search(r'\d{2}$', nome): nome = f'{nome} {int(custo):02d}'
        nome = f'{nome} (venda {preco:.2f})'.replace('.', ',')
    out.append(dict(codigo=cod, codigo_planilha=orig, nome=nome,
        nome_cupom=nome_cupom(r['Produto'], r['Categoria']),
        categoria=r['Categoria'], fornecedor=r['Fornecedor'],
        estoque=int(float(r['Qtd em estoque'])), custo=custo, preco=preco))

out.sort(key=lambda x: x['codigo'])
with open(f'{outdir}/produtos-pdv.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.DictWriter(f, fieldnames=list(out[0].keys()), delimiter=';'); w.writeheader(); w.writerows(out)

def q(s): return "'" + str(s).replace("'", "''") + "'"
sql = ['-- Produtos da planilha "precificacao-essencial" (preço = "Preço de venda usado").',
       '-- Gerado por scripts/gerar_seed.py. Rodar uma vez, depois da migração.',
       'begin;']
sql.append('insert into public.produtos (codigo, nome, nome_cupom, categoria, fornecedor, custo, preco) values')
sql.append(',\n'.join(f"  ({q(o['codigo'])}, {q(o['nome'])}, {q(o['nome_cupom'])}, {q(o['categoria'])}, {q(o['fornecedor'])}, {o['custo']:.2f}, {o['preco']:.2f})" for o in out))
sql.append('on conflict (codigo) do nothing;')
sql.append('insert into public.movimentos_estoque (produto_id, tipo, quantidade, observacao, usuario_email)')
sql.append('select p.id, \'entrada\', e.qtd, \'Estoque inicial (planilha 08 e 09/12)\', \'importacao\' from public.produtos p join (values')
sql.append(',\n'.join(f"  ({q(o['codigo'])}, {o['estoque']})" for o in out if o['estoque'] > 0))
sql.append(') e(codigo, qtd) on e.codigo = p.codigo')
sql.append("where not exists (select 1 from public.movimentos_estoque m where m.produto_id = p.id);")
sql.append('commit;')
open(f'{outdir}/seed_produtos.sql', 'w', encoding='utf-8').write('\n'.join(sql) + '\n')
print(len(out), sum(o['estoque'] for o in out), round(sum(o['estoque']*o['custo'] for o in out), 2))
for o in out:
    if o['codigo'] != o['codigo_planilha']: print('NOVO', o['codigo'], o['nome'])
