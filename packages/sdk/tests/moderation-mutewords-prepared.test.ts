import type { AtUriString, DidString } from '@atproto/lex'
import { currentDatetimeString, toDatetimeString } from '@atproto/syntax'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  MutedWord,
  ProfileViewBasic,
} from '../src/lexicons/app/bsky/actor/defs.defs.js'
import {
  type Main as Facet,
  tag as facetTag,
} from '../src/lexicons/app/bsky/richtext/facet.defs.js'
import {
  type MuteWordMatch,
  type Params,
  matchMuteWords,
} from '../src/moderation/mutewords.js'
import { is$typedObject } from '../src/utils/types.js'

/*
 * Verbatim copy of `matchMuteWords` from before muted words were prepared once
 * per `mutedWords` array, used as the oracle for the differential test below.
 */

const REGEX = {
  LEADING_TRAILING_PUNCTUATION: /(?:^\p{P}+|\p{P}+$)/gu,
  PUNCTUATION_OR_SPACE: /[\s\p{P}]/u,
  PUNCTUATION: /\p{P}+/u,
  PUNCTUATION_GLOBAL: /\p{P}+/gu,
  SPACE: /\s/gu,
  WORD_BOUNDARY: /[\s\n\t\r\f\v]+?/g,
}

/**
 * List of 2-letter lang codes for languages that either don't use spaces, or
 * don't use spaces in a way conducive to word-based filtering.
 *
 * For these, we use a simple `String.includes` to check for a match.
 */
const LANGUAGE_EXCEPTIONS = [
  'ja', // Japanese
  'zh', // Chinese
  'ko', // Korean
  'th', // Thai
  'vi', // Vietnamese
]

