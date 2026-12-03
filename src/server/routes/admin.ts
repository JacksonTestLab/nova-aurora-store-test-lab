import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { repo } from '../../db/repo.ts';
import { seedDatabase } from '../../db/seed.ts';
import { supabaseAdmin } from '../../lib/supabase-server.ts';
import {
  AuthRequest,
  isSuperAdminRecord,
  logAudit,
  requireAuth,
  requireRole,
  toSafeUser,
} from '../../middleware/auth.ts';
import {
  generateBackupPayload,
  getBackupHistory,
  MAX_BACKUP_BYTES,
  restoreBackupPayload,
  validateBackupObject,
} from '../services/backup.ts';
import { getLocalDateYMD } from '../../utils/date.ts';
import {
  isValidCPF,
  isValidEmail,
  maskCEP,
  maskCPF,
  maskPhone,
  onlyDigits,
  sanitizeText,
} from '../../utils/validators.ts';

const router = Router();
router.use(requireAuth, requireRole('admin'));

// Multer setup for attachments (max 2MB, PDF/PNG/JPG)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

const uploadProductImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

const uploadBackupFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BACKUP_BYTES },
});

const PRODUCT_IMAGE_BUCKET = 'product-images';
const PRODUCT_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const PRODUCT_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function detectImageType(buffer: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

async function ensureProductImagesBucket() {
  if (!supabaseAdmin) return;
  const { data: buckets, error: listErr } = await supabaseAdmin.storage.listBuckets();
  if (listErr) {
    throw new Error(`Erro ao consultar buckets do Storage: ${listErr.message}`);
  }
  const exists = (buckets || []).some((b) => b.name === PRODUCT_IMAGE_BUCKET);
  if (!exists) {
    const { error: createErr } = await supabaseAdmin.storage.createBucket(PRODUCT_IMAGE_BUCKET, {
      public: true,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (createErr && !String(createErr.message || '').toLowerCase().includes('already exists')) {
      throw new Error(`Erro ao criar bucket "${PRODUCT_IMAGE_BUCKET}": ${createErr.message}`);
    }
  }
}

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

function parsePositiveId(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isValidYMD(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function slugifyCategory(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// --- DASHBOARD ---
router.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const startDate = req.query.startDate ? String(req.query.startDate) : null;
    const endDate = req.query.endDate ? String(req.query.endDate) : null;

    const allUsers = await repo.listAll('users');
    const allProducts = await repo.listAll('products');
    const allOrders = await repo.listAll('orders', { orderBy: 'createdAt', desc: true });
    const allFinancial = await repo.listAll('financial_entries');

    // Auto-detect overdue financial entries using local calendar date
    const todayStr = getLocalDateYMD(new Date());
    for (const f of allFinancial) {
      if (f.status === 'Pendente' && f.dueDate < todayStr) {
        await repo.updateWhere('financial_entries', { id: f.id }, { status: 'Atrasado' });
        f.status = 'Atrasado';
      }
    }

    const filteredOrders = allOrders.filter((o) => {
      const dateStr = getLocalDateYMD(o.createdAt);
      if (startDate && dateStr < startDate) return false;
      if (endDate && dateStr > endDate) return false;
      return true;
    });

    const customers = allUsers.filter((u) => u.role === 'cliente' && !isSuperAdminRecord(u));
    const outOfStockCount = allProducts.filter((p) => p.stock <= 0).length;
    const lowStockCount = allProducts.filter((p) => p.stock > 0 && p.stock <= p.minStock).length;

    const nonCancelledOrders = filteredOrders.filter((o) => o.status !== 'Cancelado');
    const revenueCents = nonCancelledOrders.reduce((acc, o) => acc + o.totalCents, 0);
    const onlineOrdersCount = filteredOrders.filter((o) => o.channel === 'online').length;
    const pdvOrdersCount = filteredOrders.filter((o) => o.channel === 'pdv').length;
    const pendingOrdersCount = filteredOrders.filter((o) => o.status === 'Pendente').length;

    const payablePendingCents = allFinancial
      .filter((f) => f.type === 'pagar' && f.status !== 'Pago')
      .reduce((acc, f) => acc + f.amountCents, 0);
    const receivablePendingCents = allFinancial
      .filter((f) => f.type === 'receber' && f.status !== 'Pago')
      .reduce((acc, f) => acc + f.amountCents, 0);
    const overdueCount = allFinancial.filter((f) => f.status === 'Atrasado').length;

    const statusBreakdown = ['Pendente', 'Pago', 'Enviado', 'Entregue', 'Cancelado'].map((st) => ({
      status: st,
      count: filteredOrders.filter((o) => o.status === st).length,
    }));

    // Daily revenue chart data (last 10 days)
    const dayMap = new Map<string, { date: string; online: number; pdv: number }>();
    for (const o of nonCancelledOrders) {
      const d = getLocalDateYMD(o.createdAt);
      const curr = dayMap.get(d) || { date: d, online: 0, pdv: 0 };
      if (o.channel === 'online') curr.online += o.totalCents;
      else curr.pdv += o.totalCents;
      dayMap.set(d, curr);
    }
    const revenueByDay = Array.from(dayMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-10);

    return res.json({
      kpis: {
        totalCustomers: customers.length,
        totalProducts: allProducts.length,
        outOfStockCount,
        lowStockCount,
        totalOrders: filteredOrders.length,
        onlineOrdersCount,
        pdvOrdersCount,
        pendingOrdersCount,
        revenueCents,
        payablePendingCents,
        receivablePendingCents,
        overdueCount,
      },
      statusBreakdown,
      revenueByDay,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    return res.status(500).json({ error: 'Erro ao carregar indicadores do dashboard.' });
  }
});

// --- USERS (INTERNAL & ALL, excluding invisible superadmin) ---
router.get('/users', async (_req, res) => {
  try {
    const rows = await repo.listAll('users', { orderBy: 'id', desc: true });
    const visible = rows.filter((u) => !isSuperAdminRecord(u));
    return res.json({ users: visible.map(toSafeUser) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar usuários.' });
  }
});

router.get('/users/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuário inválido.' });
    const target = await repo.findOneWhere('users', { id });
    if (!target || isSuperAdminRecord(target)) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }
    return res.json({ user: toSafeUser(target) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao buscar usuário.' });
  }
});

router.post('/users', async (req: AuthRequest, res) => {
  try {
    const name = sanitizeText(req.body?.name);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || 'caixa');
    const password = String(req.body?.password || '');
    const status = String(req.body?.status || 'ativo');

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Nome, e-mail e senha são obrigatórios.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'E-mail inválido.' });
    }
    if (!['admin', 'caixa', 'cliente'].includes(role)) {
      return res.status(400).json({ error: 'Perfil inválido.' });
    }
    if (isSuperAdminRecord({ email })) {
      return res.status(403).json({ error: 'Este endereço de e-mail é reservado.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'A senha deve ter no mínimo 6 caracteres.' });
    }

    const dup = await repo.findOneWhere('users', { email });
    if (dup) {
      return res.status(409).json({ error: 'E-mail já cadastrado no sistema.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await repo.insertRow('users', {
      name,
      email,
      role,
      passwordHash,
      status,
    });

    await logAudit(req.user, 'CREATE_USER', 'users', `Usuário ${email} (${role}) criado.`);
    return res.status(201).json({ user: toSafeUser(created) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao criar usuário.' });
  }
});

router.put('/users/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const target = await repo.findOneWhere('users', { id });
    if (!target) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (isSuperAdminRecord(target)) {
      return res.status(403).json({ error: 'Esta conta protegida não pode ser alterada.' });
    }

    const name = sanitizeText(req.body?.name);
    const role = String(req.body?.role || '');
    const status = String(req.body?.status || '');

    if (!name || !['admin', 'caixa', 'cliente'].includes(role) || !['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Dados inválidos para atualização de usuário.' });
    }

    const [updated] = await repo.updateWhere('users', { id }, { name, role, status });
    if (!updated) return res.status(404).json({ error: 'Usuário não encontrado.' });

    await logAudit(req.user, 'UPDATE_USER', 'users', `Usuário #${id} atualizado (${role}, ${status}).`);
    return res.json({ user: toSafeUser(updated) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar usuário.' });
  }
});

router.patch('/users/:id/reset-password', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const target = await repo.findOneWhere('users', { id });
    if (!target) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (isSuperAdminRecord(target)) {
      return res.status(403).json({ error: 'Esta conta protegida não pode ser alterada.' });
    }

    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const [updated] = await repo.updateWhere(
      'users',
      { id },
      { passwordHash, failedLoginAttempts: 0, lockedUntil: null }
    );

    if (!updated) return res.status(404).json({ error: 'Usuário não encontrado.' });

    await logAudit(req.user, 'RESET_PASSWORD', 'users', `Senha redefinida para usuário #${id}.`);
    return res.json({ message: 'Senha redefinida com sucesso.' });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao redefinir senha.' });
  }
});

router.delete('/users/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const target = await repo.findOneWhere('users', { id });
    if (!target) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (isSuperAdminRecord(target)) {
      return res.status(403).json({ error: 'Esta conta protegida não pode ser excluída.' });
    }

    if (req.user?.id === id) {
      return res.status(400).json({ error: 'Você não pode excluir sua própria conta logada.' });
    }
    const linkedCustomerOrder = await repo.findOneWhere('orders', { customerId: id });
    const linkedOperatorOrder = await repo.findOneWhere('orders', { operatorId: id });
    const linkedRegister = await repo.findOneWhere('cash_registers', { operatorId: id });
    if (linkedCustomerOrder || linkedOperatorOrder || linkedRegister) {
      return res.status(400).json({ error: 'Não é possível excluir usuário com registros vinculados. Inative-o.' });
    }

    const [deleted] = await repo.deleteWhere('users', { id });
    if (!deleted) return res.status(404).json({ error: 'Usuário não encontrado.' });
    await logAudit(req.user, 'DELETE_USER', 'users', `Usuário ${deleted.email} removido.`);
    return res.json({ message: 'Usuário excluído com sucesso.' });
  } catch (err) {
    return res.status(400).json({ error: 'Não é possível excluir usuário com registros vinculados. Inative-o.' });
  }
});

