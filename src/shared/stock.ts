/** Estoque baixo só quando há mínimo configurado (> 0) e o saldo está no limite ou abaixo. */
export function isLowStock(quantity: number, minStock: number): boolean {
  return minStock > 0 && quantity <= minStock;
}
