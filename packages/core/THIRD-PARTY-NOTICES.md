# Third-party notices

`@drawsmith/core` includes code ported from the project below. The fonts it ships carry their own licences, which are published beside them in `dist/fonts`. Among them, the files of the optional monospace set (`@drawsmith/core/font-set/mono`) are Cascadia Mono 2407.024, Copyright 2021 Microsoft Corporation, under the SIL Open Font License 1.1 (`CascadiaMono-OFL.txt`), joined from the Latin, Latin Extended and Arabic files of `@fontsource/cascadia-mono` 5.3.0 and cut to the characters the bundled faces measure.

## WebCola

The overlap removal of the layout keeper (`src/arrange/vpsc.ts` and `src/arrange/separate.ts`) is ported from the VPSC solver and the rectangle overlap removal of WebCola 3.4.0 (`src/vpsc.ts` and `src/rectangle.ts`), https://github.com/tgdwyer/WebCola. The method is from "Fast Node Overlap Removal" by Tim Dwyer, Kim Marriott and Peter J. Stuckey (Graph Drawing 2005). Used under the MIT licence:

```
The MIT License (MIT)

Copyright (c) 2013 Tim Dwyer

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