// --- CUSTOMERS ---
router.get('/customers', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || '');
    const rows = await repo.findWhere(
      'users',
      { role: 'cliente' },
      { orderBy: 'id', desc: true }
    );

    const filtered = rows.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (q) {
        const cpfClean = onlyDigits(c.cpf || '');
        const qClean = onlyDigits(q);
        const matchName = c.name.toLowerCase().includes(q);
        const matchEmail = c.email.toLowerCase().includes(q);
        const matchCpf = (c.cpf || '').toLowerCase().includes(q) || (qClean && cpfClean.includes(qClean));
        if (!matchName && !matchEmail && !matchCpf) return false;
      }
      return true;
    });

    return res.json({ customers: filtered.map(toSafeUser) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar clientes.' });
  }
});

router.get('/customers/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cliente inválido.' });
    const target = await repo.findOneWhere('users', { id });
    if (!target || target.role !== 'cliente' || isSuperAdminRecord(target)) {
      return res.status(404).json({ error: 'Cliente não encontrado.' });
    }
    return res.json({ customer: toSafeUser(target) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao consultar cliente.' });
  }
});

router.post('/customers', async (req: AuthRequest, res) => {
  try {
    const name = sanitizeText(req.body?.name);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const cpfRaw = String(req.body?.cpf || '');
    const birthDate = String(req.body?.birthDate || '');
    const phone = maskPhone(req.body?.phone || '');
    const cep = maskCEP(req.body?.cep || '');
    const address = sanitizeText(req.body?.address);
    const number = sanitizeText(req.body?.number);
    const city = sanitizeText(req.body?.city);
    const state = sanitizeText(req.body?.state).toUpperCase().slice(0, 2);
    const status = String(req.body?.status || 'ativo');

    if (!name || !email || !cpfRaw) {
      return res.status(400).json({ error: 'Nome, e-mail e CPF são obrigatórios.' });
    }
    if (name.length < 3) {
      return res.status(400).json({ error: 'O nome deve ter pelo menos 3 caracteres.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'E-mail inválido.' });
    }
    if (!isValidCPF(cpfRaw)) {
      return res.status(400).json({ error: 'CPF inválido.' });
    }
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }

    const cpf = maskCPF(cpfRaw);
    const dupEmail = await repo.findOneWhere('users', { email });
    if (dupEmail) return res.status(409).json({ error: 'Já existe um registro com este e-mail.' });

    const dupCpf = await repo.findOneWhere('users', { cpf });
    if (dupCpf) return res.status(409).json({ error: 'Já existe um cliente cadastrado com este CPF.' });

    const defaultHash = await bcrypt.hash('Cliente@123', 10);
    const created = await repo.insertRow('users', {
      name,
      email,
      cpf,
      birthDate,
      phone,
      cep,
      address,
      number,
      city,
      state,
      status,
      role: 'cliente',
      passwordHash: defaultHash,
    });

    await logAudit(req.user, 'CREATE_CUSTOMER', 'customers', `Cliente ${name} (${cpf}) cadastrado.`);
    return res.status(201).json({ customer: toSafeUser(created) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao cadastrar cliente.' });
  }
});

router.put('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cliente inválido.' });

    const target = await repo.findOneWhere('users', { id });
    if (!target || target.role !== 'cliente' || isSuperAdminRecord(target)) {
      return res.status(404).json({ error: 'Cliente não encontrado.' });
    }

    const name = sanitizeText(req.body?.name);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const cpfRaw = String(req.body?.cpf || '');
    const birthDate = String(req.body?.birthDate || '');
    const phone = maskPhone(req.body?.phone || '');
    const cep = maskCEP(req.body?.cep || '');
    const address = sanitizeText(req.body?.address);
    const number = sanitizeText(req.body?.number);
    const city = sanitizeText(req.body?.city);
    const state = sanitizeText(req.body?.state).toUpperCase().slice(0, 2);
    const status = String(req.body?.status || 'ativo');

    if (!name || !email || !cpfRaw) {
      return res.status(400).json({ error: 'Nome, e-mail e CPF são obrigatórios.' });
    }
    if (name.length < 3) {
      return res.status(400).json({ error: 'O nome deve ter pelo menos 3 caracteres.' });
    }
    if (!isValidEmail(email)) return res.status(400).json({ error: 'E-mail inválido.' });
    if (!isValidCPF(cpfRaw)) return res.status(400).json({ error: 'CPF inválido.' });
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }

    const cpf = maskCPF(cpfRaw);
    const allUsers = await repo.listAll('users');
    if (allUsers.some((u) => u.id !== id && u.email === email)) {
      return res.status(409).json({ error: 'Este e-mail já está em uso por outro usuário.' });
    }
    if (allUsers.some((u) => u.id !== id && u.cpf === cpf)) {
      return res.status(409).json({ error: 'Este CPF já está em uso por outro cliente.' });
    }

    const [updated] = await repo.updateWhere(
      'users',
      { id },
      { name, email, cpf, birthDate, phone, cep, address, number, city, state, status }
    );

    if (!updated) return res.status(404).json({ error: 'Cliente não encontrado.' });

    await logAudit(req.user, 'UPDATE_CUSTOMER', 'customers', `Cliente #${id} atualizado.`);
    return res.json({ customer: toSafeUser(updated) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar cliente.' });
  }
});

router.patch('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cliente inválido.' });

    const target = await repo.findOneWhere('users', { id });
    if (!target || target.role !== 'cliente' || isSuperAdminRecord(target)) {
      return res.status(404).json({ error: 'Cliente não encontrado.' });
    }

    const body = req.body || {};
    const updates: Record<string, any> = {};

    if (body.name !== undefined) {
      const name = sanitizeText(body.name);
      if (!name || name.length < 3) {
        return res.status(400).json({ error: 'O nome deve ter pelo menos 3 caracteres.' });
      }
      updates.name = name;
    }

    if (body.email !== undefined) {
      const email = String(body.email || '').trim().toLowerCase();
      if (!isValidEmail(email)) return res.status(400).json({ error: 'E-mail inválido.' });
      const allUsers = await repo.listAll('users');
      if (allUsers.some((u) => u.id !== id && u.email === email)) {
        return res.status(409).json({ error: 'Este e-mail já está em uso por outro usuário.' });
      }
      updates.email = email;
    }

    if (body.cpf !== undefined) {
      const cpfRaw = String(body.cpf || '');
      if (!isValidCPF(cpfRaw)) return res.status(400).json({ error: 'CPF inválido.' });
      const cpf = maskCPF(cpfRaw);
      const allUsers = await repo.listAll('users');
      if (allUsers.some((u) => u.id !== id && u.cpf === cpf)) {
        return res.status(409).json({ error: 'Este CPF já está em uso por outro cliente.' });
      }
      updates.cpf = cpf;
    }

    if (body.status !== undefined) {
      const status = String(body.status);
      if (!['ativo', 'inativo'].includes(status)) {
        return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
      }
      updates.status = status;
    }

    if (body.birthDate !== undefined) updates.birthDate = String(body.birthDate || '');
    if (body.phone !== undefined) updates.phone = maskPhone(body.phone || '');
    if (body.cep !== undefined) updates.cep = maskCEP(body.cep || '');
    if (body.address !== undefined) updates.address = sanitizeText(body.address);
    if (body.number !== undefined) updates.number = sanitizeText(body.number);
    if (body.complement !== undefined) updates.complement = sanitizeText(body.complement);
    if (body.neighborhood !== undefined) updates.neighborhood = sanitizeText(body.neighborhood);
    if (body.city !== undefined) updates.city = sanitizeText(body.city);
    if (body.state !== undefined) updates.state = sanitizeText(body.state).toUpperCase().slice(0, 2);

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um campo válido para atualização parcial.' });
    }

    const [updated] = await repo.updateWhere('users', { id }, updates);
    if (!updated) return res.status(404).json({ error: 'Cliente não encontrado.' });

    await logAudit(req.user, 'PATCH_CUSTOMER', 'customers', `Cliente #${id} atualizado parcialmente.`);
    return res.json({ customer: toSafeUser(updated) });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar parcialmente o cliente.' });
  }
});

