# GAMA OS — DOSSIÊ MESTRE COMPLETO DO SISTEMA

**Data de elaboração:** 2026-04-02
**Versão do documento:** 1.0
**Classificação:** Documento Mestre — Base para Marketing, Posicionamento, Comunicação, Estratégia Comercial e Entendimento Interno

---

# SUMÁRIO

1. [VISÃO GERAL DO APP](#1-visão-geral-do-app)
2. [VISÃO ESTRATÉGICA DO PRODUTO](#2-visão-estratégica-do-produto)
3. [MAPA COMPLETO DOS MÓDULOS](#3-mapa-completo-dos-módulos)
4. [EXPLICAÇÃO TELA POR TELA](#4-explicação-tela-por-tela)
5. [EXPLICAÇÃO BOTÃO POR BOTÃO / AÇÃO POR AÇÃO](#5-explicação-botão-por-botão--ação-por-ação)
6. [FLUXOS COMPLETOS DE NEGÓCIO](#6-fluxos-completos-de-negócio)
7. [CONEXÃO ENTRE MÓDULOS](#7-conexão-entre-módulos)
8. [REGRAS DE NEGÓCIO IMPORTANTES](#8-regras-de-negócio-importantes)
9. [LÓGICA DE AUTH / RBAC / MULTI-TENANT](#9-lógica-de-auth--rbac--multi-tenant)
10. [DADOS E BANCO](#10-dados-e-banco)
11. [DIFERENCIAIS REAIS DO APP](#11-diferenciais-reais-do-app)
12. [PROPOSTA DE VALOR](#12-proposta-de-valor)
13. [RESUMO EXECUTIVO FINAL](#13-resumo-executivo-final)

---

# 1. VISÃO GERAL DO APP

## 1.1 O que o app é

O **GAMA OS** é um **sistema de gestão empresarial completo (ERP/PIM) para oficinas de assistência técnica e lojas de tecnologia**, construído com arquitetura multi-inquilino (SaaS), operando em modelo full-stack com Next.js (frontend) e Node.js/Express (backend), banco PostgreSQL, cache Redis, e comunicação em tempo real.

Não se trata de um simples gerenciador de OS. É uma **plataforma integrada de operações** que unifica:

- **Gestão de Ordem de Serviço (OS)** — controle completo do ciclo de vida do reparo
- **PDV (Ponto de Venda)** — venda de produtos e serviços com controle de estoque
- **Financeiro completo** — transações, comissões, metas, DRE, fechamento de caixa
- **CRM embutido** — gestão de clientes com health score e tracking de atividade
- **Garantias automatizadas** — criação, rastreamento e claim de garantias
- **Orçamentos** — criação, envio, aprovação e conversão em OS
- **Gestão de equipes** — funcionários, permissões, comissões e metas
- **Relatórios e business intelligence** — relatórios operacionais, financeiros, fiscais
- **Catálogo online público** — exposição de produtos para clientes
- **Portal do cliente** — acesso público a OS e garantias via token
- **Impressão** — impressão de OS, garantias, relatórios em diversos formatos

## 1.2 Tipo de sistema

**Plataforma SaaS multi-tenant** — Cada loja (tenant) opera isoladamente com seus próprios dados, usuários, produtos, ordens e finanças. O isolamento é enforced no nível de banco de dados (storeId em todas as queries) e no nível de middleware (injeção automática de tenant).

**Stack tecnológica:**
- **Frontend:** Next.js 14+ (App Router), React, TypeScript, Zustand (estado), React Query
- **Backend:** Node.js, Express, TypeScript, Prisma ORM
- **Banco:** PostgreSQL (relacional, multi-tenant)
- **Cache:** Redis (cache de dashboard, métricas, ranking)
- **Infraestrutura:** Docker-ready, health checks, graceful shutdown, Prometheus metrics

## 1.3 Propósito principal

**Centralizar e automatizar toda a operação de uma oficina ou loja de tecnologia**, eliminando planilhas, sistemas fragmentados e retrabalho manual. O sistema é o "cérebro central" que conecta clientes, produtos, técnicos, caixa, financeiro e garantias em um fluxo contínuo e auditado.

## 1.4 Para quem ele serve

- **Lojas de assistência técnica** (celulares, computadores, eletrônicos)
- **Oficinas de reparo** (bylany, eletrodomésticos, dispositivos móveis)
- **Lojas de tecnologia** que vendem + dão suporte + fazem orçamentos
- **Redes multi-loja** (modelo SaaS com isolation por loja)

**Perfis de usuário dentro do sistema:**
- **OWNER** — Dono da loja (acesso total)
- **MANAGER** — Gerente (gestão operacional)
- **TECHNICIAN** — Técnico de reparo (foco em OS)
- **SELLER** — Vendedor (foco em PDV e vendas)
- **TECHNICIAN_SELLER** — Híbrido técnico/vendedor
- **CASHIER** — Operador de caixa
- **STOCKIST** — Gestor de estoque
- **FINANCIAL** — Responsável financeiro
- **VIEWER** — Leitura (dashboards, relatórios)
- **SUPER_ADMIN** — Admin do sistema (superusuário)

## 1.5 Problema que resolve

1. **Fragmentação** — oficina gerencia OS no papel, estoque no Excel, financeiro no sistema do banco. O GAMA OS unifica tudo.
2. **Falta de rastreabilidade** — sem histórico destatus, sem fotos, sem狠狠地 logs. O sistema audita cada ação.
3. **Perda de garantia** — cliente perde o papel da garantia. O sistema gera, rastreia e conecta automaticamente à OS ou venda.
4. **Controle financeiro fraco** — sem DRE, sem fechamento de caixa confiável, sem visão de lucro real. O financeiro do sistema entrega isso.
5. **Comissões indefinidas** — sem regra clara, sem tracking. O sistema calcula e gerencia comissões automaticamente.
6. **Escalabilidade limitada** — sem multi-loja, sem centralização. O SaaS resolve isso.
7. **Compliance LGPD** — soft delete, anonimização, portabilidade de dados — o sistema implementa nativamente.

## 1.6 Proposta central

> **Um sistema que transforma a operação caótica de uma oficina em um negócio estruturado, auditável, escalável e profissional — com controle total de ponta a ponta: do primeiro contato com o cliente até o pagamento, entrega e garantia.**

---

# 2. VISÃO ESTRATÉGICA DO PRODUTO

## 2.1 Lógica principal do app

O **coração do sistema é a Ordem de Serviço (OS)**. Tudo converge para ela:

```
Cliente chega → cria-se uma OS → atribui-se técnico → diagnostica → orçamenta →
cliente aprova → conserta → testa (quality check) → notifica retirada →
cliente paga → entrega → garantia criada automaticamente
```

A OS é o documento central que **conecta**:
- Cliente (quem deixa o aparelho)
- Técnico (quem repara)
- Produtos/Peças (o que foi usado)
- Pagamento (quanto custou)
- Garantia (o que cobre o reparo)
- Histórico (timeline completa do conserto)
- Fotos (antes, durante, depois)

A partir da OS, o sistema gera:
- **Financeiro** (transação, comissão, DRE)
- **Garantia** (automática na entrega)
- **Estoque** (movimentação de peças)
- **Metas** (metrics para vendedores/técnicos)

## 2.2 Posicionamento

O GAMA OS se posiciona como **"o ERP que fala a língua da oficina"** — diferente de ERPs genéricos que obrigam a oficina a se adaptar ao software, o GAMA OS foi modelado em torno dos fluxos reais de:
- Recebimento de aparelho com checklist
- Diagnóstico técnico
- Aprovação de orçamento
- Reparo com histórico de status
- Entrega com garantia

## 2.3 Diferenciais estruturais

1. **Imutabilidade financeira forense** — transações nunca são editadas ou apagadas. Correções são feitas via reversal entries. Isso cria uma trilha de auditoria perfeita.
2. **Automação de garantias** — garantias nascem automaticamente da entrega de OS ou venda de produto. Não dependem de ação manual.
3. **Portal do cliente** — token público que permite ao cliente acompanhar OS e consultar garantias sem login.
4. **Multi-tenant nato** — cada loja é um universo completamente isolado, com slug próprio, sem nenhum vazamento de dados entre tenants.
5. **Catálogo online** — exposição pública de produtos sem necessidade de loja online separada.
6. **CRM embutido** — cada cliente tem health score, status de saúde (new/healthy/attention/critical), tracking de inatividade e reativação.
7. **Orçamentos com cenários** — múltiplos cenários de preço/lucro por orçamento, com recomendação automática do melhor.
8. **Calculadora de OS** — preview de valores antes de salvar (mão de obra, peças, desconto, total).
9. **Compositor de relatórios** — usuário salva relatórios customizados com campos, filtros, agrupamentos e tipo de visualização.
10. **Idempotência** — pagamentos e vendas têm idempotency key para prevenir double-processing.

---

# 3. MAPA COMPLETO DOS MÓDULOS

## 3.1 Módulos Backend (API)

| Módulo | Rota Base | Descrição |
|--------|-----------|-----------|
| **auth** | `/api/auth` | Autenticação, registro de loja, login, refresh token, logout |
| **clients** | `/api/clients` | Gestão de clientes (CRM, health score, soft delete LGPD) |
| **service-orders** | `/api/service-orders` | OS completa — CRUD, status, Kanban, pagamentos, fotos |
| **os-photos** | `/api/os-photos` | Upload de fotos por fase (BEFORE/DURING/AFTER) |
| **products** | `/api/products` | Catálogo de produtos, estoque, movimientos |
| **card-machines** | `/api/card-machines` | Máquinas de cartão com configurações de taxa |
| **sales** | `/api/sales` | Vendas PDV — cálculo, criação, idempotência |
| **devices** | `/api/devices` | Aparelhos serializados (IMEI) — entrada e gestão |
| **device-purchases** | `/api/device-purchases` | Compra de aparelhos de suppliers |
| **device-tradeins** | `/api/device-tradeins` | Troca de aparelhos (trade-in) |
| **device-sales** | `/api/device-sales` | Venda de aparelhos serializados |
| **device-demands** | `/api/device-demands` | Demanda de aparelhos sob encomenda |
| **cash-registers** | `/api/cash-registers` | Abertura/fechamento de caixa, movimientos |
| **finances** | `/api/finances` | Transações, DRE, reconciliation, commissions |
| **employees** | `/api/employees` | Gestão de funcionários e permissões |
| **goals** | `/api/goals` | Metas de equipe e individuais (revenue, profit, ticket, etc) |
| **teams** | `/api/teams` | Equipes e membros |
| **warranty_engine** | `/api/warranties` | Garantias — criação, lifecycle, claims, expiração |
| **quotes** | `/api/quotes` | Orçamentos — cenários, envio, aprovação pública |
| **tasks** | `/api/tasks` | Tarefas operacionais, comerciais e recorrentes |
| **audit** | `/api/audit` | Logs de auditoria (append-only) |
| **reports_engine** | `/api/reports` | Construtor de relatórios customizados |
| **print** | `/api/print` | Impressão de OS, garantias, relatórios |
| **stores** | `/api/stores` | Gestão da loja (configurações, plano) |
| **upload** | `/api/upload` | Upload de arquivos (genérico) |
| **dashboard** | `/api/dashboard` | Métricas consolidadas do dashboard |
| **suggestions** | `/api/suggestions` | Centro de feedback/sugestões da equipe |
| **public** | `/api/public/*` | Catálogo online + portal do cliente |
| **system** | `/api/system` | Endpoints de sistema (diagnóstico) |

## 3.2 Módulos Frontend (Páginas)

| Módulo | Rota | Descrição |
|--------|------|-----------|
| **Dashboard** | `/dashboard` | Painel principal com métricas |
| **Login** | `/login` | Autenticação |
| **Registro** | `/register` | Cadastro de nova loja |
| **Clientes** | `/clientes`, `/clientes/[id]` | Lista e detalhe de clientes |
| **Ordens de Serviço** | `/ordens-de-servico`, `/ordens-de-servico/[id]`, `/ordens-de-servico/nova` | OS completa |
| **PDV** | `/pdv` | Ponto de venda |
| **Vendas** | `/vendas` | Histórico de vendas |
| **Estoque** | `/estoque`, `/estoque/catalogo`, `/estoque/editar/[id]`, `/estoque/novo`, `/estoque/historico`, `/estoque/criticos`, `/estoque/compras`, `/estoque/entrada-massa`, `/estoque/etiquetas` | Gestão de produtos e estoque |
| **Financeiro** | `/financeiro` | Transações, DRE, reconciliation |
| **Caixa** | `/caixa` | Abertura, fechamento, movimientos |
| **Garantias** | `/garantias` | Lista e gestão de garantias |
| **Orçamentos** | `/orcamentos` | Orçamentos e conversão em OS |
| **Máquinas de Cartão** | `/maquinas-cartao` | Configuração de máquinas e taxas |
| **Metas** | `/metas` | Metas e ranking de equipe |
| **Gestão de Equipe** | `/gestao-equipe` | Funcionários e permissões |
| **Tarefas** | `/tarefas` | Tarefas operacionais e comerciais |
| **Central Operacional** | `/central-operacional` | Visão unificada operacional |
| **Impressão** | `/impressao` | Impressão de documentos |
| **Relatórios** | `/relatorios`, `/relatorios/padrao/*` | Relatórios customizados e padrão |
| **Sugestões** | `/sugestoes`, `/sugestoes/enviar` | Centro de feedback |
| **Auditoria de Permissões** | `/auditoria-permissoes` | RBAC e permissões |
| **Admin** | `/admin/sugestoes` | Área administrativa |
| **TV Mode** | `/tv-mode` | Exibição em TV (dashboards) |
| **Portal Cliente** | `/portal/[token]`, `/portal/os/[id]`, `/portal/garantias` | Acesso público do cliente |
| **Catálogo** | `/catalogo` | Catálogo online público |
| **Orçamento Público** | `/orcamentos/[id]/public` | Página pública de aprovação |
| **Upload QR** | `/upload-qr/[token]` | Upload de foto via QR code |

---

# 4. EXPLICAÇÃO TELA POR TELA

## 4.1 TELA: Login (`/login`)

**Objetivo:** Autenticar usuário e estabelecer sessão.

**O que aparece:**
- Formulário com campos: email, senha
- Campo "slug da loja" (para casos de email duplicado entre lojas)
- Link para "Esqueci minha senha"
- Link para "Criar conta" (/register)

**O que o usuário pode fazer:**
- Preencher email + senha + slug (se necessário) e clicar "Entrar"
- Sistema valida credenciais, verifica se loja está ativa, se usuário está ativo
- Em caso de sucesso: redirect para `/dashboard`
- Em caso de falha: mensagem de erro (credenciais inválidas, conta desativada, múltiplas lojas sem slug)

**Fluxo backend:**
1. Normaliza email
2. Busca usuário (cross-tenant via unsafePrisma para login)
3. Valida senha bcrypt
4. Verifica isActive do usuário e da loja
5. Atualiza lastLoginAt
6. Gera JWT access token (15min) + refresh token (24h)
7. Retorna tokens + dados do usuário

**Segurança:**
- Rate limiting: 5 tentativas por 15 minutos
- Audit log em todas as tentativas (sucesso e falha)
- Email hasheado em logs de falha (LGPD)
- Grace window de 500ms no refresh para evitar race condition

---

## 4.2 TELA: Registro (`/register`)

**Objetivo:** Criar uma nova loja + usuário owner.

**O que aparece:**
- Formulário: nome da loja, slug (URL), CNPJ, telefone, endereço
- Dados do owner: nome, email, senha
- Termos de uso (LGPD consentimento)

**O que o usuário pode fazer:**
- Preencher dados e criar conta
- Sistema gera slug automático a partir do nome
- Verifica se slug está disponível
- Cria Store + User (role: OWNER) + StoreConsent
- Redireciona para dashboard

---

## 4.3 TELA: Dashboard (`/dashboard`)

**Objetivo:** Visão geral consolidada do negócio.

**O que aparece:**
- Cards de métricas: faturamento do mês, lucro do mês, OS abertas, novos clientes
- Gráfico de evolução de vendas
- Ranking de vendedores
- Metas ativas da equipe
- Lista de OS em aberto (prioridade)
- Alerts de produtos críticos (estoque baixo)

**Dados carregados:**
- StoreDailyMetrics (métricas diárias agregadas)
- DashboardSnapshot (snapshot do dia)
- Goals (metas ativas)
- ServiceOrder (OS abertas)
- Product (críticos)

**Conexões:**
- Métricas puxam de StoreDailyMetric e FinancialTransaction
- Ranking puxa de Sale e Goal
- OS abertas puxam de ServiceOrder

---

## 4.4 TELA: Ordens de Serviço Lista (`/ordens-de-servico`)

**Objetivo:** Listar todas as OS com filtros e busca.

**O que aparece:**
- Tabela com colunas: número OS, cliente, aparelho, status, técnico, valores, pagamento
- Filtros por: status, técnico, data, pagamento
- Busca por número OS ou nome do cliente
- Botão "Nova OS" (canto superior)
- Opção de visualização Kanban (toggle)
- Indicadores de métricas no topo (total abertas, em reparo, aguardando peça, entregues)

**Ações:**
- Clicar em uma OS → abre detalhes (`/ordens-de-servico/[id]`)
- Nova OS → `/ordens-de-servico/nova`
- Kanban → visualização em colunas por status

---

## 4.5 TELA: Detalhe da OS (`/ordens-de-servico/[id]`)

**Objetivo:** Visão completa e gerência de uma OS específica.

**O que aparece:**
- **Header:** número OS, status badge, prioridade, cliente, técnico
- **Bloco do Aparelho:** marca, modelo, IMEI, cor, armazenamento, senha?, condição, acessórios, padrão de desbloqueio
- **Bloco do Defeito:** defeito relatado, diagnóstico, solução
- **Checklist de Recebimento:** lista de itens com status OK/NOK/NA
- **Itens de Serviço:** tabela com nome, preço, custo, garantia, quantidade
- **Valores:** mão de obra, peças, desconto, adicional, total
- **Pagamentos:** lista de pagamentos feitos, método, valor, taxa, líquido
- **Timeline/Histórico:** todos os cambios de status com data, usuário, notas
- **Fotos:** antes/durante/depois
- **Garantia:** link para garantia criada (se entregue)
- **Portal:** token público, link para cliente acompanhar
- **CRM:** data de ganho/perda, motivo de rejeição, último contato

**Ações:**
- **Editar OS** — modifica dados, valores, itens
- **Mudar Status** — avança no workflow (combo de statuses permitidos)
- **Kanban** — move OS entre colunas
- **Adicionar Pagamento** — registra pagamento (dinheiro, PIX, cartão)
- **Calcular Pagamento** — preview de taxas de cartão
- **Upload de Fotos** — por fase (antes/durante/depois)
- **Gerar Token do Portal** — cria link público para cliente
- **Imprimir** — gera documento para impressão

---

## 4.6 TELA: Nova OS (`/ordens-de-servico/nova`)

**Objetivo:** Criar uma nova ordem de serviço.

**O que aparece:**
- **Select de Cliente** — busca existente ou cria novo
- **Select de Técnico** — opcional
- **Dados do Aparelho** — marca, modelo, IMEI, cor, armazenamento, senha (sim/não), condição, acessórios (multi-select)
- **Defeito Relatado** — textarea
- **Checklist** — lista de itens padrão com OK/NOK/NA
- **Itens de Serviço** — adiciona itens (serviços ou produtos) com preço e quantidade
- **Valores** — mão de obra (input), peças (soma dos produtos), desconto
- **Garantia** — dias de garantia (default 90)
- **Data Estimada** — picker de data
- **Notas Internas** — textarea

**Fluxo ao salvar:**
1. Valida cliente existe
2. Calcula totais (tudo no backend)
3. Gera número sequencial único por loja
4. Cria OS + ServiceItems + StatusHistory inicial
5. Decrementa estoque dos produtos utilizados
6. Cria StockMovement para cada produto
7. Emite evento SERVICE_ORDER_CREATED
8. Invalida cache do dashboard
9. Redirect para `/ordens-de-servico/[id]`

---

## 4.7 TELA: PDV (`/pdv`)

**Objetivo:** Realizar vendas rápidas no ponto de venda.

**O que aparece:**
- **Lista de Produtos** — grid/busca de produtos do catálogo
- **Carrinho de Vendas** — produtos adicionados com quantidade, preço unitário, desconto
- **Cliente** — busca/associa cliente (opcional)
- **Pagamentos** — forma de pagamento (dinheiro, PIX, cartão débito, cartão crédito, etc)
- **Parcelamento** — número de parcelas (se cartão crédito)
- **Máquina de Cartão** — seleciona máquina para calcular taxas
- **Resumo:** subtotal, desconto, total bruto, taxas, total líquido, troco
- **Caixa Aberto** — indicador se há caixa aberto

**Ações:**
- Clicar em produto → adiciona ao carrinho
- Ajustar quantidade/desconto por item
- Selecionar forma de pagamento → calcula taxas automaticamente
- Finalizar Venda → processa pagamento e库存

**Backend ao finalizar:**
1. Valida idempotency key
2. Valida estoque (PRODUTOS BLOQUEIAM se estoque insuficiente e allowNegative=false)
3. Gera número sequencial de venda
4. Cria Sale com items JSON
5. Decrementa estoque
6. Cria StockMovement
7. Cria CashMovement
8. Cria FinancialTransaction
9. Cria Warranty automaticamente para cada produto com warrantyDays > 0
10. Gera Commission via CommissionEngine
11. Emite evento SALE_CREATED

---

## 4.8 TELA: Clientes Lista (`/clientes`)

**Objetivo:** Gerenciar base de clientes.

**O que aparece:**
- Tabela: nome, telefone, CPF/CNPJ, cidade, saúde (healthStatus badge), última atividade
- Busca por nome, telefone, email
- Filtros: status (ativos/inativos)
- Indicadores: total de clientes, novos do mês, inativos

**Ações:**
- Criar cliente
- Ver detalhe → `/clientes/[id]`
- Anonimizar (LGPD) — botão com confirmação (NUNCA deleta, apenas anonimiza)

---

## 4.9 TELA: Detalhe do Cliente (`/clientes/[id]`)

**Objetivo:** Visão 360° do cliente.

**O que aparece:**
- **Dados pessoais:** nome, email, telefone, CPF/CNPJ, nascimento, endereço
- **CRM Health:** score 0-100, status (new/healthy/attention/critical), última atividade, dias desde última visita
- **Histórico de OS:** lista de OS vinculadas com status, técnico, valor
- **Histórico de Vendas:** lista de compras
- **Garantias:** garantias ativas e histórico
- **Interações/Notas:** timeline de interações (notas, ligações, reuniões, WhatsApp)
- **Orçamentos:** vinculados
- **Totais consolidados:** total gasto em OS, total em vendas, quantidade de visitas

---

## 4.10 TELA: Financeiro (`/financeiro`)

**Objetivo:** Gestão financeira completa da loja.

**O que aparece:**
- **Resumo:** saldo por conta, entradas do mês, saídas do mês
- **Transações:** tabela com data, descrição, categoria, conta, tipo (entrada/saída), valor, status
- **Filtros:** período, conta, categoria, tipo, status
- **DRE (Demonstração do Resultado):** receita, custo, despesa, lucro
- **Reconciliação:** comparação de valores entre sistema e extrato
- **Ações:** criar transação, fechar período, reabrir período

---

## 4.11 TELA: Garantias (`/garantias`)

**Objetivo:** Listar e gerenciar garantias.

**O que aparece:**
- Tabela: número, tipo (serviço/produto/aparelho), cliente, OS/venda origem, status, início, fim, días restantes
- Filtros: status (ativa/vencendo/vencida/claim/void), tipo, período
- Indicadores: total ativas, vencendo em 30 dias, vencidas, em claim

**Tipos de garantia:**
- **SERVICE** — originada de OS entregue
- **PRODUCT** — originada de venda de produto
- **DEVICE** — originada de venda de aparelho serializado

---

## 4.12 TELA: Orçamentos (`/orcamentos`)

**Objetivo:** Criar e gerenciar orçamentos.

**O que aparece:**
- Tabela: número, cliente, aparelho, status (rascunho/enviado/aprovado/rejeitado/expirado/convertido), vendedor, valores
- Filtros: status, vendedor, período
- Indicadores: total em aberto, taxa de conversão, expirados

**Ações:**
- Criar orçamento
- Adicionar cenários (até 3): cada cenário com produtos/serviços, preços diferentes, lucro diferente — recomendado automaticamente pelo sistema
- Aprovar/Rejeitar (via link público ou dentro do sistema)
- Converter em OS (se aprovado)

**Fluxo de conversão:**
1. Clica "Converter em OS"
2. Sistema cria OS copiando: cliente, aparelho, diagnóstico, itens do cenário aprovado
3. Budget status muda para CONVERTED
4. OS recebe originQuoteId

---

## 4.13 TELA: Metas (`/metas`)

**Objetivo:** Definir e acompanhar metas.

**O que aparece:**
- Metas ativas: tipo (faturamento/lucro/margem/quantidade/ticket), período, alvo, alcançado, %
- Ranking de vendedores por faturamento
- Progress de cada meta com gráfico
- Simulador de meta (projeta se vai bater baseado no ritmo atual)

**Tipos de meta:**
- **REVENUE** — faturamento bruto
- **PROFIT** — lucro
- **SALES_COUNT** — quantidade de vendas/OS
- **MARGIN** — margem de lucro
- **TICKET** — ticket médio

**Períodos:** DAILY, WEEKLY, MONTHLY, YEARLY

---

## 4.14 TELA: Gestão de Equipe (`/gestao-equipe`)

**Objetivo:** Gerenciar funcionários e suas configurações.

**O que aparece:**
- Lista de funcionários: nome, email, cargo, status, salário base
- Permissões por cargo (visualização)
- Regras de comissão por módulo

**Ações:**
- Criar funcionário (gera User + CommissionRules default)
- Editar: dados pessoais, cargo, salário, máxima desconto
- Reset senha
- Configurar comissão: módulo (PDV/OS/produto/serviço), tipo (% ou fixo), base (bruto/líquido/lucro), valor

---

## 4.15 TELA: Tarefas (`/tarefas`)

**Objetivo:** Gestão de tarefas operacionais, administrativas e comerciais.

**O que aparece:**
- Tarefas pendentes: título, tipo, prioridade, assignee, due date
- Filtros: status, tipo, assignee, data
- Calendário visual (opcional)
- Tarefas recorrentes com regra de recorrência

**Tipos:**
- **OPERATIONAL** — operacional (ligada a OS)
- **ADMINISTRATIVE** — administrativa
- **COMMERCIAL** — comercial (ligada a cliente/orçamento)
- **RECURRING** — recorrente (diária, semanal, mensal)

---

## 4.16 TELA: Central Operacional (`/central-operacional`)

**Objetivo:** Visão unificada do operacional da loja.

**O que aparece:**
- OS por status em colunas (Kanban)
- Filtros: técnico, data, prioridade
- Métricas operacionais: tempo médio de reparo, OS em aberto há mais de X dias
- Alertas de OS estagnadas (sem mudança de status em X dias)

---

## 4.17 TELA: Caixa (`/caixa`)

**Objetivo:** Controlar movimentação de caixa.

**O que aparece:**
- Status do caixa: ABERTO ou FECHADO
- Se aberto: saldo inicial, total entradas, total saídas, saldo esperado, saldo contado
- Movimentações do dia: data/hora, tipo (entrada/saída), método, valor, operador, referência
- Quebra de pagamento por método (dinheiro, PIX, débito, crédito)

**Operações:**
- **Abrir Caixa:** define saldo inicial
- **Sangria:** retira dinheiro do caixa (saída)
- **Suprimento:** adiciona dinheiro ao caixa (entrada)
- **Fechar Caixa:** conta o dinheiro, calcula diferença, registra fechamento

---

## 4.18 TELA: Máquinas de Cartão (`/maquinas-cartao`)

**Objetivo:** Configurar máquinas de cartão e taxas.

**O que aparece:**
- Lista de máquinas: nome, operadora, taxas (débito, crédito 1x, parcelamento)
- Máquinas inativas
- Indicadores: total tarifado, líquido recebido

**Configurações por máquina:**
- Nome/apelido
- Operadora
- Taxa débito
- Taxa crédito à vista
- Taxas por parcela (JSON)
- Taxa de antecipação (auto-advance)
- Tarifa fixa por transação
- Máximo de parcelas

---

## 4.19 TELA: Estoque (`/estoque`)

**Objetivo:** Gerenciar catálogo de produtos e estoque.

**O que aparece:**
- Tabela de produtos: foto, nome, marca, categoria, preço venda, custo, estoque, localização
- Filtros: categoria, marca, estoque (todos/baixo/zerado)
- Busca: nome, SKU, código de barras
- Indicadores: total de SKUs, valor total do estoque, produtos críticos

**Sub-páginas:**
- `/estoque/catalogo` — visualização em cards (loja online)
- `/estoque/editar/[id]` — edição de produto
- `/estoque/novo` — cadastro de produto
- `/estoque/historico` — histórico de movimentações
- `/estoque/criticos` — produtos com estoque baixo ou zerado
- `/estoque/compras` — entrada de estoque (compras de suppliers)
- `/estoque/entrada-massa` — importação em lote
- `/estoque/etiquetas` — geração de etiquetas

---

## 4.20 TELA: Relatórios (`/relatorios`)

**Objetivo:** Acesso aos relatórios padrões e customizados.

**Relatórios padrão disponíveis:**
- **Vendas** — por período, vendedor, produto
- **OS** — por status, técnico, período
- **Financeiro** — DRE, fluxo de caixa, por conta, por categoria
- **Equipe** — comissões, desempenho
- **Estoque** — movimento, giro, críticos
- **Clientes** — novos, inativos, por saúde
- **Aparelhos** — entrada, venda, trade-in
- **Fiscal** — notas, obrigações

**Relatórios customizados:**
- Construtor onde usuário escolhe: módulo, campos, filtros, agrupamentos, ordenação, tipo de visualização (tabela/gráfico)
- Salvar como favorito

---

## 4.21 TELA: Sugestões (`/sugestoes`)

**Objetivo:** Centro de feedback da equipe.

**O que aparece:**
- Lista de sugestões: título, categoria, status (aberta/planejada/em progresso/feita/cancelada), autor, votos
- Botão "Enviar Sugestão"
- Categorias: processo, produto, financeiro, RH, TI, outros

**Ações:**
- Enviar sugestão (título, descrição, categoria, impacto estimado, tempo economizado)
- Comentar em sugestões
- Votar (upvote)
- Mudar status (gerente/owner)

---

## 4.22 TELA: Portal do Cliente (`/portal/[token]`)

**Objetivo:** Acesso público do cliente às suas OS e garantias.

**O que aparece:**
- Identificação da loja (nome, endereço, telefone, logo)
- **OS do cliente:** número, status, aparelho, data de criação
- **Garantias do cliente:** tipo, produto/serviço, status, prazo

**Sem login.** Acesso via token único (gerado na OS ou vinculado ao cliente).

---

## 4.23 TELA: Orçamento Público (`/orcamentos/[id]/public`)

**Objetivo:** Página pública para cliente aprovar ou rejeitar orçamento.

**O que aparece:**
- Dados da loja
- Aparelho: marca, modelo, IMEI
- Diagnóstico e serviço proposto
- Cenários (se houver): nome, valores, lucro, recomendação
- Validade do orçamento

**Ações:**
- **Aprovar** — muda status para APPROVED
- **Rejeitar** — muda status para REJECTED (opcionalmente informa motivo)

---

## 4.24 TELA: Catálogo Online (`/catalogo`)

**Objetivo:** Exposição pública de produtos (sem login).

**O que aparece:**
- Grid de produtos com foto, nome, marca, preço
- Busca por nome
- Filtro por categoria
- Dados da loja (nome, endereço, WhatsApp)

**Produtos visíveis:** apenas os com `showOnline: true`

---

# 5. EXPLICAÇÃO BOTÃO POR BOTÃO / AÇÃO POR AÇÃO

## 5.1 Ações na Lista de OS

| Botão/Ação | O que faz | Backend envolvido | Banco afetado |
|-----------|-----------|-------------------|---------------|
| **Nova OS** | Abre `/ordens-de-servico/nova` | — | — |
| **Buscar** | Filtra OS por texto | GET /service-orders?q= | ServiceOrder |
| **Filtro Status** | Filtra por status | GET /service-orders?status= | ServiceOrder |
| **Filtro Técnico** | Filtra por técnico | GET /service-orders?technicianId= | ServiceOrder |
| **Kanban** | Toggle visualização | GET /service-orders?view=kanban | — |
| **Clicar OS** | Abre detalhe | GET /service-orders/:id | ServiceOrder |
| **Mover no Kanban** | Muda status por drag | PATCH /service-orders/:id/kanban | StatusHistory |

## 5.2 Ações no Detalhe da OS

| Botão/Ação | O que faz | Backend | Banco |
|-----------|-----------|---------|-------|
| **Editar OS** | Abre modo de edição | PUT /service-orders/:id | ServiceOrder, ServiceItem |
| **Salvar Edições** | Salva alterações | PUT /service-orders/:id | ServiceOrder |
| **Mudar Status** | Abre dropdown de status | PATCH /service-orders/:id/status | StatusHistory, (estorno se CANCELLED) |
| **Adicionar Pagamento** | Abre modal de pagamento | POST /service-orders/:id/payment | Payment, FinancialTransaction, CashMovement |
| **Calcular Pagamento** | Simula taxas | POST /service-orders/:id/payment/calculate | — |
| **Upload Foto** | Abre uploader por fase | POST /os-photos | OSPhoto |
| **Gerar Token Portal** | Cria link público | POST /service-orders/:id/portal-token | ServiceOrder.publicToken |
| **Imprimir OS** | Abre modal de impressão | GET /print/os/:id | — |
| **Cancelar OS** | Cancela com estorno | PATCH /service-orders/:id/status (CANCELLED) | Warranty, Commission, StockMovement |

## 5.3 Ações no PDV

| Botão/Ação | O que faz | Backend | Banco |
|-----------|-----------|---------|-------|
| **Clicar Produto** | Adiciona ao carrinho | — | — (estado local) |
| **+/- Quantidade** | Altera quantidade | — | — |
| **Desconto %** | Aplica desconto no item | — | — |
| **Remover Item** | Remove do carrinho | — | — |
| **Selecionar Cliente** | Associa cliente | — | — |
| **Forma Pagamento** | Seleciona método | POST /sales/calculate (calcula taxas) | — |
| **Parcelamento** | Define nº parcelas | POST /sales/calculate | — |
| **Selecionar Máquina** | Para cálculo de taxas | POST /sales/calculate | — |
| **Finalizar Venda** | Processa venda completa | POST /sales | Sale, StockMovement, FinancialTransaction, Warranty, Commission |
| **Abrir Caixa** | Abre caixa do dia | POST /cash-registers/open | CashRegister |
| **Fechar Caixa** | Fecha e conta | POST /cash-registers/close | CashRegister, CashMovement |

## 5.4 Ações no Financeiro

| Botão/Ação | O que faz | Backend | Banco |
|-----------|-----------|---------|-------|
| **Nova Transação** | Cria transação | POST /finances/transactions | FinancialTransaction |
| **Editar Transação** | CORRIGE via reversão | POST /finances/transactions (reversal + new) | FinancialTransaction (imutável — nunca edita) |
| **Excluir Transação** | Cria transação de reversão | POST /finances/transactions (reversal) | FinancialTransaction |
| **Fechar Mês** | Fecha período contábil | POST /finances/close-month | FinancialPeriod |
| **Reabrir Mês** | Reabre período | POST /finances/open-month | FinancialPeriod (se sem bonus pagos) |
| **Pagar Comissão** | Marca como paga | POST /finances/commissions/pay | Commission |
| **Cancelar Comissão** | Cancela pendente | POST /finances/commissions/cancel | Commission |
| **Criar Ajuste** | Cria ajuste pendente | POST /finances/adjustments | CommissionAdjustment |
| **Ver DRE** | Mostra DRE | GET /finances/dre | FinancialTransaction |
| **Reconciliação** | Compara sistema vs extrato | GET /finances/reconciliation | FinancialTransaction |

## 5.5 Ações em Garantias

| Botão/Ação | O que faz | Backend | Banco |
|-----------|-----------|---------|-------|
| **Registrar Claim** | Registra reclamação | POST /warranties/:id/claims | WarrantyClaim, FinancialTransaction (custo) |
| **Ver Detalhe** | Abre detalhes | GET /warranties/:id | Warranty |
| **Acessar via Portal** | Link público | GET /public/warranties?token= | — (público) |

## 5.6 Ações em Orçamentos

| Botão/Ação | O que faz | Backend | Banco |
|-----------|-----------|---------|-------|
| **Criar Orçamento** | Cria rascunho | POST /quotes | Quote, QuoteScenario |
| **Adicionar Cenário** | Adiciona cenário | POST /quotes/:id/scenarios | QuoteScenario, QuoteItem |
| **Marcar Recomendado** | Seleciona melhor | PUT /quotes/:id/scenarios/:sid | QuoteScenario.isRecommended |
| **Enviar** | Manda para cliente | PUT /quotes/:id/send | Quote.status → SENT |
| **Aprovar (público)** | Cliente aprova | POST /public/quotes/:id/approve | Quote.status → APPROVED |
| **Rejeitar (público)** | Cliente rejeita | POST /public/quotes/:id/reject | Quote.status → REJECTED |
| **Converter em OS** | Gera OS | POST /quotes/:id/convert | Quote.status → CONVERTED, ServiceOrder.originQuoteId |

---

# 6. FLUXOS COMPLETOS DE NEGÓCIO

## 6.1 Fluxo: Login

```
1. Usuário abre /login
2. Preenche email + senha
3. (Opcional) Preenche slug da loja (se email duplicado entre lojas)
4. Back-end:
   a. Normaliza email
   b. Busca usuário (unsafePrisma para buscar sem storeId inicialmente)
   c. Se email existe em 1 loja → OK
   d. Se email existe em +1 loja E sem slug → erro MULTIPLE_STORES
   e. Se email existe em +1 loja E com slug → encontra loja específica
   f. Valida senha bcrypt
   g. Verifica isActive usuário E isActive loja
   h. Atualiza lastLoginAt
   i. Gera access token (JWT, 15min) + refresh token (JWT, 24h)
   j. Hash SHA256 do refresh token → armazena no banco
   k. Log de auditoria (AUTH_SUCCESS ou AUTH_FAILURE)
5. Front-end armazena tokens (cookie ou localStorage)
6. Redirect para /dashboard
```

## 6.2 Fluxo: Criação de OS

```
1. Usuário abre /ordens-de-servico/nova
2. Seleciona ou cria cliente
3. (Opcional) Atribui técnico
4. Preenche dados do aparelho (marca, modelo, IMEI, etc)
5. Preenche defeito relatado
6. Preenche checklist de recebimento
7. Adiciona itens de serviço (serviços ou produtos)
   → Cada produto: decrementa estoque temporariamente (preview)
8. Sistema calcula totais em tempo real (laborCost + partsCost - discount + additionalCost)
9. Define dias de garantia (default 90)
10. Clica "Salvar"
11. Back-end (transação atômica):
   a. Valida cliente pertence à loja (storeId match)
   b. Valida técnico se fornecido
   c. Valida período financeiro aberto
   d. Valida estoque de produtos (bloqueia se sem estoque e allowNegative=false)
   e. Valida limite de desconto do usuário vs discount informado
   f. Gera número sequencial: getNextNumber('OS', storeId)
   g. Cria ServiceOrder
   h. Cria ServiceItems (cada um)
   i. Cria StatusHistory (status: OPEN)
   j. Decrementa estoque de cada produto
   k. Cria StockMovement para cada produto
   l. Audit log
   m. Emite evento SERVICE_ORDER_CREATED
   n. Invalida cache dashboard
12. Redirect para /ordens-de-servico/[id] (OS criada)
```

## 6.3 Fluxo: Andamento de OS (Status Workflow)

```
OS pode percorrer statuses na ordem:
OPEN → IN_ANALYSIS → WAITING_APPROVAL → IN_REPAIR → WAITING_PART →
QUALITY_CHECK → WAITING_PICKUP → DELIVERED

E em qualquer ponto: → CANCELLED

Cada transição de status:
1. Back-end valida:
   a. OS existe e pertence à loja
   b. Período financeiro aberto
   c. Não é o mesmo status (evita duplicidade)
   d. Permissão do usuário
2. Transação atômica:
   a. Se CANCELLED:
      - Estorna StockMovement (restaura estoque)
      - Estorna Commission (se PENDING → CANCELLED, se PAID → adjustment pendente)
      - Cancela FinancialTransaction (cria reversão)
      - Invalida Warranty (VOIDED via LifecycleEngine)
   b. Se IN_REPAIR: seta startedAt = now, approvedAt = now
   c. Se DELIVERED:
      - seta deliveredAt = now
      - Cria Warranty automática via CreationEngine.fromServiceOrder()
      - Baixa estoque definitivamente (StockMovement tipo EXIT)
   d. Se WAITING_PICKUP: baixa estoque
   e. Atualiza lastContactAt (CRM)
   f. Cria StatusHistory (from, to, user, notes)
3. Audit log com riskLevel
4. Emite evento (SERVICE_ORDER_DELIVERED se DELIVERED)
5. Invalida cache
```

## 6.4 Fluxo: Pagamento de OS

```
1. Técnico informa que OS pronta / cliente vai pagar
2. Operador abre OS e clica "Adicionar Pagamento"
3. Seleciona forma pagamento:
   - Se DINHEIRO/PIX: sem taxa
   - Se CARTÃO: seleciona máquina → calcula taxa automaticamente
4. Sistema calcula: valor bruto → taxa → valor líquido
5. Clica "Confirmar Pagamento"
6. Back-end (transação atômica):
   a. Verifica idempotency key (se existir → retorna Payment existente)
   b. Verifica caixa aberto do operador
   c. Valida OS não está CANCELLED
   d. Valida período financeiro aberto
   e. Calcula taxa de cartão (FinancialEngine.calculateCardFee)
   f. Cria Payment:
      - amount (bruto), feeAmount, netAmount
      - method, machineId, installments
      - idempotencyKey
   g. Atualiza ServiceOrder.paidAmount
   h. Verifica OVERPAYMENT (paidAmount > totalAmount → ERRO)
   i. Atualiza ServiceOrder.paymentStatus (PAID se paidAmount == totalAmount, PARTIAL se <)
   j. Cria CashMovement (IN)
   k. Cria FinancialTransaction (IN, PAID)
   l. Atualiza StoreDailyMetric (transactionsIn)
   m. Gera Commission do técnico (se houver)
   n. Audit log (riskLevel: HIGH, financialImpactCents)
7. Retorna Payment criado
8. Tela atualiza OS com novo pagamento
```

## 6.5 Fluxo: Venda no PDV

```
1. Operador abre /pdv
2. Caixa deve estar ABERTO (verifica CashRegister open do operator)
3. Operador busca/clica produtos → adiciona ao carrinho
4. (Opcional) Associa cliente
5. Seleciona forma de pagamento
   → Se cartão: seleciona máquina → sistema calcula taxa → mostra líquido
6. Clica "Finalizar"
7. Back-end (transação Serializable):
   a. Valida idempotency key (double-click prevention)
   b. Valida ownership (cliente, vendedor, máquina)
   c. Recalcula tudo (preço, desconto, taxa, total)
   d. Valida products: bloqueia se estoque insuficiente E allowNegative=false
   e. Gera número sequencial de venda
   f. Cria Sale:
      - items JSON (productId, qty, price, discount)
      - grossAmount, discount, netAmount, costAmount
      - sellerId, clientId
   g. Se DeviceTradeIn (troca): cria DeviceUnit + DeviceTradeIn
   h. Para cada item com productId E warrantyDays > 0:
      - Cria Warranty (PRODUCT) automaticamente
   i. Para cada produto: decrementa estoque + cria StockMovement (SALE)
   j. Para cada pagamento: cria CashMovement
   k. Para cada pagamento: cria FinancialTransaction
   l. Gera Commission via CommissionEngine
   m. Atualiza StoreDailyMetric
   n. Emite evento SALE_CREATED
   o. Invalida cache
8. Retorna Sale criada
9. Tela mostra comprovante
```

## 6.6 Fluxo: Criação de Garantia Automática

```
GATANTIA POR ENTREGA DE OS (automática):
1. OS muda para DELIVERED
2. LifecycleEngine (no updateStatus de OS):
   a. CreationEngine.fromServiceOrder(osId)
   b. Busca OS com cliente
   c. Calcula startDate = now (ou deliveredAt)
   d. Calcula endDate = startDate + warrantyDays (do schema OS)
   e. Verifica se já existe garantia para essa OS (idempotência)
   f. Se não existe: cria Warranty (SERVICE)
3. Garantia fica ACTIVE

GARANTIA POR VENDA (automática):
1. Sale é criada no PDV
2. Para cada item:
   a. Se productId existe E warrantyDays > 0:
      - CreationEngine.create() para WARRANTY_PRODUCT
      - cria Warranty (PRODUCT) vinculada à Sale
3. Garantia fica ACTIVE

GARANTIA POR APARELHO (automática na venda de device):
1. DeviceUnit é vendido
2. CreationEngine cria Warranty (DEVICE)
```

## 6.7 Fluxo: Orçamento → Aprovação → OS

```
1. Vendedor abre /orcamentos/nova
2. Seleciona cliente (ou cria)
3. Dados do aparelho (marca, modelo, IMEI)
4. Diagnóstico / serviço proposto
5. Adiciona cenários:
   a. Cenário A (básico): produtos/serviços mínimos, preço menor
   b. Cenário B (recomendado): completo, com markup maior
   → Sistema calcula automaticamente: grossAmount, discount, netAmount, profit, margin
   → Marca como isRecommended o que tiver melhor margem (ou o segundo cenário)
6. Define validade do orçamento
7. Clica "Salvar como Rascunho"
8. Status: DRAFT

ENVIAR ORÇAMENTO:
1. Clica "Enviar"
2. Status: SENT
3. Gera link público: /orcamentos/[id]/public
4. Cliente acessa link público
5 vê: dados da loja, aparelho, diagnóstico, cenários (destaque no recomendado)
6. Cliente escolhe:
   a. "Aprovar" → status APPROVED, approvedAt = now
   b. "Rejeitar" → status REJECTED, lostAt = now

CONVERTER EM OS (se aprovado):
1. Vendedor clica "Converter em OS"
2. Back-end:
   a. Valida status = APPROVED
   b. Identifica cenário aprovado
   c. Copia dados do cenário: items, values
   d. Copia: cliente, aparelho, diagnosis, reportedIssue
   e. Cria ServiceOrder (OPEN)
   f. Gera número OS
   g. Cria ServiceItems do cenário
   h. Cria StatusHistory (OPEN)
   i. Atualiza Quote.status → CONVERTED
   j. Define Quote.convertedToOsId = OS id
3. OS pronta para fluxo normal
```

## 6.8 Fluxo: Fechamento de Caixa

```
1. Operador abre /caixa
2. Verifica que há CashRegister com status OPEN
3. Clica "Fechar Caixa"
4. Modal solicita:
   a. Valor contado (dinheiro físico no caixa)
   b. Se diferença ≠ 0: motivo da diferença
5. Back-end (transação Serializable):
   a. Busca CashRegister open + CashMovements
   b. Calcula expectedBalance:
      = openingBalance + SUM(IN movements) - SUM(OUT movements)
   c. Calcula difference = countedBalance - expectedBalance
   d. Se |difference| > R$ 1,00 E reason == null → ERRO (obrigatório)
   e. Atualiza CashRegister:
      - closingBalance = expectedBalance
      - countedBalance = countedBalance
      - difference = difference
      - differenceNote = reason
      - status = CLOSED
      - closedAt = now
   f. Se difference != 0: cria FinancialTransaction de ajuste
   g. Cria summary JSON com breakdown
   h. Audit log
6. Caixa fica FECHADO
7. Novo operador pode abrir novo caixa
```

## 6.9 Fluxo: Claim de Garantia

```
1. Cliente retorna com produto/serviço com problema
2. Operador busca garantia (por OS, venda, ou token do cliente)
3. Clica "Registrar Reclamação"
4. Preenche: motivo, custo (em centavos), técnico que atendeu, fotos
5. Clica "Confirmar"
6. Back-end (transação):
   a. Valida Warranty existe E status = ACTIVE
   b. Cria WarrantyClaim
   c. Atualiza Warranty:
      - claimsCount++
      - totalCost += cost
      - status = CLAIMED
   d. Cria FinancialTransaction (OUT, PAID) para registrar custo da garantia
   e. Cria/atualiza TransactionCategory "Custos de Garantia"
7. Garantia fica CLAIMED
8. Custo é registrado no financeiro
```

## 6.10 Fluxo: LGPD — Anonimização de Cliente

```
1. Cliente solicita "exclusão" de seus dados
2. Equipe abre /clientes/[id]
3. Clica "Anonimizar"
4. Confirmação com warning
5. Back-end (NUNCA deleta — apenas anonimiza):
   a. Cria hash anônimo para cada PII:
      - name → "Usuário Anonimizado [hash]"
      - email → hash
      - phone → hash
      - cpfCnpj → hash
      - birthDate → null
      - address → null
   b. Define deletedAt = now
   c. NOTIFICAÇÕES: desvincula email de notificações
   d. Audit log com LGPD flag
   e. Exporta dados via exportClientData() antes de anonimizar
6. Cliente fica "invisível" — dados preservados para fins legais/fiscais
```

## 6.11 Fluxo: Período Financeiro (Fechamento de Mês)

```
1. Financeiro acessa /financeiro
2. Ao final do mês: clica "Fechar Mês"
3. Back-end:
   a. Valida período não está fechado
   b. Valida role (financial:admin ou SUPER_ADMIN)
   c. Cria/atualiza FinancialPeriod (CLOSED)
   d. SnapshotService.captura(periodo)
   e. GoalRewardEngine.evalua() → paga bonuses de metas atingidas
   f. Audit log
4. Período fica FECHADO
5. Transações não podem ser criadas/editadas nesse período
6. Owner pode reabrir: se não houver bonus pago, permite
   → Se bonus foi pago: BLOQUEIA reabertura (proteção contra retroação)
```

---

# 7. CONEXÃO ENTRE MÓDULOS

## 7.1 Mapa de Integração

```
                    ┌─────────────────────────────────────────┐
                    │              STORE (Raiz)               │
                    │  multi-tenant: tudo tem storeId          │
                    └──────────┬──────────────────────────────┘
                               │
          ┌────────────────────┼────────────────────┐
          │                    │                    │
          ▼                    ▼                    ▼
    ┌──────────┐        ┌────────────┐        ┌──────────┐
    │  CLIENT  │◄───────│     OS     │───────►│  SALE    │
    └────┬─────┘        └─────┬──────┘        └────┬─────┘
         │                   │ │                    │
         │              ┌────┘ └────┐               │
         │              ▼           ▼               │
         │        ┌──────────┐ ┌──────────┐         │
         │        │ PAYMENT  │ │SERVICE-  │         │
         │        │ (OS)     │ │ITEMS     │         │
         │        └────┬─────┘ └────┬─────┘         │
         │             │           │                │
         │             ▼           ▼                ▼
         │        ┌──────────────────────────┐  ┌───────────┐
         │        │  FINANCIAL-TRANSACTION   │◄─┤ STOCK     │
         │        │  (IN/OUT/TRANSFER)        │  │ MOVEMENT  │
         │        └──────────┬───────────────┘  └─────┬─────┘
         │                  │                         │
         │         ┌────────┴────────┐                │
         │         ▼                 ▼                ▼
         │   ┌──────────┐     ┌──────────┐      ┌──────────┐
         │   │COMMISSION│     │ WARRANTY  │      │PRODUCT   │
         │   └────┬─────┘     └─────┬─────┘      └────┬─────┘
         │        │                 │                │
         │        ▼                 ▼                │
         │   ┌──────────┐     ┌──────────┐          │
         └──►│  GOAL    │     │WARRANTY- │──────────┘
             │  (metric)│     │  CLAIM   │
             └──────────┘     └──────────┘

    CLIENT ◄─────────────────────────────► QUOTE
         │                                        │
         │                                        ▼
         │                              ┌──────────────┐
         └─────────────────────────────►│ TASK         │
                                        └──────────────┘
```

## 7.2 Detalhamento das Conexões

### OS → Cliente
- OS.clientId → Client.id
- Cliente tem: OS (quantidade, valor total, pago), healthScore, lastActivityAt

### OS → Técnico (User)
- OS.technicianId → User.id
- Técnico recebe: OSs atribuídas, comissões geradas

### OS → ServiceItem → Product
- ServiceItem.productId → Product.id (opcional)
- Quando OS usa produto: decrementa Product.stock

### OS → Payment → FinancialTransaction
- Payment.serviceOrderId → FinancialTransaction.serviceOrderId
- Cada pagamento gera: CashMovement + FinancialTransaction (IN)

### OS → Warranty (criação automática)
- Na entrega (DELIVERED): CreationEngine.fromServiceOrder()
- warranty.serviceOrderId → ServiceOrder.id
- warranty.type = SERVICE

### OS → Quote
- ServiceOrder.originQuoteId → Quote.id (origem)
- Quote.convertedToOsId → ServiceOrder.id (destino)

### Sale → Product (estoque)
- Sale.items contém productId
- Criação de Sale: decrementa Product.stock + StockMovement (SALE)

### Sale → Warranty (criação automática)
- Para cada item com warrantyDays > 0: cria Warranty (PRODUCT)

### Sale → Commission
- Commission.saleId → Sale.id
- Commission.userId → User.id (vendedor)

### Sale → CashRegister
- Sale gera CashMovement no caixa aberto do operador

### FinancialTransaction → Account/CostCenter/Category
- Todas têm: accountId, costCenterId, categoryId
- Permite categorização completa no DRE

### FinancialTransaction → CardMachine
- Se paymentMethod = cartão: guarda machineId + snapshots de nome/operadora
- Permiteconciliação por máquina

### Client → ClientInteraction (CRM)
- Cada interação: NOTE, CALL, MEETING, WHATSAPP
- Atualiza: Client.healthScore, Client.lastActivityAt, Client.healthStatus

### Quote → QuoteScenario → QuoteItem
- Quote → QuoteScenario (1:N)
- QuoteScenario → QuoteItem (1:N)
- QuoteItem pode ser: PRODUCT ou SERVICE
- Cenários permitem comparar preços/lucro antes de aprovar

### Goal → Commission
- Meta atingida → GoalRewardEngine paga bonus
- Bonus gera Commission com goalId e period

### Product → StockMovement
- Tracking completo de entradas e saídas
- Tipos: ENTRY, EXIT, SALE, OS, WARRANTY_CLAIM, ADJUSTMENT

### DeviceUnit → Sale/TradeIn
- Aparelho serializado pode ser: vendido, dado em troca, reservado

---

# 8. REGRAS DE NEGÓCIO IMPORTANTES

## 8.1 Numeração Sequencial

- **OS:** `SequenceService.getNextNumber('OS', storeId)` — cada loja tem sua sequência
- **Sale:** `SequenceService.getNextNumber('SALE', storeId)` — por loja
- **Quote:** `SequenceService.getNextNumber('QUOTE', storeId)` — por loja
- **Task:** `SequenceService.getNextNumber('TASK', storeId)` — por loja

Todas usam **upsert atômico** para evitar duplicidade em concorrência.

## 8.2 Imutabilidade Financeira

**REGRA DE OURO:** `amount` e `type` de FinancialTransaction são **IMUTÁVEIS**.

- **Update:** nunca altera — cria transação de REVERSÃO (tipo oposto, mesmo amount) + nova transação
- **Delete:** nunca deleta fisicamente — cria transação de reversão
- **Rationale:** trilha de auditoria perfeita, conformidade fiscal, impossível esconder transação

## 8.3 Idempotência

- **Payment:** `idempotencyKey` (storeId + key único) — se duplicado, retorna Payment existente
- **Sale:** `idempotencyKey` — mesma lógica
- **Rationale:** previne double-processing por clique duplo, retry de rede, falhas em分布式 transações

## 8.4 Controle de Estoque

| Situação | Comportamento |
|----------|---------------|
| `isOnDemand: true` | Permite estoque negativo (produção sob demanda) |
| `allowNegative: true` + estoque 0 | WARNING mas permite venda |
| `allowNegative: false` + estoque 0 | **BLOQUEIA** venda/OS |
| Estoque + produto novo | Cria StockMovement (ENTRY) |
| OS cancelada com produto | **RESTAURA** estoque (reverte StockMovement) |
| Venda realizada | cria StockMovement (SALE) — decrementa |

## 8.5 Períodos Financeiros

- Validar `PeriodService.validatePeriodOpen()` em toda operação financeira
- Período **FECHADO:** apenas `SUPER_ADMIN` ou `OWNER` podem criar transações (exceção)
- Reabertura: **BLOQUEADA** se houver bonus já pagos no período (proteção)
- Fechamento: captura snapshot para DRE histórico

## 8.6 Comissões

| Evento | Comission PENDING | Comission PAID |
|--------|-------------------|----------------|
| Venda/OS cancelada | Cancelada | Ajuste pendente (não reverte automático) |
| Venda/OS delivery | Gerada | — |
| Meta batida | Bonus gerado | Pago via close-month |

- `CommissionRule`: define por módulo (pdv/os/product/service), tipo (%/fixo), base (gross/net/profit)
- Lock pessimista (`SELECT FOR UPDATE`) ao calcular para evitar race condition

## 8.7 Garantias

| Origem | Tipo | Gatilho |
|--------|------|---------|
| OS entregue | SERVICE | Status → DELIVERED |
| Venda de produto | PRODUCT | Criação de Sale (se warrantyDays > 0) |
| Venda de device | DEVICE | Venda de DeviceUnit |

- **Validade:** startDate + warrantyDays
- **Cancellation:** se OS/Sale cancelada → LifecycleEngine.void()
- **Claim:** registra custo, atualiza status → CLAIMED

## 8.8 LGPD

| Dado | Tratamento |
|------|------------|
| Cliente deletado | `deletedAt = now` (soft delete), NUNCA hard delete |
| Anonimização | Substitui PII por hashes, mantém para compliance |
| Exportação | `exportClientData()`: OS, vendas, garantias, interações |
| Consentimento | `StoreConsent` para MARKETING, DATA_PROCESSING, WHATSAPP, TERMS |
| Audit log | Nunca apaga — append-only |

## 8.9 Multi-Tenancy

**REGRA:** toda query, create, update, delete **DEVE** incluir `storeId`.

- `injectTenant` middleware: extrai `storeId` do JWT e injeta em `req`
- Queries com Prisma: sempre usar `where: { storeId }`
- UPDATE/DELETE: `where: { id, storeId }` — previne cross-tenant
- `OwnershipHelper`: valida que registros pertencem à loja

## 8.10 Autorização (RBAC)

| Papel | Acesso |
|-------|--------|
| `SUPER_ADMIN` | Total (todas as lojas) |
| `OWNER` | Total na própria loja |
| `MANAGER` | Operacional completo na loja |
| `TECHNICIAN` | OS próprias, produtos (leitura) |
| `SELLER` | PDV, vendas, clientes |
| `CASHIER` | Caixa, PDV |
| `VIEWER` | Leitura apenas (dashboards, relatórios) |
| `FINANCIAL` | Módulo financeiro completo |

Wildcards: `*:*` (tudo), `service_orders:*` (módulo completo), `*:read` (leitura)

## 8.11 Workflow de Status da OS

```
                 ┌──────────────────────────────────────────┐
                 │                                          │
                 ▼                                          │
OPEN ──► IN_ANALYSIS ──► WAITING_APPROVAL ──► IN_REPAIR ──► WAITING_PART
                                                            │
                                        ┌───────────────────┘
                                        │
                                        ▼
                              QUALITY_CHECK ──► WAITING_PICKUP ──► DELIVERED

De QUALQUER status (exceto DELIVERED): ──► CANCELLED
```

- Status não pode regredir (exceto para CANCELLED)
- Cancelamento de OS: estorno completo (estoque, comissões, transações, garantias)

## 8.12 Validação de Desconto

- `User.maxDiscount` (% máximo que o usuário pode descontar)
- Ao criar OS ou Sale: `discount` é validado contra o `maxDiscount` do operador
- Se discount > maxDiscount: **BLOQUEADO**

## 8.13 Portal do Cliente

- `ServiceOrder.publicToken` (cuid único) — acesso sem login
- `Client.portalToken` — acesso à lista de OS e garantias
- Links: `/portal/[token]` (token da OS) e `/portal/os/[id]` (token do cliente)
- Não requer autenticação — mas token é unpredictável (cuid)

---

# 9. LÓGICA DE AUTH / RBAC / MULTI-TENANT

## 9.1 Autenticação

**Stack:**
- JWT (JSON Web Token) para sessão stateless
- Access token: 15 minutos, contém `sub` (userId), `storeId`, `role`, `permissions`, `jti`
- Refresh token: 24 horas, contém `sub`, `storeId`, `jti`
- Refresh token hash (SHA256) armazenado no banco para revogação

**Fluxo de Login:**
```
POST /api/auth/login
Body: { email, password, slug? }

1. unsafePrisma.user.findFirst({ where: { email } })
2. bcrypt.compare(password, user.passwordHash)
3. prisma.store.findUnique({ where: { id: user.storeId } })
4. Valida isActive(user) && isActive(store)
5. user.update({ lastLoginAt: now })
6. jwt.sign({ sub: user.id, storeId, role, permissions, jti }, SECRET, { expiresIn: '15m' })
7. jwt.sign({ sub: user.id, storeId, jti }, SECRET, { expiresIn: '24h' })
8. Hash refresh token SHA256 → prisma.refreshToken.create()
9. Retorna: { user, store, accessToken, refreshToken }
```

**Fluxo de Refresh:**
```
POST /api/auth/refresh
Cookie: refreshToken

1. Extrai jti do refresh token
2. Grace window 500ms (Redis lock) — evita race multi-aba
3. prisma.refreshToken.findUnique({ where: { tokenHash } })
4. Valida: not revoked, not expired
5. prisma.refreshToken.update({ where: { id }, data: { isRevoked: true } }) — revoga old
6. jwt.verify(old refresh)
7. user = prisma.user.findUnique({ where: { id: userId } })
8. Novo par de tokens
9. Redis: grace window set (500ms)
10. Retorna novos tokens
```

**Logout:**
```
POST /api/auth/logout

1. jwt.verify(accessToken)
2. Redis SETEX revoked:{jti} 900 (15min TTL) — revoga access
3. prisma.refreshToken.update({ where: { tokenHash }, data: { isRevoked: true } })
```

## 9.2 Middleware de Autenticação

```typescript
// authenticate.ts
1. Extrai token de Authorization: Bearer <token> OU cookie
2. jwt.verify(token, SECRET)
3. Redis: GET revoked:{jti} → se existe, 401
4. req.user = { userId, storeId, role, permissions }
```

## 9.3 Middleware de Tenant

```typescript
// injectTenant.ts
1. req.storeId = req.user.storeId (DO JWT — nunca do body/query)
2. Log in dev: "Injecting tenant: {storeId}"
3. Todos os serviços usam req.storeId para queries
```

## 9.4 RBAC (Role-Based Access Control)

```typescript
// globalRbacMiddleware.ts
1. Se SUPER_ADMIN ou OWNER → next() (acesso total)
2. Busca ROLE_PERMISSIONS[role] (mapeamento estático)
3. Para cada permissão requerida na rota:
   a. Verifica se role tem a permissão
   b. Suporta wildcards: service_orders:* verifica se tem service_orders:alguma
4. Se não tem → 403 Forbidden
```

**Mapeamento de Permissões (backend/src/config/permissions.ts):**
```
SUPER_ADMIN: [*:*]
OWNER: [*:*]
MANAGER: [service_orders:*, clients:*, products:*, sales:*, finances:read, ...]
TECHNICIAN: [service_orders:read, service_orders:update(own), products:read]
CASHIER: [cash_registers:*, sales:create, ...]
VIEWER: [*:read]
...
```

## 9.5 Rate Limiting

| Rota | Limite |
|------|--------|
| `/api/auth/login` | 5/15min por IP |
| `/api/auth/register` | 3/15min por IP |
| `/api/auth/refresh` | 60/min por token |
| `/api/public/*` | 100/min |
| `/api/*` (geral) | 300/min |
| `/api/reports/*` | 100/min |
| `/api/system/*` | 100/min |

## 9.6 Auditoria de Segurança

**SecurityEvent** (append-only, sem storeId):
- AUTH_FAILURE (email não existe, senha errada, conta desativada, multi-loja sem slug)
- TOKEN_REPLAY_SUSPECTED (refresh token reutilizado)
- UNSAFE_PRISMA_ACCESS (tentativa de acesso cross-tenant)
- BRUTE_FORCE_DETECTED (múltiplas falhas)
- CROSS_TENANT_ACCESS (tentativa de acessar dado de outra loja)

---

# 10. DADOS E BANCO

## 10.1 Entidade Central: Store

`Store` é a raiz do multi-tenant. Todas as outras entidades (excens SecurityEvent) têm `storeId`.

**Store conecta:**
- `User` (funcionários)
- `Client` (clientes)
- `ServiceOrder` (OS)
- `Sale` (vendas)
- `Product` (estoque)
- `FinancialTransaction` (finanças)
- `CashRegister` (caixa)
- `CardMachine` (máquinas)
- `Warranty` (garantias)
- `Quote` (orçamentos)
- `Goal` (metas)
- `CommissionRule` (regras de comissão)
- `Team` (equipes)

## 10.2 Modelagem de Dados — Principais Relações

```
Store (1) ───┬─── (N) User
             ├─── (N) Client
             ├─── (N) ServiceOrder ──┬─── (N) StatusHistory
             │                        ├─── (N) Payment ─────┬─── (N) FinancialTransaction
             │                        ├─── (N) ServiceItem   ├─── (N) StockMovement
             │                        ├─── (N) OSPhoto       └─── Product
             │                        ├─── (N) Warranty ─────┬─── (N) WarrantyClaim
             │                        │                      └─── Client
             │                        ├─── (1) Quote (originQuoteId)
             │                        └─── (N) Task
             ├─── (N) Sale ────────────┼─── (N) Warranty (PRODUCT)
             │                         ├─── (N) DeviceTradeIn
             │                         ├─── (N) CashMovement
             │                         └─── (N) FinancialTransaction
             ├─── (N) Product ─────────┬─── (N) StockMovement
             │                          └─── (N) QuoteItem
             ├─── (N) CashRegister ────┼─── (N) CashMovement
             ├─── (N) FinancialTransaction
             ├─── (N) CardMachine
             ├─── (N) BankAccount
             ├─── (N) CostCenter
             ├─── (N) TransactionCategory
             ├─── (N) CommissionRule ───┬─── (N) Commission
             ├─── (N) Goal ─────────────┴─── (N) Commission (bonus)
             ├─── (N) Team ────────────────┬─── (N) TeamMember
             ├─── (N) Quote ───────────────┬─── (N) QuoteScenario
             ├─── (N) Task                 │
             └─── (N) DeviceUnit ──────────┴─── (N) DevicePurchase
```

## 10.3 Enums Principais

```prisma
// Status de OS
OPEN, IN_ANALYSIS, WAITING_APPROVAL, IN_REPAIR, WAITING_PART,
QUALITY_CHECK, WAITING_PICKUP, DELIVERED, CANCELLED

// Prioridade de OS
LOW, NORMAL, HIGH, URGENT, EXPRESS

// Status de pagamento
PENDING, PAID, PARTIAL, REFUNDED, CANCELLED

// Método de pagamento
CASH, PIX, CREDIT_CARD, DEBIT_CARD, BANK_TRANSFER,
INSTALLMENT, VOUCHER, INTERNAL_CREDIT, OTHER

// Status de venda
COMPLETED, CANCELLED, REFUNDED

// Status de garantia
ACTIVE, EXPIRING, EXPIRED, CLAIMED, VOIDED

// Status de orçamento
DRAFT, SENT, APPROVED, REJECTED, EXPIRED, CONVERTED

// Status de tarefa
PENDING, IN_PROGRESS, COMPLETED, CANCELLED, BLOCKED

// Tipo de garantia
SERVICE, PRODUCT, DEVICE

// Tipo de movimento de estoque
ENTRY, EXIT, SALE, OS, WARRANTY_CLAIM, ADJUSTMENT

// Roles
SUPER_ADMIN, OWNER, MANAGER, TECHNICIAN, CASHIER,
SELLER, TECHNICIAN_SELLER, STOCKIST, VIEWER, FINANCIAL, DEV
```

## 10.4 Campos em Centavos

Para evitar erros de ponto flutuante, **todos os valores monetários são armazenados como inteiros (centavos)**:

- `laborCost`, `partsCost`, `discount`, `additionalCost`, `totalAmount`, `paidAmount` (ServiceOrder)
- `grossAmount`, `netAmount`, `costAmount`, `discount` (Sale)
- `amount`, `originalAmount`, `feeAmount`, `grossAmount`, `rewardAmount` (FinancialTransaction)
- `paidAmount` (Commission)
- `baseSalary` (User)
- `transactionsIn`, `transactionsOut` (StoreDailyMetric)
- `revenue`, `profit` (DashboardSnapshot)

## 10.5 Dados JSON

Campos `Json` no Prisma para dados semânticamente estruturados mas flexíveis:

- `Store.linkBioConfig` — configuração do link bio público
- `Store.settings` — configurações diversas da loja
- `ServiceOrder.accessories` — lista de acessórios
- `ServiceOrder.checklist` — checklist de recebimento
- `Sale.items` — itens da venda (productId, qty, price, discount)
- `Sale.tradeIn` — dados de troco
- `CashRegister.summary` — resumo do fechamento
- `Goal.rewardTiers` — faixas de bônus por % de atingimento
- `CommissionRule.value` — Decimal para % e valores
- `Task.recurringRule` — regra de recorrência
- `SavedReport.config` — configuração do relatório (campos, filtros, visualização)
- `OSPhoto` — fotos por fase
- `QuoteScenario` — cenários de orçamento

## 10.6 Soft Delete (LGPD)

Entidades com `deletedAt DateTime?` (soft delete):
- `User`
- `Client`

**NUNCA deletar fisicamente.** Queries devem filtrar `deletedAt: null`.

---

# 11. DIFERENCIAIS REAIS DO APP

Baseado na análise profunda do código, os diferenciais reais e não-genéricos são:

## 11.1 Imutabilidade Financeira Forense
Nenhuma transação é editada ou apagada. Correção = reversal + new entry. Isso cria uma trilha de auditoria que nenhum outro sistema dessa categoria oferece de forma tão rigorosa.

## 11.2 Garantia Automática de Origem
Garantias não são criadas manualmente. Nascem automaticamente quando uma OS é entregue ou um produto é vendido. Zero chance de esquecer de criar garantia.

## 11.3 Portal do Cliente Sem Login
Cliente acompanha OS e garantias por token público (cuid unpredictável). Não precisa de conta, não precisa de app. Apenas o link.

## 11.4 Orçamentos com Cenários Comparativos
Sistema de cenários permite criar múltiplas propostas de preço/lucro para o mesmo serviço, com recomendação automática. Cliente aprova online via link público.

## 11.5 Multi-Tenant Isolado com Slug
Cada loja tem seu próprio subdomain/slug. Users com email duplicado em lojas diferentes são resolvidos automaticamente. Isolamento total no nível de query.

## 11.6 Controle de Estoque com Bloqueio Forense
Produtos não-OnDemand bloqueiam venda/OS se estoque = 0. Estoque nunca fica negativo por descuido — o sistema enforced isso em transação.

## 11.7 CRM Nativo com Health Score
Cada cliente tem score 0-100 e status de saúde (new/healthy/attention/critical). Inatividade é detectada automaticamente (inactiveLevel). Sistema aiding reativação.

## 11.8 Idempotência em Operações Financeiras
Pagamentos e vendas têm idempotency key. Cliques duplos, retries de rede, falhas em load balancers — nada causa transação duplicada.

## 11.9 Composer de Relatórios
Usuário monta relatórios customizados: escolhe campos, filtros, ordenação, agrupamento, visualização. Salva como favorito. Sistema não é engessado — usuário cria seus próprios reports.

## 11.10 Metas com Simulador
Não só define meta — o sistema projeta se vai bater baseado no ritmo atual de vendas/OS. Ajuda manager a tomar decisão baseada em dados.

## 11.11 Validação Server-Side Completa
Preços de produtos validados no backend (não confia no client). Desconto validado contra maxDiscount do operador. Estoque validado atomicamente. Anti-fraude built-in.

## 11.12 LGPD Compliance Nativo
Soft delete, anonimização (não exclusão), portabilidade de dados, consentimento granular. Sistema preparado para LGPD sem precisar de gambiarras.

## 11.13 Driver de Taxa de Cartão Customizado
Cada máquina de cartão tem suas próprias taxas por método (débito/credit-1x/credit-parcelado). Cálculo de taxa feito no backend com precisão de centavos.

## 11.14 Fotos por Fase da OS
Upload de fotos em 3 fases: BEFORE (recebimento), DURING (durante reparo), AFTER (resultado). Portal do cliente vê essas fotos. Evidência visual completa.

## 11.15 Teams e Metas de Equipe
Metas podem ser individuais ou de time. Ranking de vendedores por performance. Bônus atrelado a meta batida — pago automaticamente no fechamento do mês.

---

# 12. PROPOSTA DE VALOR

## 12.1 Por que esse sistema importa

O GAMA OS resolve o problema fundamental de **desorganização operacional** que toda oficina ou loja de tecnologia enfrenta ao escalar:

- De 5 OS/mês para 200 OS/mês: planilha não aguenta
- De 1 técnico para 5 técnicos: sem controle de quem está fazendo o quê
- De 1 máquina de cartão para 3: sem saber quanto cada uma está rendendo
- De 1 loja para 3: sem visibilidade consolidada

## 12.2 Por que alguém compraria

| Dor | Solução GAMA OS |
|------|----------------|
| "Perco OS no papel" | OS digital com histórico de status completo |
| "Cliente liga perguntando status" | Portal do cliente — ele mesmo acompanha |
| "Esqueço de dar garantia" | Garantia automática na entrega |
| "Não sei quanto estou lucrando" | DRE integrado, não precisa exportar |
| "Caixa nunca bate" | Fechamento com diferença obrigatoria ter razão |
| "Comissão do técnico como cálculo?" | CommissionEngine com regras por módulo/base |
| "Preciso de relatório customizado" | Composer de relatórios — usuário cria |
| "Vendedor dá desconto aleatório" | maxDiscount por usuário — sistema bloqueia |
| "Cliente some e não sei quem é" | CRM com health score, inatividade detectada |
| "Minha loja tem 3 filiais" | Multi-tenant comisolamentoperfeito |

## 12.3 Que valor ele entrega

- **Eficiência operacional:** processo de OS fluido, do recebimento à entrega
- **Visibilidade financeira:** DRE, caixa, comissões — tudo em tempo real
- **Rastreabilidade:** cada ação é logada, cada transação é imutável
- **Experiência do cliente:** portal próprio, garantia automática, sem surpresa
- **Compliance:** LGPD, segurança, auditoria
- **Escalabilidade:** SaaS multi-loja, adiciona loja em minutos

## 12.4 Qual sua essência

> **O GAMA OS é um sistema de gestão de operações de serviço e venda que transforma processos manuais e fragmentados em um fluxo digital estruturado, auditável e automatizado — com controle financeiro integrado e experiência do cliente moderna.**

---

# 13. RESUMO EXECUTIVO FINAL

## O que o sistema é

**GAMA OS** é um **ERP SaaS multi-inquilino** para oficinas de assistência técnica e lojas de tecnologia. Opera como plataforma integrada que conecta gestão de OS, PDV, financeiro, CRM, garantias, estoque, equipes e relatórios em um único sistema.

## O que ele faz

Gerencia o ciclo de vida completo de:
- **Ordens de Serviço** — desde o recebimento do aparelho até a entrega com garantia
- **Vendas PDV** — com controle de estoque, taxas de cartão e comissões automáticas
- **Financeiro** — transações, DRE, fechamento de caixa, comissões, metas
- **Clientes** — CRM com health score, tracking de inatividade, portal público
- **Produtos/Estoque** — cadastro, movimentação, alertas de críticos,serialização
- **Orçamentos** — cenários, aprovação pública, conversão em OS
- **Garantias** — criação automática, lifecycle, claims, expiração
- **Equipes** — funcionários, permissões RBAC, times, metas, ranking
- **Relatórios** — construtor customizado + relatórios padrão
- **Impressão** — documentos profissionais em múltiplos formatos

## Como ele funciona

Arquitetura **cliente-servidor** com:
- **Frontend:** Next.js App Router, React, TypeScript, Zustand, React Query
- **Backend:** Node.js + Express + TypeScript + Prisma ORM
- **Banco:** PostgreSQL (relacional, multi-tenant)
- **Cache:** Redis (dashboard, ranking, métricas)
- **Segurança:** JWT (access + refresh rotativo), RBAC, rate limiting, audit log

Fluxo de dados:
```
Cliente → OS → Técnico → Pagamento → Garantia
                    ↓
              Financeiro ← Estoque
                    ↓
              Comissão/Meta
```

## Por que é relevante

Porque resolve um problema real: **oficinas e lojas de tecnologia precisam digitalizar, organizar e escalar suas operações** — e a maioria das soluções do mercado ou é genérica demais (ERP padrão) ou específica demais (só OS, só PDV). O GAMA OS é o meio-termo: abrangente o suficiente para cobrir toda a operação, mas modelado especificamente para o fluxo de oficina.

## Estrutura geral

- **27 módulos backend** (auth, clients, service-orders, sales, finances, warranty, quotes, goals, etc.)
- **40+ páginas frontend** (dashboards, CRUDs, relatórios, portais públicos)
- **40+ models no banco** com dezenas de enumse relacionamentos complexos
- **Arquitetura multi-tenant** com isolamento total por storeId
- **Imutabilidade financeira** para auditoria perfeita
- **Automação de garantias** na origem (OS deliver ou venda)
- **Portal público do cliente** sem login

## Lógica principal

O **centro do sistema é a Ordem de Serviço (OS)**. A partir dela, o sistema gera automaticamente:
- Movimentação de estoque (peças utilizadas)
- Transações financeiras (pagamentos)
- Comissões (para o técnico)
- Garantias (na entrega)
- Métricas (para metas e ranking)

Tudo parte da OS e tudo converge de volta para ela — criando um ciclo operacional completo, auditado e automatizado.

## Diferenciais

1. Imutabilidade financeira forense
2. Garantia automática de origem
3. Portal do cliente sem login
4. Orçamentos com cenários comparativos
5. Multi-tenant isolado com slug
6. Bloqueio forense de estoque
7. CRM nativo com health score
8. Idempotência em operações financeiras
9. Composer de relatórios
10. Metas com simulador
11. LGPD compliance nativo
12. Fotos por fase da OS
13. Times e metas de equipe
14. Validação server-side completa
15. Driver de taxa de cartão customizado

---

**FIM DO DOSSIÊ MESTRE**

*Documento elaborado via Auditoria Forense Máxima em 2026-04-02*
*Baseado na análise de: frontend (Next.js + React), backend (Node.js/Express + Prisma), banco (PostgreSQL schema completo com 40+ models)*
