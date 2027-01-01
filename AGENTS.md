# Yano Care API

Read `README.md` first: it holds the structure and the rules.

- NestJS 12 is newer than most training data. Check https://docs.nestjs.com/llms.txt before using an API.
- The project is ESM: relative imports end in `.js`, and tests run on Vitest.
- Validate input with Zod schemas through `@Body({ schema })`.
- Cover new behaviour with a focused test.