router.delete('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cliente inválido.' });

    const target = await repo.findOneWhere('users', { id });
    if (!target || target.role !== 'cliente' || isSuperAdminRecord(target)) {
      return res.status(404).json({ error: 'Cliente não encontrado.' });
    }

    const linkedOrder = await repo.findOneWhere('orders', { customerId: id });
    if (linkedOrder) {
      return res.status(409).json({ error: 'Cliente possui pedidos vinculados e não pode ser excluído.' });
    }
    const [deleted] = await repo.deleteWhere('users', { id });
    if (!deleted) return res.status(404).json({ error: 'Cliente não encontrado.' });
    await logAudit(req.user, 'DELETE_CUSTOMER', 'customers', `Cliente ${deleted.name} excluído.`);
    return res.json({ message: 'Cliente excluído com sucesso.' });
  } catch (err) {
    return res.status(409).json({ error: 'Cliente possui pedidos vinculados e não pode ser excluído.' });
  }
});

// --- CATEGORIES ---
router.get('/categories', async (_req, res) => {
  try {
    const rows = await repo.listAll('categories', { orderBy: 'name' });
    return res.json({ categories: rows });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar categorias.' });
  }
});

router.get('/categories/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de categoria inválido.' });
    const category = await repo.findOneWhere('categories', { id });
    if (!category) return res.status(404).json({ error: 'Categoria não encontrada.' });
    return res.json({ category });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao consultar categoria.' });
  }
});

router.post('/categories', async (req: AuthRequest, res) => {
  try {
    const name = sanitizeText(req.body?.name);
    const description = sanitizeText(req.body?.description);
    const status = String(req.body?.status || 'ativo');
    if (!name) return res.status(400).json({ error: 'Nome da categoria é obrigatório.' });
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }
    const slug = slugifyCategory(name);

    const dup = await repo.findOneWhere('categories', { name });
    if (dup) return res.status(409).json({ error: 'Categoria já existe.' });

    const created = await repo.insertRow('categories', {
      name,
      slug: slug || `cat-${Date.now()}`,
      description,
      status,
    });
    await logAudit(req.user, 'CREATE_CATEGORY', 'categories', `Categoria ${name} criada.`);
    return res.status(201).json({ category: created });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao criar categoria.' });
  }
});

router.put('/categories/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de categoria inválido.' });

    const name = sanitizeText(req.body?.name);
    const description = sanitizeText(req.body?.description);
    const status = String(req.body?.status || 'ativo');
    if (!name) return res.status(400).json({ error: 'Nome da categoria é obrigatório.' });
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }

    const allCats = await repo.listAll('categories');
    if (allCats.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: 'Já existe outra categoria com este nome.' });
    }

    const slug = slugifyCategory(name) || `cat-${id}`;
    const [updated] = await repo.updateWhere(
      'categories',
      { id },
      { name, slug, description, status }
    );
    if (!updated) return res.status(404).json({ error: 'Categoria não encontrada.' });
    await logAudit(req.user, 'UPDATE_CATEGORY', 'categories', `Categoria #${id} atualizada.`);
    return res.json({ category: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar categoria.' });
  }
});

router.patch('/categories/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de categoria inválido.' });

    const existing = await repo.findOneWhere('categories', { id });
    if (!existing) return res.status(404).json({ error: 'Categoria não encontrada.' });

    const body = req.body || {};
    const updates: Record<string, any> = {};

    if (body.name !== undefined) {
      const name = sanitizeText(body.name);
      if (!name) return res.status(400).json({ error: 'Nome da categoria não pode ser vazio.' });
      const allCats = await repo.listAll('categories');
      if (allCats.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) {
        return res.status(409).json({ error: 'Já existe outra categoria com este nome.' });
      }
      updates.name = name;
      updates.slug = slugifyCategory(name) || `cat-${id}`;
    }

    if (body.description !== undefined) {
      updates.description = sanitizeText(body.description);
    }

    if (body.status !== undefined) {
      const status = String(body.status);
      if (!['ativo', 'inativo'].includes(status)) {
        return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
      }
      updates.status = status;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um campo válido para atualização parcial.' });
    }

    const [updated] = await repo.updateWhere('categories', { id }, updates);
    if (!updated) return res.status(404).json({ error: 'Categoria não encontrada.' });

    await logAudit(req.user, 'PATCH_CATEGORY', 'categories', `Categoria #${id} atualizada parcialmente.`);
    return res.json({ category: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar parcialmente a categoria.' });
  }
});

router.delete('/categories/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de categoria inválido.' });

    const existing = await repo.findOneWhere('categories', { id });
    if (!existing) return res.status(404).json({ error: 'Categoria não encontrada.' });

    const linkedProduct = await repo.findOneWhere('products', { categoryId: id });
    if (linkedProduct) {
      return res.status(409).json({ error: 'Categoria possui produtos vinculados.' });
    }
    const [deleted] = await repo.deleteWhere('categories', { id });
    if (!deleted) return res.status(404).json({ error: 'Categoria não encontrada.' });
    await logAudit(req.user, 'DELETE_CATEGORY', 'categories', `Categoria ${deleted.name} excluída.`);
    return res.json({ message: 'Categoria excluída com sucesso.' });
  } catch (err) {
    return res.status(409).json({ error: 'Categoria possui produtos vinculados.' });
  }
});

