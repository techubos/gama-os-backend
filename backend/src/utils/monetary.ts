/**
 * MonetaryUtil - Utilitário central para operações financeiras no GAMA OS.
 *
 * Regra de Ouro: Todos os valores monetários no sistema são tratados como INTEIROS (centavos).
 * Este utilitário deve ser usado em todos os motores de cálculo para garantir
 * que o arredondamento seja explícito e centralizado.
 *
 * ⚠️ IMPORTANTE: Nunca use floats para valores monetários. Todas as operações
 * devem preservar valores como inteiros (centavos). Apenas divida por 100
 * para exibição ao usuário final.
 */
export class MonetaryUtil {
  /**
   * Arredonda para o inteiro (centavo) mais próximo.
   * Ex: 10.5 -> 11, 10.4 -> 10
   */
  static roundCents(value: number): number {
    return Math.round(value);
  }

  /**
   * Arredonda para baixo (truncamento).
   * Ex: 10.9 -> 10
   */
  static floorCents(value: number): number {
    return Math.floor(value);
  }

  /**
   * Arredonda para cima.
   * Ex: 10.1 -> 11
   */
  static ceilCents(value: number): number {
    return Math.ceil(value);
  }

  /**
   * Calcula uma porcentagem sobre um valor e aplica a estratégia de arredondamento.
   * ⚠️ ATENÇÃO: Use apenas para cálculos de percentage, não para valores monetários diretos.
   * O resultado ainda é em centavos (inteiro).
   */
  static calculatePercentage(
    amount: number,
    percentage: number,
    strategy: 'round' | 'floor' | 'ceil' = 'round'
  ): number {
    const result = amount * (percentage / 100);

    switch (strategy) {
      case 'floor':
        return Math.floor(result);
      case 'ceil':
        return Math.ceil(result);
      case 'round':
      default:
        return Math.round(result);
    }
  }

  /**
   * Calcula margem percentual usando aritmética de inteiros para evitar precisão float.
   * Usa multiplicação por 10000 para manter 2 casas decimais de precisão.
   *
   * @param netProfit - lucro líquido em centavos
   * @param grossRevenue - receita bruta em centavos
   * @returns margem percentual * 100 (ex: 2550 = 25.50%)
   */
  static calculateMargin(netProfit: number, grossRevenue: number): number {
    if (grossRevenue === 0) return 0;
    // Multiplicar por 10000 para obter 2 casas decimais de precisão
    // Depois dividir por 100 para obter a margem como "centésimos de percentagem"
    return Math.round((netProfit * 10000) / grossRevenue);
  }

  /**
   * Calcula reserva sugerida (10% do lucro).
   * Usa divisão inteira para evitar precisão float.
   *
   * @param netProfit - lucro líquido em centavos
   * @returns 10% do lucro em centavos
   */
  static calculateSuggestedReserve(netProfit: number): number {
    if (netProfit <= 0) return 0;
    return Math.round(netProfit / 10);
  }

  /**
   * Converte valor em centavos para exibição em reais.
   * ⚠️ APENAS para exibição! Não usar em cálculos monetários.
   */
  static toDisplay(cents: number): number {
    return cents / 100;
  }

  /**
   * Converte valor de reais para centavos.
   * ⚠️ Arredonda para evitar valores decimais inválidos.
   */
  static toCents(reais: number): number {
    return Math.round(reais * 100);
  }
}
