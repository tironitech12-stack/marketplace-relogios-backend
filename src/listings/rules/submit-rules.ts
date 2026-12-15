import { isValidNfeKey } from './nfe-key';

export type SubmitInput = {
  kind: 'WATCH' | 'STRAP';
  condition: 'NEW' | 'USED';
  serialNumber: string | null;
  invoiceKey: string | null;
  originalityDeclared: boolean;
  proofPhotoCount: number;
  publicPhotoCount: number;
  /** Loja com telefone e endereço completos (exigência de identificação do fornecedor). */
  sellerContactComplete: boolean;
};

/** Devolve as pendências que impedem o envio à análise; lista vazia = pode enviar. */
export function checkSubmittable(l: SubmitInput): string[] {
  const issues: string[] = [];
  const hasKey = !!l.invoiceKey?.trim();
  if (l.condition === 'NEW' && !hasKey) {
    issues.push('Informe a chave da NF-e de compra (44 dígitos)');
  }
  if (hasKey && !isValidNfeKey(l.invoiceKey as string)) {
    issues.push('A chave da NF-e informada é inválida');
  }
  if (l.kind === 'WATCH' && !l.serialNumber?.trim()) {
    issues.push('Informe o número de série do relógio');
  }
  if (!l.originalityDeclared) {
    issues.push('Aceite a declaração de originalidade');
  }
  if (l.proofPhotoCount < 3) {
    issues.push(
      'Envie ao menos 3 fotos de prova (mostrador, fundo da caixa e peça inteira)',
    );
  }
  if (l.publicPhotoCount < 1) {
    issues.push('Envie ao menos 1 foto pública do produto');
  }
  if (!l.sellerContactComplete) {
    issues.push('Complete o endereço e o telefone da sua loja');
  }
  return issues;
}