// --- PRODUCTS ---
router.post('/products/upload-image', (req: AuthRequest, res) => {
  uploadProductImage.single('file')(req, res, async (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          error: 'A imagem excede o tamanho máximo permitido de 2 MB.',
        });
      }
      return res.status(400).json({ error: 'Falha ao processar upload da foto do produto.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Selecione uma imagem JPG, PNG ou WEBP para enviar.' });
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const mime = String(req.file.mimetype || '').toLowerCase();
    const detected = detectImageType(req.file.buffer);
    if (!PRODUCT_IMAGE_MIMES.has(mime) || (ext && !PRODUCT_IMAGE_EXTS.has(ext)) || !detected) {
      return res.status(400).json({
        error: 'Formato de arquivo inválido. Envie apenas imagens JPG, PNG ou WEBP de até 2 MB.',
      });
    }

    const finalExt = detected === 'jpeg' ? 'jpg' : detected;
    const contentType = detected === 'jpeg' ? 'image/jpeg' : `image/${detected}`;
    const objectName = `products/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${finalExt}`;

    try {
      if (supabaseAdmin) {
        await ensureProductImagesBucket();
        const { error: uploadError } = await supabaseAdmin.storage
          .from(PRODUCT_IMAGE_BUCKET)
          .upload(objectName, req.file.buffer, {
            contentType,
            upsert: false,
            cacheControl: '3600',
          });
        if (uploadError) {
          throw new Error(uploadError.message);
        }
        const { data: publicData } = supabaseAdmin.storage
          .from(PRODUCT_IMAGE_BUCKET)
          .getPublicUrl(objectName);

        await logAudit(
          req.user,
          'UPLOAD_PRODUCT_IMAGE',
          'products',
          `Foto do produto enviada para Storage (${objectName}).`
        );
        return res.status(201).json({ imageUrl: publicData.publicUrl, storagePath: objectName });
      }

      // Fallback when running locally without Supabase keys
      const localDir = path.join(process.cwd(), 'public', 'uploads', 'products');
      fs.mkdirSync(localDir, { recursive: true });
      const localFilename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${finalExt}`;
      fs.writeFileSync(path.join(localDir, localFilename), req.file.buffer);
      const localUrl = `/uploads/products/${localFilename}`;
      await logAudit(req.user, 'UPLOAD_PRODUCT_IMAGE', 'products', `Foto salva localmente (${localUrl}).`);
      return res.status(201).json({ imageUrl: localUrl, storagePath: localUrl });
    } catch (uploadErr: any) {
      console.error('Product image upload error:', uploadErr);
      return res.status(500).json({
        error: uploadErr?.message || 'Erro ao armazenar a foto do produto no Supabase Storage.',
      });
    }
  });
});

router.get('/products', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const sort = String(req.query.sort || 'newest');

    const rows = await repo.listAll('products');
    const cats = await repo.listAll('categories');
    const catMap = new Map(cats.map((c) => [c.id, c.name]));

    let list = rows.map((p) => ({
      ...p,
      categoryName: p.categoryId ? catMap.get(p.categoryId) || 'Sem categoria' : 'Sem categoria',
    }));

    if (q) {
      list = list.filter(
        (p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
      );
    }
    if (categoryId) {
      list = list.filter((p) => p.categoryId === categoryId);
    }
    if (sort === 'price_asc') list.sort((a, b) => a.priceCents - b.priceCents);
    else if (sort === 'price_desc') list.sort((a, b) => b.priceCents - a.priceCents);
    else list.sort((a, b) => b.id - a.id);

    return res.json({ products: list });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar produtos.' });
  }
});

router.get('/products/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de produto inválido.' });

    const prod = await repo.findOneWhere('products', { id });
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado.' });

    const cat = prod.categoryId
      ? await repo.findOneWhere('categories', { id: prod.categoryId })
      : null;

    return res.json({
      product: {
        ...prod,
        categoryName: cat?.name || 'Sem categoria',
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao consultar produto.' });
  }
});

router.post('/products', async (req: AuthRequest, res) => {
  try {
    const code = sanitizeText(req.body?.code).toUpperCase();
    const name = sanitizeText(req.body?.name);
    const description = sanitizeText(req.body?.description);
    const categoryId = req.body?.categoryId ? Number(req.body.categoryId) : null;
    const supplier = sanitizeText(req.body?.supplier);
    const priceCents = Number(req.body?.priceCents);
    const stock = Number(req.body?.stock ?? 0);
    const minStock = Number(req.body?.minStock ?? 5);
    const rawImageUrl = req.body?.imageUrl === null || req.body?.imageUrl === undefined
      ? ''
      : String(req.body.imageUrl).trim();
    const status = String(req.body?.status || 'ativo');

    if (rawImageUrl.startsWith('data:image/')) {
      return res.status(400).json({
        error: 'Imagens em base64 não são permitidas no banco. Faça o upload do arquivo da foto.',
      });
    }
    const imageUrl = rawImageUrl ? sanitizeText(rawImageUrl) : null;

    if (!code || !name || !description || !supplier) {
      return res.status(400).json({ error: 'Código, nome, descrição e fornecedor são obrigatórios.' });
    }
    if (Number.isNaN(priceCents) || priceCents <= 0) {
      return res.status(400).json({ error: 'O preço do produto deve ser maior que zero (não pode ser negativo).' });
    }
    if (Number.isNaN(stock) || stock < 0) {
      return res.status(400).json({ error: 'O estoque não pode ser negativo.' });
    }
    if (Number.isNaN(minStock) || minStock < 0) {
      return res.status(400).json({ error: 'O estoque mínimo não pode ser negativo.' });
    }
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }
    if (categoryId !== null) {
      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({ error: 'ID de categoria inválido.' });
      }
      const catExists = await repo.findOneWhere('categories', { id: categoryId });
      if (!catExists) {
        return res.status(400).json({ error: 'Categoria informada não encontrada.' });
      }
    }

    const dup = await repo.findOneWhere('products', { code });
    if (dup) {
      return res.status(409).json({ error: `Já existe um produto cadastrado com o código ${code}.` });
    }

    const created = await repo.insertRow('products', {
      code,
      name,
      description,
      categoryId,
      supplier,
      priceCents: Math.round(priceCents),
      stock: Math.round(stock),
      minStock: Math.round(minStock),
      imageUrl,
      status,
    });

    await logAudit(req.user, 'CREATE_PRODUCT', 'products', `Produto ${code} - ${name} criado.`);
    return res.status(201).json({ product: created });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao cadastrar produto.' });
  }
});

router.put('/products/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de produto inválido.' });

    const existing = await repo.findOneWhere('products', { id });
    if (!existing) return res.status(404).json({ error: 'Produto não encontrado.' });

    const code = sanitizeText(req.body?.code).toUpperCase();
    const name = sanitizeText(req.body?.name);
    const description = sanitizeText(req.body?.description);
    const categoryId = req.body?.categoryId ? Number(req.body.categoryId) : null;
    const supplier = sanitizeText(req.body?.supplier);
    const hasPrice = req.body?.priceCents !== undefined && req.body?.priceCents !== null;
    const hasStock = req.body?.stock !== undefined && req.body?.stock !== null;
    const priceCents = Number(req.body?.priceCents);
    const stock = Number(req.body?.stock);
    const minStock = Number(req.body?.minStock ?? 5);
    const rawImageUrl = req.body?.imageUrl === null || req.body?.imageUrl === undefined
      ? ''
      : String(req.body.imageUrl).trim();
    const status = String(req.body?.status || '');

    if (rawImageUrl.startsWith('data:image/')) {
      return res.status(400).json({
        error: 'Imagens em base64 não são permitidas no banco. Faça o upload do arquivo da foto.',
      });
    }

    if (!code || !name || !description || !supplier || !hasPrice || !hasStock || !status) {
      return res.status(400).json({
        error: 'PUT substitui o recurso completo: informe code, name, description, supplier, priceCents, stock e status.',
      });
    }
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }
    if (Number.isNaN(priceCents) || priceCents <= 0) {
      return res.status(400).json({ error: 'O preço não pode ser negativo ou zero.' });
    }
    if (Number.isNaN(stock) || stock < 0) {
      return res.status(400).json({ error: 'O estoque não pode ser negativo.' });
    }
    if (Number.isNaN(minStock) || minStock < 0) {
      return res.status(400).json({ error: 'O estoque mínimo não pode ser negativo.' });
    }
    if (categoryId !== null) {
      if (!Number.isInteger(categoryId) || categoryId <= 0) {
        return res.status(400).json({ error: 'ID de categoria inválido.' });
      }
      const catExists = await repo.findOneWhere('categories', { id: categoryId });
      if (!catExists) {
        return res.status(400).json({ error: 'Categoria informada não encontrada.' });
      }
    }

    const all = await repo.listAll('products');
    if (all.some((p) => p.id !== id && p.code === code)) {
      return res.status(409).json({ error: `Código ${code} já utilizado por outro produto.` });
    }

    const [updated] = await repo.updateWhere(
      'products',
      { id },
      {
        code,
        name,
        description,
        categoryId,
        supplier,
        priceCents: Math.round(priceCents),
        stock: Math.round(stock),
        minStock: Math.round(minStock),
        imageUrl: rawImageUrl ? sanitizeText(rawImageUrl) : null,
        status,
      }
    );

    if (!updated) return res.status(404).json({ error: 'Produto não encontrado.' });

    await logAudit(req.user, 'UPDATE_PRODUCT', 'products', `Produto ${code} atualizado.`);
    return res.json({ product: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar produto.' });
  }
});

router.patch('/products/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de produto inválido.' });

    const existing = await repo.findOneWhere('products', { id });
    if (!existing) return res.status(404).json({ error: 'Produto não encontrado.' });

    const body = req.body || {};
    const updates: Record<string, any> = {};

    if (body.code !== undefined) {
      const code = sanitizeText(body.code).toUpperCase();
      if (!code) return res.status(400).json({ error: 'Código do produto não pode ser vazio.' });
      const all = await repo.listAll('products');
      if (all.some((p) => p.id !== id && p.code === code)) {
        return res.status(409).json({ error: `Código ${code} já utilizado por outro produto.` });
      }
      updates.code = code;
    }
    if (body.name !== undefined) {
      const name = sanitizeText(body.name);
      if (!name) return res.status(400).json({ error: 'Nome do produto não pode ser vazio.' });
      updates.name = name;
    }
    if (body.description !== undefined) {
      const description = sanitizeText(body.description);
      if (!description) return res.status(400).json({ error: 'Descrição não pode ser vazia.' });
      updates.description = description;
    }
    if (body.supplier !== undefined) {
      const supplier = sanitizeText(body.supplier);
      if (!supplier) return res.status(400).json({ error: 'Fornecedor não pode ser vazio.' });
      updates.supplier = supplier;
    }
    if (body.categoryId !== undefined) {
      if (body.categoryId === null || body.categoryId === '') {
        updates.categoryId = null;
      } else {
        const categoryId = Number(body.categoryId);
        if (!Number.isInteger(categoryId) || categoryId <= 0) {
          return res.status(400).json({ error: 'ID de categoria inválido.' });
        }
        const catExists = await repo.findOneWhere('categories', { id: categoryId });
        if (!catExists) return res.status(400).json({ error: 'Categoria informada não encontrada.' });
        updates.categoryId = categoryId;
      }
    }
    if (body.priceCents !== undefined) {
      const priceCents = Number(body.priceCents);
      if (Number.isNaN(priceCents) || priceCents <= 0) {
        return res.status(400).json({ error: 'O preço não pode ser negativo ou zero.' });
      }
      updates.priceCents = Math.round(priceCents);
    }
    if (body.stock !== undefined) {
      const stock = Number(body.stock);
      if (Number.isNaN(stock) || stock < 0) {
        return res.status(400).json({ error: 'O estoque não pode ser negativo.' });
      }
      updates.stock = Math.round(stock);
    }
    if (body.minStock !== undefined) {
      const minStock = Number(body.minStock);
      if (Number.isNaN(minStock) || minStock < 0) {
        return res.status(400).json({ error: 'O estoque mínimo não pode ser negativo.' });
      }
      updates.minStock = Math.round(minStock);
    }
    if (body.imageUrl !== undefined) {
      const rawImageUrl = body.imageUrl === null ? '' : String(body.imageUrl).trim();
      if (rawImageUrl.startsWith('data:image/')) {
        return res.status(400).json({
          error: 'Imagens em base64 não são permitidas no banco. Faça o upload do arquivo da foto.',
        });
      }
      updates.imageUrl = rawImageUrl ? sanitizeText(rawImageUrl) : null;
    }
    if (body.status !== undefined) {
      const status = String(body.status);
      if (!['ativo', 'inativo'].includes(status)) {
        return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
      }
      updates.status = status;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um campo válido para alteração parcial.' });
    }

    const [updated] = await repo.updateWhere('products', { id }, updates);
    if (!updated) return res.status(404).json({ error: 'Produto não encontrado.' });

    await logAudit(req.user, 'PATCH_PRODUCT', 'products', `Produto ${updated.code} alterado parcialmente.`);
    return res.json({ product: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao alterar parcialmente o produto.' });
  }
});

router.delete('/products/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de produto inválido.' });

    const existing = await repo.findOneWhere('products', { id });
    if (!existing) return res.status(404).json({ error: 'Produto não encontrado.' });

    const linkedOrderItem = await repo.findOneWhere('order_items', { productId: id });
    if (linkedOrderItem) {
      return res.status(409).json({ error: 'Produto possui pedidos vinculados. Inative-o em vez de excluir.' });
    }
    const [deleted] = await repo.deleteWhere('products', { id });
    if (!deleted) return res.status(404).json({ error: 'Produto não encontrado.' });
    await logAudit(req.user, 'DELETE_PRODUCT', 'products', `Produto ${deleted.code} removido.`);
    return res.json({ message: 'Produto excluído com sucesso.' });
  } catch (err) {
    return res.status(409).json({ error: 'Produto possui pedidos vinculados. Inative-o em vez de excluir.' });
  }
});

// --- COUPONS ---
router.get('/coupons', async (_req, res) => {
  try {
    const rows = await repo.listAll('coupons', { orderBy: 'id', desc: true });
    return res.json({ coupons: rows });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar cupons.' });
  }
});

router.get('/coupons/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cupom inválido.' });
    const coupon = await repo.findOneWhere('coupons', { id });
    if (!coupon) return res.status(404).json({ error: 'Cupom não encontrado.' });
    return res.json({ coupon });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao consultar cupom.' });
  }
});

router.post('/coupons', async (req: AuthRequest, res) => {
  try {
    const code = sanitizeText(req.body?.code).toUpperCase();
    const type = String(req.body?.type || 'percentual');
    const value = Number(req.body?.value);
    const expiresAtStr = String(req.body?.expiresAt || '');
    const usageLimit = Number(req.body?.usageLimit ?? 100);
    const status = String(req.body?.status || 'ativo');

    if (!code || !expiresAtStr || Number.isNaN(value) || value <= 0) {
      return res.status(400).json({ error: 'Código, valor positivo e validade são obrigatórios.' });
    }
    const expiresDate = new Date(expiresAtStr);
    if (Number.isNaN(expiresDate.getTime())) {
      return res.status(400).json({ error: 'Data de validade inválida.' });
    }
    if (!['percentual', 'fixo'].includes(type)) {
      return res.status(400).json({ error: 'Tipo de cupom inválido. Use "percentual" ou "fixo".' });
    }
    if (type === 'percentual' && value > 100) {
      return res.status(400).json({ error: 'Cupom percentual não pode exceder 100%.' });
    }
    if (Number.isNaN(usageLimit) || usageLimit < 1) {
      return res.status(400).json({ error: 'Limite de usos deve ser pelo menos 1.' });
    }
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }

    const dup = await repo.findOneWhere('coupons', { code });
    if (dup) return res.status(409).json({ error: 'Já existe um cupom com este código.' });

    const created = await repo.insertRow('coupons', {
      code,
      type,
      value: Math.round(value),
      expiresAt: expiresDate,
      usageLimit: Math.round(usageLimit),
      status,
    });

    await logAudit(req.user, 'CREATE_COUPON', 'coupons', `Cupom ${code} criado.`);
    return res.status(201).json({ coupon: created });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao criar cupom.' });
  }
});

router.put('/coupons/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cupom inválido.' });

    const existing = await repo.findOneWhere('coupons', { id });
    if (!existing) return res.status(404).json({ error: 'Cupom não encontrado.' });

    const code = sanitizeText(req.body?.code).toUpperCase();
    const type = String(req.body?.type || '');
    const value = Number(req.body?.value);
    const expiresAtStr = String(req.body?.expiresAt || '');
    const usageLimit = Number(req.body?.usageLimit);
    const status = String(req.body?.status || '');

    if (!code || !type || Number.isNaN(value) || value <= 0 || !expiresAtStr || Number.isNaN(usageLimit) || !status) {
      return res.status(400).json({
        error: 'PUT substitui o recurso completo: informe code, type, value, expiresAt, usageLimit e status.',
      });
    }
    if (!['percentual', 'fixo'].includes(type)) {
      return res.status(400).json({ error: 'Tipo de cupom inválido. Use "percentual" ou "fixo".' });
    }
    if (type === 'percentual' && value > 100) {
      return res.status(400).json({ error: 'Cupom percentual não pode exceder 100%.' });
    }
    const expiresDate = new Date(expiresAtStr);
    if (Number.isNaN(expiresDate.getTime())) {
      return res.status(400).json({ error: 'Data de validade inválida.' });
    }
    if (usageLimit < 1) {
      return res.status(400).json({ error: 'Limite de usos deve ser pelo menos 1.' });
    }
    if (!['ativo', 'inativo'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
    }

    const allCoupons = await repo.listAll('coupons');
    if (allCoupons.some((c) => c.id !== id && c.code === code)) {
      return res.status(409).json({ error: 'Já existe outro cupom com este código.' });
    }

    const [updated] = await repo.updateWhere(
      'coupons',
      { id },
      {
        code,
        type,
        value: Math.round(value),
        expiresAt: expiresDate,
        usageLimit: Math.round(usageLimit),
        status,
      }
    );

    if (!updated) return res.status(404).json({ error: 'Cupom não encontrado.' });
    await logAudit(req.user, 'UPDATE_COUPON', 'coupons', `Cupom ${code} substituído.`);
    return res.json({ coupon: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar cupom.' });
  }
});

router.patch('/coupons/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cupom inválido.' });

    const existing = await repo.findOneWhere('coupons', { id });
    if (!existing) return res.status(404).json({ error: 'Cupom não encontrado.' });

    const body = req.body || {};
    const updates: Record<string, any> = {};

    if (body.code !== undefined) {
      const code = sanitizeText(body.code).toUpperCase();
      if (!code) return res.status(400).json({ error: 'Código do cupom não pode ser vazio.' });
      const allCoupons = await repo.listAll('coupons');
      if (allCoupons.some((c) => c.id !== id && c.code === code)) {
        return res.status(409).json({ error: 'Já existe outro cupom com este código.' });
      }
      updates.code = code;
    }

    const effectiveType = body.type !== undefined ? String(body.type) : existing.type;
    if (body.type !== undefined) {
      if (!['percentual', 'fixo'].includes(effectiveType)) {
        return res.status(400).json({ error: 'Tipo de cupom inválido. Use "percentual" ou "fixo".' });
      }
      updates.type = effectiveType;
    }

    const effectiveValue = body.value !== undefined ? Number(body.value) : existing.value;
    if (body.value !== undefined || body.type !== undefined) {
      if (Number.isNaN(effectiveValue) || effectiveValue <= 0) {
        return res.status(400).json({ error: 'O valor do cupom deve ser positivo.' });
      }
      if (effectiveType === 'percentual' && effectiveValue > 100) {
        return res.status(400).json({ error: 'Cupom percentual não pode exceder 100%.' });
      }
      if (body.value !== undefined) updates.value = Math.round(effectiveValue);
    }

    if (body.expiresAt !== undefined) {
      const expiresDate = new Date(String(body.expiresAt));
      if (Number.isNaN(expiresDate.getTime())) {
        return res.status(400).json({ error: 'Data de validade inválida.' });
      }
      updates.expiresAt = expiresDate;
    }

    if (body.usageLimit !== undefined) {
      const usageLimit = Number(body.usageLimit);
      if (Number.isNaN(usageLimit) || usageLimit < 1) {
        return res.status(400).json({ error: 'Limite de usos deve ser pelo menos 1.' });
      }
      updates.usageLimit = Math.round(usageLimit);
    }

    if (body.status !== undefined) {
      const status = String(body.status);
      if (!['ativo', 'inativo'].includes(status)) {
        return res.status(400).json({ error: 'Status inválido. Use "ativo" ou "inativo".' });
      }
      updates.status = status;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um campo válido para alteração parcial.' });
    }

    const [updated] = await repo.updateWhere('coupons', { id }, updates);
    if (!updated) return res.status(404).json({ error: 'Cupom não encontrado.' });

    await logAudit(req.user, 'PATCH_COUPON', 'coupons', `Cupom ${updated.code} atualizado parcialmente.`);
    return res.json({ coupon: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar parcialmente o cupom.' });
  }
});

router.delete('/coupons/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cupom inválido.' });

    const [deleted] = await repo.deleteWhere('coupons', { id });
    if (!deleted) return res.status(404).json({ error: 'Cupom não encontrado.' });
    await logAudit(req.user, 'DELETE_COUPON', 'coupons', `Cupom ${deleted.code} excluído.`);
    return res.json({ message: 'Cupom excluído com sucesso.' });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao excluir cupom.' });
  }
});

// --- ORDERS ---
router.get('/orders', async (req, res) => {
  try {
    const status = String(req.query.status || '');
    const channel = String(req.query.channel || '');
    const startDate = req.query.startDate ? String(req.query.startDate) : null;
    const endDate = req.query.endDate ? String(req.query.endDate) : null;

    const allOrders = await repo.listAll('orders', { orderBy: 'createdAt', desc: true });
    const filtered = allOrders.filter((o) => {
      if (status && o.status !== status) return false;
      if (channel && o.channel !== channel) return false;
      const d = getLocalDateYMD(o.createdAt);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });

    const ids = filtered.map((o) => o.id);
    const items = await repo.findIn('order_items', 'orderId', ids);

    const enriched = filtered.map((o) => ({
      ...o,
      items: items.filter((i) => i.orderId === o.id),
    }));

    return res.json({ orders: enriched });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar pedidos.' });
  }
});

router.get('/orders/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de pedido inválido.' });

    const order = await repo.findOneWhere('orders', { id });
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });

    const items = await repo.findWhere('order_items', { orderId: id });
    return res.json({ order: { ...order, items } });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao detalhar pedido.' });
  }
});

router.post('/orders', async (req: AuthRequest, res) => {
  try {
    const customerId = req.body?.customerId ? parsePositiveId(req.body.customerId) : null;
    if (req.body?.customerId !== undefined && req.body?.customerId !== null && !customerId) {
      return res.status(400).json({ error: 'ID do cliente inválido.' });
    }

    let customer: any = null;
    if (customerId) {
      customer = await repo.findOneWhere('users', { id: customerId });
      if (!customer || isSuperAdminRecord(customer)) {
        return res.status(404).json({ error: 'Cliente informado não encontrado.' });
      }
    }

    const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];
    if (itemsInput.length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um item para criar o pedido.' });
    }

    const channel = String(req.body?.channel || 'online');
    if (!['online', 'pdv'].includes(channel)) {
      return res.status(400).json({ error: 'Canal inválido. Use "online" ou "pdv".' });
    }

    const paymentMethod = String(req.body?.paymentMethod || 'PIX');
    if (!['PIX', 'Cartão de Crédito', 'Boleto', 'Dinheiro'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Forma de pagamento inválida.' });
    }

    const shippingCents = Number(req.body?.shippingCents ?? 0);
    const discountCents = Number(req.body?.discountCents ?? 0);
    if (Number.isNaN(shippingCents) || shippingCents < 0 || Number.isNaN(discountCents) || discountCents < 0) {
      return res.status(400).json({ error: 'Frete e desconto não podem ser negativos.' });
    }

    let subtotalCents = 0;
    const resolved: Array<{ product: any; quantity: number; lineTotal: number }> = [];

    for (const item of itemsInput) {
      const productId = parsePositiveId(item?.productId);
      const quantity = Number(item?.quantity);
      if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
        return res.status(400).json({ error: 'Cada item deve informar productId válido e quantity positiva.' });
      }
      const prod = await repo.findOneWhere('products', { id: productId });
      if (!prod) {
        return res.status(404).json({ error: `Produto #${productId} não encontrado.` });
      }
      if (prod.status !== 'ativo') {
        return res.status(422).json({ error: `Produto "${prod.name}" está inativo.` });
      }
      if (prod.stock < quantity) {
        return res.status(422).json({
          error: `Estoque insuficiente para "${prod.name}". Disponível: ${prod.stock}.`,
        });
      }
      const lineTotal = prod.priceCents * quantity;
      subtotalCents += lineTotal;
      resolved.push({ product: prod, quantity, lineTotal });
    }

    for (const r of resolved) {
      await repo.adjustNumericColumn('products', r.product.id, 'stock', -r.quantity);
    }

    const totalCents = Math.max(0, subtotalCents - Math.round(discountCents) + Math.round(shippingCents));
    const initialStatus = paymentMethod === 'Boleto' ? 'Pendente' : 'Pago';
    const orderNumber = `NA-ADM-${Date.now().toString().slice(-6)}`;

    const createdOrder = await repo.insertRow('orders', {
      orderNumber,
      channel,
      customerId: customer?.id ?? null,
      operatorId: req.user!.id,
      customerName: customer?.name || sanitizeText(req.body?.customerName) || 'Cliente Administrativo',
      customerCpf: customer?.cpf || null,
      status: initialStatus,
      subtotalCents,
      discountCents: Math.round(discountCents),
      shippingCents: Math.round(shippingCents),
      totalCents,
      paymentMethod,
      shippingAddress: req.body?.shippingAddress ? JSON.stringify(req.body.shippingAddress) : null,
    });

    const createdItems = await repo.insertMany(
      'order_items',
      resolved.map((r) => ({
        orderId: createdOrder.id,
        productId: r.product.id,
        productCode: r.product.code,
        productName: r.product.name,
        quantity: r.quantity,
        unitPriceCents: r.product.priceCents,
        totalCents: r.lineTotal,
      }))
    );

    const todayStr = getLocalDateYMD(new Date());
    await repo.insertRow('financial_entries', {
      type: 'receber',
      description: `Pedido ${orderNumber} — ${paymentMethod}`,
      amountCents: totalCents,
      dueDate: todayStr,
      paidDate: initialStatus === 'Pago' ? todayStr : null,
      status: initialStatus === 'Pago' ? 'Pago' : 'Pendente',
      orderId: createdOrder.id,
    });

    await logAudit(req.user, 'ADMIN_CREATE_ORDER', 'orders', `Pedido ${orderNumber} criado via API.`);
    return res.status(201).json({ order: { ...createdOrder, items: createdItems } });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao criar pedido.' });
  }
});