function referenceMatchMuteWords({
  mutedWords,
  text,
  facets,
  outlineTags,
  languages,
  actor,
}: Params): MuteWordMatch[] | undefined {
  if (!mutedWords.length) return undefined

  const postText = text.toLowerCase()
  const exception = LANGUAGE_EXCEPTIONS.includes(languages?.[0] || '')
  const tags = ([] as string[])
    .concat(outlineTags || [])
    .concat(
      (facets || []).flatMap((facet) =>
        facet.features
          .filter((f) => is$typedObject(f, facetTag.$type))
          .map((tag) => tag.tag),
      ),
    )
    .map((t) => t.toLowerCase())

  const matches: MuteWordMatch[] = []
  // Prepare the text only when needed, and reuse each word's punctuation
  // variants across muted words. Keep this local to the current post.
  let words: string[] | undefined
  const wordCache: {
    trimmed: string
    punctuationVariants?: string[] | null
  }[] = []

  outer: for (const muteWord of mutedWords) {
    const mutedWord = muteWord.value.toLowerCase()

    // expired, ignore
    if (muteWord.expiresAt && muteWord.expiresAt < currentDatetimeString())
      continue

    if (
      muteWord.actorTarget === 'exclude-following' &&
      Boolean(actor?.viewer?.following)
    )
      continue

    // `content` applies to tags as well
    if (tags.includes(mutedWord)) {
      matches.push({ word: muteWord, predicate: muteWord.value })
      continue
    }
    // rest of the checks are for `content` only
    if (!muteWord.targets.includes('content')) continue
    // single character or other exception, has to use includes
    if ((mutedWord.length === 1 || exception) && postText.includes(mutedWord)) {
      matches.push({ word: muteWord, predicate: muteWord.value })
      continue
    }
    // too long
    if (mutedWord.length > postText.length) continue
    // exact match
    if (mutedWord === postText) {
      matches.push({ word: muteWord, predicate: muteWord.value })
      continue
    }
    // any muted phrase with space or punctuation
    if (
      REGEX.PUNCTUATION_OR_SPACE.test(mutedWord) &&
      postText.includes(mutedWord)
    ) {
      matches.push({ word: muteWord, predicate: muteWord.value })
      continue
    }

    // check individual character groups
    words ??= postText.split(REGEX.WORD_BOUNDARY)
    for (let i = 0; i < words.length; i++) {
      const word = words[i]
      if (word === mutedWord) {
        matches.push({ word: muteWord, predicate: word })
        continue outer
      }

      // compare word without leading/trailing punctuation, but allow internal
      // punctuation (such as `s@ssy`)
      const entry = (wordCache[i] ??= {
        trimmed: word.replace(REGEX.LEADING_TRAILING_PUNCTUATION, ''),
      })
      const wordTrimmedPunctuation = entry.trimmed

      if (mutedWord === wordTrimmedPunctuation) {
        matches.push({ word: muteWord, predicate: word })
        continue outer
      }

      if (mutedWord.length > wordTrimmedPunctuation.length) continue

      if (entry.punctuationVariants === undefined) {
        if (REGEX.PUNCTUATION.test(wordTrimmedPunctuation)) {
          // Preserve the early exit for internal slashes: `and/or` must not
          // match `Andor`, and currently also stops searching later words.
          if (wordTrimmedPunctuation.includes('/')) continue outer

          const spacedWord = wordTrimmedPunctuation.replace(
            REGEX.PUNCTUATION_GLOBAL,
            ' ',
          )
          entry.punctuationVariants = [
            spacedWord,
            spacedWord.replace(REGEX.SPACE, ''),
            ...wordTrimmedPunctuation.split(REGEX.PUNCTUATION),
          ]
        } else {
          entry.punctuationVariants = null
        }
      }

      if (entry.punctuationVariants?.includes(mutedWord)) {
        matches.push({ word: muteWord, predicate: word })
        continue outer
      }
    }
  }

  return matches.length ? matches : undefined
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = seed
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NOW = Date.UTC(2026, 11, 16, 12, 0, 0)
const CLOCK_OFFSETS = [-86400e3, -1e3, -1, 0, 1, 1e3, 86400e3]

const MUTED_VALUES = [
  'a',
  'e',
  'X',
  '#',
  '/',
  '',
  ' ',
  'and/or',
  'andor',
  'and or',
  's@ssy',
  'sassy',
  'post-modern',
  'postmodern',
  'post modern',
  "don't",
  'dont',
  'hello world',
  'Hello',
  'world!',
  '...',
  'bluesky',
  'BlueSky',
  'crypto',
  'ai',
  'tag',
  'inlineTag',
  'outlinetag',
  '猫',
  '東京',
  'ラーメン',
  'ไทย',
  'İstanbul',
  'ÉCOLE',
  '🦋',
  'politics.',
  '(nft)',
  'e-mail',
  'email',
  'u.s.',
  'us',
]

const TEXT_FRAGMENTS = [
  'Hello',
  'world',
  'world!',
  'hello world',
  'and/or',
  'Andor',
  'and',
  'or',
  's@ssy',
  'sassy',
  'post-modern',
  'Postmodern',
  "don't",
  'dont',
  '...',
  '#bluesky',
  '#inlineTag',
  'BlueSky',
  'crypto',
  'crypto,',
  '(crypto)',
  'AI',
  'ai-generated',
  'a',
  'e',
  'x',
  '猫がかわいい',
  '東京は雨',
  'ラーメン食べたい',
  'ภาษาไทย',
  'istanbul',
  'İstanbul',
  'école',
  '🦋',
  '😀😀',
  'politics.',
  '(nft)',
  'e-mail',
  'U.S.',
  'us',
  'https://example.com/a/b',
  '@alice.bsky.social',
  '/',
  '-',
  '—',
  '',
]

const SEPARATORS = [' ', ' ', ' ', '\n', '\t', '  ', ', ', '. ', '/', '']

const LANGUAGES: (string[] | undefined)[] = [
  undefined,
  [],
  ['en'],
  ['ja'],
  ['zh', 'en'],
  ['ko'],
  ['th'],
  ['vi'],
  ['en', 'ja'],
  [''],
]

const TARGETS = [
  ['content'],
  ['tag'],
  ['content', 'tag'],
  ['tag', 'content'],
  [],
]

const ACTOR_TARGETS = ['all', 'exclude-following', undefined]

function makeExpiresAt(rand: () => number): string | undefined {
  const r = rand()
  if (r < 0.5) return undefined
  if (r < 0.55) return ''
  // Spread around NOW, including the exact current instant.
  return toDatetimeString(new Date(NOW + pick(rand, CLOCK_OFFSETS)))
}

function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length)]
}

