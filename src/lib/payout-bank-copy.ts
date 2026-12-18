import type { Locale } from "./locale";

export const payoutBankCopy = {
  sv: {
    bankFirst:
      "Ange ditt utbetalningskonto första gången. När du har sparat kontot kommer du tillbaka till beloppet du valde.",
  },
  en: {
    bankFirst:
      "Add your payout account the first time. After you save it, you’ll return to the amount you chose.",
  },
  no: {
    bankFirst:
      "Legg til utbetalingskontoen din første gang. Når du har lagret kontoen, kommer du tilbake til beløpet du valgte.",
  },
  da: {
    bankFirst:
      "Tilføj din udbetalingskonto første gang. Når du har gemt kontoen, vender du tilbage til det valgte beløb.",
  },
  fi: {
    bankFirst:
      "Lisää maksutilisi ensimmäisellä kerralla. Kun olet tallentanut tilin, palaat valitsemaasi summaan.",
  },
  de: {
    bankFirst:
      "Gib beim ersten Mal dein Auszahlungskonto an. Nach dem Speichern kehrst du zum gewählten Betrag zurück.",
  },
  es: {
    bankFirst:
      "Añade tu cuenta para recibir el primer pago. Después de guardarla, volverás al importe que elegiste.",
  },
  it: {
    bankFirst:
      "Aggiungi il conto per il primo pagamento. Dopo averlo salvato, tornerai all’importo scelto.",
  },
} satisfies Record<Locale, { bankFirst: string }>;