router.patch('/orders/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de pedido inválido.' });

    const newStatus = String(req.body?.status || '');
    const reason = sanitizeText(req.body?.reason || '');
    const adminPassword = String(req.body?.adminPassword || '');

    if (!['Pendente', 'Pago', 'Enviado', 'Entregue', 'Cancelado'].includes(newStatus)) {
      return res.status(400).json({ error: 'Status de pedido inválido.' });
    }

    const order = await repo.findOneWhere('orders', { id });
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });

    if (order.status === 'Cancelado') {
      return res.status(409).json({ error: 'Pedido já está cancelado.' });
    }

    // Cancelling a completed/paid/shipped/delivered order requires admin password + justification
    if (newStatus === 'Cancelado') {
      if (!reason || reason.length < 5) {
        return res.status(400).json({ error: 'Informe uma justificativa de pelo menos 5 caracteres para cancelar o pedido.' });
      }
      if (['Pago', 'Enviado', 'Entregue'].includes(order.status)) {
        const adminRecord = await repo.findOneWhere('users', { id: req.user!.id });
        const ok =
          adminRecord?.passwordHash &&
          (await bcrypt.compare(adminPassword, adminRecord.passwordHash));
        if (!ok) {
          return res.status(403).json({
            error: 'Autorização negada: informe a senha do administrador para cancelar um pedido concluído/pago.',
          });
        }
      }

      // Restore stock
      const items = await repo.findWhere('order_items', { orderId: order.id });
      for (const item of items) {
        await repo.adjustNumericColumn('products', item.productId, 'stock', item.quantity);
      }
    }

    const [updated] = await repo.updateWhere(
      'orders',
      { id },
      {
        status: newStatus,
        ...(newStatus === 'Entregue' ? { deliveredAt: new Date() } : {}),
        ...(newStatus === 'Cancelado'
          ? {
              cancellationReason: reason,
              authorizedBy: isSuperAdminRecord(req.user) ? 'Super Admin' : req.user?.email,
            }
          : {}),
      }
    );

    await logAudit(
      req.user,
      'UPDATE_ORDER_STATUS',
      'orders',
      `Pedido ${order.orderNumber} alterado de ${order.status} para ${newStatus}.`
    );

    return res.json({ order: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar status do pedido.' });
  }
});

