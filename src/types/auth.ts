export type Papel = 'dono' | 'gerente' | 'funcionario'

export interface Empresa {
  id: string
  nome: string
  documento: string | null
}

export interface Vinculo {
  empresa: Empresa
  papel: Papel
}

export const papelLabel: Record<Papel, string> = {
  dono: 'Dono',
  gerente: 'Gerente',
  funcionario: 'Funcionário',
}
