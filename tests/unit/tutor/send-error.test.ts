import { describe, expect, it } from 'vitest'
import { agentSendErrorMessage, apiErrorMessage, HttpStatusError, NetworkError, networkErrorMessage, streamErrorMessage } from '~~/app/lib/tutor/send-error'
import { makeT } from './l10n'

const t = makeT('id')

describe('agentSendErrorMessage', () => {
  it('no response → unreachable', () => {
    expect(agentSendErrorMessage(new NetworkError(), t)).toBe('Agent tidak bisa dihubungi. Cek koneksi Kakak lalu coba lagi.')
  })

  it.each([
    [404, 'Agent ini sudah tidak tersedia.'],
    [429, 'Agent ini sudah mencapai batas pemakaian. Coba lagi nanti ya, Kak.'],
    [403, 'Akses Kakak ke agent ini sudah berakhir. Berlangganan lagi lewat Marketplace untuk lanjut ngobrol.'],
    [422, 'API key agent ini tidak ada atau tidak valid. Kalau ini agent milik Kakak, tambahkan key yang valid lewat Edit.'],
    [402, 'Saldo akun provider AI untuk agent ini habis. Kalau ini agent milik Kakak, isi ulang saldonya; kalau bukan, kabari pembuatnya \u2014 mengulang tidak akan membantu.'],
    [409, 'Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.'],
    [502, 'Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.'],
    [504, 'Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.']
  ])('%i', (status, text) => {
    expect(agentSendErrorMessage(new HttpStatusError(status, null), t)).toBe(text)
  })

  it.each([
    ['credits_exhausted', 'Kredit AI yang membayar agent ini sudah habis. Pemiliknya bisa menambah kredit atau upgrade paket \u2014 mengulang tidak akan membantu.'],
    ['member_daily_limit', 'Jatah AI Kakak hari ini di space ini sudah habis. Jatahnya kembali tengah malam (WIB).'],
    ['members_no_ai', 'Admin space ini mematikan AI untuk anggota.']
  ])('402 with code %s', (code, text) => {
    expect(agentSendErrorMessage(new HttpStatusError(402, { code }), t)).toBe(text)
    expect(agentSendErrorMessage(new HttpStatusError(402, { data: { code } }), t)).toBe(text)
  })

  it('reads the status of an ofetch-style error', () => {
    expect(agentSendErrorMessage(Object.assign(new Error('x'), { statusCode: 429 }), t)).toBe(
      'Agent ini sudah mencapai batas pemakaian. Coba lagi nanti ya, Kak.'
    )
  })
})

describe('networkErrorMessage', () => {
  it('maps connection, timeout and 5xx; falls back otherwise', () => {
    expect(networkErrorMessage(new NetworkError(), 'F', t)).toBe('Cek koneksi Kakak lalu coba lagi.')
    expect(networkErrorMessage(new DOMException('t', 'TimeoutError'), 'F', t)).toBe(
      'Permintaannya kelamaan. Cek koneksi Kakak lalu coba lagi.'
    )
    expect(networkErrorMessage({ status: 500 }, 'F', t)).toBe('Server mengembalikan error internal. Coba lagi ya, Kak.')
    expect(networkErrorMessage({ status: 502, response: { status: 502, headers: new Headers({ 'x-request-id': 'r-1' }) } }, 'F', t)).toBe(
      'Server mengembalikan error internal. Referensi: r-1'
    )
    expect(networkErrorMessage({ status: 401 }, 'F', t)).toBe('Sesi Kakak sudah berakhir. Masuk lagi lalu coba ulang.')
    expect(networkErrorMessage({ status: 403 }, 'F', t)).toBe('Kakak tidak punya izin untuk melakukan itu.')
    const offline = Object.assign(new Error('fetch failed'), { name: 'FetchError' })
    expect(networkErrorMessage(offline, 'F', t)).toBe('Cek koneksi Kakak lalu coba lagi.')
    const timeout = Object.assign(new Error('timeout'), { name: 'FetchError', cause: new DOMException('t', 'TimeoutError') })
    expect(networkErrorMessage(timeout, 'F', t)).toBe('Permintaannya kelamaan. Cek koneksi Kakak lalu coba lagi.')
    expect(networkErrorMessage({ status: 404 }, 'F', t)).toBe('F')
    expect(networkErrorMessage(new Error('x'), 'F', t)).toBe('F')
  })
})

describe('streamErrorMessage', () => {
  it('maps an in-band status to the same localized line as the HTTP refusal', () => {
    expect(streamErrorMessage({ type: 'error', status: 503, message: 'Provider error' }, '', t)).toBe(
      'Agent tidak bisa menjawab sekarang. Coba lagi ya, Kak.'
    )
    expect(streamErrorMessage({ type: 'error', status: 429, message: 'Provider rate limit' }, '', t)).toBe(
      'Agent ini sudah mencapai batas pemakaian. Coba lagi nanti ya, Kak.'
    )
    expect(streamErrorMessage({ type: 'error', status: 422, message: 'Invalid or expired API key' }, '', t)).toBe(
      'API key agent ini tidak ada atau tidak valid. Kalau ini agent milik Kakak, tambahkan key yang valid lewat Edit.'
    )
  })

  it('never shows the server message verbatim', () => {
    expect(streamErrorMessage({ type: 'error', message: 'insufficient credits' }, '', t)).toBe('Agent gagal menjawab.')
    expect(streamErrorMessage({ type: 'error', status: 402, message: 'insufficient credits' }, '', t)).not.toContain('insufficient')
  })

  it('keeps buffered text', () => {
    expect(streamErrorMessage({ type: 'error', status: 500 }, 'sebagian', t)).toBe('sebagian')
  })
})

describe('apiErrorMessage', () => {
  it('reads message ?? error', () => {
    expect(apiErrorMessage({ message: 'a', error: 'b' })).toBe('a')
    expect(apiErrorMessage({ error: 'b', code: 'X' })).toBe('b')
    expect(apiErrorMessage('plain')).toBe('plain')
    expect(apiErrorMessage(null)).toBeNull()
  })
})
