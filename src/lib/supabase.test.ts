import { describe, expect, it } from 'vitest'
import { diagnosticarConfiguracao } from './supabase'

const URL_OK = 'https://abcdefgh.supabase.co'
const CHAVE_OK = 'sb_publishable_AbCdEfGhIjKlMnOpQrStUv'
// JWT de teste (cabeçalho.corpo.assinatura); o corpo é {"role":"service_role"} / {"role":"anon"}
const JWT_SERVICE = 'eyJhbGciOiJIUzI1NiJ9.' + btoa('{"role":"service_role"}').replace(/=/g, '') + '.assinatura'
const JWT_ANON = 'eyJhbGciOiJIUzI1NiJ9.' + btoa('{"role":"anon"}').replace(/=/g, '') + '.assinatura'

describe('diagnosticarConfiguracao', () => {
  it('aceita a chave publishable e a chave anon antiga', () => {
    expect(diagnosticarConfiguracao(URL_OK, CHAVE_OK)).toBeNull()
    expect(diagnosticarConfiguracao(URL_OK, JWT_ANON)).toBeNull()
  })

  it('recusa o texto de instrução colado por engano (o erro que aconteceu de verdade)', () => {
    expect(diagnosticarConfiguracao(URL_OK, 'a chave sb_publishable_... do seu arquivo .env.local')).not.toBeNull()
  })

  it('recusa chaves secretas, nunca devem ir para o navegador', () => {
    expect(diagnosticarConfiguracao(URL_OK, 'sb_secret_AbCdEfGhIjKlMnOpQrStUv')).toContain('SECRETA')
    expect(diagnosticarConfiguracao(URL_OK, JWT_SERVICE)).toContain('SECRETA')
  })

  it('recusa valores ausentes ou URL inválida', () => {
    expect(diagnosticarConfiguracao(undefined, undefined)).not.toBeNull()
    expect(diagnosticarConfiguracao('não é url', CHAVE_OK)).not.toBeNull()
    expect(diagnosticarConfiguracao('http://abc.supabase.co', CHAVE_OK)).not.toBeNull()
    expect(diagnosticarConfiguracao('http://127.0.0.1:54321', CHAVE_OK)).toBeNull()
    expect(diagnosticarConfiguracao(URL_OK, undefined)).not.toBeNull()
  })
})
