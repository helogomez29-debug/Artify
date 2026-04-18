const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export const formatCurrencyBRL = (value: number) => brlFormatter.format(value);
