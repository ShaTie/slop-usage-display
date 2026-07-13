import next from '@bksp/style-guide/eslint/next'

const config = [
  ...next,
  {
    ignores: ['.next/**', 'coverage/**'],
  },
]

export default config
