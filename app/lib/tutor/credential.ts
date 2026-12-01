export type Credential = { kind: 'token', value: string } | { kind: 'jwt', value: string }

export function isTokenPath(path: string): boolean {
  return path.startsWith('/t/')
}

export function resolveCredential(input: {
  routePath: string
  routeParams: Record<string, string | string[] | undefined>
  session: { access_token?: string | null } | null | undefined
}): Credential | null {
  if (isTokenPath(input.routePath)) {
    const raw = input.routeParams.token
    const token = Array.isArray(raw) ? raw[0] : raw
    return token ? { kind: 'token', value: token } : null
  }
  const jwt = input.session?.access_token
  return jwt ? { kind: 'jwt', value: jwt } : null
}
