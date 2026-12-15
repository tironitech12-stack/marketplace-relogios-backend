export const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;

type ContactFields = {
  phone?: string | null;
  zipCode?: string | null;
  street?: string | null;
  streetNumber?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
} | null;

/** Contato completo = telefone + endereço (complemento é opcional). */
export function isContactComplete(p: ContactFields): boolean {
  return (
    !!p &&
    [
      p.phone,
      p.zipCode,
      p.street,
      p.streetNumber,
      p.district,
      p.city,
      p.state,
    ].every((v) => !!v?.trim())
  );
}
