<div align="center">

# 🛒 Nova Aurora Store Test Lab

**E-commerce fictício criado como laboratório de estudos para QA e automação de testes.**

Teste manualmente, valide APIs, consulte o banco, encontre bugs e automatize.

[![Acessar a aplicação](https://img.shields.io/badge/🚀%20Acessar%20a%20aplica%C3%A7%C3%A3o-novaaurorastore.vercel.app-4F46E5?style=for-the-badge)](https://novaaurorastore.vercel.app/login)

![Status](https://img.shields.io/badge/status-em%20evolu%C3%A7%C3%A3o-orange?style=for-the-badge)
![Ambiente](https://img.shields.io/badge/ambiente-laborat%C3%B3rio%20de%20testes-14B8A6?style=for-the-badge)

![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)
![Swagger](https://img.shields.io/badge/Swagger-85EA2D?style=for-the-badge&logo=swagger&logoColor=black)
![Google AI Studio](https://img.shields.io/badge/Google%20AI%20Studio-4285F4?style=for-the-badge&logo=google&logoColor=white)
![Claude](https://img.shields.io/badge/Claude-D97757?style=for-the-badge&logo=anthropic&logoColor=white)

</div>

---

## 📖 Sobre o projeto

A **Nova Aurora Store** é uma loja virtual completa, com regras de negócio reais, banco de dados persistente e três perfis de acesso. Ela foi criada para que equipes e estudantes de **QA** pratiquem em uma aplicação parecida com as do dia a dia, sem risco, usando apenas **dados fictícios**.

Aqui você pode praticar:

- ✅ Testes manuais (positivos, negativos, exploratórios e de validação)
- 🔌 Testes de API com Swagger e Postman
- 🗄️ Consultas e validações no banco de dados (SQL)
- 🤖 Automação com **Selenium WebDriver + Java**, **Playwright** e **Cypress**
- 🥒 BDD com Gherkin e Cucumber

> ⚠️ **Ambiente exclusivo para estudos.** Não utilize dados reais (CPF, e-mail, telefone, endereço ou cartão).

---

## 🔗 Acesse agora

👉 **[https://novaaurorastore.vercel.app/login](https://novaaurorastore.vercel.app/login)**

### 🔑 Contas de laboratório

Na tela de login há o painel **"Contas de laboratório"**, com botões de preenchimento rápido. Se preferir digitar:

| Perfil | E-mail | Senha |
|---|---|---|
| 👑 Administrador | `admin@testlab.com.br` | `Admin@123` |
| 🧾 Operador de Caixa (PDV) | `caixa@testlab.com.br` | `Caixa@123` |
| 🛍️ Cliente | `usuario@testlab.com.br` | `Usuario@123` |

> Essas contas são públicas e fictícias, criadas só para o laboratório.

---

## 👥 Perfis e funcionalidades

### 👑 Administrador (`/admin`)
- Dashboard com indicadores e gráficos (clientes, produtos, pedidos, faturamento, contas a pagar e a receber)
- CRUD de clientes (com validação de CPF e bloqueio de duplicidade), produtos, categorias e cupons
- Upload da foto do produto, com pré-visualização e validação de tipo e tamanho
- Gestão de pedidos, com filtros por status, canal e período
- Financeiro: contas a pagar e a receber, com detecção de contas vencidas e bloqueio de pagamento duplicado
- Anexos (upload, listagem, download e exclusão)
- Área "Laboratório de QA", com guia de cenários e log de auditoria

### 🧾 Operador de Caixa / PDV (`/pdv`)
- Abertura e fechamento de caixa
- Venda no balcão com busca por código ou nome
- Desconto com limite e autorização de supervisor
- Pagamento em dinheiro (com troco), cartão e PIX simulados
- Comprovante e histórico do turno

### 🛍️ Cliente (`/loja`)
- Cadastro, login e recuperação de senha
- Vitrine com busca, filtros, ordenação e paginação
- Carrinho com cupom de desconto e cálculo de frete
- Checkout em etapas, com pedidos e cancelamento
- Favoritos, avaliações e gestão da conta

---

## 🧪 Recursos pensados para quem testa

| Recurso | Para que serve |
|---|---|
| `data-testid`, `id` e `name` estáveis | Localizadores confiáveis para Selenium, Playwright e Cypress |
| **Modo QA** | Mostra o `data-testid` de cada elemento na tela, para aprender a montar localizadores |
| Controle de acesso por perfil | Testes de autorização (403, botões desabilitados, rotas protegidas) |
| Bloqueio por tentativas de login | Cenários negativos de autenticação |
| Sessão por guia e logout por inatividade | Testes de sessão e expiração |
| **Swagger** (GET, POST, PUT, PATCH e DELETE) | Testes de API, com OpenAPI para importar no Postman |
| Restauração dos dados de demonstração | Repetir os testes a partir de um estado conhecido (ação restrita) |
| Interface responsiva | Testes em 360px, 768px, 1024px e 1440px |

### Exemplos de seletores

```text
email-input        password-input      login-button
save-button        success-message     error-message
customers-table    products-table      orders-table
add-to-cart-button cart-total          checkout-button
```

---

## 🛠️ Tecnologias utilizadas

| Camada | Tecnologia |
|---|---|
| Interface | React + TypeScript + Vite |
| Autenticação e banco de dados | Supabase (Auth, PostgreSQL e Storage) |
| Hospedagem e deploy | Vercel |
| Documentação da API | Swagger / OpenAPI |
| Desenvolvimento assistido por IA | Google AI Studio e Claude (Anthropic) |
| Controle de versão | Git e GitHub |

---

## 📂 Documentação da API

- **Swagger:** https://novaaurorastore.vercel.app/api-docs
- **OpenAPI (JSON):** importe no Postman para gerar a coleção automaticamente.

---

## 💻 Executando localmente

### Pré-requisitos
- Node.js (versão LTS)
- Git
- Um projeto Supabase próprio

### Passo a passo

```bash
# 1. Clonar o repositório
git clone https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
cd SEU-REPOSITORIO

# 2. Instalar as dependências
npm install

# 3. Criar o arquivo de variáveis de ambiente
cp .env.example .env

# 4. Iniciar o servidor de desenvolvimento
npm run dev
```

### Variáveis de ambiente

Preencha o `.env` com os dados do **seu** projeto Supabase:

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_IDLE_TIMEOUT_MINUTES=15
```

> 🔒 Nunca publique chaves privadas (como a `service_role`) no repositório nem no front-end.

---

## 🗺️ Roadmap

- [x] Autenticação e perfis (Administrador, Caixa e Cliente)
- [x] Área do Administrador
- [x] Área do PDV
- [x] Área do Cliente
- [x] Swagger com GET, POST, PUT, PATCH e DELETE
- [x] Sessão por guia e logout por inatividade
- [ ] 🚧 Modo "Caça aos Bugs", com defeitos intencionais para treino *(em construção)*
- [ ] 🚧 Mais cenários de teste guiados *(em construção)*

---

## 🎓 Projeto relacionado: QA Testing Academy

Plataforma de ensino de QA, do zero ao profissional, que usa a Nova Aurora Store como aplicação de exemplo. A trilha cobre testes manuais, BDD, API, banco de dados e automação com Cypress, Playwright e Selenium + Java.

🚧 *(em construção)*

---

## 🤝 Contribuições

Sugestões de melhoria e novos cenários de teste são bem-vindos. Abra uma **issue** ou envie um **pull request**.

---

## ⚠️ Aviso

Este projeto é **educacional**. Todos os dados, produtos, clientes, pedidos e pagamentos são **fictícios**. Não há cobrança real nem processamento de pagamentos.

---

<div align="center">

Feito com ☕ para quem quer aprender QA na prática.

**Teste. Encontre bugs. Automatize.**

🔗 Conecte-se

[![LinkedIn](https://img.shields.io/badge/LinkedIn-0077B5?style=for-the-badge&logo=linkedin&logoColor=white)](https://linkedin.com/in/jackson-mendes-a4731a2b3)

</div>