router.delete('/orders/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de pedido inválido.' });

    const reason = sanitizeText(req.body?.reason || req.query?.reason || '');
    const adminPassword = String(req.body?.adminPassword || '');

    if (!reason || reason.length < 5) {
      return res.status(400).json({
        error: 'Informe uma justificativa de pelo menos 5 caracteres (reason) para cancelar o pedido.',
      });
    }

    const order = await repo.findOneWhere('orders', { id });
    if (!order) return res.status(404).json({ error: 'Pedido não encontrado.' });
    if (order.status === 'Cancelado') {
      return res.status(409).json({ error: 'Pedido já está cancelado.' });
    }

    if (['Pago', 'Enviado', 'Entregue'].includes(order.status)) {
      const adminRecord = await repo.findOneWhere('users', { id: req.user!.id });
      const ok =
        adminRecord?.passwordHash &&
        (await bcrypt.compare(adminPassword, adminRecord.passwordHash));
      if (!ok) {
        return res.status(403).json({
          error: 'Autorização negada: informe adminPassword para cancelar um pedido pago/enviado/entregue.',
        });
      }
    }

    const items = await repo.findWhere('order_items', { orderId: order.id });
    for (const item of items) {
      await repo.adjustNumericColumn('products', item.productId, 'stock', item.quantity);
    }

    const authorizerLabel = isSuperAdminRecord(req.user) ? 'Super Admin' : req.user?.email;
    const [updated] = await repo.updateWhere(
      'orders',
      { id },
      {
        status: 'Cancelado',
        cancellationReason: reason,
        authorizedBy: authorizerLabel,
      }
    );

    await logAudit(req.user, 'CANCEL_ORDER', 'orders', `Pedido ${order.orderNumber} cancelado: ${reason}`);
    return res.json({ message: 'Pedido cancelado com sucesso.', order: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao cancelar pedido.' });
  }
});

