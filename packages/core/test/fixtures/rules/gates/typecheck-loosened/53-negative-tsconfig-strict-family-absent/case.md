Adding `lib` and `noEmit` to a tsconfig with an unchanged `strict: true` is not reported.

No strict-family flag is set in either version, so every effective flag stays `true`.
