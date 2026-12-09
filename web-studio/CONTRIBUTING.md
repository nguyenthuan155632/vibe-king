# Contributing Interface Text to Web Studio

Web Studio is English-only, and all user-visible text lives in translation resources. This guide is for contributors who add or change user-visible text in `web-studio`.

Start by identifying where the text comes from:

| Text Source                                                 | Required Treatment                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Static interface copy                                       | Add an English key, then render with `t()` or `<Trans>`.                               |
| Stable server enum, status, metric, or display header       | Map the known value to an i18n key in a localization adapter.                          |
| Model name, path, URI, identifier, command, or user content | Preserve the original value unless the product defines a display name.                 |
| Raw server error or diagnostic payload                      | Localize the user-facing summary and keep the original detail available for diagnosis. |

## Translation Resources

From the repository root, translation resources live under:

```text
web-studio/src/i18n/locales/en/
```

`web-studio/src/i18n/locales/en.ts` combines the module files. Put new text in the existing namespace that owns the page or feature. If a feature needs a new module, create the file and register it in the locale entry point.

Use semantic keys that describe ownership and purpose:

```ts
settings.connection.userHint
monitoringPage.detail.columns.status
resources.retrieval.emptyTitle
```

Do not use the English sentence as the key. Do not reuse a short key when the same word has a different meaning elsewhere.

## Adding Interface Text

Add the key to the locale resources before using it in a component:

```ts
// web-studio/src/i18n/locales/en/workspace.ts
refresh: 'Refresh'
```

Use `t()` for ordinary text and component properties:

```tsx
const { t } = useTranslation('monitoringPage')

<Button aria-label={t('refresh')}>{t('refresh')}</Button>
```

Use `<Trans>` only when a sentence contains nested React elements. Name interpolation variables after their meaning:

```ts
updatedAt: 'Updated at {{time}}'
```

Do not hard-code phrases in components:

```tsx
// Do not add this pattern.
<Button>Refresh</Button>
```

## Text Received from the Server

Do not translate arbitrary server output. A server value may be a model name, provider value, path, URI, identifier, command, or error detail.

Prefer structured server fields. Map stable enums or protocol labels to i18n keys at the UI boundary. Keep the raw value for requests, comparisons, logs, and error handling.

When an endpoint returns display-oriented text such as an ASCII table:

1. Parse the transport format into a typed UI model.
2. Localize only allowlisted headers, metrics, statuses, and enum values.
3. Render the localized model in a component.
4. Return unknown values unchanged unless the product defines a safe display label.

The monitoring page provides the local pattern:

- [`parse-status.ts`](./src/features/workbench/monitoring/lib/parse-status.ts) parses the wire format.
- [`localize-observer-status.ts`](./src/features/workbench/monitoring/lib/localize-observer-status.ts) maps stable server tokens to i18n keys.
- [`observer-status-content.tsx`](./src/features/workbench/monitoring/components/observer-status-content.tsx) renders the localized model.

Do not copy localization mappings into route components.

## What to Translate

| Translate                                                  | Preserve unless the product defines a display label |
| ---------------------------------------------------------- | --------------------------------------------------- |
| Page titles, buttons, form labels, help text, empty states | API key values, protocol field names, commands      |
| Table headers and status labels intended for users         | Model names, provider values, collection names      |
| Known queue, role, metric, and enum display names          | IDs, paths, URIs, filenames, operation identifiers  |
| User-facing validation and error summaries                 | Raw error details and diagnostic payloads           |

Project terms such as `Agent`, `Root`, `Trusted`, `VikingBot`, `VLM`, and `Embedding` may remain in English when they name a product role or technical concept. Keep the same choice across pages.

## Pull Request Checklist

Before requesting review, check the following:

- Every new user-visible phrase has an entry in the English resources.
- Components use `t()` or `<Trans>` instead of hard-coded phrases.
- Server-provided labels use a context-aware allowlist and preserve unknown values.
- The affected interface has been opened. Check empty, loading, success, and error states that the change can reach.
- Longer labels fit at the supported widths without hiding values or controls.
- Focused tests cover any parser or localization adapter whose mapping affects runtime output.

The configured `i18next/no-literal-string` ESLint rule warns about many JSX literals, but it does not cover every TypeScript helper, conditional expression, server response, or generated label. Treat lint as one check, not proof that a feature is fully localized.

## Validation

Run checks that match the changed scope:

```bash
cd web-studio
npm run format
npm run lint
npm test -- <relevant-test-files>
```

Run `npm test` and `npm run build` when the change affects shared localization code, parsing, routing, or multiple pages. Report any skipped check and the reason.

## Related Documentation

- [Contributing to VibeKing](../CONTRIBUTING.md) - contribution workflow and repository-wide requirements.
