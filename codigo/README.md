# Caverna Mística · esboço do site e do sistema

Esboço (demo) do site e do sistema de agendamento da Caverna Mística, loja de artigos místicos e esotéricos em Caxias do Sul/RS.
Feito a partir do sistema de terreiros (SAAS-Terreiros, branch `claude/sharp-clarke-ya5vg6`), reaproveitando só o que serve à loja:
o banco local do modo de teste, a lógica de horários livres do agendamento, o cadastro de clientes e os links de WhatsApp.
Ficaram de fora associação, multi-casa e todos os módulos religiosos.

## O que tem

| Endereço | Tela |
| --- | --- |
| `#/` | Site público: topo, vitrine (cristais, incensos, incensários, amuletos, banhos, sprays, kits e pêndulos), atendimentos, sobre, endereço e contato |
| `#/agendar` | Agendamento: serviço (Leitura de Cartas, Consulta), dia, horário e dados; a confirmação abre o WhatsApp (54) 3220-4605 com o pedido escrito |
| `#/admin` | Área da loja (esboço): agenda com pedidos do site, clientes com histórico e serviços e horários |

## Modo de teste

Tudo roda no navegador (localStorage), como o modo de teste do SAAS-Terreiros:

- Login do painel: `loja@teste.com`, senha `teste123`.
- O botão **Esboço · modo de teste** (canto da tela) tem o atalho para o painel e **Restaurar dados de exemplo**.
- Os clientes de exemplo são fictícios. Nada é enviado para a loja além da mensagem que a pessoa manda pelo WhatsApp.
- As rotas usam `#` (HashRouter): o build abre no GitHub Pages, em qualquer subpasta e direto do zip.

## A confirmar com a loja

Horários de atendimento, e-mail comercial, preços, tipos e duração das consultas, quem atende, prazos e frete e a história da loja.
No site eles aparecem como `[a confirmar]`. Os dias e horários do agendamento são de exemplo até serem confirmados
(em **Serviços e horários**, no painel). CNPJ, razão social e nome de sócia não entram no site público.

## Rodar e gerar o site

```bash
npm install
npm start        # desenvolvimento
npm run build    # gera a pasta build/, pronta para publicar
```

Código principal: `src/pages/Loja.tsx`, `src/pages/Agendar.tsx`, `src/pages/Admin.tsx`, `src/lib/dados.ts` (dados, horários livres e mensagens) e `src/lib/loja.ts` (dados públicos da loja).

Esboço por Dev Bossle · devbossle.com.br
