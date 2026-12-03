const ALLOWED_INTERNAL_PREFIXES = ['/admin', '/pdv', '/loja', '/laboratorio'];

/**
 * Valida e higieniza uma rota interna de destino após login para prevenir open redirects.
 */
export function sanitizeInternalRedirect(rawPath?: string | null): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  // Bloqueia URLs relativas de protocolo (//evil.com), backslashes e caracteres de controle
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    /[\x00-\x1f\x7f\\]/.test(trimmed)
  ) {
    return null;
  }

  const [pathname] = trimmed.split(/[?#]/);
  if (!pathname || pathname === '/login' || pathname === '/') {
    return null;
  }

  const isAllowed = ALLOWED_INTERNAL_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  if (!isAllowed) {
    return null;
  }

  // Confirma que a resolução via URL mantém estritamente a mesma origem
  try {
    if (typeof window !== 'undefined') {
      const resolved = new URL(trimmed, window.location.origin);
      if (resolved.origin !== window.location.origin) {
        return null;
      }
    }
  } catch {
    return null;
  }

  return trimmed;
}

export function isIntendedPathAllowedForRole(path: string, role: string): boolean {
  const clean = path.split(/[?#]/)[0];
  if (clean === '/admin' || clean.startsWith('/admin/')) {
    return role === 'admin' || role === 'superadmin';
  }
  if (clean === '/pdv' || clean.startsWith('/pdv/')) {
    return role === 'caixa' || role === 'admin' || role === 'superadmin';
  }
  return true;
}
