export function createApiKeyHeaders(apiKey: string): Record<string, string> {
  return apiKey.trim() ? { 'X-API-Key': apiKey.trim() } : {}
}
