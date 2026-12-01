import { describe, expect, it } from 'vitest'
import { classifyAuthError, isValidEmail, isValidName, isValidPassword, safeNext } from '~~/app/lib/auth/validation'

describe('auth validation', () => {
  it('accepts names the Flutter rule accepts and rejects the rest', () => {
    for (const ok of ['Rina', "O'Brien", 'Muh. Rizki', 'José Müller', '李明']) expect(isValidName(ok)).toBe(true)
    for (const bad of ['', 'A', 'R1na', 'Rina  Putri', '.Rina', 'Rina😀', 'x'.repeat(51)]) expect(isValidName(bad)).toBe(false)
  })

  it('accepts plus-addressing and long local parts; rejects malformed input', () => {
    for (const ok of ['kakak@domain.com', 'nama+kampus@gmail.com', 'muhammad.rizky.pratama.ti2024@student.kampus.ac.id', `${'x'.repeat(64)}@domain.com`]) {
      expect(isValidEmail(ok)).toBe(true)
    }
    for (const bad of ['', 'kakak', 'kakak@', '@domain.com', 'a@b', `${'x'.repeat(65)}@domain.com`, '+a@domain.com', 'a b@domain.com']) expect(isValidEmail(bad)).toBe(false)
  })

  it('requires 8 characters for a password', () => {
    expect(isValidPassword('1234567')).toBe(false)
    expect(isValidPassword('12345678')).toBe(true)
  })

  it('only follows same-origin next paths', () => {
    expect(safeNext('/c/abc?x=1')).toBe('/c/abc?x=1')
    expect(safeNext(['/c/abc'])).toBe('/c/abc')
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil', '', undefined, 42, '/login', '/auth/callback']) expect(safeNext(bad)).toBe('/')
  })

  it('maps supabase error codes to a kind', () => {
    expect(classifyAuthError({ code: 'invalid_credentials' })).toBe('invalidCredentials')
    expect(classifyAuthError({ code: 'email_not_confirmed' })).toBe('emailNotConfirmed')
    expect(classifyAuthError({ code: 'user_already_exists' })).toBe('emailTaken')
    expect(classifyAuthError({ code: 'otp_expired' })).toBe('linkExpired')
    expect(classifyAuthError({ code: 'weak_password' })).toBe('weakPassword')
    expect(classifyAuthError({ code: 'over_email_send_rate_limit' })).toBe('generic')
    expect(classifyAuthError({ message: 'Invalid login credentials' })).toBe('invalidCredentials')
    expect(classifyAuthError(null)).toBe('generic')
  })
})
