const idParam = (description: string) => ({
  name: 'id',
  in: 'path',
  required: true,
  description,
  schema: { type: 'integer', minimum: 1, example: 1 },
});

const jsonError = (description: string, errorExample: string) => ({
  description,
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/ErrorResponse' },
      example: { error: errorExample },
    },
  },
});

const standardAuthErrors = {
  '401': jsonError('Não autenticado (token ausente ou expirado)', 'Sessão não autenticada. Faça login para continuar.'),
  '403': jsonError('Sem permissão para esta operação', 'Acesso negado: seu perfil não possui permissão para esta operação.'),
};

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Nova Aurora Store · API QA',
    version: '1.5.0',
    description:
      'Documentação interativa OpenAPI 3.0 da plataforma Nova Aurora Store (Ambiente de Testes QA). Suporta os métodos GET, POST, PUT, PATCH e DELETE com autenticação JWT via botão "Authorize". Todos os dados são fictícios.\n\n' +
      '**Como testar no Swagger:**\n' +
      '1. Execute `POST /api/auth/login` com uma conta de testes (`admin@testlab.com.br`, `caixa@testlab.com.br` ou `usuario@testlab.com.br`).\n' +
      '2. Copie o campo `token` retornado e cole no botão **Authorize** (`Bearer <token>`).\n' +
      '3. Use **Try it out** em qualquer endpoint GET, POST, PUT, PATCH ou DELETE.\n\n' +
      'Importação no Postman: importe diretamente a URL `/api/docs/openapi.json`.',
  },
  servers: [{ url: '/', description: 'Servidor Atual (Local / Vercel)' }],
  tags: [
    { name: 'Autenticação', description: 'Login, cadastro de cliente, recuperação de senha, perfil autenticado e logout.' },
    { name: 'Produtos', description: 'Gestão completa de catálogo (Admin) e consulta pública na vitrine (Loja).' },
    { name: 'Clientes', description: 'Cadastro, consulta, substituição (PUT), alteração parcial (PATCH) e exclusão de clientes.' },
    { name: 'Categorias', description: 'Gerenciamento de categorias de produtos com validação de vínculo na exclusão.' },
    { name: 'Cupons', description: 'Gerenciamento de cupons promocionais e validação no checkout.' },
    { name: 'Pedidos', description: 'Consulta, criação, alteração de status e cancelamento com justificativa e estorno de estoque.' },
    { name: 'Financeiro', description: 'Contas a pagar e a receber, quitação e controle contra pagamento duplicado.' },
    { name: 'Anexos', description: 'Upload multipart, listagem, detalhamento, download binário e exclusão de comprovantes.' },
    { name: 'Carrinho', description: 'Operações do carrinho do cliente autenticado com controle de estoque e isolamento por usuário.' },
    { name: 'PDV', description: 'Operações de caixa (abertura, sangria/suprimento, fechamento) e vendas presenciais.' },
    { name: 'Sistema', description: 'Configurações do laboratório QA e operações administrativas restritas.' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Informe apenas o token JWT retornado por POST /api/auth/login.',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        required: ['error'],
        properties: {
          error: { type: 'string', example: 'Mensagem descritiva do erro.' },
        },
      },
      MessageResponse: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string', example: 'Operação concluída com sucesso.' },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', example: 'Ana Administrador' },
          email: { type: 'string', format: 'email', example: 'admin@testlab.com.br' },
          role: { type: 'string', enum: ['admin', 'caixa', 'cliente'], example: 'admin' },
          cpf: { type: 'string', nullable: true, example: '529.982.247-25' },
          phone: { type: 'string', nullable: true, example: '(11) 98888-7777' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email', example: 'admin@testlab.com.br' },
          password: { type: 'string', example: 'Admin@123' },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'cpf', 'password', 'confirmPassword'],
        properties: {
          name: { type: 'string', example: 'Mariana Costa QA' },
          email: { type: 'string', format: 'email', example: 'mariana.qa@testlab.com.br' },
          cpf: { type: 'string', example: '52998224725' },
          password: { type: 'string', minLength: 6, example: 'Senha@123' },
          confirmPassword: { type: 'string', minLength: 6, example: 'Senha@123' },
        },
      },
      Product: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          code: { type: 'string', example: 'AUR-001' },
          name: { type: 'string', example: 'Fone Bluetooth Aurora Studio' },
          description: { type: 'string', example: 'Cancelamento de ruído ativo e autonomia de 40h.' },
          categoryId: { type: 'integer', nullable: true, example: 1 },
          categoryName: { type: 'string', example: 'Áudio e Som' },
          supplier: { type: 'string', example: 'Aurora Audio Labs' },
          priceCents: { type: 'integer', minimum: 1, example: 49900 },
          stock: { type: 'integer', minimum: 0, example: 25 },
          minStock: { type: 'integer', minimum: 0, example: 5 },
          imageUrl: { type: 'string', nullable: true, example: '/src/assets/images/prod_headphones_1794559983453.jpg' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      ProductCreateInput: {
        type: 'object',
        required: ['code', 'name', 'description', 'supplier', 'priceCents', 'stock'],
        properties: {
          code: { type: 'string', example: 'QA-PROD-100' },
          name: { type: 'string', example: 'Mouse Ergonômico Sem Fio QA' },
          description: { type: 'string', example: 'Mouse silencioso de alta precisão para testes.' },
          categoryId: { type: 'integer', nullable: true, example: 1 },
          supplier: { type: 'string', example: 'Aurora Periféricos' },
          priceCents: { type: 'integer', minimum: 1, example: 19900 },
          stock: { type: 'integer', minimum: 0, example: 30 },
          minStock: { type: 'integer', minimum: 0, example: 5 },
          imageUrl: { type: 'string', nullable: true, example: null },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      ProductPutInput: {
        type: 'object',
        required: ['code', 'name', 'description', 'supplier', 'priceCents', 'stock', 'status'],
        properties: {
          code: { type: 'string', example: 'QA-PROD-100' },
          name: { type: 'string', example: 'Mouse Ergonômico Sem Fio QA Pro' },
          description: { type: 'string', example: 'Substituição completa do produto via PUT.' },
          categoryId: { type: 'integer', nullable: true, example: 1 },
          supplier: { type: 'string', example: 'Aurora Periféricos' },
          priceCents: { type: 'integer', minimum: 1, example: 22900 },
          stock: { type: 'integer', minimum: 0, example: 40 },
          minStock: { type: 'integer', minimum: 0, example: 8 },
          imageUrl: { type: 'string', nullable: true, example: null },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      ProductPatchInput: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string' },
          categoryId: { type: 'integer', nullable: true },
          supplier: { type: 'string' },
          priceCents: { type: 'integer', minimum: 1, example: 17900 },
          stock: { type: 'integer', minimum: 0, example: 50 },
          minStock: { type: 'integer', minimum: 0 },
          imageUrl: { type: 'string', nullable: true },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'inativo' },
        },
      },
      Customer: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 3 },
          name: { type: 'string', example: 'Carlos Cliente QA' },
          email: { type: 'string', format: 'email', example: 'usuario@testlab.com.br' },
          cpf: { type: 'string', example: '529.982.247-25' },
          phone: { type: 'string', nullable: true, example: '(11) 97777-6666' },
          cep: { type: 'string', nullable: true, example: '01310-100' },
          address: { type: 'string', nullable: true, example: 'Av. Paulista' },
          number: { type: 'string', nullable: true, example: '1000' },
          city: { type: 'string', nullable: true, example: 'São Paulo' },
          state: { type: 'string', nullable: true, example: 'SP' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      CustomerCreateInput: {
        type: 'object',
        required: ['name', 'email', 'cpf'],
        properties: {
          name: { type: 'string', example: 'Juliana Testes Silva' },
          email: { type: 'string', format: 'email', example: 'juliana.qa@testlab.com.br' },
          cpf: { type: 'string', example: '11144477735' },
          birthDate: { type: 'string', example: '1994-05-20' },
          phone: { type: 'string', example: '11999998888' },
          cep: { type: 'string', example: '01310100' },
          address: { type: 'string', example: 'Av. Paulista' },
          number: { type: 'string', example: '1578' },
          city: { type: 'string', example: 'São Paulo' },
          state: { type: 'string', example: 'SP' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      CustomerPatchInput: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          cpf: { type: 'string' },
          phone: { type: 'string' },
          city: { type: 'string' },
          state: { type: 'string' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'inativo' },
        },
      },
      Category: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          name: { type: 'string', example: 'Áudio e Som' },
          slug: { type: 'string', example: 'audio-e-som' },
          description: { type: 'string', nullable: true, example: 'Fones, caixas de som e acessórios.' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      CategoryInput: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', example: 'Automação Residencial' },
          description: { type: 'string', example: 'Lâmpadas e sensores inteligentes.' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      CategoryPatchInput: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'inativo' },
        },
      },
      Coupon: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          code: { type: 'string', example: 'AURORA10' },
          type: { type: 'string', enum: ['percentual', 'fixo'], example: 'percentual' },
          value: { type: 'integer', example: 10 },
          expiresAt: { type: 'string', format: 'date-time', example: '2027-12-31T23:59:59.000Z' },
          usageLimit: { type: 'integer', example: 100 },
          usedCount: { type: 'integer', example: 2 },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      CouponInput: {
        type: 'object',
        required: ['code', 'type', 'value', 'expiresAt', 'usageLimit', 'status'],
        properties: {
          code: { type: 'string', example: 'QA15OFF' },
          type: { type: 'string', enum: ['percentual', 'fixo'], example: 'percentual' },
          value: { type: 'integer', minimum: 1, example: 15 },
          expiresAt: { type: 'string', format: 'date-time', example: '2027-12-31T23:59:59.000Z' },
          usageLimit: { type: 'integer', minimum: 1, example: 50 },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'ativo' },
        },
      },
      CouponPatchInput: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          type: { type: 'string', enum: ['percentual', 'fixo'] },
          value: { type: 'integer', minimum: 1 },
          expiresAt: { type: 'string', format: 'date-time' },
          usageLimit: { type: 'integer', minimum: 1 },
          status: { type: 'string', enum: ['ativo', 'inativo'], example: 'inativo' },
        },
      },
      OrderItem: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          orderId: { type: 'integer' },
          productId: { type: 'integer' },
          productCode: { type: 'string', example: 'AUR-001' },
          productName: { type: 'string', example: 'Fone Bluetooth Aurora Studio' },
          quantity: { type: 'integer', example: 2 },
          unitPriceCents: { type: 'integer', example: 49900 },
          totalCents: { type: 'integer', example: 99800 },
        },
      },
      Order: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          orderNumber: { type: 'string', example: 'NA-2026-10001' },
          channel: { type: 'string', enum: ['online', 'pdv'], example: 'online' },
          customerId: { type: 'integer', nullable: true, example: 3 },
          customerName: { type: 'string', example: 'Carlos Cliente' },
          status: { type: 'string', enum: ['Pendente', 'Pago', 'Enviado', 'Entregue', 'Cancelado'], example: 'Pago' },
          subtotalCents: { type: 'integer', example: 49900 },
          discountCents: { type: 'integer', example: 0 },
          shippingCents: { type: 'integer', example: 2200 },
          totalCents: { type: 'integer', example: 52100 },
          paymentMethod: { type: 'string', example: 'PIX' },
          cancellationReason: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          items: { type: 'array', items: { $ref: '#/components/schemas/OrderItem' } },
        },
      },
      AdminOrderCreateInput: {
        type: 'object',
        required: ['items', 'paymentMethod'],
        properties: {
          customerId: { type: 'integer', nullable: true, example: 3 },
          customerName: { type: 'string', example: 'Carlos Cliente QA' },
          channel: { type: 'string', enum: ['online', 'pdv'], example: 'online' },
          paymentMethod: { type: 'string', enum: ['PIX', 'Cartão de Crédito', 'Boleto', 'Dinheiro'], example: 'PIX' },
          shippingCents: { type: 'integer', minimum: 0, example: 2200 },
          discountCents: { type: 'integer', minimum: 0, example: 0 },
          items: {
            type: 'array',
            items: {
              type: 'object',
              required: ['productId', 'quantity'],
              properties: {
                productId: { type: 'integer', example: 1 },
                quantity: { type: 'integer', minimum: 1, example: 1 },
              },
            },
          },
        },
      },
      OrderStatusPatchInput: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['Pendente', 'Pago', 'Enviado', 'Entregue', 'Cancelado'], example: 'Enviado' },
          reason: { type: 'string', description: 'Obrigatório (mín. 5 caracteres) ao cancelar.', example: 'Cliente solicitou alteração antes do despacho.' },
          adminPassword: { type: 'string', description: 'Obrigatório ao cancelar pedidos já pagos/enviados/entregues.' },
        },
      },
      OrderCancelDeleteInput: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string', minLength: 5, example: 'Cancelamento solicitado pelo cliente via SAC.' },
          adminPassword: { type: 'string', description: 'Necessário no endpoint admin se pedido estiver Pago, Enviado ou Entregue.' },
        },
      },
      StoreCheckoutInput: {
        type: 'object',
        required: ['shippingAddress', 'paymentMethod'],
        properties: {
          shippingAddress: {
            type: 'object',
            required: ['cep', 'street', 'number', 'city', 'state'],
            properties: {
              cep: { type: 'string', example: '01310-100' },
              street: { type: 'string', example: 'Av. Paulista' },
              number: { type: 'string', example: '1000' },
              complement: { type: 'string', example: 'Sala 42' },
              neighborhood: { type: 'string', example: 'Bela Vista' },
              city: { type: 'string', example: 'São Paulo' },
              state: { type: 'string', example: 'SP' },
            },
          },
          shippingOption: { type: 'string', enum: ['padrao', 'expresso'], example: 'padrao' },
          paymentMethod: { type: 'string', enum: ['PIX', 'Cartão de Crédito', 'Boleto'], example: 'PIX' },
          couponCode: { type: 'string', example: 'AURORA10' },
        },
      },
      FinancialEntry: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          type: { type: 'string', enum: ['pagar', 'receber'], example: 'pagar' },
          description: { type: 'string', example: 'Fornecedor de embalagens QA' },
          amountCents: { type: 'integer', minimum: 1, example: 35000 },
          dueDate: { type: 'string', format: 'date', example: '2026-12-20' },
          paidDate: { type: 'string', format: 'date', nullable: true, example: null },
          status: { type: 'string', enum: ['Pendente', 'Pago', 'Atrasado'], example: 'Pendente' },
          orderId: { type: 'integer', nullable: true, example: null },
        },
      },
      FinancialCreateInput: {
        type: 'object',
        required: ['type', 'description', 'amountCents', 'dueDate'],
        properties: {
          type: { type: 'string', enum: ['pagar', 'receber'], example: 'pagar' },
          description: { type: 'string', example: 'Licença servidor de testes QA' },
          amountCents: { type: 'integer', minimum: 1, example: 25000 },
          dueDate: { type: 'string', format: 'date', example: '2026-12-30' },
        },
      },
      FinancialPutInput: {
        type: 'object',
        required: ['type', 'description', 'amountCents', 'dueDate', 'status'],
        properties: {
          type: { type: 'string', enum: ['pagar', 'receber'], example: 'pagar' },
          description: { type: 'string', example: 'Licença servidor de testes QA (anual)' },
          amountCents: { type: 'integer', minimum: 1, example: 29000 },
          dueDate: { type: 'string', format: 'date', example: '2026-12-30' },
          paidDate: { type: 'string', format: 'date', nullable: true, example: null },
          status: { type: 'string', enum: ['Pendente', 'Pago', 'Atrasado'], example: 'Pendente' },
        },
      },
      FinancialPatchInput: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['pagar', 'receber'] },
          description: { type: 'string' },
          amountCents: { type: 'integer', minimum: 1 },
          dueDate: { type: 'string', format: 'date' },
          paidDate: { type: 'string', format: 'date', nullable: true },
          status: { type: 'string', enum: ['Pendente', 'Pago', 'Atrasado'], example: 'Pago' },
        },
      },
      AttachmentMetadata: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          filename: { type: 'string', example: '1763110000-nota.pdf' },
          originalName: { type: 'string', example: 'nota-fiscal.pdf' },
          mimeType: { type: 'string', example: 'application/pdf' },
          sizeBytes: { type: 'integer', example: 14280 },
          uploadedBy: { type: 'string', example: 'admin@testlab.com.br' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      CartAddInput: {
        type: 'object',
        required: ['productId', 'quantity'],
        properties: {
          productId: { type: 'integer', minimum: 1, example: 1 },
          quantity: { type: 'integer', minimum: 1, example: 1 },
        },
      },
      CartPatchInput: {
        type: 'object',
        required: ['quantity'],
        properties: {
          quantity: { type: 'integer', minimum: 1, example: 2 },
        },
      },
      CartResponse: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                productId: { type: 'integer' },
                code: { type: 'string' },
                name: { type: 'string' },
                priceCents: { type: 'integer' },
                stock: { type: 'integer' },
                quantity: { type: 'integer' },
              },
            },
          },
          subtotalCents: { type: 'integer', example: 49900 },
        },
      },
    },
  },
  paths: {
    // ======================== AUTENTICAÇÃO ========================
    '/api/auth/login': {
      post: {
        tags: ['Autenticação'],
        summary: 'Realizar login com e-mail e senha',
        description: 'Autentica o usuário e retorna o token JWT para usar no botão "Authorize". Após 5 tentativas incorretas, bloqueia temporariamente a conta com HTTP 423.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
              examples: {
                admin: { summary: 'Login Administrador', value: { email: 'admin@testlab.com.br', password: 'Admin@123' } },
                caixa: { summary: 'Login Operador de Caixa', value: { email: 'caixa@testlab.com.br', password: 'Caixa@123' } },
                cliente: { summary: 'Login Cliente', value: { email: 'usuario@testlab.com.br', password: 'Usuario@123' } },
                negativoSenhaInvalida: { summary: 'Negativo: senha incorreta', value: { email: 'usuario@testlab.com.br', password: 'Errada@999' } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Autenticado com sucesso' },
          '400': jsonError('E-mail inválido ou campos ausentes', 'Informe um endereço de e-mail válido.'),
          '401': jsonError('Credenciais inválidas', 'E-mail ou senha incorretos. Tentativa 1 de 5.'),
          '403': jsonError('Conta inativa', 'Esta conta está inativa. Procure um administrador.'),
          '423': jsonError('Conta bloqueada temporariamente após 5 falhas', 'Conta temporariamente bloqueada após 5 tentativas inválidas.'),
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Autenticação'],
        summary: 'Cadastrar novo cliente',
        description: 'Cria uma conta de cliente validando unicidade de e-mail e dígitos verificadores do CPF.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RegisterRequest' },
              examples: {
                valido: {
                  summary: 'Cadastro válido',
                  value: {
                    name: 'Mariana Costa QA',
                    email: 'mariana.qa@testlab.com.br',
                    cpf: '52998224725',
                    password: 'Senha@123',
                    confirmPassword: 'Senha@123',
                  },
                },
                negativoCpfInvalido: {
                  summary: 'Negativo: CPF inválido',
                  value: {
                    name: 'Teste Inválido',
                    email: 'invalido@testlab.com.br',
                    cpf: '11111111111',
                    password: 'Senha@123',
                    confirmPassword: 'Senha@123',
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Cliente cadastrado com sucesso' },
          '400': jsonError('Erro de validação (CPF inválido, senha curta ou divergente)', 'CPF inválido.'),
          '409': jsonError('Conflito de e-mail ou CPF já cadastrado', 'Já existe uma conta cadastrada com este CPF.'),
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Autenticação'],
        security: [{ bearerAuth: [] }],
        summary: 'Consultar dados do usuário autenticado',
        description: 'Retorna o perfil e os dados do usuário associado ao token Bearer JWT atual.',
        responses: {
          '200': {
            description: 'Perfil atual',
            content: {
              'application/json': {
                schema: { type: 'object', properties: { user: { $ref: '#/components/schemas/User' } } },
              },
            },
          },
          '401': standardAuthErrors['401'],
        },
      },
    },
    '/api/auth/recover-password': {
      post: {
        tags: ['Autenticação'],
        summary: 'Solicitar recuperação de senha (simulada)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', example: 'usuario@testlab.com.br' } } },
            },
          },
        },
        responses: {
          '200': { description: 'Solicitação registrada' },
          '400': jsonError('E-mail inválido', 'Informe um e-mail válido para recuperação.'),
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Autenticação'],
        summary: 'Encerrar sessão',
        responses: { '200': { description: 'Sessão encerrada com sucesso' } },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Autenticação'],
        security: [{ bearerAuth: [] }],
        summary: 'Renovar token de acesso enquanto usuário ativo',
        responses: {
          '200': { description: 'Novo token emitido' },
          '401': jsonError('Não autenticado ou token expirado', 'Sessão expirada ou token inválido.'),
        },
      },
    },
    '/api/auth/idle-logout': {
      post: {
        tags: ['Autenticação'],
        security: [{ bearerAuth: [] }],
        summary: 'Registrar encerramento de sessão por inatividade',
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  deviceTimestamp: { type: 'string', example: '03/12/2026 14:30:00' },
                },
              },
            },
          },
        },
        responses: { '200': { description: 'Logout por inatividade registrado em auditoria' } },
      },
    },

    // ======================== PRODUTOS ========================
    '/api/admin/products': {
      get: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar todos os produtos (Admin)',
        description: 'Retorna todos os produtos cadastrados (ativos e inativos) com filtro opcional por texto, categoria e ordenação. Requer perfil Administrador.',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Busca por nome ou código' },
          { name: 'categoryId', in: 'query', schema: { type: 'integer' }, description: 'Filtrar por ID da categoria' },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['newest', 'price_asc', 'price_desc'] } },
        ],
        responses: {
          '200': { description: 'Lista de produtos retornada com sucesso' },
          ...standardAuthErrors,
        },
      },
      post: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Criar novo produto',
        description: 'Cadastra um novo produto no catálogo. Requer código único, preço positivo (em centavos) e estoque não negativo. Não aceita imagens em base64. Requer perfil Administrador.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ProductCreateInput' },
              examples: {
                valido: {
                  summary: 'Produto válido',
                  value: {
                    code: 'QA-PROD-101',
                    name: 'Webcam Full HD Aurora QA',
                    description: 'Webcam 1080p 60fps com microfone integrado.',
                    categoryId: 1,
                    supplier: 'Aurora Vision',
                    priceCents: 34900,
                    stock: 20,
                    minStock: 5,
                    imageUrl: null,
                    status: 'ativo',
                  },
                },
                negativoPrecoNegativo: {
                  summary: 'Negativo: preço negativo',
                  value: {
                    code: 'QA-NEG-01',
                    name: 'Produto Inválido',
                    description: 'Teste de validação negativa de preço.',
                    supplier: 'Fornecedor QA',
                    priceCents: -1500,
                    stock: 5,
                  },
                },
                negativoBase64: {
                  summary: 'Negativo: imagem base64 bloqueada',
                  value: {
                    code: 'QA-NEG-02',
                    name: 'Produto com Base64',
                    description: 'Deve falhar por enviar base64 no lugar de URL.',
                    supplier: 'Fornecedor QA',
                    priceCents: 9900,
                    stock: 5,
                    imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Produto criado com sucesso' },
          '400': jsonError('Erro de validação (preço negativo, estoque negativo ou base64)', 'O preço do produto deve ser maior que zero (não pode ser negativo).'),
          ...standardAuthErrors,
          '409': jsonError('Código de produto já cadastrado', 'Já existe um produto cadastrado com o código QA-PROD-101.'),
        },
      },
    },
    '/api/admin/products/{id}': {
      get: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar produto por ID (Admin)',
        description: 'Retorna os dados completos de um produto específico pelo ID. Requer perfil Administrador.',
        parameters: [idParam('ID numérico do produto')],
        responses: {
          '200': {
            description: 'Produto encontrado',
            content: { 'application/json': { schema: { type: 'object', properties: { product: { $ref: '#/components/schemas/Product' } } } } },
          },
          '400': jsonError('ID inválido', 'ID de produto inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Produto não encontrado', 'Produto não encontrado.'),
        },
      },
      put: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Substituir produto inteiro (PUT)',
        description: '**PUT substitui o recurso inteiro**: todos os campos obrigatórios (`code`, `name`, `description`, `supplier`, `priceCents`, `stock`, `status`) devem ser enviados. Campos opcionais omitidos (como `categoryId` e `imageUrl`) são redefinidos para `null`. Requer perfil Administrador.',
        parameters: [idParam('ID do produto a substituir')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ProductPutInput' },
              examples: {
                substituicaoCompleta: {
                  summary: 'Substituição completa (PUT)',
                  value: {
                    code: 'AUR-001',
                    name: 'Fone Bluetooth Aurora Studio V2',
                    description: 'Edição atualizada com cancelamento de ruído híbrido.',
                    categoryId: 1,
                    supplier: 'Aurora Audio Labs',
                    priceCents: 52900,
                    stock: 30,
                    minStock: 5,
                    imageUrl: '/src/assets/images/prod_headphones_1794559983453.jpg',
                    status: 'ativo',
                  },
                },
                negativoCamposFaltantes: {
                  summary: 'Negativo: PUT incompleto (deve usar PATCH)',
                  value: {
                    priceCents: 55000,
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Produto substituído com sucesso' },
          '400': jsonError('Campos obrigatórios ausentes ou valores inválidos', 'PUT substitui o recurso completo: informe code, name, description, supplier, priceCents, stock e status.'),
          ...standardAuthErrors,
          '404': jsonError('Produto não encontrado', 'Produto não encontrado.'),
          '409': jsonError('Código já utilizado por outro produto', 'Código AUR-001 já utilizado por outro produto.'),
        },
      },
      patch: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar parcialmente o produto (PATCH)',
        description: '**PATCH atualiza apenas os campos enviados** no corpo da requisição (ex.: apenas preço, apenas estoque ou apenas status), preservando todos os demais valores atuais do produto. Requer perfil Administrador.',
        parameters: [idParam('ID do produto a alterar parcialmente')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ProductPatchInput' },
              examples: {
                alterarPrecoEEstoque: {
                  summary: 'Atualizar somente preço e estoque',
                  value: { priceCents: 45900, stock: 42 },
                },
                inativarProduto: {
                  summary: 'Alterar somente o status para inativo',
                  value: { status: 'inativo' },
                },
                negativoEstoqueNegativo: {
                  summary: 'Negativo: estoque negativo',
                  value: { stock: -3 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Produto alterado parcialmente com sucesso' },
          '400': jsonError('Corpo vazio ou valor inválido', 'O estoque não pode ser negativo.'),
          ...standardAuthErrors,
          '404': jsonError('Produto não encontrado', 'Produto não encontrado.'),
          '409': jsonError('Código duplicado', 'Código já utilizado por outro produto.'),
        },
      },
      delete: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Excluir produto',
        description: 'Remove definitivamente um produto que não possua pedidos vinculados. Se houver pedidos ligados ao produto, retorna HTTP 409 orientando a inativação via PATCH. Requer perfil Administrador.',
        parameters: [idParam('ID do produto a excluir')],
        responses: {
          '200': { description: 'Produto excluído com sucesso', content: { 'application/json': { schema: { $ref: '#/components/schemas/MessageResponse' } } } },
          '400': jsonError('ID inválido', 'ID de produto inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Produto não encontrado', 'Produto não encontrado.'),
          '409': jsonError('Produto vinculado a pedidos existentes', 'Produto possui pedidos vinculados. Inative-o em vez de excluir.'),
        },
      },
    },
    '/api/admin/products/upload-image': {
      post: {
        tags: ['Produtos'],
        security: [{ bearerAuth: [] }],
        summary: 'Enviar foto do produto (JPG, PNG ou WEBP até 2 MB)',
        description: 'Faz upload do arquivo binário no bucket `product-images` do Supabase Storage e retorna a URL pública para salvar no produto. Requer perfil Administrador.',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: { type: 'string', format: 'binary' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Foto enviada e URL pública gerada' },
          '400': jsonError('Formato inválido ou arquivo maior que 2 MB', 'Formato de arquivo inválido. Envie apenas imagens JPG, PNG ou WEBP de até 2 MB.'),
          ...standardAuthErrors,
        },
      },
    },
    '/api/store/products': {
      get: {
        tags: ['Produtos'],
        summary: 'Listar vitrine pública de produtos (Loja)',
        description: 'Endpoint público da loja virtual. Lista apenas produtos ativos com paginação, busca e ordenação.',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'categoryId', in: 'query', schema: { type: 'integer' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['newest', 'price_asc', 'price_desc', 'name_asc'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 8 } },
        ],
        responses: { '200': { description: 'Lista paginada da vitrine' } },
      },
    },
    '/api/store/products/{id}': {
      get: {
        tags: ['Produtos'],
        summary: 'Detalhar produto público da vitrine (Loja)',
        parameters: [idParam('ID do produto ativo')],
        responses: {
          '200': { description: 'Detalhes e avaliações do produto' },
          '404': jsonError('Produto não encontrado ou inativo', 'Produto não encontrado.'),
        },
      },
    },

    // ======================== CLIENTES ========================
    '/api/admin/customers': {
      get: {
        tags: ['Clientes'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar clientes',
        description: 'Lista todos os clientes cadastrados com suporte a filtro por busca (`q` em nome/e-mail/CPF) e status. Requer perfil Administrador.',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['ativo', 'inativo'] } },
        ],
        responses: {
          '200': { description: 'Lista de clientes' },
          ...standardAuthErrors,
        },
      },
      post: {
        tags: ['Clientes'],
        security: [{ bearerAuth: [] }],
        summary: 'Cadastrar cliente',
        description: 'Cria um novo cliente validando CPF e unicidade de e-mail/CPF. Requer perfil Administrador.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CustomerCreateInput' },
              examples: {
                valido: {
                  summary: 'Cliente válido',
                  value: {
                    name: 'Lucas Ferreira QA',
                    email: 'lucas.qa@testlab.com.br',
                    cpf: '52998224725',
                    phone: '11988887777',
                    cep: '01310100',
                    address: 'Av. Paulista',
                    number: '500',
                    city: 'São Paulo',
                    state: 'SP',
                    status: 'ativo',
                  },
                },
                negativoCpfInvalido: {
                  summary: 'Negativo: CPF inválido',
                  value: {
                    name: 'Cliente CPF Inválido',
                    email: 'cpferrado@testlab.com.br',
                    cpf: '12345678900',
                  },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Cliente cadastrado com sucesso' },
          '400': jsonError('Dados inválidos (CPF ou e-mail)', 'CPF inválido.'),
          ...standardAuthErrors,
          '409': jsonError('E-mail ou CPF já cadastrado', 'Já existe um cliente cadastrado com este CPF.'),
        },
      },
    },
    '/api/admin/customers/{id}': {
      get: {
        tags: ['Clientes'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar cliente por ID',
        parameters: [idParam('ID do cliente')],
        responses: {
          '200': { description: 'Dados do cliente' },
          '400': jsonError('ID inválido', 'ID de cliente inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Cliente não encontrado', 'Cliente não encontrado.'),
        },
      },
      put: {
        tags: ['Clientes'],
        security: [{ bearerAuth: [] }],
        summary: 'Substituir cliente inteiro (PUT)',
        description: '**PUT substitui todos os dados do cliente** (`name`, `email`, `cpf` são obrigatórios; os demais campos enviados sobrescrevem os anteriores). Requer perfil Administrador.',
        parameters: [idParam('ID do cliente')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CustomerCreateInput' },
              examples: {
                substituicaoCompleta: {
                  summary: 'Substituição completa de cliente',
                  value: {
                    name: 'Lucas Ferreira Atualizado',
                    email: 'usuario@testlab.com.br',
                    cpf: '52998224725',
                    phone: '11999990000',
                    cep: '01310100',
                    address: 'Av. Paulista',
                    number: '1200',
                    city: 'São Paulo',
                    state: 'SP',
                    status: 'ativo',
                  },
                },
                negativoCpfInvalido: {
                  summary: 'Negativo: CPF inválido no PUT',
                  value: {
                    name: 'Teste Inválido',
                    email: 'usuario@testlab.com.br',
                    cpf: '00000000000',
                    status: 'ativo',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Cliente substituído com sucesso' },
          '400': jsonError('Validação de campos, e-mail ou CPF', 'CPF inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Cliente não encontrado', 'Cliente não encontrado.'),
          '409': jsonError('Conflito de e-mail ou CPF duplicado', 'Este CPF já está em uso por outro cliente.'),
        },
      },
      patch: {
        tags: ['Clientes'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar parcialmente o cliente (PATCH)',
        description: '**PATCH altera apenas os campos enviados** (por exemplo, alternar `status` para `inativo` ou atualizar o telefone), mantendo os demais dados inalterados. Requer perfil Administrador.',
        parameters: [idParam('ID do cliente')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CustomerPatchInput' },
              examples: {
                inativarCliente: { summary: 'Alterar somente status', value: { status: 'inativo' } },
                atualizarTelefone: { summary: 'Atualizar somente telefone e cidade', value: { phone: '11977771234', city: 'Campinas' } },
                negativoStatusInvalido: { summary: 'Negativo: status inválido', value: { status: 'bloqueado' } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Cliente atualizado parcialmente' },
          '400': jsonError('Campo inválido ou corpo vazio', 'Status inválido. Use "ativo" ou "inativo".'),
          ...standardAuthErrors,
          '404': jsonError('Cliente não encontrado', 'Cliente não encontrado.'),
          '409': jsonError('E-mail ou CPF já pertence a outro usuário', 'Este e-mail já está em uso por outro usuário.'),
        },
      },
      delete: {
        tags: ['Clientes'],
        security: [{ bearerAuth: [] }],
        summary: 'Excluir cliente',
        description: 'Exclui o cliente se não houver pedidos vinculados. Caso existam pedidos associados, retorna HTTP 409. Requer perfil Administrador.',
        parameters: [idParam('ID do cliente')],
        responses: {
          '200': { description: 'Cliente excluído com sucesso' },
          '400': jsonError('ID inválido', 'ID de cliente inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Cliente não encontrado', 'Cliente não encontrado.'),
          '409': jsonError('Cliente possui pedidos vinculados', 'Cliente possui pedidos vinculados e não pode ser excluído.'),
        },
      },
    },

    // ======================== CATEGORIAS ========================
    '/api/admin/categories': {
      get: {
        tags: ['Categorias'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar categorias',
        responses: { '200': { description: 'Lista de categorias' }, ...standardAuthErrors },
      },
      post: {
        tags: ['Categorias'],
        security: [{ bearerAuth: [] }],
        summary: 'Criar categoria',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CategoryInput' },
              examples: {
                valida: { summary: 'Nova categoria', value: { name: 'Monitores QA', description: 'Telas 4K e ultrawide.', status: 'ativo' } },
                negativaSemNome: { summary: 'Negativo: nome vazio', value: { name: '', description: 'Sem nome' } },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Categoria criada com sucesso' },
          '400': jsonError('Nome obrigatório ou status inválido', 'Nome da categoria é obrigatório.'),
          ...standardAuthErrors,
          '409': jsonError('Categoria já existe', 'Categoria já existe.'),
        },
      },
    },
    '/api/admin/categories/{id}': {
      get: {
        tags: ['Categorias'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar categoria por ID',
        parameters: [idParam('ID da categoria')],
        responses: {
          '200': { description: 'Categoria encontrada' },
          '400': jsonError('ID inválido', 'ID de categoria inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Categoria não encontrada', 'Categoria não encontrada.'),
        },
      },
      put: {
        tags: ['Categorias'],
        security: [{ bearerAuth: [] }],
        summary: 'Substituir categoria inteira (PUT)',
        description: '**PUT substitui todos os campos da categoria** (`name`, `description`, `status`) e recalcula o `slug`.',
        parameters: [idParam('ID da categoria')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CategoryInput' },
              example: { name: 'Áudio Profissional', description: 'Equipamentos de áudio e estúdio.', status: 'ativo' },
            },
          },
        },
        responses: {
          '200': { description: 'Categoria substituída' },
          '400': jsonError('Validação', 'Nome da categoria é obrigatório.'),
          ...standardAuthErrors,
          '404': jsonError('Categoria não encontrada', 'Categoria não encontrada.'),
          '409': jsonError('Nome duplicado', 'Já existe outra categoria com este nome.'),
        },
      },
      patch: {
        tags: ['Categorias'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar parcialmente a categoria (PATCH)',
        description: '**PATCH altera somente os campos enviados** (ex.: apenas `status` ou `description`).',
        parameters: [idParam('ID da categoria')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CategoryPatchInput' },
              examples: {
                inativar: { summary: 'Alterar apenas status', value: { status: 'inativo' } },
                atualizarDescricao: { summary: 'Alterar apenas descrição', value: { description: 'Nova descrição parcial.' } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Categoria alterada parcialmente' },
          '400': jsonError('Corpo vazio ou campo inválido', 'Status inválido. Use "ativo" ou "inativo".'),
          ...standardAuthErrors,
          '404': jsonError('Categoria não encontrada', 'Categoria não encontrada.'),
          '409': jsonError('Nome duplicado', 'Já existe outra categoria com este nome.'),
        },
      },
      delete: {
        tags: ['Categorias'],
        security: [{ bearerAuth: [] }],
        summary: 'Excluir categoria',
        description: 'Exclui a categoria caso não existam produtos vinculados. Caso contrário retorna HTTP 409.',
        parameters: [idParam('ID da categoria')],
        responses: {
          '200': { description: 'Categoria excluída com sucesso' },
          '400': jsonError('ID inválido', 'ID de categoria inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Categoria não encontrada', 'Categoria não encontrada.'),
          '409': jsonError('Categoria possui produtos vinculados', 'Categoria possui produtos vinculados.'),
        },
      },
    },

    // ======================== CUPONS ========================
    '/api/admin/coupons': {
      get: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar cupons promocionais',
        responses: { '200': { description: 'Lista de cupons' }, ...standardAuthErrors },
      },
      post: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Criar cupom promocional',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CouponInput' },
              examples: {
                percentual: {
                  summary: 'Cupom percentual 15%',
                  value: { code: 'QA15OFF', type: 'percentual', value: 15, expiresAt: '2027-12-31T23:59:59.000Z', usageLimit: 50, status: 'ativo' },
                },
                negativoPercentualMaior100: {
                  summary: 'Negativo: percentual acima de 100%',
                  value: { code: 'ERR150', type: 'percentual', value: 150, expiresAt: '2027-12-31T23:59:59.000Z', usageLimit: 10 },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Cupom criado' },
          '400': jsonError('Validação de valor, tipo ou validade', 'Cupom percentual não pode exceder 100%.'),
          ...standardAuthErrors,
          '409': jsonError('Código de cupom já cadastrado', 'Já existe um cupom com este código.'),
        },
      },
    },
    '/api/admin/coupons/{id}': {
      get: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar cupom por ID',
        parameters: [idParam('ID do cupom')],
        responses: {
          '200': { description: 'Cupom encontrado' },
          '400': jsonError('ID inválido', 'ID de cupom inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Cupom não encontrado', 'Cupom não encontrado.'),
        },
      },
      put: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Substituir cupom inteiro (PUT)',
        description: '**PUT substitui o cupom completo**: exige todos os campos (`code`, `type`, `value`, `expiresAt`, `usageLimit`, `status`).',
        parameters: [idParam('ID do cupom')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CouponInput' },
              example: { code: 'AURORA20', type: 'percentual', value: 20, expiresAt: '2027-12-31T23:59:59.000Z', usageLimit: 200, status: 'ativo' },
            },
          },
        },
        responses: {
          '200': { description: 'Cupom substituído com sucesso' },
          '400': jsonError('PUT incompleto ou inválido', 'PUT substitui o recurso completo: informe code, type, value, expiresAt, usageLimit e status.'),
          ...standardAuthErrors,
          '404': jsonError('Cupom não encontrado', 'Cupom não encontrado.'),
          '409': jsonError('Código duplicado', 'Já existe outro cupom com este código.'),
        },
      },
      patch: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar parcialmente o cupom (PATCH)',
        description: '**PATCH altera somente os campos enviados** (ex.: ativar/inativar cupom ou ampliar `usageLimit`).',
        parameters: [idParam('ID do cupom')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CouponPatchInput' },
              examples: {
                inativar: { summary: 'Inativar cupom', value: { status: 'inativo' } },
                ampliarLimite: { summary: 'Aumentar limite de uso', value: { usageLimit: 500 } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Cupom atualizado parcialmente' },
          '400': jsonError('Corpo vazio ou inválido', 'Cupom percentual não pode exceder 100%.'),
          ...standardAuthErrors,
          '404': jsonError('Cupom não encontrado', 'Cupom não encontrado.'),
          '409': jsonError('Código duplicado', 'Já existe outro cupom com este código.'),
        },
      },
      delete: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Excluir cupom',
        parameters: [idParam('ID do cupom')],
        responses: {
          '200': { description: 'Cupom excluído com sucesso' },
          '400': jsonError('ID inválido', 'ID de cupom inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Cupom não encontrado', 'Cupom não encontrado.'),
        },
      },
    },
    '/api/store/coupons/validate': {
      post: {
        tags: ['Cupons'],
        security: [{ bearerAuth: [] }],
        summary: 'Validar cupom no checkout',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['code', 'subtotalCents'],
                properties: {
                  code: { type: 'string', example: 'AURORA10' },
                  subtotalCents: { type: 'integer', example: 50000 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Cupom válido e desconto calculado' },
          '400': jsonError('Cupom expirado ou esgotado', 'O cupom está expirado.'),
          '401': standardAuthErrors['401'],
          '404': jsonError('Cupom inválido ou inativo', 'Cupom inválido ou inativo.'),
        },
      },
    },

    // ======================== PEDIDOS ========================
    '/api/admin/orders': {
      get: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar todos os pedidos (Admin)',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['Pendente', 'Pago', 'Enviado', 'Entregue', 'Cancelado'] } },
          { name: 'channel', in: 'query', schema: { type: 'string', enum: ['online', 'pdv'] } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { '200': { description: 'Lista de pedidos' }, ...standardAuthErrors },
      },
      post: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Criar pedido administrativo (Admin)',
        description: 'Cria um pedido diretamente pelo back-office, validando estoque, baixando saldo dos produtos e registrando o lançamento financeiro. Requer perfil Administrador.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AdminOrderCreateInput' },
              examples: {
                valido: {
                  summary: 'Pedido administrativo válido',
                  value: {
                    customerId: 3,
                    channel: 'online',
                    paymentMethod: 'PIX',
                    shippingCents: 2200,
                    discountCents: 0,
                    items: [{ productId: 1, quantity: 1 }],
                  },
                },
                negativoSemItens: {
                  summary: 'Negativo: pedido sem itens',
                  value: { customerId: 3, paymentMethod: 'PIX', items: [] },
                },
                negativoEstoqueInsuficiente: {
                  summary: 'Negativo: quantidade acima do estoque (422)',
                  value: { customerId: 3, paymentMethod: 'PIX', items: [{ productId: 1, quantity: 99999 }] },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Pedido criado com sucesso' },
          '400': jsonError('Itens ausentes ou pagamento inválido', 'Informe ao menos um item para criar o pedido.'),
          ...standardAuthErrors,
          '404': jsonError('Cliente ou produto não encontrado', 'Produto #999 não encontrado.'),
          '422': jsonError('Estoque insuficiente ou produto inativo', 'Estoque insuficiente para o produto selecionado.'),
        },
      },
    },
    '/api/admin/orders/{id}': {
      get: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar pedido por ID (Admin)',
        parameters: [idParam('ID do pedido')],
        responses: {
          '200': {
            description: 'Pedido com seus itens',
            content: { 'application/json': { schema: { type: 'object', properties: { order: { $ref: '#/components/schemas/Order' } } } } },
          },
          '400': jsonError('ID inválido', 'ID de pedido inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Pedido não encontrado', 'Pedido não encontrado.'),
        },
      },
      delete: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Cancelar pedido com justificativa (DELETE Admin)',
        description: 'Cancela o pedido logicamente (`status: Cancelado`), exige justificativa (`reason` com mínimo de 5 caracteres) e estorna o estoque dos produtos. Pedidos já pagos/enviados/entregues exigem `adminPassword`. Requer perfil Administrador.',
        parameters: [idParam('ID do pedido a cancelar')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/OrderCancelDeleteInput' },
              examples: {
                cancelamentoComJustificativa: {
                  summary: 'Cancelamento com justificativa e senha admin',
                  value: { reason: 'Cliente desistiu da compra antes do envio.', adminPassword: 'Admin@123' },
                },
                negativoSemJustificativa: {
                  summary: 'Negativo: justificativa ausente ou curta',
                  value: { reason: 'abc' },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Pedido cancelado e estoque estornado' },
          '400': jsonError('Justificativa obrigatória com mínimo 5 caracteres', 'Informe uma justificativa de pelo menos 5 caracteres (reason) para cancelar o pedido.'),
          ...standardAuthErrors,
          '404': jsonError('Pedido não encontrado', 'Pedido não encontrado.'),
          '409': jsonError('Pedido já está cancelado', 'Pedido já está cancelado.'),
        },
      },
    },
    '/api/admin/orders/{id}/status': {
      patch: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar status do pedido (PATCH Admin)',
        description: 'Atualiza o status do pedido (`Pendente`, `Pago`, `Enviado`, `Entregue`, `Cancelado`). Ao alterar para `Cancelado`, exige `reason` (mín. 5 caracteres) e `adminPassword` para pedidos já pagos/enviados/entregues.',
        parameters: [idParam('ID do pedido')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/OrderStatusPatchInput' },
              examples: {
                avancarParaEnviado: { summary: 'Alterar status para Enviado', value: { status: 'Enviado' } },
                cancelarPedido: { summary: 'Cancelar pedido com justificativa', value: { status: 'Cancelado', reason: 'Pedido duplicado pelo cliente.', adminPassword: 'Admin@123' } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Status atualizado' },
          '400': jsonError('Status inválido ou justificativa insuficiente', 'Status de pedido inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Pedido não encontrado', 'Pedido não encontrado.'),
          '409': jsonError('Pedido já cancelado', 'Pedido já está cancelado.'),
        },
      },
    },
    '/api/store/checkout': {
      post: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Finalizar compra online (Criar pedido do carrinho)',
        description: 'Converte os itens do carrinho do usuário autenticado em um pedido online, valida estoque/cupom e limpa o carrinho.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/StoreCheckoutInput' },
            },
          },
        },
        responses: {
          '201': { description: 'Pedido criado com sucesso' },
          '400': jsonError('Carrinho vazio, endereço incompleto ou estoque insuficiente', 'Seu carrinho está vazio.'),
          '401': standardAuthErrors['401'],
        },
      },
    },
    '/api/store/orders': {
      get: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar meus pedidos (Cliente)',
        description: 'Retorna apenas os pedidos pertencentes ao usuário autenticado.',
        responses: { '200': { description: 'Lista de pedidos do cliente' }, '401': standardAuthErrors['401'] },
      },
    },
    '/api/store/orders/{id}': {
      get: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar meu pedido por ID (Cliente)',
        description: 'Retorna os detalhes do pedido do cliente autenticado. Retorna 403 se o pedido pertencer a outro cliente.',
        parameters: [idParam('ID do pedido')],
        responses: {
          '200': { description: 'Detalhes do pedido' },
          '401': standardAuthErrors['401'],
          '403': jsonError('Pedido pertence a outro cliente', 'Acesso negado: este pedido pertence a outro cliente.'),
          '404': jsonError('Pedido não encontrado', 'Pedido não encontrado.'),
        },
      },
      delete: {
        tags: ['Pedidos'],
        security: [{ bearerAuth: [] }],
        summary: 'Cancelar meu pedido com justificativa (Cliente)',
        description: 'Permite ao cliente cancelar seu próprio pedido (somente status `Pendente` ou `Pago`) informando justificativa (`reason` mín. 5 caracteres). Retorna 403 se tentar cancelar pedido de outro cliente.',
        parameters: [idParam('ID do pedido')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: { reason: { type: 'string', example: 'Comprei o modelo errado por engano.' } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Pedido cancelado pelo cliente' },
          '400': jsonError('Justificativa curta ou status não cancelável', 'Informe uma justificativa de pelo menos 5 caracteres (reason) para cancelar o pedido.'),
          '401': standardAuthErrors['401'],
          '403': jsonError('Tentativa de cancelar pedido de outro cliente', 'Acesso negado: você não pode cancelar o pedido de outro cliente.'),
          '404': jsonError('Pedido não encontrado', 'Pedido não encontrado.'),
          '409': jsonError('Pedido já cancelado', 'Pedido já está cancelado.'),
        },
      },
    },

    // ======================== FINANCEIRO ========================
    '/api/admin/financial': {
      get: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar contas a pagar e a receber',
        parameters: [
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['pagar', 'receber'] } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['Pendente', 'Pago', 'Atrasado'] } },
          { name: 'q', in: 'query', schema: { type: 'string' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { '200': { description: 'Lançamentos financeiros' }, ...standardAuthErrors },
      },
      post: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Criar lançamento financeiro',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/FinancialCreateInput' },
              examples: {
                contaPagar: {
                  summary: 'Conta a pagar válida',
                  value: { type: 'pagar', description: 'Aluguel do depósito QA', amountCents: 185000, dueDate: '2026-12-28' },
                },
                negativoValorZero: {
                  summary: 'Negativo: valor negativo ou zero',
                  value: { type: 'pagar', description: 'Valor inválido', amountCents: -500, dueDate: '2026-12-28' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Lançamento criado com sucesso' },
          '400': jsonError('Dados inválidos', 'Tipo ("pagar" ou "receber"), descrição, valor positivo (amountCents) e vencimento (YYYY-MM-DD) são obrigatórios.'),
          ...standardAuthErrors,
        },
      },
    },
    '/api/admin/financial/{id}': {
      get: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar lançamento financeiro por ID',
        parameters: [idParam('ID do lançamento financeiro')],
        responses: {
          '200': {
            description: 'Lançamento encontrado',
            content: { 'application/json': { schema: { type: 'object', properties: { entry: { $ref: '#/components/schemas/FinancialEntry' } } } } },
          },
          '400': jsonError('ID inválido', 'ID financeiro inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Lançamento não encontrado', 'Lançamento financeiro não encontrado.'),
        },
      },
      put: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Substituir lançamento financeiro inteiro (PUT)',
        description: '**PUT substitui todos os campos obrigatórios** (`type`, `description`, `amountCents`, `dueDate`, `status`). Use `PATCH` para apenas quitar ou editar um único campo.',
        parameters: [idParam('ID do lançamento financeiro')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/FinancialPutInput' },
              example: {
                type: 'pagar',
                description: 'Aluguel do depósito QA (reajustado)',
                amountCents: 195000,
                dueDate: '2026-12-30',
                paidDate: null,
                status: 'Pendente',
              },
            },
          },
        },
        responses: {
          '200': { description: 'Lançamento substituído com sucesso' },
          '400': jsonError('PUT incompleto ou formato inválido', 'PUT substitui o recurso completo: informe type, description, amountCents (> 0), dueDate (YYYY-MM-DD) e status.'),
          ...standardAuthErrors,
          '404': jsonError('Lançamento não encontrado', 'Lançamento financeiro não encontrado.'),
        },
      },
      patch: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar parcialmente o lançamento (PATCH)',
        description: '**PATCH altera somente os campos enviados** (ex.: `{ "status": "Pago" }` para quitar a conta). Bloqueia quitação duplicada retornando HTTP 409.',
        parameters: [idParam('ID do lançamento financeiro')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/FinancialPatchInput' },
              examples: {
                marcarComoPago: { summary: 'Marcar conta como paga', value: { status: 'Pago' } },
                alterarValor: { summary: 'Atualizar somente valor', value: { amountCents: 42000 } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Lançamento alterado parcialmente' },
          '400': jsonError('Campo inválido ou corpo vazio', 'O valor (amountCents) deve ser positivo.'),
          ...standardAuthErrors,
          '404': jsonError('Lançamento não encontrado', 'Lançamento financeiro não encontrado.'),
          '409': jsonError('Pagamento duplicado bloqueado', 'Pagamento duplicado bloqueado: esta conta já foi quitada.'),
        },
      },
      delete: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Excluir lançamento financeiro',
        parameters: [idParam('ID do lançamento financeiro')],
        responses: {
          '200': { description: 'Lançamento removido com sucesso' },
          '400': jsonError('ID inválido', 'ID financeiro inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Lançamento não encontrado', 'Lançamento não encontrado.'),
        },
      },
    },
    '/api/admin/financial/{id}/pay': {
      post: {
        tags: ['Financeiro'],
        security: [{ bearerAuth: [] }],
        summary: 'Quitar lançamento financeiro (atalho POST)',
        parameters: [idParam('ID do lançamento financeiro')],
        responses: {
          '200': { description: 'Conta quitada com sucesso' },
          ...standardAuthErrors,
          '404': jsonError('Lançamento não encontrado', 'Lançamento não encontrado.'),
          '409': jsonError('Conta já quitada', 'Pagamento duplicado bloqueado: esta conta já foi quitada.'),
        },
      },
    },

    // ======================== ANEXOS ========================
    '/api/admin/attachments': {
      get: {
        tags: ['Anexos'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar metadados de anexos',
        responses: { '200': { description: 'Lista de anexos' }, ...standardAuthErrors },
      },
      post: {
        tags: ['Anexos'],
        security: [{ bearerAuth: [] }],
        summary: 'Enviar arquivo anexo (PDF, PNG ou JPG até 2 MB)',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: { type: 'string', format: 'binary' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'Anexo salvo com sucesso' },
          '400': jsonError('Arquivo ausente, formato inválido ou > 2 MB', 'Extensão de arquivo inválida. Permitidos apenas PDF, PNG e JPG.'),
          ...standardAuthErrors,
        },
      },
    },
    '/api/admin/attachments/{id}': {
      get: {
        tags: ['Anexos'],
        security: [{ bearerAuth: [] }],
        summary: 'Detalhar metadados do anexo por ID',
        parameters: [idParam('ID do anexo')],
        responses: {
          '200': {
            description: 'Metadados do anexo',
            content: { 'application/json': { schema: { type: 'object', properties: { attachment: { $ref: '#/components/schemas/AttachmentMetadata' } } } } },
          },
          '400': jsonError('ID inválido', 'ID de anexo inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Anexo não encontrado', 'Anexo não encontrado.'),
        },
      },
      delete: {
        tags: ['Anexos'],
        security: [{ bearerAuth: [] }],
        summary: 'Excluir anexo',
        parameters: [idParam('ID do anexo')],
        responses: {
          '200': { description: 'Anexo excluído com sucesso' },
          '400': jsonError('ID inválido', 'ID de anexo inválido.'),
          ...standardAuthErrors,
          '404': jsonError('Anexo não encontrado', 'Anexo não encontrado.'),
        },
      },
    },
    '/api/admin/attachments/{id}/download': {
      get: {
        tags: ['Anexos'],
        security: [{ bearerAuth: [] }],
        summary: 'Baixar arquivo binário do anexo',
        parameters: [idParam('ID do anexo')],
        responses: {
          '200': { description: 'Arquivo binário retornado com Content-Disposition attachment' },
          ...standardAuthErrors,
          '404': jsonError('Anexo não encontrado', 'Anexo não encontrado.'),
        },
      },
    },

    // ======================== CARRINHO ========================
    '/api/store/cart': {
      get: {
        tags: ['Carrinho'],
        security: [{ bearerAuth: [] }],
        summary: 'Consultar carrinho do usuário autenticado',
        responses: {
          '200': {
            description: 'Itens do carrinho e subtotal calculado',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CartResponse' } } },
          },
          '401': standardAuthErrors['401'],
        },
      },
      post: {
        tags: ['Carrinho'],
        security: [{ bearerAuth: [] }],
        summary: 'Adicionar item ao carrinho',
        description: 'Adiciona um produto ativo ao carrinho do usuário autenticado validando estoque disponível.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CartAddInput' },
              examples: {
                valido: { summary: 'Adicionar 1 unidade', value: { productId: 1, quantity: 1 } },
                negativoSemEstoque: { summary: 'Negativo: quantidade acima do estoque', value: { productId: 1, quantity: 99999 } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Produto adicionado ao carrinho' },
          '400': jsonError('Quantidade inválida ou acima do estoque', 'Quantidade solicitada excede o estoque disponível.'),
          '401': standardAuthErrors['401'],
          '404': jsonError('Produto não encontrado', 'Produto não encontrado.'),
        },
      },
      delete: {
        tags: ['Carrinho'],
        security: [{ bearerAuth: [] }],
        summary: 'Limpar todo o carrinho do usuário',
        responses: {
          '200': { description: 'Carrinho limpo com sucesso', content: { 'application/json': { schema: { $ref: '#/components/schemas/MessageResponse' } } } },
          '401': standardAuthErrors['401'],
        },
      },
    },
    '/api/store/cart/{productId}': {
      patch: {
        tags: ['Carrinho'],
        security: [{ bearerAuth: [] }],
        summary: 'Alterar quantidade de item no carrinho (PATCH)',
        description: 'Atualiza a quantidade de um produto já presente no carrinho do usuário autenticado, validando quantidade >= 1 e estoque disponível.',
        parameters: [
          { name: 'productId', in: 'path', required: true, description: 'ID do produto no carrinho', schema: { type: 'integer', minimum: 1, example: 1 } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CartPatchInput' },
              examples: {
                alterarPara2: { summary: 'Alterar quantidade para 2', value: { quantity: 2 } },
                negativoZero: { summary: 'Negativo: quantidade zero', value: { quantity: 0 } },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Quantidade atualizada com sucesso' },
          '400': jsonError('Quantidade inválida ou estoque insuficiente', 'A quantidade mínima é 1 (número inteiro).'),
          '401': standardAuthErrors['401'],
          '404': jsonError('Produto ou item no carrinho não encontrado', 'Item não encontrado no seu carrinho.'),
        },
      },
      delete: {
        tags: ['Carrinho'],
        security: [{ bearerAuth: [] }],
        summary: 'Remover um item específico do carrinho',
        parameters: [
          { name: 'productId', in: 'path', required: true, description: 'ID do produto a remover', schema: { type: 'integer', minimum: 1, example: 1 } },
        ],
        responses: {
          '200': { description: 'Item removido do carrinho' },
          '400': jsonError('ID de produto inválido', 'ID de produto inválido.'),
          '401': standardAuthErrors['401'],
          '404': jsonError('Item não encontrado no carrinho', 'Item não encontrado no seu carrinho.'),
        },
      },
    },

    // ======================== PDV ========================
    '/api/pdv/register/current': {
      get: {
        tags: ['PDV'],
        security: [{ bearerAuth: [] }],
        summary: 'Consultar status do caixa atual',
        description: 'Disponível para Operador de Caixa e Administrador.',
        responses: { '200': { description: 'Turno atual e resumo financeiro' }, ...standardAuthErrors },
      },
    },
    '/api/pdv/register/open': {
      post: {
        tags: ['PDV'],
        security: [{ bearerAuth: [] }],
        summary: 'Abrir caixa do PDV',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { type: 'object', properties: { initialAmountCents: { type: 'integer', minimum: 0, example: 20000 } } },
            },
          },
        },
        responses: { '201': { description: 'Caixa aberto' }, '400': jsonError('Caixa já aberto ou valor inválido', 'Já existe um caixa aberto para este operador.'), ...standardAuthErrors },
      },
    },
    '/api/pdv/sales': {
      post: {
        tags: ['PDV'],
        security: [{ bearerAuth: [] }],
        summary: 'Registrar venda presencial no balcão',
        responses: { '201': { description: 'Venda finalizada' }, '400': jsonError('Caixa fechado ou estoque insuficiente', 'Caixa fechado! Abra o caixa antes de registrar uma venda.'), ...standardAuthErrors },
      },
    },
    '/api/pdv/draft': {
      get: {
        tags: ['PDV'],
        security: [{ bearerAuth: [] }],
        summary: 'Obter rascunho de venda em andamento do operador',
        responses: { '200': { description: 'Rascunho atual ou null' }, ...standardAuthErrors },
      },
      put: {
        tags: ['PDV'],
        security: [{ bearerAuth: [] }],
        summary: 'Salvar rascunho de venda em andamento no PDV',
        responses: { '200': { description: 'Rascunho salvo com sucesso' }, ...standardAuthErrors },
      },
      delete: {
        tags: ['PDV'],
        security: [{ bearerAuth: [] }],
        summary: 'Limpar rascunho de venda do operador no PDV',
        responses: { '200': { description: 'Rascunho removido' }, ...standardAuthErrors },
      },
    },

    // ======================== SISTEMA & QA ========================
    '/api/config': {
      get: {
        tags: ['Sistema'],
        summary: 'Obter configurações públicas do laboratório QA',
        responses: { '200': { description: 'Configurações do ambiente' } },
      },
    },
    '/api/admin/dashboard': {
      get: {
        tags: ['Sistema'],
        security: [{ bearerAuth: [] }],
        summary: 'Indicadores do dashboard administrativo',
        responses: { '200': { description: 'KPIs do sistema' }, ...standardAuthErrors },
      },
    },
    '/api/admin/reset-demo': {
      post: {
        tags: ['Sistema'],
        security: [{ bearerAuth: [] }],
        summary: 'Restaurar dados iniciais de demonstração (requer perfil Super Admin)',
        description: 'Restaura o banco de demonstração preservando a sessão atual. **Requer perfil Super Admin** (retorna 403 para administradores comuns, caixas e clientes).',
        responses: {
          '200': { description: 'Dados de demonstração restaurados' },
          '401': standardAuthErrors['401'],
          '403': jsonError('Ação exclusiva do Super Admin', 'Ação disponível apenas para o Super Admin.'),
        },
      },
    },
    '/api/admin/backups': {
      get: {
        tags: ['Sistema'],
        security: [{ bearerAuth: [] }],
        summary: 'Listar histórico de backups',
        responses: { '200': { description: 'Histórico recente de backups' }, ...standardAuthErrors },
      },
    },
    '/api/admin/backups/export': {
      post: {
        tags: ['Sistema'],
        security: [{ bearerAuth: [] }],
        summary: 'Gerar backup completo em JSON (requer perfil Super Admin)',
        description: 'Exporta snapshot completo do sistema com hash SHA-256 de integridade. **Requer perfil Super Admin**.',
        responses: {
          '200': { description: 'Backup exportado' },
          '401': standardAuthErrors['401'],
          '403': jsonError('Ação exclusiva do Super Admin', 'Ação disponível apenas para o Super Admin.'),
        },
      },
    },
    '/api/admin/backups/restore': {
      post: {
        tags: ['Sistema'],
        security: [{ bearerAuth: [] }],
        summary: 'Restaurar backup do sistema (requer perfil Super Admin)',
        description: 'Restaura o snapshot validado mediante confirmação textual `"RESTAURAR"` e gera backup automático de segurança antes de aplicar. **Requer perfil Super Admin**.',
        responses: {
          '200': { description: 'Backup restaurado com sucesso' },
          '400': jsonError('Confirmação inválida ou arquivo corrompido', 'Confirmação inválida. Digite exatamente "RESTAURAR" para prosseguir.'),
          '401': standardAuthErrors['401'],
          '403': jsonError('Ação exclusiva do Super Admin', 'Ação disponível apenas para o Super Admin.'),
        },
      },
    },
  },
};