function makeMutedWords(rand: () => number): MutedWord[] {
  const n = 1 + Math.floor(rand() * 12)
  const words: MutedWord[] = []
  for (let i = 0; i < n; i++) {
    const word: MutedWord = {
      value: pick(rand, MUTED_VALUES),
      targets: pick(rand, TARGETS),
    }
    const actorTarget = pick(rand, ACTOR_TARGETS)
    if (actorTarget) word.actorTarget = actorTarget
    const expiresAt = makeExpiresAt(rand)
    if (expiresAt !== undefined) word.expiresAt = expiresAt as never
    words.push(word)
  }
  return words
}

function makeText(rand: () => number): string {
  const n = Math.floor(rand() * 10)
  let text = ''
  for (let i = 0; i < n; i++) {
    if (i) text += pick(rand, SEPARATORS)
    text += pick(rand, TEXT_FRAGMENTS)
  }
  return text
}

function makeFacets(rand: () => number): Facet[] | undefined {
  if (rand() < 0.5) return undefined
  const facets: Facet[] = []
  const n = Math.floor(rand() * 3)
  for (let i = 0; i < n; i++) {
    facets.push({
      index: { byteStart: 0, byteEnd: 1 },
      features: [
        rand() < 0.7
          ? {
              $type: 'app.bsky.richtext.facet#tag',
              tag: pick(rand, MUTED_VALUES),
            }
          : {
              $type: 'app.bsky.richtext.facet#mention',
              did: 'did:plc:alice' as DidString,
            },
      ],
    })
  }
  return facets
}

function makeActor(rand: () => number): ProfileViewBasic | undefined {
  const r = rand()
  if (r < 0.3) return undefined
  return {
    did: 'did:plc:bob' as DidString,
    handle: 'bob.test' as never,
    viewer:
      r < 0.6
        ? {
            following:
              'at://did:plc:alice/app.bsky.graph.follow/1' as AtUriString,
          }
        : r < 0.8
          ? {}
          : undefined,
  }
}

function makeParams(rand: () => number, mutedWords: MutedWord[]): Params {
  return {
    mutedWords,
    text: makeText(rand),
    facets: makeFacets(rand),
    outlineTags:
      rand() < 0.3
        ? [pick(rand, MUTED_VALUES), pick(rand, MUTED_VALUES)]
        : undefined,
    languages: pick(rand, LANGUAGES),
    actor: makeActor(rand),
  }
}

function expectSameMatches(
  actual: MuteWordMatch[] | undefined,
  expected: MuteWordMatch[] | undefined,
) {
  expect(actual).toStrictEqual(expected)
  // toStrictEqual is structural; the matched word must be the same object
  actual?.forEach((m, i) => expect(m.word).toBe(expected![i].word))
}