// --- FINANCIAL ---
router.get('/financial', async (req, res) => {
  try {
    const type = String(req.query.type || '');
    const status = String(req.query.status || '');
    const q = String(req.query.q || '').trim().toLowerCase();
    const startDate = req.query.startDate ? String(req.query.startDate) : null;
    const endDate = req.query.endDate ? String(req.query.endDate) : null;

    const all = await repo.listAll('financial_entries', { orderBy: 'id', desc: true });
    const todayStr = getLocalDateYMD(new Date());

    for (const f of all) {
      if (f.status === 'Pendente' && f.dueDate < todayStr) {
        await repo.updateWhere('financial_entries', { id: f.id }, { status: 'Atrasado' });
        f.status = 'Atrasado';
      }
    }

    const filtered = all.filter((f) => {
      if (type && f.type !== type) return false;
      if (status && f.status !== status) return false;
      if (q && !f.description.toLowerCase().includes(q)) return false;
      if (startDate && f.dueDate < startDate) return false;
      if (endDate && f.dueDate > endDate) return false;
      return true;
    });

    return res.json({ entries: filtered });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao carregar contas financeiras.' });
  }
});

router.get('/financial/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID financeiro inválido.' });

    const entry = await repo.findOneWhere('financial_entries', { id });
    if (!entry) return res.status(404).json({ error: 'Lançamento financeiro não encontrado.' });

    const todayStr = getLocalDateYMD(new Date());
    if (entry.status === 'Pendente' && entry.dueDate < todayStr) {
      await repo.updateWhere('financial_entries', { id }, { status: 'Atrasado' });
      entry.status = 'Atrasado';
    }

    return res.json({ entry });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao consultar lançamento financeiro.' });
  }
});

router.post('/financial', async (req: AuthRequest, res) => {
  try {
    const type = String(req.body?.type || '');
    const description = sanitizeText(req.body?.description);
    const amountCents = Number(req.body?.amountCents);
    const dueDate = String(req.body?.dueDate || '');

    if (!['pagar', 'receber'].includes(type) || !description || !isValidYMD(dueDate) || Number.isNaN(amountCents) || amountCents <= 0) {
      return res.status(400).json({
        error: 'Tipo ("pagar" ou "receber"), descrição, valor positivo (amountCents) e vencimento (YYYY-MM-DD) são obrigatórios.',
      });
    }

    const todayStr = getLocalDateYMD(new Date());
    const initialStatus = dueDate < todayStr ? 'Atrasado' : 'Pendente';

    const created = await repo.insertRow('financial_entries', {
      type,
      description,
      amountCents: Math.round(amountCents),
      dueDate,
      status: initialStatus,
    });

    await logAudit(req.user, 'CREATE_FINANCIAL', 'financial', `Conta (${type}) "${description}" criada.`);
    return res.status(201).json({ entry: created });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao lançar conta.' });
  }
});

router.put('/financial/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID financeiro inválido.' });

    const existing = await repo.findOneWhere('financial_entries', { id });
    if (!existing) return res.status(404).json({ error: 'Lançamento financeiro não encontrado.' });

    const type = String(req.body?.type || '');
    const description = sanitizeText(req.body?.description);
    const amountCents = Number(req.body?.amountCents);
    const dueDate = String(req.body?.dueDate || '');
    const status = String(req.body?.status || '');
    const rawPaidDate = req.body?.paidDate ? String(req.body.paidDate) : null;

    if (
      !['pagar', 'receber'].includes(type) ||
      !description ||
      Number.isNaN(amountCents) ||
      amountCents <= 0 ||
      !isValidYMD(dueDate) ||
      !['Pendente', 'Pago', 'Atrasado'].includes(status)
    ) {
      return res.status(400).json({
        error: 'PUT substitui o recurso completo: informe type, description, amountCents (> 0), dueDate (YYYY-MM-DD) e status.',
      });
    }

    if (rawPaidDate && !isValidYMD(rawPaidDate)) {
      return res.status(400).json({ error: 'paidDate deve estar no formato YYYY-MM-DD.' });
    }

    const paidDate = status === 'Pago' ? rawPaidDate || getLocalDateYMD(new Date()) : null;
    const [updated] = await repo.updateWhere(
      'financial_entries',
      { id },
      {
        type,
        description,
        amountCents: Math.round(amountCents),
        dueDate,
        paidDate,
        status,
      }
    );

    if (!updated) return res.status(404).json({ error: 'Lançamento financeiro não encontrado.' });
    await logAudit(req.user, 'UPDATE_FINANCIAL', 'financial', `Conta #${id} substituída.`);
    return res.json({ entry: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar lançamento financeiro.' });
  }
});

router.patch('/financial/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID financeiro inválido.' });

    const existing = await repo.findOneWhere('financial_entries', { id });
    if (!existing) return res.status(404).json({ error: 'Lançamento financeiro não encontrado.' });

    const body = req.body || {};
    const updates: Record<string, any> = {};

    if (body.type !== undefined) {
      const type = String(body.type);
      if (!['pagar', 'receber'].includes(type)) {
        return res.status(400).json({ error: 'Tipo inválido. Use "pagar" ou "receber".' });
      }
      updates.type = type;
    }

    if (body.description !== undefined) {
      const description = sanitizeText(body.description);
      if (!description) return res.status(400).json({ error: 'Descrição não pode ser vazia.' });
      updates.description = description;
    }

    if (body.amountCents !== undefined) {
      const amountCents = Number(body.amountCents);
      if (Number.isNaN(amountCents) || amountCents <= 0) {
        return res.status(400).json({ error: 'O valor (amountCents) deve ser positivo.' });
      }
      updates.amountCents = Math.round(amountCents);
    }

    if (body.dueDate !== undefined) {
      const dueDate = String(body.dueDate);
      if (!isValidYMD(dueDate)) {
        return res.status(400).json({ error: 'dueDate deve estar no formato YYYY-MM-DD.' });
      }
      updates.dueDate = dueDate;
    }

    if (body.status !== undefined) {
      const status = String(body.status);
      if (!['Pendente', 'Pago', 'Atrasado'].includes(status)) {
        return res.status(400).json({ error: 'Status inválido. Use Pendente, Pago ou Atrasado.' });
      }
      if (status === 'Pago' && existing.status === 'Pago') {
        return res.status(409).json({
          error: 'Pagamento duplicado bloqueado: esta conta já foi quitada.',
        });
      }
      updates.status = status;
      if (status === 'Pago' && body.paidDate === undefined) {
        updates.paidDate = getLocalDateYMD(new Date());
      } else if (status !== 'Pago' && body.paidDate === undefined) {
        updates.paidDate = null;
      }
    }

    if (body.paidDate !== undefined) {
      if (body.paidDate === null || body.paidDate === '') {
        updates.paidDate = null;
      } else {
        const paidDate = String(body.paidDate);
        if (!isValidYMD(paidDate)) {
          return res.status(400).json({ error: 'paidDate deve estar no formato YYYY-MM-DD.' });
        }
        updates.paidDate = paidDate;
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um campo válido para alteração parcial.' });
    }

    const [updated] = await repo.updateWhere('financial_entries', { id }, updates);
    if (!updated) return res.status(404).json({ error: 'Lançamento financeiro não encontrado.' });

    await logAudit(req.user, 'PATCH_FINANCIAL', 'financial', `Conta #${id} atualizada parcialmente.`);
    return res.json({ entry: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao atualizar parcialmente o lançamento.' });
  }
});

router.post('/financial/:id/pay', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID financeiro inválido.' });
    const entry = await repo.findOneWhere('financial_entries', { id });

    if (!entry) return res.status(404).json({ error: 'Lançamento não encontrado.' });
    if (entry.status === 'Pago') {
      return res.status(409).json({ error: 'Pagamento duplicado bloqueado: esta conta já foi quitada.' });
    }

    const paidDate = getLocalDateYMD(new Date());
    const [updated] = await repo.updateWhere(
      'financial_entries',
      { id },
      { status: 'Pago', paidDate }
    );

    await logAudit(req.user, 'PAY_FINANCIAL', 'financial', `Conta #${id} marcada como paga.`);
    return res.json({ entry: updated });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao registrar pagamento.' });
  }
});

