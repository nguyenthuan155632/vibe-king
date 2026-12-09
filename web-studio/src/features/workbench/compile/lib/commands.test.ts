import {
  compileCommand,
  compileHistory,
  parseArgs,
  parseCompile,
  tokenize,
} from '#/features/workbench/compile/lib/commands'
import { describe, expect, it } from 'vitest'

import {
  clearCompileHandoff,
  prepareCompileHandoff,
  readCompileHandoff,
} from '#/features/workbench/compile/lib/handoff'
import { compileSuggestions } from '#/features/workbench/compile/lib/suggestions'

describe('Compile command grammar', () => {
  it('round trips paths, quotes, spaces and unicode without shell execution', () => {
    const request = {
      from: ['vibe://resources/équipe données', "vibe://resources/John's"],
      to: 'vibe://resources/wiki',
      skill: 'vibe://agent/skills/wiki',
      instruction: 'Keep "quotes" and $literal `text`',
    }
    expect(parseCompile(tokenize(compileCommand(request)))).toEqual(request)
  })
  it('accepts repeated sources and quoted JSON', () => {
    expect(
      parseCompile(
        tokenize(
          `compile --from vibe://resources/a --from vibe://resources/b --to vibe://resources/c --skill vibe://agent/skills/wiki --args '{"model_name":"hello world"}'`,
        ),
      ).args,
    ).toEqual({ model_name: 'hello world' })
  })
  it('rejects incomplete flags and shell operators', () => {
    expect(() => parseCompile(tokenize('compile --from'))).toThrow()
    expect(() => tokenize('compile | sh')).toThrow()
    expect(() => tokenize('compile "unfinished')).toThrow()
    expect(() => parseArgs('[]')).toThrow()
  })
  it('never puts private arguments into copied commands', () => {
    expect(
      compileCommand({
        from: ['vibe://resources/a'],
        to: 'vibe://resources/b',
        skill: 'vibe://agent/skills/s',
        args: { api_key: 'private' },
      }),
    ).not.toContain('private')
  })
})

it('completes a Skill URI and keeps handoff scoped to the identity', () => {
  expect(
    compileSuggestions('compile --skill ', [], ['vibe://agent/skills/wiki']),
  ).toEqual(['compile --skill "vibe://agent/skills/wiki" '])
  prepareCompileHandoff(
    'alice',
    'compile --from vibe://resources/a --instruction "keep sources" --skill',
  )
  expect(readCompileHandoff('bob')).toBeUndefined()
  expect(readCompileHandoff('alice')).toEqual({
    from: ['vibe://resources/a'],
    instruction: 'keep sources',
  })
  clearCompileHandoff()
  expect(readCompileHandoff('alice')).toBeUndefined()
})

it.each(['--args', "'--args'", '"--args"', String.raw`--ar\gs`])(
  'omits private args from history for %s',
  (flag) => {
    const command = `compile --from vibe://resources/a --to vibe://resources/b --skill vibe://agent/skills/s ${flag} '{"api_key":"synthetic-secret"}'`
    expect(parseCompile(tokenize(command)).args).toEqual({
      api_key: 'synthetic-secret',
    })
    const history = compileHistory(command)
    expect(JSON.stringify(history)).not.toContain('synthetic-secret')
    expect(history.remember).toBe(false)
  },
)
it('does not persist malformed commands containing private args', () => {
  expect(
    compileHistory(`compile --args '{"api_key":"synthetic-secret"}`),
  ).toEqual({ title: 'compile / task', remember: false })
})