describe(`matchMuteWords prepared muted words`, () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it(`matches the reference implementation on random inputs`, () => {
    const rand = rng(0x5eed)
    let matched = 0
    for (let list = 0; list < 300; list++) {
      // Reuse each array across many posts, as moderatePost callers do.
      const mutedWords = makeMutedWords(rand)
      for (let post = 0; post < 40; post++) {
        // Move the clock across the generated expiry times between posts, so
        // words expire (and unexpire) while the array stays cached.
        vi.setSystemTime(NOW + pick(rand, CLOCK_OFFSETS))
        const params = makeParams(rand, mutedWords)
        const expected = referenceMatchMuteWords(params)
        expectSameMatches(matchMuteWords(params), expected)
        // A second call is served from the cache.
        expectSameMatches(matchMuteWords(params), expected)
        if (expected) matched++
      }
    }
    // Make sure the generated inputs actually exercise matching.
    expect(matched).toBeGreaterThan(2000)
    expect(matched).toBeLessThan(11000)
  })

  it(`matches the reference implementation with fresh arrays each call`, () => {
    const rand = rng(0xbeef)
    for (let i = 0; i < 2000; i++) {
      const params = makeParams(rand, makeMutedWords(rand))
      expectSameMatches(matchMuteWords(params), referenceMatchMuteWords(params))
    }
  })

  it(`re-evaluates expiry on every call with the same array`, () => {
    const mutedWords: MutedWord[] = [
      {
        value: 'spoiler',
        targets: ['content'],
        actorTarget: 'all',
        expiresAt: toDatetimeString(new Date(NOW + 1e3)),
      },
    ]
    const params = { mutedWords, text: 'no spoiler please' }

    expect(matchMuteWords(params)).toEqual([
      { word: mutedWords[0], predicate: 'spoiler' },
    ])

    vi.setSystemTime(NOW + 1e3)
    expect(matchMuteWords(params)).toEqual([
      { word: mutedWords[0], predicate: 'spoiler' },
    ])

    vi.setSystemTime(NOW + 2e3)
    expect(matchMuteWords(params)).toBeUndefined()
  })

  it(`reads the clock at most once per call`, () => {
    const expiresAt = toDatetimeString(new Date(NOW + 1e3))
    const mutedWords: MutedWord[] = ['one', 'two', 'three'].map((value) => ({
      value,
      targets: ['content'],
      expiresAt,
    }))
    const spy = vi.spyOn(Date.prototype, 'toISOString')
    try {
      matchMuteWords({ mutedWords, text: 'nothing here' })
      expect(spy).toHaveBeenCalledTimes(1)

      spy.mockClear()
      matchMuteWords({
        mutedWords: [{ value: 'one', targets: ['content'] }],
        text: 'nothing here',
      })
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it(`does not serve another array's words`, () => {
    const a: MutedWord[] = [{ value: 'Foo', targets: ['content'] }]
    const b: MutedWord[] = [{ value: 'bar', targets: ['content'] }]

    expect(matchMuteWords({ mutedWords: a, text: 'foo' })).toEqual([
      { word: a[0], predicate: 'Foo' },
    ])
    expect(matchMuteWords({ mutedWords: b, text: 'foo' })).toBeUndefined()
    expect(matchMuteWords({ mutedWords: b, text: 'bar' })).toEqual([
      { word: b[0], predicate: 'bar' },
    ])
    expect(matchMuteWords({ mutedWords: a, text: 'bar' })).toBeUndefined()
  })

  it(`picks up words edited, added or removed in place`, () => {
    const mutedWords: MutedWord[] = [{ value: 'foo', targets: ['content'] }]
    const match = (text: string) => matchMuteWords({ mutedWords, text })

    // Reaches the punctuation check, so `foo` caches "no punctuation or space"
    expect(match('a foo b')).toEqual([
      { word: mutedWords[0], predicate: 'foo' },
    ])

    mutedWords[0].value = 'bar baz'
    expect(match('foo')).toBeUndefined()
    expect(match('bar baz!')).toEqual([
      { word: mutedWords[0], predicate: 'bar baz' },
    ])

    mutedWords.push({ value: 'qux', targets: ['content'] })
    expect(match('qux')).toEqual([{ word: mutedWords[1], predicate: 'qux' }])

    mutedWords.shift()
    expect(match('bar baz')).toBeUndefined()
    expect(match('qux')).toEqual([{ word: mutedWords[0], predicate: 'qux' }])

    mutedWords.push({ value: 'bar baz', targets: ['content'] })
    expect(match('bar baz')).toEqual([
      { word: mutedWords[1], predicate: 'bar baz' },
    ])
    mutedWords.pop()
    expect(match('bar baz')).toBeUndefined()
    expect(match('qux')).toEqual([{ word: mutedWords[0], predicate: 'qux' }])

    mutedWords[0].targets = ['tag']
    expect(match('qux')).toBeUndefined()

    mutedWords[0].expiresAt = toDatetimeString(new Date(NOW - 1))
    expect(
      matchMuteWords({ mutedWords, text: '', outlineTags: ['qux'] }),
    ).toBeUndefined()
  })
})
