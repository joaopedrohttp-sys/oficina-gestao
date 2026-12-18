# Gestão de oficina: fase 1

Next.js 15 + Supabase (banco, login e fotos) + Vercel. Multiempresa: cada oficina só vê os próprios dados (RLS no banco).

## O que a fase 1 faz
- Login e criação da oficina (quem cria vira **master**). Papéis: master, admin, financeiro, atendimento, mecânico.
- **Busca única** por nome (tolera erro de digitação), CPF/documento, telefone, placa ou data (dd/mm). Agenda do dia.
- Cadastro de cliente com CPF, DNI (Argentina), cédula (Paraguai) e telefone internacional; veículo pela placa.
- **OS** com serviços por categoria, mecânico por item, etapas e total. Link do portal enviado pelo WhatsApp (link wa.me, sem API ainda).
- **Check-in com fotos** pela câmera do celular (reduzidas antes de enviar, guardadas em bucket privado).
- **Comissões**: regra específica serviço+mecânico, depois % do serviço, depois % do mecânico (fica gravada no item). Fechamento semanal, quinzenal ou mensal, contando só OS pagas.
- **Portal do cliente** por link com token: status, serviços e histórico do veículo.
- Registro de alterações (audit_log) em OS, itens e clientes.

## Módulo 2: agenda e verificação em duas etapas
- **Agenda** (`/agenda`): dia a dia, novo agendamento (busca o cliente, escolhe mecânico, data, hora e duração), confirmar, concluir, faltou, cancelar e **abrir a OS** direto do agendamento. O banco impede dois agendamentos no mesmo horário para o mesmo mecânico.
- **Verificação em duas etapas** (`/seguranca`): ativa o app autenticador (TOTP). Quem ativar passa a digitar o código a cada acesso. Master, admin e financeiro veem um aviso até ativar.
- Migração: `supabase/migrations/0002_agenda.sql`. Horários no fuso de Brasília.
- Antes de usar o 2FA, confira no Supabase (Authentication, Multi-Factor) se o TOTP está ligado.

## Módulos 3, 4 e 5
- **Estoque** (`/estoque`): peças com saldo, mínimo, custo médio e preço de venda; entrada manual; **entrada por XML de NF-e** (`/estoque/nota`) com ICMS, IPI, ST, PIS e COFINS por item e custo calculado conforme a configuração fiscal da oficina. **Peça de giro** lançada direto na OS, sem criar saldo. Peça usada na OS baixa o estoque; remover da OS devolve. Peça não gera comissão.
- **Contas** (`/contas`): contas a pagar (geradas pelas parcelas da nota ou lançadas à mão), gastos internos, resumo da semana (destaque na segunda-feira), atrasadas e aviso com a antecedência definida pelo master.
- **Contabilidade** (`/contabilidade`): pacote por período, liberado pelo financeiro; depois de liberado, baixa CSV de contas, comissões, OS pagas e notas de compra.
- **CRM** (`/crm`): lembretes de manutenção por data e km (regras por serviço), leads por etapa, reativação de clientes inativos. O contato abre o WhatsApp com a mensagem pronta e fica registrado, e só para cliente que autorizou.
- Migrações: `0003_estoque.sql`, `0004_financeiro.sql`, `0005_crm.sql`. XML de exemplo para testar: `exemplos/nfe_exemplo.xml`.

## Ainda não está nesta versão
Limite de acessos por licença, envio automático de lembretes (hoje o contato abre o WhatsApp para a pessoa enviar), WhatsApp oficial, emissão de notas fiscais, entrega automática do pacote na pasta da contabilidade, XML original da nota guardado para a contabilidade, consulta por placa, importação de sistemas antigos, módulo de planos e precificação, documentos legais e white label completo (hoje só a cor), IA e campanhas sazonais.

## Como colocar no ar
1. **Supabase**: o projeto `oficina-gestao` já foi criado e a migração já foi aplicada nele (URL e chave pública estão em `.env.example`). Falta só, em Authentication, definir a Site URL com o endereço da Vercel. Para criar outro projeto, rode `supabase/migrations/0001_base.sql` no SQL Editor.
2. **GitHub**: crie um repositório vazio e rode `git init && git add . && git commit -m "fase 1" && git branch -M main && git remote add origin <url> && git push -u origin main`.
3. **Vercel**: Add New Project, importe o repositório e preencha as variáveis de `.env.example`. Faça o deploy.
4. Abra o site, crie a conta, crie a oficina, cadastre mecânicos e serviços em Cadastros.

Local: `cp .env.example .env.local`, preencha e rode `npm install && npm run dev`.

## Segurança
Use só a chave **anon** no app. Nunca coloque a chave service_role no repositório nem em variável NEXT_PUBLIC.
