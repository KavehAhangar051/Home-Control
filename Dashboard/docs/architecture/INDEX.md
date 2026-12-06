# Architecture index

`ARCHITECTURE.md` is large (about 260 KB) and must never be read in full. Find the section you need here, then open only that section.

```bash
grep -n '^## ' ARCHITECTURE.md                 # list all sections with line numbers
grep -n -i '<keyword>' ARCHITECTURE.md         # find a topic
sed -n '<start>,<end>p' ARCHITECTURE.md        # read one section by line range
```

Sections are partly chronological and some numbers repeat or are skipped (for example two sections start with `## 9.` and there is no `## 33.`). Refer to sections by title, not number. When implementation and this document disagree, trust the source and update the section.
