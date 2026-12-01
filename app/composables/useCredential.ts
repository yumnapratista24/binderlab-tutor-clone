import { isTokenPath, resolveCredential, type Credential } from '~/lib/tutor/credential'

export function useCredential() {
  const route = useRoute()
  const { accessToken } = useSession()
  const kind = computed<Credential['kind']>(() => (isTokenPath(route.path) ? 'token' : 'jwt'))

  async function get(): Promise<Credential | null> {
    if (kind.value === 'token') {
      return resolveCredential({ routePath: route.path, routeParams: route.params, session: null })
    }
    return resolveCredential({ routePath: route.path, routeParams: route.params, session: { access_token: await accessToken() } })
  }

  return { kind, get }
}
