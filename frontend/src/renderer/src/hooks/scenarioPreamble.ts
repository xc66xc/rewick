const announcement = /^(?:(?:好(?:的)?|嗯|那(?:么)?)?(?:接下来|下面|现在)?(?:我(?:们|这里|这边)?)?(?:先|再|想)?(?:有|来|出|给你出|问你|问|是)?(?:一?[个道])?(?:场景题|开放(?:性)?的?(?:题目|问题|题)))+$/

/** Only a whole announcement can wait for more speech. Keep question marks significant. */
export function isScenarioPreamble(text: string): boolean {
  return announcement.test(text.normalize('NFKC').replace(/[\s.,:;!，。；：！、]+/gu, ''))
}
