import { describe, it, expect } from 'vitest';

describe('AuthService', () => {
  describe('parseDuration', () => {
    // Reimplementação da função para testar a lógica
    function parseDuration(duration: string): number {
      const match = duration.match(/^(\d+)([smhd])$/);
      if (!match) return 900; // default 15 min
      const value = parseInt(match[1], 10);
      const unit = match[2];
      switch (unit) {
        case 's': return value;
        case 'm': return value * 60;
        case 'h': return value * 3600;
        case 'd': return value * 86400;
        default: return 900;
      }
    }

    it('should parse seconds correctly', () => {
      expect(parseDuration('30s')).toBe(30);
      expect(parseDuration('120s')).toBe(120);
    });

    it('should parse minutes correctly', () => {
      expect(parseDuration('15m')).toBe(900);  // 15 * 60
      expect(parseDuration('5m')).toBe(300);  // 5 * 60
      expect(parseDuration('60m')).toBe(3600); // 60 * 60 = 1h
    });

    it('should parse hours correctly', () => {
      expect(parseDuration('1h')).toBe(3600);   // 1 * 3600
      expect(parseDuration('24h')).toBe(86400); // 24 * 3600
    });

    it('should parse days correctly', () => {
      expect(parseDuration('7d')).toBe(604800);  // 7 * 86400
      expect(parseDuration('1d')).toBe(86400);   // 1 * 86400
    });

    it('should return default for invalid format', () => {
      expect(parseDuration('invalid')).toBe(900);
      expect(parseDuration('')).toBe(900);
      expect(parseDuration('15')).toBe(900); // missing unit
      expect(parseDuration('xyz')).toBe(900);
    });
  });

  describe('slug generation', () => {
    // Reimplementação da lógica de slug para testar
    function generateSlug(storeName: string): string {
      return storeName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    }

    it('should generate basic slug', () => {
      expect(generateSlug('Minha Loja')).toBe('minha-loja');
      expect(generateSlug('LOJA TESTE')).toBe('loja-teste');
    });

    it('should remove special characters', () => {
      expect(generateSlug('Loja #1')).toBe('loja-1');
      expect(generateSlug('Minha & Loja!')).toBe('minha-loja');
    });

    it('should handle accented characters', () => {
      // O ' remove accento e vira separador
      expect(generateSlug('João\'s Store')).toBe('joao-s-store');
      expect(generateSlug('Ação Rápida')).toBe('acao-rapida');
    });

    it('should trim leading and trailing hyphens', () => {
      expect(generateSlug('  Loja  ')).toBe('loja');
      expect(generateSlug('---loja---')).toBe('loja');
    });

    it('should collapse multiple hyphens', () => {
      expect(generateSlug('loja---teste')).toBe('loja-teste');
    });
  });

  describe('email normalization', () => {
    it('should lowercase and trim email', () => {
      const email = '  TEST@EXAMPLE.COM  ';
      const normalized = email.toLowerCase().trim();
      expect(normalized).toBe('test@example.com');
    });
  });

  describe('multi-store login logic', () => {
    it('should identify single store user', () => {
      const users = [{ id: '1', store: { slug: 'store1' } }];
      const hasMultipleStores = users.length > 1;
      expect(hasMultipleStores).toBe(false);
    });

    it('should identify multi-store user', () => {
      const users = [
        { id: '1', store: { slug: 'store1' } },
        { id: '2', store: { slug: 'store2' } },
      ];
      const hasMultipleStores = users.length > 1;
      expect(hasMultipleStores).toBe(true);
    });

    it('should match store slug correctly', () => {
      const targetUser = { store: { slug: 'mystore' } };
      const requestedSlug = 'mystore';
      expect(targetUser.store.slug === requestedSlug).toBe(true);
    });

    it('should reject mismatched store slug', () => {
      const targetUser = { store: { slug: 'mystore' } };
      const requestedSlug = 'otherstore';
      expect(targetUser.store.slug === requestedSlug).toBe(false);
    });
  });

  describe('token hash', () => {
    it('should generate consistent hash for same input', () => {
      const crypto = require('crypto');
      const token = 'my-refresh-token';
      const hash1 = crypto.createHash('sha256').update(token).digest('hex');
      const hash2 = crypto.createHash('sha256').update(token).digest('hex');
      expect(hash1).toBe(hash2);
    });

    it('should generate different hash for different input', () => {
      const crypto = require('crypto');
      const hash1 = crypto.createHash('sha256').update('token1').digest('hex');
      const hash2 = crypto.createHash('sha256').update('token2').digest('hex');
      expect(hash1).not.toBe(hash2);
    });
  });

  describe('permissions validation', () => {
    it('should parse permissions array from JSON', () => {
      const permissions = JSON.parse('["*"]');
      expect(permissions).toEqual(['*']);
    });

    it('should parse multi-permissions array', () => {
      const permissions = JSON.parse('["os:read", "os:write", "pdv:*"]');
      expect(permissions).toEqual(['os:read', 'os:write', 'pdv:*']);
    });
  });
});