router.delete('/financial/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID financeiro inválido.' });
    const [deleted] = await repo.deleteWhere('financial_entries', { id });
    if (!deleted) return res.status(404).json({ error: 'Lançamento não encontrado.' });
    await logAudit(req.user, 'DELETE_FINANCIAL', 'financial', `Lançamento #${id} excluído.`);
    return res.json({ message: 'Lançamento removido com sucesso.' });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao excluir lançamento.' });
  }
});

// --- ATTACHMENTS ---
router.get('/attachments', async (_req, res) => {
  try {
    const rows = await repo.listAll('attachments', {
      orderBy: 'id',
      desc: true,
      selectCols: ['id', 'filename', 'originalName', 'mimeType', 'sizeBytes', 'uploadedBy', 'createdAt'],
    });
    return res.json({ attachments: rows });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar anexos.' });
  }
});

router.get('/attachments/:id', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de anexo inválido.' });
    const file = await repo.findOneWhere('attachments', { id });
    if (!file) return res.status(404).json({ error: 'Anexo não encontrado.' });
    const { fileData: _omitted, ...metadata } = file;
    return res.json({ attachment: metadata });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao consultar anexo.' });
  }
});

router.post('/attachments', (req: AuthRequest, res) => {
  upload.single('file')(req, res, async (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Arquivo excede o tamanho máximo permitido de 2 MB.' });
      }
      return res.status(400).json({ error: 'Falha no upload do arquivo.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Selecione um arquivo PDF, PNG ou JPG para enviar.' });
    }
    if (!ALLOWED_MIMES.has(req.file.mimetype)) {
      return res.status(400).json({
        error: 'Extensão de arquivo inválida. Permitidos apenas PDF, PNG e JPG.',
      });
    }

    try {
      const base64Data = req.file.buffer.toString('base64');
      const createdFull = await repo.insertRow('attachments', {
        filename: `${Date.now()}-${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        fileData: base64Data,
        uploadedBy: isSuperAdminRecord(req.user) ? 'Super Admin' : req.user?.email || 'admin',
      });

      const created = {
        id: createdFull.id,
        filename: createdFull.filename,
        originalName: createdFull.originalName,
        mimeType: createdFull.mimeType,
        sizeBytes: createdFull.sizeBytes,
        uploadedBy: createdFull.uploadedBy,
        createdAt: createdFull.createdAt,
      };

      await logAudit(req.user, 'UPLOAD_ATTACHMENT', 'attachments', `Arquivo ${req.file.originalname} enviado.`);
      return res.status(201).json({ attachment: created });
    } catch (e) {
      return res.status(500).json({ error: 'Erro ao salvar anexo no banco.' });
    }
  });
});

router.get('/attachments/:id/download', async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de anexo inválido.' });
    const file = await repo.findOneWhere('attachments', { id });
    if (!file) return res.status(404).json({ error: 'Anexo não encontrado.' });
    const buffer = Buffer.from(file.fileData, 'base64');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.originalName}"`);
    return res.send(buffer);
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao baixar anexo.' });
  }
});

router.delete('/attachments/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de anexo inválido.' });
    const [deleted] = await repo.deleteWhere('attachments', { id });
    if (!deleted) return res.status(404).json({ error: 'Anexo não encontrado.' });
    await logAudit(req.user, 'DELETE_ATTACHMENT', 'attachments', `Anexo ${deleted.originalName} excluído.`);
    return res.json({ message: 'Anexo excluído com sucesso.' });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao excluir anexo.' });
  }
});

// --- LAB & AUDIT ---
router.get('/audit-logs', async (_req, res) => {
  try {
    const rows = await repo.listAll('audit_logs', { orderBy: 'id', desc: true, limit: 100 });
    return res.json({ logs: rows });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar logs de auditoria.' });
  }
});

router.put('/lab-settings', async (req: AuthRequest, res) => {
  try {
    const simulatedDelayMs = Math.min(5000, Math.max(0, Number(req.body?.simulatedDelayMs ?? 0)));
    const maxCashierDiscountPercent = Math.min(
      50,
      Math.max(0, Number(req.body?.maxCashierDiscountPercent ?? 15))
    );

    await repo.upsertRow(
      'lab_settings',
      { key: 'simulatedDelayMs', value: String(simulatedDelayMs), updatedAt: new Date() },
      'key'
    );
    await repo.upsertRow(
      'lab_settings',
      {
        key: 'maxCashierDiscountPercent',
        value: String(maxCashierDiscountPercent),
        updatedAt: new Date(),
      },
      'key'
    );

    await logAudit(
      req.user,
      'UPDATE_LAB_SETTINGS',
      'lab',
      `Atraso simulado: ${simulatedDelayMs}ms | Desconto máx. PDV: ${maxCashierDiscountPercent}%`
    );

    return res.json({ simulatedDelayMs, maxCashierDiscountPercent });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao salvar configurações de laboratório.' });
  }
});

router.post('/reset-demo', requireRole('superadmin'), async (req: AuthRequest, res) => {
  try {
    const result = await seedDatabase(true, req.user!.id);
    await logAudit(req.user, 'RESET_DEMO', 'system', 'Dados de demonstração restaurados.');
    const refreshed = await repo.findOneWhere('users', { id: req.user!.id });
    return res.json({
      ...result,
      user: refreshed ? toSafeUser(refreshed) : req.user,
    });
  } catch (err) {
    console.error('Reset demo error:', err);
    return res.status(500).json({ error: 'Erro ao restaurar dados de demonstração.' });
  }
});

// --- BACKUP & RESTORE (.json, Super Admin exclusive actions) ---
router.get('/backups', async (_req, res) => {
  try {
    const backups = await getBackupHistory();
    return res.json({ backups });
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao listar histórico de backups.' });
  }
});

router.post('/backups/export', requireRole('superadmin'), async (req: AuthRequest, res) => {
  try {
    const { filename, payload, historyEntry } = await generateBackupPayload(req.user, 'manual');
    await logAudit(
      req.user,
      'EXPORT_BACKUP',
      'system',
      `Backup gerado (${filename}, ${historyEntry.sizeBytes} bytes).`
    );
    return res.json({ filename, payload, historyEntry });
  } catch (err) {
    console.error('Backup export error:', err);
    return res.status(500).json({ error: 'Erro ao gerar backup do sistema.' });
  }
});

router.post('/backups/validate', requireRole('superadmin'), (req: AuthRequest, res) => {
  const isMultipart = String(req.headers['content-type'] || '').includes('multipart/form-data');
  if (!isMultipart) {
    const rawPayload = req.body?.payload;
    const rawSizeBytes = Number(req.body?.rawSizeBytes || 0) || undefined;
    const validation = validateBackupObject(rawPayload, rawSizeBytes);
    if (!validation.valid) {
      return res.status(400).json({ valid: false, error: validation.error });
    }
    return res.json({
      valid: true,
      metadata: validation.payload.metadata,
      counts: validation.payload.metadata.counts,
    });
  }

  uploadBackupFile.single('file')(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ valid: false, error: 'Arquivo de backup excede o limite de 10 MB.' });
      }
      return res.status(400).json({ valid: false, error: 'Falha ao ler arquivo de backup.' });
    }
    if (!req.file) {
      return res.status(400).json({ valid: false, error: 'Selecione um arquivo .json de backup.' });
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (ext !== '.json') {
      return res.status(400).json({ valid: false, error: 'Formato inválido. Selecione um arquivo .json.' });
    }
    try {
      const parsed = JSON.parse(req.file.buffer.toString('utf8'));
      const validation = validateBackupObject(parsed, req.file.size);
      if (!validation.valid) {
        return res.status(400).json({ valid: false, error: validation.error });
      }
      return res.json({
        valid: true,
        metadata: validation.payload.metadata,
        counts: validation.payload.metadata.counts,
      });
    } catch {
      return res.status(400).json({ valid: false, error: 'Arquivo JSON inválido ou malformado.' });
    }
  });
});

router.post('/backups/restore', requireRole('superadmin'), async (req: AuthRequest, res) => {
  try {
    const confirmationText = String(req.body?.confirmationText || '').trim();
    if (confirmationText !== 'RESTAURAR') {
      return res.status(400).json({
        error: 'Confirmação inválida. Digite exatamente "RESTAURAR" para prosseguir.',
      });
    }

    const rawPayload = req.body?.payload;
    const validation = validateBackupObject(rawPayload);
    if (!validation.valid) {
      return res.status(400).json({ error: validation.error });
    }

    const result = await restoreBackupPayload(validation.payload, req.user!);
    const refreshed = await repo.findOneWhere('users', { id: req.user!.id });

    return res.json({
      ...result,
      message: 'Backup restaurado com sucesso.',
      user: refreshed ? toSafeUser(refreshed) : req.user,
    });
  } catch (err) {
    console.error('Backup restore error:', err);
    return res.status(500).json({
      error: 'Erro ao restaurar backup. O sistema preservou o estado anterior.',
    });
  }
});

export default router;
