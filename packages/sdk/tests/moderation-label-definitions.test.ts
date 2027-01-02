import { describe, expect, it } from 'vitest'
import {
  type ModerationOpts,
  interpretLabelValueDefinition,
  moderatePost,
  moderateProfile,
} from '../src/moderation/index.js'
import { mock } from '../src/moderation/mock.js'

describe('Moderation: label values without a definition', () => {
  const values = [
    'not-a-defined-label',
    ...Object.getOwnPropertyNames(Object.prototype),
  ]
  const author = 'did:web:bob.test' as const
  const labeler = 'did:web:labeler.test' as const
  const postUri = `at://${author}/app.bsky.feed.post/fake` as const
  const profileUri = `at://${author}/app.bsky.actor.profile/self` as const

  type LabelInput = { val: string; src: typeof author | typeof labeler }

  const opts = (labelers: (typeof labeler)[] = []): ModerationOpts => ({
    userDid: 'did:web:alice.test',
    prefs: {
      adultContentEnabled: true,
      labels: {},
      labelers: labelers.map((did) => ({ did, labels: {} })),
      mutedWords: [],
      hiddenPosts: [],
    },
    labelDefs: {},
  })

  const profileWith = (labels: LabelInput[]) => ({
    ...mock.profileViewBasic({ handle: 'bob.test', displayName: 'Bob' }),
    did: author,
    labels: labels.map((l) => mock.label({ ...l, uri: profileUri })),
  })

  const postWith = (
    postLabels: LabelInput[],
    profileLabels: LabelInput[] = [],
  ) =>
    mock.postView({
      record: mock.post({ text: 'Hello' }),
      author: profileWith(profileLabels),
      labels: postLabels.map((l) => mock.label({ ...l, uri: postUri })),
    })

  it.each(values)('ignores the self-label %j on a post', (val) => {
    const res = moderatePost(postWith([{ val, src: author }]), opts())
    expect(res.causes).toEqual([])
  })

  it.each(values)('ignores the self-label %j on a profile', (val) => {
    const res = moderateProfile(profileWith([{ val, src: author }]), opts())
    expect(res.causes).toEqual([])
  })

  it.each(values)(
    'ignores the self-label %j on the author of a post',
    (val) => {
      const res = moderatePost(postWith([], [{ val, src: author }]), opts())
      expect(res.causes).toEqual([])
    },
  )

  it.each(values)('ignores the label %j from a subscribed labeler', (val) => {
    const res = moderatePost(postWith([{ val, src: labeler }]), opts([labeler]))
    expect(res.causes).toEqual([])
  })

  it('uses the definition default when a custom label has no saved preference', () => {
    const identifier = 'constructor'
    const res = moderatePost(postWith([{ val: identifier, src: labeler }]), {
      ...opts([labeler]),
      labelDefs: {
        [labeler]: [
          interpretLabelValueDefinition(
            {
              identifier,
              blurs: 'content',
              severity: 'alert',
              defaultSetting: 'warn',
              locales: [],
            },
            labeler,
          ),
        ],
      },
    })
    expect(res.causes).toMatchObject([{ type: 'label', setting: 'warn' }])
  })
})
